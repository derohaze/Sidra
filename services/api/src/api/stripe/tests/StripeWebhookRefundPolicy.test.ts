// SPDX-License-Identifier: AGPL-3.0-or-later

import {createUserID} from '@app/api/BrandedTypes';
import {
	createTestUserWithPremium,
	mockStripeWebhookSecret,
	restoreStripeWebhookSecret,
	sendStripeWebhook,
	setupSyncStripeWebhookWorker,
} from '@app/api/stripe/tests/StripeWebhookTestUtils';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {createStripeApiHandlers, type StripeWebhookEventData} from '@app/api/test/msw/handlers/StripeApiHandlers';
import {server} from '@app/api/test/msw/server';
import {createBuilder} from '@app/api/test/TestRequestBuilder';
import {PaymentRepository} from '@app/api/user/repositories/PaymentRepository';
import {UserRepository} from '@app/api/user/repositories/UserRepository';
import {UserPremiumTypes} from '@sidra/constants/src/UserConstants';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, test} from 'vitest';

const CUSTOMER_ID = 'cus_refund_policy';
const CURRENT_SUBSCRIPTION_ID = 'sub_refund_policy_current';
const CURRENT_INVOICE_ID = 'in_refund_policy_current';
// The Stripe mock links each invoice to a default payment intent and charge.
const CURRENT_PAYMENT_INTENT_ID = `pi_${CURRENT_INVOICE_ID}`;
const CURRENT_CHARGE_ID = `ch_${CURRENT_PAYMENT_INTENT_ID}`;
const SECONDS_PER_DAY = 24 * 60 * 60;

function nowSeconds(): number {
	return Math.floor(Date.now() / 1000);
}

interface InvoicePeriod {
	subscriptionId: string;
	periodStart: number;
	periodEnd: number;
	headerPeriodStart?: number;
	headerPeriodEnd?: number;
}

function stripeInvoiceHandlers(invoices: Record<string, InvoicePeriod>) {
	return createStripeApiHandlers({
		invoices: Object.fromEntries(
			Object.entries(invoices).map(([invoiceId, period]) => [
				invoiceId,
				{
					customer: CUSTOMER_ID,
					subscriptionId: period.subscriptionId,
					period_start: period.headerPeriodStart ?? period.periodStart,
					period_end: period.headerPeriodEnd ?? period.periodEnd,
					lines: {
						data: [{period: {start: period.periodStart, end: period.periodEnd}}],
						has_more: false,
						url: `/v1/invoices/${invoiceId}/lines`,
					},
					amount_paid: 2500,
					amount_due: 2500,
					status: 'paid' as const,
				},
			]),
		),
	});
}

async function createSubscriber(options: {
	premiumUntil: Date;
	stripeSubscriptionId?: string;
	giftExtensionEndsAt?: Date;
}): Promise<{userId: ReturnType<typeof createUserID>; accountUserId: string}> {
	const account = await createTestUserWithPremium(harness, UserPremiumTypes.SUBSCRIPTION, {
		stripeCustomerId: CUSTOMER_ID,
		stripeSubscriptionId: options.stripeSubscriptionId ?? CURRENT_SUBSCRIPTION_ID,
		premiumUntil: options.premiumUntil,
	});
	if (options.giftExtensionEndsAt) {
		await createBuilder(harness, account.token)
			.post(`/test/users/${account.userId}/premium`)
			.body({premium_gift_extension_ends_at: options.giftExtensionEndsAt.toISOString()})
			.execute();
	}
	return {userId: createUserID(BigInt(account.userId)), accountUserId: account.userId};
}

async function createSubscriptionPayment(options: {
	userId: ReturnType<typeof createUserID>;
	checkoutSessionId: string;
	paymentIntentId: string;
	invoiceId: string | null;
	subscriptionId: string | null;
}): Promise<PaymentRepository> {
	const paymentRepository = new PaymentRepository();
	await paymentRepository.createPayment({
		checkout_session_id: options.checkoutSessionId,
		user_id: options.userId,
		price_id: 'price_test_monthly',
		product_type: 'monthly_subscription',
		status: 'completed',
		is_gift: false,
		created_at: new Date(),
	});
	await paymentRepository.updatePayment({
		checkout_session_id: options.checkoutSessionId,
		payment_intent_id: options.paymentIntentId,
		subscription_id: options.subscriptionId,
		invoice_id: options.invoiceId,
	});
	return paymentRepository;
}

