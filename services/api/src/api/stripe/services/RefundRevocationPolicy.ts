// SPDX-License-Identifier: AGPL-3.0-or-later

export type RefundEntitlementSkipReason =
	| 'partial_refund'
	| 'no_subscription'
	| 'different_subscription'
	| 'unknown_period'
	| 'stale_period';

export type RefundEntitlementDecision =
	| {revoke: true; reason: 'full_refund_current_period'}
	| {revoke: false; reason: RefundEntitlementSkipReason};

export interface RefundEntitlementInput {
	isFullRefund: boolean;
	refundedSubscriptionId: string | null;
	currentSubscriptionId: string | null;
	refundedPeriodStartSeconds: number | null;
	refundedPeriodEndSeconds: number | null;
	nowMs: number;
}

export function isFullChargeRefund(charge: {
	refunded?: boolean | null;
	amount?: number | null;
	amount_refunded?: number | null;
}): boolean {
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
 * Refund policy: only a full refund of the invoice that covers the current
 * paid period revokes Premium, and only for the subscription the user still
 * holds. Partial refunds, older invoices and replaced subscriptions leave the
 * entitlement untouched, so a refund can never cancel a newer subscription.
 * When the period is unknown the answer is "do not revoke" (fail closed).
 */
export function evaluateRefundEntitlementAction(input: RefundEntitlementInput): RefundEntitlementDecision {
	if (!input.isFullRefund) {
		return {revoke: false, reason: 'partial_refund'};
	}
	if (!input.currentSubscriptionId || !input.refundedSubscriptionId) {
		return {revoke: false, reason: 'no_subscription'};
	}
	if (input.refundedSubscriptionId !== input.currentSubscriptionId) {
		return {revoke: false, reason: 'different_subscription'};
	}
	const periodStart = input.refundedPeriodStartSeconds;
	const periodEnd = input.refundedPeriodEndSeconds;
	if (periodStart == null || periodEnd == null) {
		return {revoke: false, reason: 'unknown_period'};
	}
	const nowSeconds = input.nowMs / 1000;
	if (nowSeconds < periodStart || nowSeconds >= periodEnd) {
		return {revoke: false, reason: 'stale_period'};
	}
	return {revoke: true, reason: 'full_refund_current_period'};
}
