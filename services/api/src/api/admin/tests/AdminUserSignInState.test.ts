// SPDX-License-Identifier: AGPL-3.0-or-later

import {createTestAccount, fetchMe, setUserACLs, unclaimAccount} from '@app/api/auth/tests/AuthTestUtils';
import {getConfig} from '@app/api/Config';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {createBuilder} from '@app/api/test/TestRequestBuilder';
import {AdminACLs} from '@sidra/constants/src/AdminACLs';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';

describe('Admin account sign-in state', () => {
	let harness: ApiTestHarness;
	let adminToken: string;

	beforeAll(async () => {
		harness = await createApiTestHarness();
	});

	beforeEach(async () => {
		await harness.reset();
		const admin = await createTestAccount(harness);
		adminToken = (
			await setUserACLs(harness, admin, [
				AdminACLs.AUTHENTICATE,
				AdminACLs.USER_LOOKUP,
				AdminACLs.USER_UPDATE_TRAITS,
			])
		).token;
	});

	afterAll(async () => {
		await harness?.shutdown();
	});

	it('reports password and claimed state for claimed and unclaimed accounts', async () => {
		const target = await createTestAccount(harness);
		const getUser = () =>
			createBuilder<{users: Array<{has_password: boolean; claimed: boolean; account_tier: string | null}>}>(harness, adminToken)
				.get(`/admin/users/${target.userId}`)
				.execute();

		expect(await getUser()).toMatchObject({users: [{has_password: true, claimed: true, account_tier: null}]});
		await unclaimAccount(harness, target.userId);
		expect(await getUser()).toMatchObject({users: [{has_password: false, claimed: false, account_tier: null}]});
	});

	it('reports verified and unverified account tiers when email verification is visible', async () => {
		const admin = await setUserACLs(harness, await createTestAccount(harness), [
			AdminACLs.AUTHENTICATE,
			AdminACLs.USER_LOOKUP,
			AdminACLs.USER_VIEW_EMAIL,
		]);
		const verified = await createTestAccount(harness);
		const unverified = await createTestAccount(harness, {skipEmailVerification: true});
		const getTier = (userId: string) =>
			createBuilder<{users: Array<{account_tier: string; date_of_birth_required: boolean}>}>(harness, admin.token)
				.get(`/admin/users/${userId}`)
				.execute();

		expect(await getTier(verified.userId)).toMatchObject({
			users: [{account_tier: 'verified', date_of_birth_required: false}],
		});
		expect((await getTier(unverified.userId)).users[0]?.account_tier).toBe('unverified');
	});

	it('allows an operator to assign the premium limit tier only on self-hosted instances', async () => {
		const config = getConfig();
		const wasSelfHosted = config.instance.selfHosted;
		const target = await createTestAccount(harness);
		try {
			config.instance.selfHosted = true;
			const selfHostedUpdate = await createBuilder<{user: {traits: Array<string>} }>(harness, adminToken)
				.put(`/admin/users/${target.userId}/traits`)
				.body({traits: ['premium']})
				.execute();
			expect(selfHostedUpdate.user.traits).toContain('premium');
			expect(((await fetchMe(harness, target.token)).json as {traits: Array<string>}).traits).toContain('premium');

			config.instance.selfHosted = false;
			const hostedUpdate = await createBuilder<{user: {traits: Array<string>} }>(harness, adminToken)
				.put(`/admin/users/${target.userId}/traits`)
				.body({traits: ['premium']})
				.execute();
			expect(hostedUpdate.user.traits).not.toContain('premium');
			expect(((await fetchMe(harness, target.token)).json as {traits: Array<string>}).traits).not.toContain('premium');
		} finally {
			config.instance.selfHosted = wasSelfHosted;
		}
	});
});
