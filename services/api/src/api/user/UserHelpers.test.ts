// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	canOwnerRunBots,
	checkIsPremium,
	evaluatePremiumEntitlement,
	getBadgePremiumType,
	getEffectivePremiumUntil,
	getPremiumPaymentRecoveryGraceMs,
	isDeletionComplete,
	PREMIUM_GRACE_PERIOD_MS,
	personalFieldsToClear,
	isSignInRefused,
	isTemporarilyBanned,
} from '@app/api/user/UserHelpers';
import {getConfig} from '@app/api/Config';
import {EMPTY_USER_ROW} from '@app/api/database/types/UserTypes';
import {setCachedInstancePremiumMode} from '@app/api/limits/InstancePremiumModeCache';
import {PremiumFlags, UserFlags, UserPremiumTypes} from '@sidra/constants/src/UserConstants';
import {afterEach, describe, expect, it} from 'vitest';

describe('deleted user cleanup helpers', () => {
	it('recognizes completed deletions so maintenance jobs do not reschedule them', () => {
		expect(isDeletionComplete({flags: UserFlags.DELETED, pendingDeletionAt: null})).toBe(true);
		expect(isDeletionComplete({flags: UserFlags.DELETED, pendingDeletionAt: new Date()})).toBe(false);
		expect(isDeletionComplete({flags: 0n, pendingDeletionAt: null})).toBe(false);
	});

	it('clears populated personal, authentication, and billing fields', () => {
		const row = {
			...EMPTY_USER_ROW,
			email: 'deleted@example.test',
			email_bounced: true,
			password_last_changed_at: new Date(),
			avatar_color: 0x123456,
			premium_lifetime_sequence: 4,
			authenticator_types: new Set([1]),
			traits: new Set(['sso']),
		};

		expect(personalFieldsToClear(row)).toMatchObject({
			email: null,
			email_bounced: null,
			password_last_changed_at: null,
			avatar_color: null,
			premium_lifetime_sequence: null,
			authenticator_types: null,
			traits: null,
		});
	});
});

describe('checkIsPremium', () => {
	it('uses the later gift extension as the effective premium end', () => {
		const premiumUntil = new Date(Date.now() + 60_000);
		const premiumGiftExtensionEndsAt = new Date(Date.now() + 120_000);
		expect(getEffectivePremiumUntil({premiumUntil, premiumGiftExtensionEndsAt})?.toISOString()).toBe(
			premiumGiftExtensionEndsAt.toISOString(),
		);
	});
	it('treats a future gift extension as active after the subscription period ended', () => {
		const user = {
			isBot: false,
			premiumType: UserPremiumTypes.SUBSCRIPTION,
			premiumUntil: new Date(Date.now() - 60_000),
			premiumGiftExtensionEndsAt: new Date(Date.now() + 60_000),
			premiumGraceEndsAt: null,
			premiumWillCancel: false,
			flags: 0n,
			premiumFlags: 0,
		};
		expect(checkIsPremium(user)).toBe(true);
	});
	it('lets the perks-disabled flag override an active paid subscription', () => {
		const user = {
			isBot: false,
			premiumType: UserPremiumTypes.SUBSCRIPTION,
			premiumUntil: new Date(Date.now() + 60_000),
			premiumGiftExtensionEndsAt: null,
			premiumGraceEndsAt: null,
			premiumWillCancel: false,
			flags: 0n,
			premiumFlags: PremiumFlags.PERKS_DISABLED,
		};
		expect(checkIsPremium(user)).toBe(false);
	});
	it('lets the perks-disabled flag override backend premium override', () => {
		const user = {
			isBot: false,
			premiumType: UserPremiumTypes.NONE,
			premiumUntil: null,
			premiumGiftExtensionEndsAt: null,
			premiumGraceEndsAt: null,
			premiumWillCancel: false,
			flags: 0n,
			premiumFlags: PremiumFlags.ENABLED_OVERRIDE | PremiumFlags.PERKS_DISABLED,
		};
		expect(checkIsPremium(user)).toBe(false);
	});
});

