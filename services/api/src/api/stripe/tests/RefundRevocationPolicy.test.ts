// SPDX-License-Identifier: AGPL-3.0-or-later

import {evaluateRefundEntitlementAction, isFullChargeRefund} from '@app/api/stripe/services/RefundRevocationPolicy';
import {describe, expect, test} from 'vitest';

const NOW_MS = Date.UTC(2026, 9, 21, 12, 0, 0);
const NOW_SECONDS = NOW_MS / 1000;
const PERIOD_START = NOW_SECONDS - 5 * 24 * 60 * 60;
const PERIOD_END = NOW_SECONDS + 25 * 24 * 60 * 60;

function evaluate(overrides: Partial<Parameters<typeof evaluateRefundEntitlementAction>[0]> = {}) {
	return evaluateRefundEntitlementAction({
		isFullRefund: true,
		refundedSubscriptionId: 'sub_current',
		currentSubscriptionId: 'sub_current',
		refundedPeriodStartSeconds: PERIOD_START,
		refundedPeriodEndSeconds: PERIOD_END,
		nowMs: NOW_MS,
		...overrides,
	});
}

describe('evaluateRefundEntitlementAction', () => {
	test('revokes premium for a full refund of the current paid period', () => {
		expect(evaluate()).toEqual({revoke: true, reason: 'full_refund_current_period'});
	});

	test('never revokes premium for a partial refund', () => {
		expect(evaluate({isFullRefund: false})).toEqual({revoke: false, reason: 'partial_refund'});
	});

	test('does not revoke when the user has no current subscription', () => {
		expect(evaluate({currentSubscriptionId: null})).toEqual({revoke: false, reason: 'no_subscription'});
		expect(evaluate({refundedSubscriptionId: null})).toEqual({revoke: false, reason: 'no_subscription'});
	});

	test('does not revoke a newer subscription when the refunded one is no longer current', () => {
		expect(evaluate({currentSubscriptionId: 'sub_renewed'})).toEqual({
			revoke: false,
			reason: 'different_subscription',
		});
	});

	test('fails closed when the refunded period is unknown', () => {
		expect(evaluate({refundedPeriodStartSeconds: null})).toEqual({revoke: false, reason: 'unknown_period'});
		expect(evaluate({refundedPeriodEndSeconds: null})).toEqual({revoke: false, reason: 'unknown_period'});
	});

	test('does not revoke for a refund of an older billing period', () => {
		const previousPeriodEnd = NOW_SECONDS - 60;
		expect(
			evaluate({
				refundedPeriodStartSeconds: previousPeriodEnd - 30 * 24 * 60 * 60,
				refundedPeriodEndSeconds: previousPeriodEnd,
			}),
		).toEqual({revoke: false, reason: 'stale_period'});
	});

	test('does not revoke before the refunded period has started', () => {
		expect(
			evaluate({
				refundedPeriodStartSeconds: NOW_SECONDS + 60,
				refundedPeriodEndSeconds: NOW_SECONDS + 30 * 24 * 60 * 60,
			}),
		).toEqual({revoke: false, reason: 'stale_period'});
	});

	test('treats the period start as current and the period end as expired', () => {
		expect(
			evaluate({
				refundedPeriodStartSeconds: NOW_SECONDS,
				refundedPeriodEndSeconds: NOW_SECONDS + 60,
			}),
		).toEqual({revoke: true, reason: 'full_refund_current_period'});
		expect(
			evaluate({
				refundedPeriodStartSeconds: NOW_SECONDS - 60,
				refundedPeriodEndSeconds: NOW_SECONDS,
			}),
		).toEqual({revoke: false, reason: 'stale_period'});
	});
});

describe('isFullChargeRefund', () => {
	test('recognizes full refunds and preserves partial refunds', () => {
		expect(isFullChargeRefund({amount: 1000, amount_refunded: 1000, refunded: false})).toBe(true);
		expect(isFullChargeRefund({amount: 1000, amount_refunded: 300, refunded: false})).toBe(false);
	});

	test('keeps the existing fallback when refund amounts are missing', () => {
		expect(isFullChargeRefund({amount: 1000, amount_refunded: 0, refunded: true})).toBe(true);
		expect(isFullChargeRefund({amount_refunded: 300})).toBe(true);
	});
});
