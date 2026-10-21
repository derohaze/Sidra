// SPDX-License-Identifier: AGPL-3.0-or-later

import type {UserRow} from '@app/api/database/types/UserTypes';
import type {DonationRepository} from '@app/api/donation/DonationRepository';
import type {Donor} from '@app/api/donation/models/Donor';
import type {EnforcementDecisionService} from '@app/api/enforcement/EnforcementDecisionService';
import type {IGatewayService} from '@app/api/infrastructure/IGatewayService';
import type {KVAccountDeletionQueueService} from '@app/api/infrastructure/KVAccountDeletionQueueService';
import type {UserCacheService} from '@app/api/infrastructure/UserCacheService';
import {Logger} from '@app/api/Logger';
import {getBillingRepository} from '@app/api/middleware/ServiceRegistry';
import type {GiftCode} from '@app/api/models/GiftCode';
import type {User} from '@app/api/models/User';
import {getInvoiceLatestLinePeriodEnd, getInvoiceLatestLinePeriodStart} from '@app/api/stripe/StripeSubscriptionPeriod';
import {extractId} from '@app/api/stripe/StripeUtils';
import {shouldBlockFurtherPurchases} from '@app/api/stripe/services/RefundAllowance';
import {evaluateRefundEntitlementAction} from '@app/api/stripe/services/RefundRevocationPolicy';
import type {StripeGiftReversalHandler} from '@app/api/stripe/services/StripeGiftReversalHandler';
import type {StripePaymentFraudService} from '@app/api/stripe/services/StripePaymentFraudService';
import type {StripeSubscriptionService} from '@app/api/stripe/services/StripeSubscriptionService';
import type {UserRepository} from '@app/api/user/repositories/UserRepository';
import {clearPendingDeletion} from '@app/api/user/services/PendingDeletionCoordinator';
import {dispatchUserUpdate} from '@app/api/user/UserMappers';
import type {IEmailService} from '@pkgs/email/src/IEmailService';
import {DeletionReasons} from '@sidra/constants/src/Core';
import {PremiumFlags, UserFlags} from '@sidra/constants/src/UserConstants';
import {StripeError} from '@sidra/errors/src/domains/payment/StripeError';
import type Stripe from 'stripe';

type StripeInvoiceWithPayments = Stripe.Invoice & {
	payments?: {
		data?: Array<{
			payment?: {
				charge?: string | Stripe.Charge | null;
				payment_intent?: string | Stripe.PaymentIntent | null;
			} | null;
		}>;
	} | null;
};

export const REFUND_ALLOWANCE_CLAIM_PREFIX = 'refund-allowance';

export class StripeDisputeWebhookHandler {
	constructor(
		private userRepository: UserRepository,
		private userCacheService: UserCacheService,
		private emailService: IEmailService,
		private gatewayService: IGatewayService,
		private donationRepository: DonationRepository,
		private kvDeletionQueue: KVAccountDeletionQueueService,
		private giftReversalHandler: StripeGiftReversalHandler,
		private paymentFraudService: StripePaymentFraudService,
		private enforcement: EnforcementDecisionService,
		private stripe: Stripe | null = null,
		private subscriptionService: StripeSubscriptionService | null = null,
	) {}

	async handleChargebackCreated(dispute: Stripe.Dispute): Promise<void> {
		await this.paymentFraudService.handleFraudulentDispute(dispute);
		const paymentIntentId = extractId(dispute.payment_intent);
		if (!paymentIntentId) {
			Logger.error({dispute}, 'Chargeback missing payment intent');
			throw new StripeError('Chargeback missing payment intent');
		}
		const giftCode = await this.userRepository.findGiftCodeByPaymentIntent(paymentIntentId);
		if (giftCode) {
			await this.handleGiftChargeback(giftCode, dispute);
			return;
		}
		const payment = await this.userRepository.getPaymentByPaymentIntent(paymentIntentId);
		if (!payment) {
			const donor = await this.findDonorForDispute(dispute);
			if (donor) {
				Logger.info(
					{paymentIntentId, disputeId: dispute.id, email: donor.email},
					'Chargeback for donation customer - no premium action required',
				);
				return;
			}
			Logger.error({paymentIntentId}, 'No payment found for chargeback');
			throw new StripeError('No payment found for chargeback');
		}
		await this.paymentFraudService.limitPurchasesForFraudSignal({
			userId: payment.userId,
			source: 'chargeback',
			signalId: dispute.id,
			chargeId: extractId(dispute.charge),
			paymentIntentId,
			customerId: null,
			fraudType: null,
			paymentAt: payment.createdAt,
		});
	}

