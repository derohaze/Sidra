// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	clearTestEmails,
	createTestAccount,
	listTestEmails,
	loginUser,
	setUserACLs,
	type LoginSuccessResponse,
} from '@app/api/auth/tests/AuthTestUtils';
import {getConfig} from '@app/api/Config';
import {getAdminRepository, getInstanceConfigRepository} from '@app/api/middleware/ServiceSingletons';
import type {ApiTestHarness} from '@app/api/test/ApiTestHarness';
import {createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {generateUniquePassword, HTTP_STATUS} from '@app/api/test/TestConstants';
import {createBuilder} from '@app/api/test/TestRequestBuilder';
import {AccountIdentityModes} from '@sidra/constants/src/AccountIdentityConstants';
import {AdminACLs} from '@sidra/constants/src/AdminACLs';
import {APIErrorCodes} from '@sidra/constants/src/ApiErrorCodes';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';

interface PasswordResetLinkResponse {
	url: string;
	expires_at: string;
}

describe('Admin password reset links without email delivery', () => {
	let harness: ApiTestHarness;
	const config = getConfig();
	let originalSelfHosted: boolean;
	let originalEmailEnabled: boolean;
	let originalSetupConfigured: boolean;
	let originalAccountIdentity: typeof config.instance.accountIdentity;
	let originalTagStyle: typeof config.instance.tagStyle;

	beforeAll(async () => {
		harness = await createApiTestHarness();
	});

	beforeEach(async () => {
		await harness.reset();
		await clearTestEmails(harness);
		originalSelfHosted = config.instance.selfHosted;
		originalEmailEnabled = config.email.enabled;
		originalSetupConfigured = config.instance.setup.configured;
		originalAccountIdentity = config.instance.accountIdentity;
		originalTagStyle = config.instance.tagStyle;
	});

	afterEach(() => {
		config.instance.selfHosted = originalSelfHosted;
		config.email.enabled = originalEmailEnabled;
		config.instance.setup.configured = originalSetupConfigured;
		config.instance.accountIdentity = originalAccountIdentity;
		config.instance.tagStyle = originalTagStyle;
		getInstanceConfigRepository().clearCacheForTesting();
	});

	afterAll(async () => {
		await harness?.shutdown();
	});

	async function prepareEmailInstance() {
		config.instance.selfHosted = true;
		config.email.enabled = false;
		config.instance.setup.configured = false;
		config.instance.accountIdentity = null;
		config.instance.tagStyle = null;
		const repository = getInstanceConfigRepository();
		repository.clearCacheForTesting();
		await repository.setAccountIdentityMode(AccountIdentityModes.EMAIL, 'setup');
		await repository.setInstanceIntegrationsConfig({email: {enabled: false}});
		return repository;
	}

	async function createAdminAndTarget() {
		const admin = await createTestAccount(harness);
		await setUserACLs(harness, admin, [
			AdminACLs.AUTHENTICATE,
			AdminACLs.USER_CREATE_PASSWORD_RESET_LINK,
			AdminACLs.USER_UPDATE_EMAIL,
		]);
		const target = await createTestAccount(harness);
		return {admin, target};
	}

	it('creates an audited one-time reset link when an email instance cannot send mail', async () => {
		await prepareEmailInstance();
		const {admin, target} = await createAdminAndTarget();

		const result = await createBuilder<PasswordResetLinkResponse>(harness, admin.token)
			.post(`/admin/users/${target.userId}/password-reset-link`)
			.execute();

		expect(result.url).toContain('/reset#token=');
		const token = result.url.split('/reset#token=')[1]!;
		expect(Number.isNaN(Date.parse(result.expires_at))).toBe(false);
		expect(
			(await createBuilder<{valid: boolean}>(harness, '')
				.get(`/auth/reset/${token}`)
				.execute()).valid,
		).toBe(true);
		const newPassword = generateUniquePassword();
		const reset = await createBuilder<LoginSuccessResponse>(harness, '')
			.post('/auth/reset')
			.body({token, password: newPassword})
			.execute();
		expect(reset.user_id).toBe(target.userId);
		const login = await loginUser(harness, {email: target.email, password: newPassword});
		expect('token' in login && login.token.length > 0).toBe(true);
		expect(await listTestEmails(harness, {recipient: target.email})).toEqual([]);
		expect(await getAdminRepository().listAllAuditLogsPaginated(1000)).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					action: 'create_password_reset_link',
					targetId: BigInt(target.userId),
				}),
			]),
		);
	});

	it('refuses admin reset links when email delivery is enabled', async () => {
		const repository = await prepareEmailInstance();
		const {admin, target} = await createAdminAndTarget();
		await repository.setInstanceIntegrationsConfig({
			email: {
				enabled: true,
				provider: 'smtp',
				from_email: 'noreply@example.com',
				smtp: {host: 'smtp.example.com', port: 587, username: 'mailer', password: 'mailer-password'},
			},
		});
		expect(await repository.isEmailEnabled()).toBe(true);

		await createBuilder<{code: string}>(harness, admin.token)
			.post(`/admin/users/${target.userId}/password-reset-link`)
			.expect(400, APIErrorCodes.USERNAME_SIGN_IN_ONLY)
			.execute();
	});

	it('refuses to email a reset when email delivery is disabled', async () => {
		await prepareEmailInstance();
		const {admin, target} = await createAdminAndTarget();

		await createBuilder<{code: string}>(harness, admin.token)
			.post(`/admin/users/${target.userId}/password-reset`)
			.expect(HTTP_STATUS.BAD_REQUEST, APIErrorCodes.EMAIL_DELIVERY_OFF)
			.execute();
		expect(await listTestEmails(harness, {recipient: target.email})).toEqual([]);
	});

	it('invalidates a reset link after the account email changes', async () => {
		await prepareEmailInstance();
		const {admin, target} = await createAdminAndTarget();
		const result = await createBuilder<PasswordResetLinkResponse>(harness, admin.token)
			.post(`/admin/users/${target.userId}/password-reset-link`)
			.execute();
		const token = result.url.split('/reset#token=')[1]!;

		await createBuilder(harness, admin.token)
			.patch(`/admin/users/${target.userId}/email`)
			.body({email: `changed-${target.userId}@example.com`})
			.expect(HTTP_STATUS.OK)
			.execute();

		expect(
			(await createBuilder<{valid: boolean}>(harness, '')
				.get(`/auth/reset/${token}`)
				.execute()).valid,
		).toBe(false);
	});
});
