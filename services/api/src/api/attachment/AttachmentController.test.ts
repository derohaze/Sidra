// SPDX-License-Identifier: AGPL-3.0-or-later

import {createTestAccount} from '@app/api/auth/tests/AuthTestUtils';
import {Config} from '@app/api/Config';
import {createChannel, createGuild} from '@app/api/guild/tests/GuildTestUtils';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {HTTP_STATUS} from '@app/api/test/TestConstants';
import {createBuilder, createBuilderWithoutAuth} from '@app/api/test/TestRequestBuilder';
import {ChannelTypes} from '@sidra/constants/src/ChannelConstants';
import {beforeEach, describe, expect, test} from 'vitest';

const ATTACHMENT_ID = '1234567890123456789';

function attachmentUrl(channelId: string, filename = 'image.png'): string {
	return `${Config.endpoints.media}/attachments/${channelId}/${ATTACHMENT_ID}/${filename}`;
}

describe('POST /attachments/refresh-urls authorization', () => {
	let harness: ApiTestHarness;
	beforeEach(async () => {
		harness = await createApiTestHarness();
	});

	test('rejects a caller who cannot view the attachment channel', async () => {
		const owner = await createTestAccount(harness);
		const guild = await createGuild(harness, owner.token, 'Private Guild');
		const channel = await createChannel(harness, owner.token, guild.id, 'private', ChannelTypes.GUILD_TEXT);
		const outsider = await createTestAccount(harness);
		const response = await harness.requestJson({
			path: '/attachments/refresh-urls',
			method: 'POST',
			body: {attachment_urls: [attachmentUrl(channel.id)]},
			headers: {Authorization: outsider.token},
		});
		const text = await response.text();
		expect([HTTP_STATUS.FORBIDDEN, HTTP_STATUS.NOT_FOUND]).toContain(response.status);
		expect(text).not.toContain('refreshed_urls');
	});

	test('refreshes an attachment URL for a member who can view the channel', async () => {
		const owner = await createTestAccount(harness);
		const guild = await createGuild(harness, owner.token, 'Private Guild');
		const channel = await createChannel(harness, owner.token, guild.id, 'private', ChannelTypes.GUILD_TEXT);
		const url = attachmentUrl(channel.id);
		const response = await createBuilder<{
			refreshed_urls: Array<{original: string; refreshed: string}>;
		}>(harness, owner.token)
			.post('/attachments/refresh-urls')
			.body({attachment_urls: [url]})
			.expect(HTTP_STATUS.OK)
			.execute();
		expect(response.refreshed_urls).toHaveLength(1);
		expect(response.refreshed_urls[0]?.original).toBe(url);
		expect(typeof response.refreshed_urls[0]?.refreshed).toBe('string');
	});

	test('returns URLs that are not attachment URLs unchanged', async () => {
		const user = await createTestAccount(harness);
		const url = 'https://example.com/not-an-attachment.png';
		const response = await createBuilder<{
			refreshed_urls: Array<{original: string; refreshed: string}>;
		}>(harness, user.token)
			.post('/attachments/refresh-urls')
			.body({attachment_urls: [url]})
			.expect(HTTP_STATUS.OK)
			.execute();
		expect(response.refreshed_urls).toEqual([{original: url, refreshed: url}]);
	});

	test('rejects an unauthenticated caller', async () => {
		await createBuilderWithoutAuth(harness)
			.post('/attachments/refresh-urls')
			.body({attachment_urls: [attachmentUrl('1')]})
			.expect(HTTP_STATUS.UNAUTHORIZED)
			.execute();
	});
});
