// SPDX-License-Identifier: AGPL-3.0-or-later

import {installRuntimeBootstrap} from '@app/features/platform/state/__fixtures__/RuntimeBootstrapFixture';
import {getOwnProfileFrameChoice, getProfileFrame} from '@app/features/user/utils/ProfileFrames';
import {beforeEach, describe, expect, test, vi} from 'vitest';

const mocks = vi.hoisted(() => ({
	getChoice: vi.fn(),
	getItem: vi.fn(),
	isUnavailable: vi.fn(),
	getAssignedIds: vi.fn(),
	getBadges: vi.fn(),
}));

vi.mock('@app/features/user/state/ProfileFrameStore', () => ({default: {getChoice: mocks.getChoice}}));
vi.mock('@app/features/user/state/CosmeticCatalogStore', () => ({default: {getItem: mocks.getItem, isUnavailable: mocks.isUnavailable, getAssignedIds: mocks.getAssignedIds}}));
vi.mock('@app/features/user/state/SidraBadgeStore', () => ({default: {getBadges: mocks.getBadges}}));

describe('catalog profile frame access', () => {
	beforeEach(() => {
		installRuntimeBootstrap();
		vi.clearAllMocks();
		mocks.getChoice.mockReturnValue('premium_test_frame');
		mocks.getItem.mockReturnValue({id: 'premium_test_frame', enabled: true, premium_required: true});
		mocks.isUnavailable.mockReturnValue(false);
		mocks.getAssignedIds.mockReturnValue(new Set());
		mocks.getBadges.mockReturnValue([]);
	});

	test('hides premium frames when premium perks are disabled', () => {
		expect(getProfileFrame({id: 'user-1', isPremium: () => true, premiumPerksDisabled: true})).toBeNull();
	});

	test('keeps premium frames visible when premium perks are enabled', () => {
		expect(getProfileFrame({id: 'user-1', isPremium: () => true, premiumPerksDisabled: false})).toBe('premium_test_frame');
	});

	test('uses the catalog premium rule when a frame is made free', () => {
		mocks.getItem.mockReturnValue({id: 'premium_test_frame', enabled: true, premium_required: false});
		expect(getProfileFrame({id: 'user-1', isPremium: () => false, premiumPerksDisabled: false})).toBe('premium_test_frame');
	});

	test('hides a frame disabled in the catalog', () => {
		mocks.isUnavailable.mockReturnValue(true);
		expect(getProfileFrame({id: 'user-1', isPremium: () => true, premiumPerksDisabled: false})).toBeNull();
	});

	test('requires an assignment when the catalog marks a frame as assigned', () => {
		mocks.getItem.mockReturnValue({id: 'premium_test_frame', enabled: true, premium_required: false, assignment_required: true});
		const user = {id: 'user-1', isPremium: () => false, premiumPerksDisabled: false};

		expect(getOwnProfileFrameChoice(user)).toBe('none');
		mocks.getAssignedIds.mockReturnValue(new Set(['premium_test_frame']));
		expect(getOwnProfileFrameChoice(user)).toBe('premium_test_frame');
	});
});