	async handleChargebackClosed(dispute: Stripe.Dispute): Promise<void> {
		if (dispute.status !== 'won') {
			return;
		}
		const paymentIntentId = extractId(dispute.payment_intent);
		if (!paymentIntentId) {
			throw new StripeError('Chargeback withdrawal missing payment intent');
		}
		const payment = await this.userRepository.getPaymentByPaymentIntent(paymentIntentId);
		if (!payment) {
			const donor = await this.findDonorForDispute(dispute);
			if (donor) {
				Logger.info(
					{paymentIntentId, disputeId: dispute.id, email: donor.email},
					'Chargeback withdrawal for donation customer - no premium action required',
				);
				return;
			}
			throw new StripeError('No payment found for chargeback withdrawal');
		}
		const user = await this.userRepository.findUnique(payment.userId);
		if (!user) {
			throw new StripeError('User not found for chargeback withdrawal');
		}
		await this.enforcement.reverseAutomatedPurchaseLimits(
			user.id,
			payment.createdAt,
			`Stripe dispute ${dispute.id} was won`,
		);
		if (
			user.flags & UserFlags.DELETED &&
			user.deletionReasonCode === DeletionReasons.BILLING_DISPUTE_OR_ABUSE &&
			user.enforcementDecisionId === null
		) {
			const updatedUser = await this.userRepository.updateDeletionSchedule(user, {
				flags: user.flags & ~UserFlags.DELETED,
				pending_deletion_at: null,
				deletion_reason_code: null,
				deletion_public_reason: null,
				deletion_audit_log_reason: null,
				first_refund_at: user.firstRefundAt || new Date(),
			});
			await clearPendingDeletion({userId: payment.userId, deletionQueue: this.kvDeletionQueue});
			await this.userCacheService.setUserPartialResponseFromUser(updatedUser);
			if (updatedUser.email) {
				await this.emailService.sendAccountDeletionCancelledEmail(
					updatedUser.email,
					updatedUser.username,
					updatedUser.locale,
				);
			}
			Logger.debug(
				{userId: payment.userId},
				'User unsuspended after chargeback withdrawal - 30 day self-serve refund cooldown applied',
			);
		}
	}

	private async resolveDisputeCustomerId(dispute: Stripe.Dispute): Promise<string | null> {
		const expandedCharge = typeof dispute.charge === 'object' ? dispute.charge : null;
		if (expandedCharge) {
			const expandedCustomerId = extractId(expandedCharge.customer);
			if (expandedCustomerId) {
				return expandedCustomerId;
			}
		}
		const chargeId = extractId(dispute.charge);
		if (!chargeId) {
			return null;
		}
		const mirroredCharge = await getBillingRepository().charges.findById(chargeId);
		return mirroredCharge?.customer_id ?? null;
	}

	private async findDonorForDispute(dispute: Stripe.Dispute): Promise<Donor | null> {
		const customerId = await this.resolveDisputeCustomerId(dispute);
		if (!customerId) {
			return null;
		}
		return await this.donationRepository.findDonorByStripeCustomerId(customerId);
	}

