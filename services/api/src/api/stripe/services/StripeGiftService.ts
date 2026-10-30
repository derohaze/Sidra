// SPDX-License-Identifier: AGPL-3.0-or-later

import type {UserID} from '@app/api/BrandedTypes';
import {createUserID} from '@app/api/BrandedTypes';
import type {UserRow} from '@app/api/database/types/UserTypes';
import type {IGatewayService} from '@app/api/infrastructure/IGatewayService';
import {Logger} from '@app/api/Logger';
import {
	createGiftCodeRow,
	type GiftCode,
	generateUniqueGiftCode,
	mapGiftDurationMonthsToFields,
} from '@app/api/models/GiftCode';
import type {User} from '@app/api/models/User';
import type {StoreEntitlementService} from '@app/api/store_billing/StoreEntitlementService';
import {getBillingBranding} from '@app/api/stripe/BillingBranding';
import type {ProductInfo} from '@app/api/stripe/ProductRegistry';
import {isPastStripeTrialLimit} from '@app/api/stripe/StripeGiftTrialMetadata';
import {mirrorSubscription} from '@app/api/stripe/StripeMirror';
import type {StripeCheckoutService} from '@app/api/stripe/services/StripeCheckoutService';
import type {StripePremiumService} from '@app/api/stripe/services/StripePremiumService';
import type {StripeSubscriptionService} from '@app/api/stripe/services/StripeSubscriptionService';
import {bumpGiftInventory} from '@app/api/user/GiftInventory';
import type {UserRepository} from '@app/api/user/repositories/UserRepository';
import {getEffectivePremiumUntil} from '@app/api/user/UserHelpers';
import {dispatchUserUpdate} from '@app/api/user/UserMappers';
import {UserPremiumTypes} from '@sidra/constants/src/UserConstants';
import {CannotRedeemPlutoniumWithVisionaryError} from '@sidra/errors/src/domains/payment/CannotRedeemPlutoniumWithVisionaryError';
import {GiftCodeAlreadyRedeemedError} from '@sidra/errors/src/domains/payment/GiftCodeAlreadyRedeemedError';
import {NoActiveSubscriptionError} from '@sidra/errors/src/domains/payment/NoActiveSubscriptionError';
import {StripeError} from '@sidra/errors/src/domains/payment/StripeError';
import {StripeGiftRedemptionInProgressError} from '@sidra/errors/src/domains/payment/StripeGiftRedemptionInProgressError';
import {UnknownGiftCodeError} from '@sidra/errors/src/domains/payment/UnknownGiftCodeError';
import {UnknownUserError} from '@sidra/errors/src/domains/user/UnknownUserError';
import type {ICacheService} from '@pkgs/cache/src/ICacheService';
import {seconds} from 'itty-time';
import type Stripe from 'stripe';

export class StripeGiftService {
	constructor(
		private stripe: Stripe | null,
		private userRepository: UserRepository,
		private cacheService: ICacheService,
		private gatewayService: IGatewayService,
		private checkoutService: StripeCheckoutService,
		private premiumService: StripePremiumService,
		private subscriptionService: StripeSubscriptionService,
		private storeEntitlementService: StoreEntitlementService | null = null,
	) {}

	async getGiftCode(code: string): Promise<GiftCode> {
		const giftCode = await this.userRepository.findGiftCode(code);
		if (!giftCode || giftCode.revokedAt) {
			throw new UnknownGiftCodeError();
		}
		return giftCode;
	}

