// SPDX-License-Identifier: AGPL-3.0-or-later

import {createTestAccount, listTestEmails, setUserACLs, type TestAccount} from '@app/api/auth/tests/AuthTestUtils';
import {getConfig} from '@app/api/Config';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {HTTP_STATUS} from '@app/api/test/TestConstants';
import {createBuilder} from '@app/api/test/TestRequestBuilder';
import {triggerDeletionWorker, waitForDeletionCompletion} from '@app/api/user/tests/UserTestUtils';
import {AdminACLs} from '@sidra/constants/src/AdminACLs';
import {APIErrorCodes} from '@sidra/constants/src/ApiErrorCodes';
import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it} from 'vitest';

describe('immediate account deletion from the admin panel', () => {
	let harness: ApiTestHarness;
	let admin: TestAccount;
	const config = getConfig();
	let originalSelfHosted: boolean;

	beforeAll(async () => {
		harness = await createApiTestHarness();
	});

	beforeEach(async () => {
		await harness.reset();
		originalSelfHosted = config.instance.selfHosted;
		admin = await setUserACLs(harness, await createTestAccount(harness), [
			AdminACLs.AUTHENTICATE,
			AdminACLs.USER_DELETE,
			AdminACLs.AUDIT_LOG_VIEW,
		]);
	});

	afterEach(() => {
		config.instance.selfHosted = originalSelfHosted;
	});

	afterAll(async () => {
		await harness?.shutdown();
	});

	function deleteNow(target: TestAccount) {
		return createBuilder<{user: {pending_deletion_at: string | null}}>(harness, admin.token)
			.put(`/admin/users/${target.userId}/deletion`)
			.body({days_until_deletion: 14, basis: {type: 'holder_request'}, immediate: true});
	}

	it('queues deletion immediately on a self-hosted instance without sending a deletion email', async () => {
		config.instance.selfHosted = true;
		const target = await createTestAccount(harness);
		const before = Date.now();
		const response = await deleteNow(target).expect(HTTP_STATUS.OK).execute();
		const pendingDeletionAt = Date.parse(response.user.pending_deletion_at!);
		expect(pendingDeletionAt).toBeLessThanOrEqual(Date.now());
		expect(pendingDeletionAt).toBeGreaterThanOrEqual(before - 1000);

		await triggerDeletionWorker(harness);
		await waitForDeletionCompletion(harness, target.userId, 20000);
		const emails = await listTestEmails(harness, {recipient: target.email});
		expect(emails.filter((email) => email.type === 'account_deletion_requested')).toEqual([]);
	});

	it('rejects immediate deletion on the hosted instance', async () => {
		config.instance.selfHosted = false;
		const target = await createTestAccount(harness);
		await deleteNow(target).expect(HTTP_STATUS.BAD_REQUEST, APIErrorCodes.INVALID_FORM_BODY).execute();
	});

	it('keeps the 14 day minimum when immediate deletion is omitted', async () => {
		config.instance.selfHosted = true;
		const target = await createTestAccount(harness);
		const response = await createBuilder<{user: {pending_deletion_at: string}}>(harness, admin.token)
			.put(`/admin/users/${target.userId}/deletion`)
			.body({days_until_deletion: 1, basis: {type: 'holder_request'}})
			.expect(HTTP_STATUS.OK)
			.execute();
		expect(Date.parse(response.user.pending_deletion_at) - Date.now()).toBeGreaterThan(13 * 24 * 3600 * 1000);
	});
});