	async handleRefund(charge: Stripe.Charge): Promise<void> {
		const paymentIntentId = extractId(charge.payment_intent);
		if (!paymentIntentId) {
			Logger.error({chargeId: charge.id}, 'Refund missing payment intent');
			throw new StripeError('Refund missing payment intent');
		}
		const giftCode = await this.userRepository.findGiftCodeByPaymentIntent(paymentIntentId);
		if (giftCode) {
			if (giftCode.redeemedByUserId) {
				await this.giftReversalHandler.handleGiftPremiumReversal(giftCode, {
					reason: 'gift_refund',
					chargeId: charge.id,
				});
			} else if (!giftCode.revokedAt) {
				await this.userRepository.revokeGiftCode(giftCode.code);
				Logger.debug({giftCode: giftCode.code, chargeId: charge.id}, 'Revoked unredeemed gift code after refund');
			}
			return;
		}
		const payment = await this.userRepository.getPaymentByPaymentIntent(paymentIntentId);
		let user: User;
		if (payment) {
			const foundUser = await this.userRepository.findUnique(payment.userId);
			if (!foundUser) {
				Logger.error({userId: payment.userId, chargeId: charge.id}, 'User not found for refund');
				throw new StripeError('User not found for refund');
			}
			if (this.isFullRefund(charge)) {
				await this.userRepository.updatePayment({
					...payment.toRow(),
					status: 'refunded',
				});
			} else {
				Logger.info(
					{chargeId: charge.id, paymentIntentId, amount: charge.amount, amountRefunded: charge.amount_refunded},
					'Partial refund did not mark the payment fully refunded',
				);
			}
			user = foundUser;
		} else {
			const customerId = extractId(charge.customer);
			if (!customerId) {
				Logger.error(
					{paymentIntentId, chargeId: charge.id},
					'No payment found for refund and charge has no customer ID',
				);
				throw new StripeError('No payment found for refund');
			}
			const donor = await this.donationRepository.findDonorByStripeCustomerId(customerId);
			if (donor) {
				Logger.info({customerId, chargeId: charge.id}, 'Refund for donation customer - no premium action required');
				return;
			}
			const foundUser = await this.userRepository.findByStripeCustomerId(customerId);
			if (!foundUser) {
				Logger.error({customerId, paymentIntentId, chargeId: charge.id}, 'No user found for refund by customer ID');
				throw new StripeError('No user found for refund');
			}
			Logger.debug(
				{userId: foundUser.id, paymentIntentId, chargeId: charge.id},
				'Processing refund via customer ID (payment intent not indexed)',
			);
			user = foundUser;
		}
		user = (await this.revokePremiumForFullRefund(charge, user)) ?? user;
		const claimKeys = await this.resolveRefundAllowanceClaimKeys(charge);
		if (claimKeys.length === 0) {
			Logger.debug(
				{userId: user.id, chargeId: charge.id, paymentIntentId},
				'Refund was issued by Sidra - not counted against the user refund allowance',
			);
			return;
		}
		const claimedKeys: Array<string> = [];
		let alreadyCounted = false;
		for (const claimKey of claimKeys) {
			const claim = await getBillingRepository().webhookEvents.tryClaim(claimKey);
			if (claim === 'claimed') {
				claimedKeys.push(claimKey);
			} else {
				alreadyCounted = true;
			}
		}
		if (alreadyCounted) {
			for (const claimKey of claimedKeys) {
				await getBillingRepository().webhookEvents.markProcessed(claimKey);
			}
			Logger.debug(
				{userId: user.id, chargeId: charge.id, paymentIntentId, claimKeys},
				'Refund already counted against the user refund allowance',
			);
			return;
		}
		const isFirstRefund = !user.firstRefundAt;
		let patch: Partial<UserRow>;
		let countedRefundIds: Array<string> = [];
		if (isFirstRefund) {
			patch = {first_refund_at: new Date()};
		} else {
			const outcome = await shouldBlockFurtherPurchases(user, this.userRepository);
			countedRefundIds = outcome.countedRefundIds;
			if (!outcome.blocked) {
				for (const claimKey of claimedKeys) {
					await getBillingRepository().webhookEvents.markProcessed(claimKey);
				}
				Logger.info(
					{userId: user.id, chargeId: charge.id, paymentIntentId, countedRefundIds},
					'Refund redelivered after the allowance claim expired; not counting it twice',
				);
				return;
			}
			patch = {premium_flags: user.premiumFlags | PremiumFlags.PURCHASE_DISABLED};
		}
		let updatedUser: User;
		try {
			updatedUser = await this.userRepository.patchUpsert(user.id, patch, user.toRow());
		} catch (error) {
			for (const claimKey of claimedKeys) {
				await getBillingRepository().webhookEvents.releaseClaim(claimKey);
			}
			throw error;
		}
		for (const claimKey of claimedKeys) {
			await getBillingRepository().webhookEvents.markProcessed(claimKey);
		}
		await dispatchUserUpdate(this.gatewayService, updatedUser);
		Logger.debug(
			{userId: user.id, chargeId: charge.id, paymentIntentId, countedRefundIds},
			isFirstRefund
				? 'First refund recorded - 30 day self-serve refund cooldown applied'
				: 'Second refund recorded - permanent purchase block applied',
		);
	}