describe('getBadgePremiumType', () => {
	it('shows a subscription badge for a backend premium override', () => {
		expect(getBadgePremiumType({premiumType: null, premiumFlags: PremiumFlags.ENABLED_OVERRIDE})).toBe(
			UserPremiumTypes.SUBSCRIPTION,
		);
		expect(getBadgePremiumType({premiumType: UserPremiumTypes.NONE, premiumFlags: PremiumFlags.ENABLED_OVERRIDE})).toBe(
			UserPremiumTypes.SUBSCRIPTION,
		);
	});
	it('keeps the stored premium type', () => {
		expect(
			getBadgePremiumType({premiumType: UserPremiumTypes.LIFETIME, premiumFlags: PremiumFlags.ENABLED_OVERRIDE}),
		).toBe(UserPremiumTypes.LIFETIME);
	});
	it('shows no badge without premium or while perks are disabled', () => {
		expect(getBadgePremiumType({premiumType: null, premiumFlags: 0})).toBeUndefined();
		expect(
			getBadgePremiumType({
				premiumType: null,
				premiumFlags: PremiumFlags.ENABLED_OVERRIDE | PremiumFlags.PERKS_DISABLED,
			}),
		).toBeUndefined();
	});
});

describe('account standing', () => {
	const hour = 3_600_000;
	function standing(flags: bigint, tempBannedUntil: Date | null = null, deletionStartedAt: Date | null = null) {
		return {flags, tempBannedUntil, deletionStartedAt};
	}
	it('treats an active temporary ban as a refused sign-in', () => {
		const banned = standing(UserFlags.DISABLED, new Date(Date.now() + hour));
		expect(isTemporarilyBanned(banned)).toBe(true);
		expect(isSignInRefused(banned)).toBe(true);
		expect(canOwnerRunBots(banned)).toBe(false);
	});
	it('lets an expired temporary ban through', () => {
		const expired = standing(UserFlags.DISABLED, new Date(Date.now() - hour));
		expect(isTemporarilyBanned(expired)).toBe(false);
		expect(isSignInRefused(expired)).toBe(false);
		expect(canOwnerRunBots(expired)).toBe(true);
	});
	it('keeps a self-disabled account able to sign in but stops its bots', () => {
		const disabled = standing(UserFlags.DISABLED);
		expect(isSignInRefused(disabled)).toBe(false);
		expect(canOwnerRunBots(disabled)).toBe(false);
	});
	it('refuses closed accounts', () => {
		expect(isSignInRefused(standing(UserFlags.DELETED))).toBe(true);
		expect(isSignInRefused(standing(0n, null, new Date()))).toBe(true);
		expect(canOwnerRunBots(standing(UserFlags.DELETED))).toBe(false);
	});
	it('accepts an account in good standing', () => {
		expect(isSignInRefused(standing(0n))).toBe(false);
		expect(canOwnerRunBots(standing(0n))).toBe(true);
	});
});

describe('premium grace lengths', () => {
	it('maps billing cycles to payment recovery grace', () => {
		const day = 24 * 60 * 60 * 1000;
		expect(getPremiumPaymentRecoveryGraceMs('monthly')).toBe(7 * day);
		expect(getPremiumPaymentRecoveryGraceMs('yearly')).toBe(14 * day);
		expect(getPremiumPaymentRecoveryGraceMs(null)).toBe(7 * day);
		expect(getPremiumPaymentRecoveryGraceMs(undefined)).toBe(7 * day);
	});
});