	async redeemGiftCode(userId: UserID, code: string): Promise<void> {
		const lockKey = `gift_redeem_lock:${code}`;
		Logger.debug({userId, giftCode: code, lockKey}, 'Starting gift code redemption');
		const lockToken = await this.cacheService.acquireLock(lockKey, seconds('2 minutes'));
		if (!lockToken) {
			Logger.debug({userId, giftCode: code, lockKey}, 'Gift redemption blocked by concurrent redemption lock');
			throw new StripeGiftRedemptionInProgressError();
		}
		const userLockKey = `gift_redeem_user_lock:${userId}`;
		let userLockToken: string | null = null;
		try {
			userLockToken = await this.cacheService.acquireLock(userLockKey, seconds('2 minutes'));
			if (!userLockToken) {
				throw new StripeGiftRedemptionInProgressError();
			}
			const giftCode = await this.userRepository.findGiftCode(code);
			if (!giftCode || giftCode.revokedAt) {
				Logger.debug({userId, giftCode: code}, 'Gift code not found during redemption');
				throw new UnknownGiftCodeError();
			}
			Logger.debug(
				{
					userId,
					giftCode: code,
					durationType: giftCode.durationType,
					durationQuantity: giftCode.durationQuantity,
					redeemedByUserId: giftCode.redeemedByUserId,
				},
				'Loaded gift code for redemption',
			);
			if (giftCode.redeemedByUserId) {
				if (giftCode.redeemedByUserId !== userId) {
					throw new GiftCodeAlreadyRedeemedError();
				}
				if (giftCode.redemptionStatus === 'completed') {
					Logger.debug({userId, giftCode: code}, 'Gift code was already redeemed by this user');
					return;
				}
				if (giftCode.redemptionStatus === null && giftCode.redeemedAt !== null) {
					Logger.debug({userId, giftCode: code}, 'Legacy gift code was already redeemed by this user');
					return;
				}
				if (giftCode.redemptionStatus !== 'pending') {
					throw new StripeGiftRedemptionInProgressError();
				}
			}
			const user = await this.userRepository.findUnique(userId);
			if (!user) {
				Logger.error({userId, giftCode: code}, 'Redeemer user not found during gift redemption');
				throw new UnknownUserError();
			}
			Logger.debug(
				{
					userId,
					giftCode: code,
					premiumType: user.premiumType,
					premiumUntil: user.premiumUntil,
					stripeSubscriptionId: user.stripeSubscriptionId,
					stripeCustomerId: user.stripeCustomerId,
					premiumBillingCycle: user.premiumBillingCycle,
				},
				'Loaded redeemer state for gift redemption',
			);
			const isRedemptionRecovery = giftCode.redeemedByUserId === userId;
			if (!isRedemptionRecovery) {
				this.checkoutService.validateUserCanPurchase(user);
				Logger.debug({userId, giftCode: code}, 'Redeemer passed gift purchase validation');
			}
			if (!isRedemptionRecovery && user.premiumType === UserPremiumTypes.LIFETIME) {
				Logger.debug({userId, giftCode: code}, 'Rejecting redemption for lifetime user');
				throw new CannotRedeemPlutoniumWithVisionaryError((await getBillingBranding()).premiumName);
			}
			if (!(await this.userRepository.redeemGiftCode(code, userId))) {
				throw new GiftCodeAlreadyRedeemedError();
			}
			Logger.debug({userId, giftCode: code}, 'Applied gift redemption row update');
			await this.applyGiftRedemption(user, giftCode, code);
			Logger.debug({userId, giftCode: code}, 'Completed entitlement grant path for redeemed gift');
			if (!(await this.userRepository.completeGiftCodeRedemption(code, userId))) {
				throw new StripeGiftRedemptionInProgressError();
			}
			Logger.debug(
				{
					userId,
					giftCode: code,
					durationType: giftCode.durationType,
					durationQuantity: giftCode.durationQuantity,
				},
				'Gift code redeemed',
			);
		} finally {
			if (userLockToken) {
				await this.cacheService.releaseLock(userLockKey, userLockToken);
			}
			await this.cacheService.releaseLock(lockKey, lockToken);
			Logger.debug({userId, giftCode: code, lockKey}, 'Gift redemption lock released');
		}
	}