	private isFullRefund(charge: Stripe.Charge): boolean {
		if (charge.refunded === true) {
			return true;
		}
		if (typeof charge.amount !== 'number' || charge.amount <= 0 || typeof charge.amount_refunded !== 'number') {
			// Without both amounts a partial refund cannot be proven, so keep the
			// historical behaviour and treat the charge as fully refunded.
			return true;
		}
		return charge.amount_refunded >= charge.amount;
	}

	/**
	 * A verified full refund revokes Premium only when it covers the current
	 * paid period of the subscription the user still holds. Partial refunds,
	 * refunds for older periods and refunds for a replaced subscription never
	 * touch the current entitlement.
	 */
	private async revokePremiumForFullRefund(charge: Stripe.Charge, user: User): Promise<User | null> {
		const stripe = this.stripe;
		const subscriptionService = this.subscriptionService;
		if (!stripe || !subscriptionService) {
			Logger.warn({chargeId: charge.id}, 'Full refund cannot be evaluated because Stripe is unavailable');
			return null;
		}
		const invoice = await this.resolveRefundedInvoice(stripe, charge);
		if (!invoice?.id) {
			Logger.warn(
				{chargeId: charge.id, userId: user.id.toString()},
				'Refund cannot be attributed to an invoice; leaving the entitlement untouched',
			);
			return null;
		}
		const refundedPeriodStart = getInvoiceLatestLinePeriodStart(invoice);
		const refundedPeriodEnd = getInvoiceLatestLinePeriodEnd(invoice);
		const decision = evaluateRefundEntitlementAction({
			isFullRefund: this.isFullRefund(charge),
			refundedSubscriptionId: extractId(invoice.parent?.subscription_details?.subscription ?? null),
			currentSubscriptionId: user.stripeSubscriptionId,
			refundedPeriodStartSeconds: refundedPeriodStart ? Math.floor(refundedPeriodStart.getTime() / 1000) : null,
			refundedPeriodEndSeconds: refundedPeriodEnd ? Math.floor(refundedPeriodEnd.getTime() / 1000) : null,
			nowMs: Date.now(),
		});
		if (!decision.revoke) {
			Logger.info(
				{
					chargeId: charge.id,
					invoiceId: invoice.id,
					userId: user.id.toString(),
					reason: decision.reason,
					currentSubscriptionId: user.stripeSubscriptionId,
				},
				'Refund does not revoke premium',
			);
			return null;
		}
		const refundedSubscriptionId = user.stripeSubscriptionId;
		if (!refundedSubscriptionId) {
			return null;
		}
		const claimKey = `refund-entitlement-revocation:${charge.id}`;
		const claim = await getBillingRepository().webhookEvents.tryClaim(claimKey);
		if (claim !== 'claimed') {
			Logger.debug({chargeId: charge.id, claim}, 'Refund entitlement revocation already handled');
			return null;
		}
		try {
			await subscriptionService.cancelSubscriptionImmediately(
				user.id,
				'full_refund_current_period',
				refundedSubscriptionId,
			);
			await getBillingRepository().webhookEvents.markProcessed(claimKey);
		} catch (error) {
			await getBillingRepository().webhookEvents.releaseClaim(claimKey);
			throw error;
		}
		Logger.info(
			{chargeId: charge.id, invoiceId: invoice.id, userId: user.id.toString(), subscriptionId: refundedSubscriptionId},
			'Revoked premium after a full refund of the current billing period',
		);
		return this.userRepository.findUnique(user.id);
	}