describe('evaluatePremiumEntitlement', () => {
	const day = 24 * 60 * 60 * 1000;
	const originalSelfHosted = getConfig().instance.selfHosted;

	type UserOptions = {
		isBot: boolean;
		premiumType: number | null;
		premiumUntil: Date | null;
		premiumGiftExtensionEndsAt: Date | null;
		premiumGraceEndsAt: Date | null;
		premiumFlags: number;
	};

	function premiumUser(overrides: Partial<UserOptions> = {}): UserOptions & {flags: bigint} {
		return {
			isBot: false,
			premiumType: UserPremiumTypes.NONE,
			premiumUntil: null,
			premiumGiftExtensionEndsAt: null,
			premiumGraceEndsAt: null,
			premiumFlags: 0,
			flags: 0n,
			...overrides,
		};
	}

	afterEach(() => {
		getConfig().instance.selfHosted = originalSelfHosted;
		setCachedInstancePremiumMode('mirror');
	});

	it('reports the instance-wide policy on a self-hosted instance', () => {
		getConfig().instance.selfHosted = true;
		setCachedInstancePremiumMode('everyone');
		expect(evaluatePremiumEntitlement(premiumUser())).toEqual({isPremium: true, reason: 'self-hosted-everyone'});
	});

	it('does not treat a self-hosted instance in mirror mode as premium', () => {
		getConfig().instance.selfHosted = true;
		setCachedInstancePremiumMode('mirror');
		expect(evaluatePremiumEntitlement(premiumUser())).toEqual({isPremium: false, reason: 'free'});
	});

	it('ignores the instance policy cache on a hosted instance', () => {
		getConfig().instance.selfHosted = false;
		setCachedInstancePremiumMode('everyone');
		expect(evaluatePremiumEntitlement(premiumUser())).toEqual({isPremium: false, reason: 'free'});
	});

	it('reports bot accounts', () => {
		expect(evaluatePremiumEntitlement(premiumUser({isBot: true}))).toEqual({isPremium: true, reason: 'bot'});
	});

	it('reports an explicit backend override', () => {
		expect(evaluatePremiumEntitlement(premiumUser({premiumFlags: PremiumFlags.ENABLED_OVERRIDE}))).toEqual({
			isPremium: true,
			reason: 'override',
		});
	});

	it('lets the perks-disabled flag win over every grant', () => {
		const user = premiumUser({
			premiumType: UserPremiumTypes.LIFETIME,
			premiumFlags: PremiumFlags.ENABLED_OVERRIDE | PremiumFlags.PERKS_DISABLED,
		});
		expect(evaluatePremiumEntitlement(user)).toEqual({isPremium: false, reason: 'perks-disabled'});
	});

	it('reports an active subscription', () => {
		expect(
			evaluatePremiumEntitlement(
				premiumUser({premiumType: UserPremiumTypes.SUBSCRIPTION, premiumUntil: new Date(Date.now() + day)}),
			),
		).toEqual({isPremium: true, reason: 'active-paid-premium'});
	});

	it('reports a lifetime entitlement with no end date', () => {
		expect(evaluatePremiumEntitlement(premiumUser({premiumType: UserPremiumTypes.LIFETIME}))).toEqual({
			isPremium: true,
			reason: 'active-paid-premium',
		});
	});

	it('keeps a gift extension active after the paid period ends', () => {
		expect(
			evaluatePremiumEntitlement(
				premiumUser({
					premiumType: UserPremiumTypes.SUBSCRIPTION,
					premiumUntil: new Date(Date.now() - day),
					premiumGiftExtensionEndsAt: new Date(Date.now() + day),
				}),
			),
		).toEqual({isPremium: true, reason: 'active-paid-premium'});
	});

	it('reports an explicit grace period', () => {
		expect(
			evaluatePremiumEntitlement(
				premiumUser({
					premiumType: UserPremiumTypes.SUBSCRIPTION,
					premiumUntil: new Date(Date.now() - day),
					premiumGraceEndsAt: new Date(Date.now() + day),
				}),
			),
		).toEqual({isPremium: true, reason: 'grace-period'});
	});

	it('applies the implicit grace period when no grace end is recorded', () => {
		expect(
			evaluatePremiumEntitlement(
				premiumUser({premiumType: UserPremiumTypes.SUBSCRIPTION, premiumUntil: new Date(Date.now() - day)}),
			),
		).toEqual({isPremium: true, reason: 'grace-period'});
	});

	it('treats an expired subscription exactly like a free account once grace has ended', () => {
		const expired = evaluatePremiumEntitlement(
			premiumUser({
				premiumType: UserPremiumTypes.SUBSCRIPTION,
				premiumUntil: new Date(Date.now() - PREMIUM_GRACE_PERIOD_MS - day),
				premiumGraceEndsAt: new Date(Date.now() - day),
			}),
		);
		const free = evaluatePremiumEntitlement(premiumUser());
		expect(expired).toEqual({isPremium: false, reason: 'free'});
		expect(expired).toEqual(free);
	});

	it('does not treat a subscription with no recorded end as perpetual premium', () => {
		const decision = evaluatePremiumEntitlement(
			premiumUser({premiumType: UserPremiumTypes.SUBSCRIPTION}),
		);
		expect(decision).toEqual({isPremium: false, reason: 'free'});
	});

	it('keeps a gift-only subscription entitled until its gift extension ends', () => {
		const user = premiumUser({
			premiumType: UserPremiumTypes.SUBSCRIPTION,
			premiumGiftExtensionEndsAt: new Date(Date.now() + day),
		});
		expect(evaluatePremiumEntitlement(user)).toEqual({isPremium: true, reason: 'active-paid-premium'});
	});

	it('keeps an open-ended lifetime entitlement premium', () => {
		expect(evaluatePremiumEntitlement(premiumUser({premiumType: UserPremiumTypes.LIFETIME}))).toEqual({
			isPremium: true,
			reason: 'active-paid-premium',
		});
	});
});