	private async applyGiftRedemption(user: User, giftCode: GiftCode, code: string): Promise<void> {
		if (giftCode.redemptionMode === 'lifetime') {
			await this.applyLifetimeGift(user, giftCode);
			return;
		}
		if (giftCode.redemptionMode === 'stripe_trial') {
			await this.applyStackedGift(user, giftCode, code);
			return;
		}
		if (giftCode.redemptionMode === 'premium_until') {
			await this.applyPremiumUntilGift(user.id, giftCode.redemptionPremiumTargetUntil);
			return;
		}

		if (giftCode.durationQuantity === 0) {
			await this.prepareGiftRedemption(code, user.id, 'lifetime', null);
			await this.applyLifetimeGift(user, giftCode);
			return;
		}
		const stackedGift = await this.tryStackSubscriptionGiftOntoStripeSubscription(user, giftCode, code);
		if (stackedGift) {
			await this.prepareGiftRedemption(code, user.id, 'stripe_trial', null);
			await this.premiumService.recordGiftTrialExtension(user.id, stackedGift.subscription);
			return;
		}
		const pendingReservations = await this.userRepository.findGiftCodesByRedeemer(user.id);
		const reservedUntil = pendingReservations
			.filter(
				(reservation) =>
					reservation.redemptionStatus === 'pending' &&
					reservation.redemptionMode === 'premium_until' &&
					reservation.redemptionPremiumTargetUntil !== null,
			)
			.reduce<Date | null>((latest, reservation) => {
				const target = reservation.redemptionPremiumTargetUntil!;
				return !latest || target > latest ? target : latest;
			}, null);
		const targetUntil = this.premiumService.calculateGiftExtensionTarget(
			user,
			giftCode.durationType,
			giftCode.durationQuantity,
			reservedUntil,
		);
		if (!targetUntil) {
			throw new StripeError('Subscription gift duration did not produce a premium target');
		}
		await this.prepareGiftRedemption(code, user.id, 'premium_until', targetUntil);
		await this.applyPremiumUntilGift(user.id, targetUntil);
	}

	private async applyLifetimeGift(user: User, giftCode: GiftCode): Promise<void> {
		if (user.stripeSubscriptionId && this.stripe) {
			await this.cancelStripeSubscriptionImmediately(user);
		}
		const sequenceNumber = giftCode.visionarySequenceNumber;
		if (sequenceNumber === null) {
			await this.premiumService.extendPremiumByGift(
				user.id,
				UserPremiumTypes.LIFETIME,
				giftCode.durationType,
				giftCode.durationQuantity,
				false,
			);
			return;
		}
		if (user.premiumLifetimeSequence !== sequenceNumber) {
			await this.userRepository.unreserveVisionarySlot(sequenceNumber, createUserID(-1n));
			await this.premiumService.grantPremiumFromGiftWithDuration(
				user.id,
				UserPremiumTypes.LIFETIME,
				giftCode.durationType,
				giftCode.durationQuantity,
				sequenceNumber,
			);
		}
		await this.userRepository.reserveVisionarySlot(sequenceNumber, user.id);
	}

	private async applyStackedGift(user: User, giftCode: GiftCode, code: string): Promise<void> {
		const stackedGift = await this.tryStackSubscriptionGiftOntoStripeSubscription(user, giftCode, code);
		if (!stackedGift) {
			throw new StripeGiftRedemptionInProgressError();
		}
		await this.premiumService.recordGiftTrialExtension(user.id, stackedGift.subscription);
	}

	private async applyPremiumUntilGift(userId: UserID, targetUntil: Date | null): Promise<void> {
		if (!targetUntil) {
			throw new StripeGiftRedemptionInProgressError();
		}
		await this.premiumService.extendPremiumByGiftUntil(userId, targetUntil);
		await this.stopStoreRenewalsPastTrialLimit(userId);
	}

	private async prepareGiftRedemption(
		code: string,
		userId: UserID,
		mode: 'lifetime' | 'stripe_trial' | 'premium_until',
		targetUntil: Date | null,
	): Promise<void> {
		if (!(await this.userRepository.prepareGiftCodeRedemption(code, userId, mode, targetUntil))) {
			throw new StripeGiftRedemptionInProgressError();
		}
	}

	async getUserGifts(userId: UserID): Promise<Array<GiftCode>> {
		const gifts = await this.userRepository.findGiftCodesByCreator(userId);
		const redeemedGracePeriodMs = 7 * 24 * 60 * 60 * 1000;
		const cutoff = Date.now() - redeemedGracePeriodMs;
		return gifts
			.filter((gift) => gift.revokedAt === null)
			.filter((gift) => gift.redeemedAt === null || gift.redeemedAt.getTime() > cutoff)
			.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
	}