	/**
	 * Resolves which invoice a refunded charge paid for. Charge and PaymentIntent
	 * no longer expose their invoice, so the charge is matched against the
	 * payment rows of the customer's invoices. A refund that cannot be matched
	 * is never used to revoke an entitlement (fail closed).
	 */
	private async resolveRefundedInvoice(stripe: Stripe, charge: Stripe.Charge): Promise<Stripe.Invoice | null> {
		const customerId = extractId(charge.customer);
		if (!customerId) {
			return null;
		}
		const paymentIntentId = extractId(charge.payment_intent);
		const paymentChargeId = charge.id;
		let invoices: Stripe.ApiList<Stripe.Invoice>;
		try {
			invoices = await stripe.invoices.list({
				customer: customerId,
				limit: 100,
				expand: ['data.payments.data.payment'],
			});
		} catch (error) {
			Logger.error(
				{error, chargeId: charge.id, customerId},
				'Failed to load invoices for a refund; entitlement is left untouched',
			);
			return null;
		}
		for (const invoice of invoices.data) {
			const payments = (invoice as StripeInvoiceWithPayments).payments?.data ?? [];
			const matched = payments.some((entry) => {
				const entryPaymentIntentId = extractId(entry.payment?.payment_intent ?? null);
				const entryChargeId = extractId(entry.payment?.charge ?? null);
				return (
					(paymentIntentId != null && entryPaymentIntentId === paymentIntentId) || entryChargeId === paymentChargeId
				);
			});
			if (matched) {
				return invoice;
			}
		}
		return null;
	}

	private async resolveRefundAllowanceClaimKeys(charge: Stripe.Charge): Promise<Array<string>> {
		const chargeClaimKey = `${REFUND_ALLOWANCE_CLAIM_PREFIX}:${charge.id}`;
		const inlined = charge.refunds?.data ?? [];
		const refunds = (
			inlined.length > 0
				? inlined.map((refund) => ({
						id: refund.id,
						createdAtMs: refund.created * 1000,
						status: refund.status,
						rejectionReason: refund.metadata?.rejection_reason ?? null,
					}))
				: (await getBillingRepository().refunds.listByCharge(charge.id)).map((row) => ({
						id: row.provider_id,
						createdAtMs: row.stripe_created_at?.getTime() ?? 0,
						status: row.status,
						rejectionReason: row.metadata?.get('rejection_reason') ?? null,
					}))
		).filter((refund) => refund.status !== 'failed' && refund.status !== 'canceled');
		if (refunds.length === 0) {
			Logger.warn(
				{chargeId: charge.id},
				'No refund records found for refunded charge; counting the charge once against the user refund allowance',
			);
			return [chargeClaimKey];
		}
		const customerRefunds = refunds
			.filter((refund) => refund.rejectionReason === null)
			.sort((left, right) => left.createdAtMs - right.createdAtMs || left.id.localeCompare(right.id));
		const earliest = customerRefunds[0];
		const latest = customerRefunds[customerRefunds.length - 1];
		if (!earliest || !latest) {
			return [];
		}
		const latestClaimKey = `${REFUND_ALLOWANCE_CLAIM_PREFIX}:${latest.id}`;
		return latest.id === earliest.id ? [chargeClaimKey, latestClaimKey] : [latestClaimKey];
	}

	private async handleGiftChargeback(giftCode: GiftCode, dispute: Stripe.Dispute): Promise<void> {
		if (giftCode.redeemedByUserId) {
			await this.giftReversalHandler.handleGiftPremiumReversal(giftCode, {reason: 'gift_chargeback'});
			const redeemer = await this.userRepository.findUnique(giftCode.redeemedByUserId);
			if (redeemer?.email) {
				await this.emailService.sendGiftChargebackNotification(redeemer.email, redeemer.username, redeemer.locale);
			}
			Logger.debug(
				{giftCode: giftCode.code, redeemerId: giftCode.redeemedByUserId},
				'Premium revoked due to gift chargeback',
			);
		} else if (!giftCode.revokedAt) {
			await this.userRepository.revokeGiftCode(giftCode.code);
			Logger.debug(
				{giftCode: giftCode.code, chargeId: extractId(dispute.charge)},
				'Revoked unredeemed gift code after chargeback',
			);
		}
		await this.paymentFraudService.limitPurchasesForFraudSignal({
			userId: giftCode.createdByUserId,
			source: 'chargeback',
			signalId: extractId(dispute.charge) ?? dispute.id,
			chargeId: extractId(dispute.charge),
			paymentIntentId: giftCode.stripePaymentIntentId,
			customerId: null,
			fraudType: null,
			paymentAt: await this.paymentFraudService.resolvePaymentTime(giftCode.stripePaymentIntentId, giftCode.createdAt),
		});
	}
}
