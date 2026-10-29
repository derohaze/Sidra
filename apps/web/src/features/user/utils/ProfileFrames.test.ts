// SPDX-License-Identifier: AGPL-3.0-or-later

import {installRuntimeBootstrap} from '@app/features/platform/state/__fixtures__/RuntimeBootstrapFixture';
import {getProfileFrame} from '@app/features/user/utils/ProfileFrames';
import {beforeEach, describe, expect, test, vi} from 'vitest';

const mocks = vi.hoisted(() => ({
	getChoice: vi.fn(),
	getItem: vi.fn(),
	getBadges: vi.fn(),
}));

vi.mock('@app/features/user/state/ProfileFrameStore', () => ({default: {getChoice: mocks.getChoice}}));
vi.mock('@app/features/user/state/CosmeticCatalogStore', () => ({default: {getItem: mocks.getItem}}));
vi.mock('@app/features/user/state/SidraBadgeStore', () => ({default: {getBadges: mocks.getBadges}}));

describe('profile frame premium access', () => {
	beforeEach(() => {
		installRuntimeBootstrap();
		vi.clearAllMocks();
		mocks.getChoice.mockReturnValue('seraph');
		mocks.getItem.mockReturnValue(undefined);
		mocks.getBadges.mockReturnValue([]);
	});

	test('hides premium frames when premium perks are disabled', () => {
		expect(getProfileFrame({id: 'user-1', isPremium: () => true, premiumPerksDisabled: true})).toBeNull();
	});

	test('keeps premium frames visible when premium perks are enabled', () => {
		expect(getProfileFrame({id: 'user-1', isPremium: () => true, premiumPerksDisabled: false})).toBe('seraph');
	});
});