function chargeRefundedEvent(options: {
	eventId: string;
	chargeId: string;
	paymentIntentId: string;
	amount?: number;
	amountRefunded?: number;
}): StripeWebhookEventData {
	const amount = options.amount ?? 2500;
	const amountRefunded = options.amountRefunded ?? amount;
	return {
		id: options.eventId,
		type: 'charge.refunded',
		data: {
			object: {
				id: options.chargeId,
				object: 'charge',
				payment_intent: options.paymentIntentId,
				customer: CUSTOMER_ID,
				amount,
				amount_refunded: amountRefunded,
				refunded: amountRefunded >= amount,
				currency: 'usd',
				refunds: {
					object: 'list',
					has_more: false,
					url: `/v1/charges/${options.chargeId}/refunds`,
					data: [
						{
							id: `re_${options.chargeId}`,
							object: 'refund',
							charge: options.chargeId,
							payment_intent: options.paymentIntentId,
							amount: amountRefunded,
							currency: 'usd',
							status: 'succeeded',
							created: nowSeconds(),
						},
					],
				},
			},
		},
	};
}

let harness: ApiTestHarness;

describe('Stripe refund entitlement policy', () => {
	beforeAll(async () => {
		harness = await createApiTestHarness();
		mockStripeWebhookSecret('whsec_test_refund_policy');
		setupSyncStripeWebhookWorker();
	});
	afterAll(async () => {
		await harness.shutdown();
		restoreStripeWebhookSecret();
	});
	beforeEach(async () => {
		await harness.resetData();
	});
	afterEach(() => {
		server.resetHandlers();
	});

	test('revokes premium after a full refund of the current paid period', async () => {
		const periodEnd = new Date(Date.now() + 25 * SECONDS_PER_DAY * 1000);
		const stripe = stripeInvoiceHandlers({
			[CURRENT_INVOICE_ID]: {
				subscriptionId: CURRENT_SUBSCRIPTION_ID,
				periodStart: nowSeconds() - 5 * SECONDS_PER_DAY,
				periodEnd: Math.floor(periodEnd.getTime() / 1000),
			},
		});
		server.use(...stripe.handlers);
		const {userId} = await createSubscriber({premiumUntil: periodEnd});
		const paymentRepository = await createSubscriptionPayment({
			userId,
			checkoutSessionId: 'cs_refund_policy_current',
			paymentIntentId: CURRENT_PAYMENT_INTENT_ID,
			invoiceId: CURRENT_INVOICE_ID,
			subscriptionId: CURRENT_SUBSCRIPTION_ID,
		});

		await sendStripeWebhook(
			harness,
			chargeRefundedEvent({
				eventId: 'evt_refund_policy_full',
				chargeId: CURRENT_CHARGE_ID,
				paymentIntentId: CURRENT_PAYMENT_INTENT_ID,
			}),
		);

		expect(stripe.spies.cancelledSubscriptions).toEqual([CURRENT_SUBSCRIPTION_ID]);
		const user = await new UserRepository().findUnique(userId);
		expect(user!.premiumType).toBe(UserPremiumTypes.NONE);
		expect(user!.stripeSubscriptionId).toBeNull();
		expect(user!.premiumUntil!.getTime()).toBeLessThanOrEqual(Date.now());
		const payment = await paymentRepository.getPaymentByPaymentIntent(CURRENT_PAYMENT_INTENT_ID);
		expect(payment!.status).toBe('refunded');
	});

	test('uses the paid subscription line period when invoice header dates differ', async () => {
		const periodStart = nowSeconds() - 5 * SECONDS_PER_DAY;
		const periodEnd = new Date(Date.now() + 25 * SECONDS_PER_DAY * 1000);
		const stripe = stripeInvoiceHandlers({
			[CURRENT_INVOICE_ID]: {
				subscriptionId: CURRENT_SUBSCRIPTION_ID,
				periodStart,
				periodEnd: Math.floor(periodEnd.getTime() / 1000),
				headerPeriodStart: nowSeconds() - 45 * SECONDS_PER_DAY,
				headerPeriodEnd: nowSeconds() - 15 * SECONDS_PER_DAY,
			},
		});
		server.use(...stripe.handlers);
		const {userId} = await createSubscriber({premiumUntil: periodEnd});
		await createSubscriptionPayment({
			userId,
			checkoutSessionId: 'cs_refund_policy_line_period',
			paymentIntentId: CURRENT_PAYMENT_INTENT_ID,
			invoiceId: CURRENT_INVOICE_ID,
			subscriptionId: CURRENT_SUBSCRIPTION_ID,
		});

		await sendStripeWebhook(
			harness,
			chargeRefundedEvent({
				eventId: 'evt_refund_policy_line_period',
				chargeId: CURRENT_CHARGE_ID,
				paymentIntentId: CURRENT_PAYMENT_INTENT_ID,
			}),
		);

		expect(stripe.spies.cancelledSubscriptions).toEqual([CURRENT_SUBSCRIPTION_ID]);
		const user = await new UserRepository().findUnique(userId);
		expect(user!.premiumType).toBe(UserPremiumTypes.NONE);
	});

	test('keeps premium after a partial refund and does not cancel the subscription', async () => {
		const periodEnd = new Date(Date.now() + 25 * SECONDS_PER_DAY * 1000);
		const stripe = stripeInvoiceHandlers({
			[CURRENT_INVOICE_ID]: {
				subscriptionId: CURRENT_SUBSCRIPTION_ID,
				periodStart: nowSeconds() - 5 * SECONDS_PER_DAY,
				periodEnd: Math.floor(periodEnd.getTime() / 1000),
			},
		});
		server.use(...stripe.handlers);
		const {userId} = await createSubscriber({premiumUntil: periodEnd});
		const paymentRepository = await createSubscriptionPayment({
			userId,
			checkoutSessionId: 'cs_refund_policy_partial',
			paymentIntentId: CURRENT_PAYMENT_INTENT_ID,
			invoiceId: CURRENT_INVOICE_ID,
			subscriptionId: CURRENT_SUBSCRIPTION_ID,
		});

		await sendStripeWebhook(
			harness,
			chargeRefundedEvent({
				eventId: 'evt_refund_policy_partial',
				chargeId: CURRENT_CHARGE_ID,
				paymentIntentId: CURRENT_PAYMENT_INTENT_ID,
				amountRefunded: 1000,
			}),
		);

		expect(stripe.spies.cancelledSubscriptions).toEqual([]);
		const user = await new UserRepository().findUnique(userId);
		expect(user!.premiumType).toBe(UserPremiumTypes.SUBSCRIPTION);
		expect(user!.stripeSubscriptionId).toBe(CURRENT_SUBSCRIPTION_ID);
		expect(user!.premiumUntil!.getTime()).toBe(periodEnd.getTime());
		const payment = await paymentRepository.getPaymentByPaymentIntent(CURRENT_PAYMENT_INTENT_ID);
		expect(payment!.status).toBe('completed');
	});

	test('revokes premium only once when the same refund is delivered many times', async () => {
		const periodEnd = new Date(Date.now() + 25 * SECONDS_PER_DAY * 1000);
		const stripe = stripeInvoiceHandlers({
			[CURRENT_INVOICE_ID]: {
				subscriptionId: CURRENT_SUBSCRIPTION_ID,
				periodStart: nowSeconds() - 5 * SECONDS_PER_DAY,
				periodEnd: Math.floor(periodEnd.getTime() / 1000),
			},
		});
		server.use(...stripe.handlers);
		const {userId} = await createSubscriber({premiumUntil: periodEnd});
		await createSubscriptionPayment({
			userId,
			checkoutSessionId: 'cs_refund_policy_duplicate',
			paymentIntentId: CURRENT_PAYMENT_INTENT_ID,
			invoiceId: CURRENT_INVOICE_ID,
			subscriptionId: CURRENT_SUBSCRIPTION_ID,
		});
		const event = chargeRefundedEvent({
			eventId: 'evt_refund_policy_duplicate',
			chargeId: CURRENT_CHARGE_ID,
			paymentIntentId: CURRENT_PAYMENT_INTENT_ID,
		});

		await sendStripeWebhook(harness, event);
		await sendStripeWebhook(harness, event);
		await sendStripeWebhook(harness, {...event, id: 'evt_refund_policy_duplicate_retry'});

		expect(stripe.spies.cancelledSubscriptions).toEqual([CURRENT_SUBSCRIPTION_ID]);
		const user = await new UserRepository().findUnique(userId);
		expect(user!.premiumType).toBe(UserPremiumTypes.NONE);
	});

	test('never revokes a newer subscription when the refunded invoice belongs to an older period', async () => {
		const currentPeriodEnd = new Date(Date.now() + 20 * SECONDS_PER_DAY * 1000);
		const previousPeriodEnd = nowSeconds() - 10 * SECONDS_PER_DAY;
		const stripe = stripeInvoiceHandlers({
			[CURRENT_INVOICE_ID]: {
				subscriptionId: CURRENT_SUBSCRIPTION_ID,
				periodStart: nowSeconds() - 10 * SECONDS_PER_DAY,
				periodEnd: Math.floor(currentPeriodEnd.getTime() / 1000),
			},
			in_refund_policy_previous: {
				subscriptionId: CURRENT_SUBSCRIPTION_ID,
				periodStart: previousPeriodEnd - 30 * SECONDS_PER_DAY,
				periodEnd: previousPeriodEnd,
			},
		});
		server.use(...stripe.handlers);
		const {userId} = await createSubscriber({premiumUntil: currentPeriodEnd});
		const previousPaymentIntentId = 'pi_in_refund_policy_previous';
		await createSubscriptionPayment({
			userId,
			checkoutSessionId: 'cs_refund_policy_previous',
			paymentIntentId: previousPaymentIntentId,
			// The renewal flow keeps one payment row per checkout session and moves
			// invoice_id forward, so the row now points at the current invoice.
			invoiceId: CURRENT_INVOICE_ID,
			subscriptionId: CURRENT_SUBSCRIPTION_ID,
		});

		await sendStripeWebhook(
			harness,
			chargeRefundedEvent({
				eventId: 'evt_refund_policy_after_renewal',
				chargeId: `ch_${previousPaymentIntentId}`,
				paymentIntentId: previousPaymentIntentId,
			}),
		);

		expect(stripe.spies.cancelledSubscriptions).toEqual([]);
		const user = await new UserRepository().findUnique(userId);
		expect(user!.premiumType).toBe(UserPremiumTypes.SUBSCRIPTION);
		expect(user!.stripeSubscriptionId).toBe(CURRENT_SUBSCRIPTION_ID);
		expect(user!.premiumUntil!.getTime()).toBe(currentPeriodEnd.getTime());
	});

	test('keeps a separately earned gift extension when the paid period is refunded', async () => {
		const periodEnd = new Date(Date.now() + 25 * SECONDS_PER_DAY * 1000);
		const giftEnd = new Date(periodEnd.getTime() + 30 * SECONDS_PER_DAY * 1000);
		const stripe = stripeInvoiceHandlers({
			[CURRENT_INVOICE_ID]: {
				subscriptionId: CURRENT_SUBSCRIPTION_ID,
				periodStart: nowSeconds() - 5 * SECONDS_PER_DAY,
				periodEnd: Math.floor(periodEnd.getTime() / 1000),
			},
		});
		server.use(...stripe.handlers);
		const {userId} = await createSubscriber({premiumUntil: periodEnd, giftExtensionEndsAt: giftEnd});
		await createSubscriptionPayment({
			userId,
			checkoutSessionId: 'cs_refund_policy_gift',
			paymentIntentId: CURRENT_PAYMENT_INTENT_ID,
			invoiceId: CURRENT_INVOICE_ID,
			subscriptionId: CURRENT_SUBSCRIPTION_ID,
		});

		await sendStripeWebhook(
			harness,
			chargeRefundedEvent({
				eventId: 'evt_refund_policy_gift',
				chargeId: CURRENT_CHARGE_ID,
				paymentIntentId: CURRENT_PAYMENT_INTENT_ID,
			}),
		);

		expect(stripe.spies.cancelledSubscriptions).toEqual([CURRENT_SUBSCRIPTION_ID]);
		const user = await new UserRepository().findUnique(userId);
		expect(user!.stripeSubscriptionId).toBeNull();
		expect(user!.premiumType).toBe(UserPremiumTypes.SUBSCRIPTION);
		expect(user!.premiumUntil!.getTime()).toBeLessThanOrEqual(Date.now());
		expect(user!.premiumGiftExtensionEndsAt!.getTime()).toBeGreaterThan(Date.now());
	});

	test('fails closed when a full refund cannot be attributed to an invoice', async () => {
		const periodEnd = new Date(Date.now() + 25 * SECONDS_PER_DAY * 1000);
		const stripe = stripeInvoiceHandlers({});
		server.use(...stripe.handlers);
		const {userId} = await createSubscriber({premiumUntil: periodEnd});
		await createSubscriptionPayment({
			userId,
			checkoutSessionId: 'cs_refund_policy_no_invoice',
			paymentIntentId: CURRENT_PAYMENT_INTENT_ID,
			invoiceId: null,
			subscriptionId: CURRENT_SUBSCRIPTION_ID,
		});

		await sendStripeWebhook(
			harness,
			chargeRefundedEvent({
				eventId: 'evt_refund_policy_no_invoice',
				chargeId: CURRENT_CHARGE_ID,
				paymentIntentId: CURRENT_PAYMENT_INTENT_ID,
			}),
		);

		expect(stripe.spies.cancelledSubscriptions).toEqual([]);
		const user = await new UserRepository().findUnique(userId);
		expect(user!.premiumType).toBe(UserPremiumTypes.SUBSCRIPTION);
		expect(user!.stripeSubscriptionId).toBe(CURRENT_SUBSCRIPTION_ID);
	});
});
