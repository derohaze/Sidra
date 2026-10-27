// SPDX-License-Identifier: AGPL-3.0-or-later

import {afterEach, beforeEach, describe, expect, test, vi} from 'vitest';

const mocks = vi.hoisted(() => ({
	currentUserId: 'profile-effect-test-user',
	token: 'test-session-token',
	preferences: {
		showOwnProfileEffect: false,
		setShowOwnProfileEffect: vi.fn(),
	},
}));

vi.mock('@app/features/auth/state/Authentication', () => ({default: {get currentUserId() { return mocks.currentUserId; }}}));
vi.mock('@app/features/platform/state/AuthSession', () => ({default: {get token() { return mocks.token; }}}));
vi.mock('@app/features/platform/utils/AppLogger', () => ({
	Logger: class {
		debug(): void {}
		info(): void {}
		warn(): void {}
		error(): void {}
	},
}));
vi.mock('@app/features/user/utils/SidraService', () => ({sidraServiceBaseUrl: () => 'http://localhost:8088/sidra'}));
vi.mock('@app/features/user/utils/ProfileEffectIds', () => ({
	isProfileEffectId: (value: unknown) => value === 'spark_surge',
	ProfileEffectPrefs: mocks.preferences,
}));

describe('ProfileEffectStore legacy preference migration', () => {
	beforeEach(() => {
		vi.resetModules();
		vi.useFakeTimers();
		mocks.preferences.showOwnProfileEffect = false;
		mocks.preferences.setShowOwnProfileEffect.mockClear();
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	test('clears the old device-only opt-out without saving a shared none choice', async () => {
		const fetch = vi.fn().mockResolvedValue(new Response('{}', {status: 200}));
		vi.stubGlobal('fetch', fetch);
		const ProfileEffectStore = (await import('@app/features/user/state/ProfileEffectStore')).default;

		ProfileEffectStore.refresh([mocks.currentUserId]);
		await vi.advanceTimersByTimeAsync(50);

		expect(mocks.preferences.setShowOwnProfileEffect).toHaveBeenCalledWith(true);
		expect(fetch).toHaveBeenCalledOnce();
		expect(fetch.mock.calls[0]?.[1]?.method).toBeUndefined();
	});
});