	async prepareGiftCode(
		checkoutSessionId: string,
		purchaser: User,
		productInfo: ProductInfo,
		paymentIntentId: string | null,
	): Promise<string> {
		const payment = await this.userRepository.getPaymentByCheckoutSession(checkoutSessionId);
		if (!payment) {
			Logger.error({checkoutSessionId}, 'Payment not found for gift code creation');
			throw new StripeError('Payment not found for gift code creation');
		}
		if (payment.giftCode) {
			Logger.debug({checkoutSessionId, code: payment.giftCode}, 'Gift code already exists for checkout session');
			return payment.giftCode;
		}
		if (paymentIntentId) {
			const existingGift = await this.userRepository.findGiftCodeByPaymentIntent(paymentIntentId);
			if (existingGift) {
				await this.userRepository.linkGiftCodeToCheckoutSession(existingGift.code, checkoutSessionId);
				Logger.warn(
					{checkoutSessionId, paymentIntentId, code: existingGift.code},
					'Reused existing gift code for checkout session',
				);
				return existingGift.code;
			}
		}
		const lockKey = `gift_prepare_lock:${checkoutSessionId}`;
		const lockToken = await this.cacheService.acquireLock(lockKey, seconds('30 seconds'));
		if (!lockToken) {
			const freshPayment = await this.userRepository.getPaymentByCheckoutSession(checkoutSessionId);
			if (freshPayment?.giftCode) {
				return freshPayment.giftCode;
			}
			throw new StripeError('Failed to acquire gift code preparation lock');
		}
		try {
			const freshPayment = await this.userRepository.getPaymentByCheckoutSession(checkoutSessionId);
			if (freshPayment?.giftCode) {
				return freshPayment.giftCode;
			}
			const code = await generateUniqueGiftCode((code) => this.userRepository.findGiftCode(code));
			const duration = mapGiftDurationMonthsToFields(productInfo.durationMonths);
			await this.userRepository.createGiftCode(
				createGiftCodeRow({
					code: code,
					durationType: duration.durationType,
					durationQuantity: duration.durationQuantity,
					createdAt: new Date(),
					createdByUserId: purchaser.id,
					paymentIntentId: paymentIntentId,
					checkoutSessionId: checkoutSessionId,
				}),
			);
			await this.userRepository.linkGiftCodeToCheckoutSession(code, checkoutSessionId);
			Logger.debug(
				{code, purchaserId: purchaser.id, durationMonths: productInfo.durationMonths, productType: productInfo.type},
				'Gift code prepared',
			);
			return code;
		} finally {
			try {
				await this.cacheService.releaseLock(lockKey, lockToken);
			} catch (error) {
				Logger.error({error, checkoutSessionId, lockKey}, 'Failed to release gift code preparation lock');
			}
		}
	}

	async finaliseGiftCode(purchaserId: UserID): Promise<void> {
		if (!(await bumpGiftInventory(this.userRepository, this.gatewayService, purchaserId))) {
			Logger.error({userId: purchaserId}, 'Purchaser not found for gift finalisation');
		}
	}

	private async tryStackSubscriptionGiftOntoStripeSubscription(
		user: User,
		giftCode: GiftCode,
		code: string,
	): Promise<{subscription: Stripe.Subscription} | null> {
		const hasCurrentSubscriptionState = this.hasCurrentSubscriptionState(user);
		if (!hasCurrentSubscriptionState || !user.stripeSubscriptionId || !this.stripe) {
			Logger.debug(
				{
					userId: user.id,
					giftCode: code,
					hasCurrentSubscriptionState,
					hasStripeSubscriptionId: Boolean(user.stripeSubscriptionId),
					hasStripeClient: Boolean(this.stripe),
				},
				'Skipping Stripe subscription stacking for gift redemption',
			);
			return null;
		}
		Logger.debug(
			{
				userId: user.id,
				giftCode: code,
				stripeSubscriptionId: user.stripeSubscriptionId,
				durationType: giftCode.durationType,
				durationQuantity: giftCode.durationQuantity,
			},
			'Attempting to stack gift duration onto active Stripe subscription',
		);
		try {
			const extension = await this.subscriptionService.extendSubscriptionWithGiftTrialDuration(
				user,
				giftCode.durationType,
				giftCode.durationQuantity,
				code,
			);
			if (extension.kind === 'past_trial_limit') {
				if (!user.premiumWillCancel) {
					await this.subscriptionService.cancelSubscriptionAtPeriodEnd(user.id);
				}
				Logger.info(
					{userId: user.id, giftCode: code, stripeSubscriptionId: user.stripeSubscriptionId},
					'Gift is past the Stripe trial limit; subscription ends at period end and the gift follows it',
				);
				return null;
			}
			if (extension.kind === 'inflight') {
				throw new StripeGiftRedemptionInProgressError();
			}
			Logger.debug({userId: user.id, giftCode: code}, 'Stacked gift duration onto Stripe subscription');
			return {subscription: extension.subscription};
		} catch (error: unknown) {
			if (!this.shouldFallbackToPremiumFieldGrant(error)) {
				Logger.error(
					{
						userId: user.id,
						giftCode: code,
						error,
					},
					'Stripe stacking failed and is not eligible for fallback',
				);
				throw error;
			}
			Logger.warn(
				{
					userId: user.id,
					giftCode: code,
					error,
				},
				'Stripe stacking failed; falling back to premium field grant',
			);
			await this.clearStripeSubscriptionIdentity(user);
			Logger.warn(
				{
					userId: user.id,
					giftCode: code,
					stripeSubscriptionId: user.stripeSubscriptionId,
				},
				'Falling back to premium-field gift grant after missing or inactive Stripe subscription',
			);
			return null;
		}
	}

