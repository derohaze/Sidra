// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	createAuthHarness,
	createTestAccount,
	createUniqueEmail,
	createUniqueUsername,
	fetchSettings,
	loginUser,
	registerUser,
} from '@app/api/auth/tests/AuthTestUtils';
import {createBuilder} from '@app/api/test/TestRequestBuilder';
import type {ApiTestHarness} from '@app/api/test/ApiTestHarness';
import {IncomingCallFlags} from '@sidra/constants/src/UserConstants';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';

describe('User settings defaults', () => {
	let harness: ApiTestHarness;
	beforeAll(async () => {
		harness = await createAuthHarness();
	});
	beforeEach(async () => {
		await harness.reset();
	});
	afterAll(async () => {
		await harness?.shutdown();
	});
	it('defaults incoming calls to everyone (adult and minor)', async () => {
		const adult = await createTestAccount(harness, {dateOfBirth: '2000-01-01'});
		const adultSettings = await fetchSettings(harness, adult.token);
		expect(adultSettings.response.status).toBe(200);
		expect(
			(
				adultSettings.json as {
					incoming_call_flags: number;
				}
			).incoming_call_flags,
		).toBe(IncomingCallFlags.EVERYONE);
		const minorReg = await registerUser(harness, {
			email: createUniqueEmail(),
			username: createUniqueUsername(),
			global_name: 'Minor Settings',
			password: 'a-strong-password',
			date_of_birth: '2012-01-01',
			consent: true,
		});
		const minorSettings = await fetchSettings(harness, minorReg.token);
		expect(minorSettings.response.status).toBe(200);
		expect(
			(
				minorSettings.json as {
					incoming_call_flags: number;
				}
			).incoming_call_flags,
		).toBe(IncomingCallFlags.EVERYONE);
	});

	it('preserves member settings when signing in', async () => {
		const account = await createTestAccount(harness);
		await createBuilder(harness, account.token)
			.patch('/users/@me/settings')
			.body({gif_auto_play: false})
			.expect(200)
			.execute();

		const login = await loginUser(harness, {email: account.email, password: account.password});
		expect('token' in login).toBe(true);
		const settings = await fetchSettings(harness, account.token);
		expect(settings.response.status).toBe(200);
		expect((settings.json as {gif_auto_play: boolean}).gif_auto_play).toBe(false);
	});
});
