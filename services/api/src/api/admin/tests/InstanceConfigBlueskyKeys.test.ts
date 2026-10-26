// SPDX-License-Identifier: AGPL-3.0-or-later

import {createTestAccount, setUserACLs} from '@app/api/auth/tests/AuthTestUtils';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {HTTP_STATUS} from '@app/api/test/TestConstants';
import {createBuilder} from '@app/api/test/TestRequestBuilder';
import {AdminACLs} from '@sidra/constants/src/AdminACLs';
import {APIErrorCodes} from '@sidra/constants/src/ApiErrorCodes';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';

describe('Admin Bluesky integration signing keys', () => {
	let harness: ApiTestHarness;
	let adminToken: string;

	beforeAll(async () => {
		harness = await createApiTestHarness();
	});

	beforeEach(async () => {
		await harness.reset();
		const admin = await createTestAccount(harness);
		adminToken = (
			await setUserACLs(harness, admin, [AdminACLs.AUTHENTICATE, AdminACLs.INSTANCE_CONFIG_UPDATE])
		).token;
	});

	afterAll(async () => {
		await harness?.shutdown();
	});

	it('rejects invalid private key material before saving instance configuration', async () => {
		const response = await createBuilder<{errors: Array<{path: string}>}>(harness, adminToken)
			.patch('/admin/instance/config')
			.body({
				integrations: {
					bluesky: {
						keys: [{kid: 'admin-test-key', private_key: 'not a PEM key'}],
					},
				},
			})
			.expect(HTTP_STATUS.BAD_REQUEST, APIErrorCodes.INVALID_FORM_BODY)
			.execute();

		expect(response.errors[0]?.path).toBe('integrations.bluesky.keys.0.private_key');
	});
});
