// SPDX-License-Identifier: AGPL-3.0-or-later

import {createHash} from 'node:crypto';
import {Config} from '@app/api/Config';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {afterEach, beforeEach, describe, expect, test} from 'vitest';

describe('public cosmetic asset route', () => {
	let harness: ApiTestHarness;
	beforeEach(async () => {
		harness = await createApiTestHarness();
	});
	afterEach(async () => {
		await harness.shutdown();
	});

	test('serves a managed cosmetic asset without user authentication', async () => {
		const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1]);
		const hash = createHash('sha256').update(bytes).digest('hex');
		const key = `cosmetics/badge/staff/icon/${hash}.png`;
		await harness.storageService.uploadObject({bucket: Config.s3.buckets.cdn, key, body: bytes, contentType: 'image/png'});
		expect(await harness.storageService.getObjectMetadata(Config.s3.buckets.cdn, key)).not.toBeNull();

		const response = await harness.app.request(`/cosmetics/badge/staff/icon/${hash}.png`);
		expect(response.status, await response.clone().text()).toBe(200);
		expect(response.headers.get('content-type')).toBe('image/png');
		expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
		expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
	});
});