	private async stopStoreRenewalsPastTrialLimit(userId: UserID): Promise<void> {
		const user = await this.userRepository.findUnique(userId);
		const giftedUntil = user ? getEffectivePremiumUntil(user) : null;
		if (
			!user ||
			user.stripeSubscriptionId ||
			!giftedUntil ||
			!isPastStripeTrialLimit(giftedUntil.getTime(), Date.now())
		) {
			return;
		}
		await this.storeEntitlementService?.stopGooglePlayRenewals(userId);
	}

	private hasCurrentSubscriptionState(user: User): boolean {
		if (user.premiumType !== UserPremiumTypes.SUBSCRIPTION) {
			return false;
		}
		return user.premiumUntil === null || user.premiumUntil.getTime() > Date.now();
	}

	private shouldFallbackToPremiumFieldGrant(error: unknown): boolean {
		if (error instanceof NoActiveSubscriptionError) {
			return true;
		}
		if (!(error instanceof StripeError)) {
			return false;
		}
		const detail = error.messageVariables?.detail;
		if (typeof detail !== 'string') {
			return false;
		}
		const normalisedDetail = detail.toLowerCase();
		return (
			normalisedDetail.includes('no such subscription') ||
			normalisedDetail.includes('no active subscription') ||
			normalisedDetail.includes('cannot update a canceled subscription') ||
			normalisedDetail.includes('cannot update a cancelled subscription') ||
			normalisedDetail.includes('canceled subscription') ||
			normalisedDetail.includes('cancelled subscription') ||
			normalisedDetail.includes('has no trial_end or current_period_end')
		);
	}

	private async clearStripeSubscriptionIdentity(user: User): Promise<void> {
		const patch: Partial<UserRow> = {};
		if (user.stripeSubscriptionId !== null) {
			patch.stripe_subscription_id = null;
		}
		if (user.premiumBillingCycle !== null) {
			patch.premium_billing_cycle = null;
		}
		if (user.premiumWillCancel) {
			patch.premium_will_cancel = false;
		}
		if (Object.keys(patch).length === 0) {
			Logger.debug({userId: user.id}, 'Stripe identity already clear; no patch required');
			return;
		}
		Logger.debug({userId: user.id, patch}, 'Clearing stale Stripe identity before premium field fallback');
		const updatedUser = await this.userRepository.patchUpsert(user.id, patch, user.toRow());
		await dispatchUserUpdate(this.gatewayService, updatedUser);
		await this.storeEntitlementService?.reapplyAfterStripeChange(user.id);
	}

	private async cancelStripeSubscriptionImmediately(user: User): Promise<void> {
		if (!this.stripe) {
			throw new StripeError('Stripe client not available for immediate cancellation');
		}
		if (!user.stripeSubscriptionId) {
			throw new StripeError('User missing subscription id for immediate cancellation');
		}
		const canceledSubscription = await this.stripe.subscriptions.cancel(user.stripeSubscriptionId, {
			invoice_now: false,
			prorate: false,
		});
		await mirrorSubscription(
			canceledSubscription,
			user.id,
			'Mirror upsert failed after Stripe write; reconciler will heal',
		);
		const updatedUser = await this.userRepository.patchUpsert(user.id, {
			stripe_subscription_id: null,
			premium_billing_cycle: null,
			premium_will_cancel: false,
		});
		await dispatchUserUpdate(this.gatewayService, updatedUser);
		Logger.debug({userId: user.id}, 'Canceled active subscription due to lifetime grant');
	}
}
