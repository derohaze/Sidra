// SPDX-License-Identifier: AGPL-3.0-or-later

import {canPerform} from '@app/features/user/utils/AccountGates';
import {AccountTiers, AccountVerificationNeeds, TierGatedActions} from '@sidra/constants/src/AccountTierConstants';
import {describe, expect, test, vi} from 'vitest';

vi.mock('@app/features/app/state/RuntimeConfig', () => ({
	default: {accountIdentity: 'email', emailsEnabled: true},
}));

describe('account gates', () => {
	test('allows an account that is already verified', () => {
		expect(
			canPerform(
				{accountTier: AccountTiers.VERIFIED, verificationNeed: null, email: 'user@example.com'},
				TierGatedActions.CALL,
			),
		).toMatchObject({allowed: true});
	});

	test('requires email confirmation when an unverified account tries a gated action', () => {
		expect(
			canPerform(
				{
					accountTier: AccountTiers.UNVERIFIED,
					verificationNeed: AccountVerificationNeeds.CONFIRM_EMAIL,
					email: 'user@example.com',
				},
				TierGatedActions.FRIEND_REQUEST,
			),
		).toMatchObject({allowed: false, tier: AccountTiers.UNVERIFIED, need: AccountVerificationNeeds.CONFIRM_EMAIL});
	});

	test('blocks an unclaimed account from a restricted tier action', () => {
		expect(
			canPerform(
				{accountTier: AccountTiers.UNCLAIMED, verificationNeed: AccountVerificationNeeds.SET_PASSWORD, email: null},
				TierGatedActions.CALL,
			),
		).toMatchObject({allowed: false, tier: AccountTiers.UNCLAIMED, need: AccountVerificationNeeds.ADD_EMAIL});
	});
});
