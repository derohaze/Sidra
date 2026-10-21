// SPDX-License-Identifier: AGPL-3.0-or-later

import {signAttachmentUrl} from '@app/api/attachment/AttachmentUrls';
import {createTestAccount} from '@app/api/auth/tests/AuthTestUtils';
import {Config} from '@app/api/Config';
import {disableCrosspostWorker} from '@app/api/channel/tests/AnnouncementTestUtils';
import {
	followInto,
	publishAndDrain,
	sendWithImage,
	setupFanoutWorld,
} from '@app/api/channel/tests/CrosspostWorkerTestUtils';
import {createChannel, createGuild} from '@app/api/guild/tests/GuildTestUtils';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {HTTP_STATUS} from '@app/api/test/TestConstants';
import {createBuilder, createBuilderWithoutAuth} from '@app/api/test/TestRequestBuilder';
import {ChannelTypes} from '@sidra/constants/src/ChannelConstants';
import {afterEach, beforeEach, describe, expect, test} from 'vitest';

const ATTACHMENT_ID = '1234567890123456789';

function attachmentUrl(channelId: string, filename = 'image.png'): string {
	return `${Config.endpoints.media}/attachments/${channelId}/${ATTACHMENT_ID}/${filename}`;
}

describe('POST /attachments/refresh-urls authorization', () => {
	let harness: ApiTestHarness;
	let originalSigningSecrets: Array<string>;
	beforeEach(async () => {
		harness = await createApiTestHarness();
		originalSigningSecrets = Config.mediaProxy.attachmentUrls.secretsBase64;
		Config.mediaProxy.attachmentUrls.secretsBase64 = [Buffer.from('attachment-test-key').toString('base64')];
	});
	afterEach(() => {
		disableCrosspostWorker();
		Config.mediaProxy.attachmentUrls.secretsBase64 = originalSigningSecrets;
	});

	test('keeps an inaccessible attachment unchanged', async () => {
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
		expect(response.status).toBe(HTTP_STATUS.OK);
		expect(await response.json()).toEqual({
			refreshed_urls: [{original: attachmentUrl(channel.id), refreshed: attachmentUrl(channel.id)}],
		});
	});

	test('refreshes accessible URLs in a batch when another URL is inaccessible', async () => {
		const reader = await createTestAccount(harness);
		const visibleGuild = await createGuild(harness, reader.token, 'Visible Guild');
		const visibleChannel = await createChannel(
			harness,
			reader.token,
			visibleGuild.id,
			'visible',
			ChannelTypes.GUILD_TEXT,
		);
		const owner = await createTestAccount(harness);
		const hiddenGuild = await createGuild(harness, owner.token, 'Hidden Guild');
		const hiddenChannel = await createChannel(harness, owner.token, hiddenGuild.id, 'hidden', ChannelTypes.GUILD_TEXT);
		const visibleUrl = attachmentUrl(visibleChannel.id);
		const hiddenUrl = attachmentUrl(hiddenChannel.id);
		const response = await createBuilder<{
			refreshed_urls: Array<{original: string; refreshed: string}>;
		}>(harness, reader.token)
			.post('/attachments/refresh-urls')
			.body({attachment_urls: [visibleUrl, hiddenUrl]})
			.expect(HTTP_STATUS.OK)
			.execute();
		expect(response.refreshed_urls).toHaveLength(2);
		expect(response.refreshed_urls[0]).toEqual({original: visibleUrl, refreshed: signAttachmentUrl(visibleUrl)});
		expect(response.refreshed_urls[1]).toEqual({original: hiddenUrl, refreshed: hiddenUrl});
	});

	test('refreshes a source attachment for a reader of its delivered crosspost', async () => {
		const world = await setupFanoutWorld(harness);
		await followInto(harness, world, world.b.t1.id);
		const source = await sendWithImage(harness, world.a.owner.token, world.a.ann.id, {
			content: 'crossposted attachment',
		});
		await publishAndDrain(harness, world, source.id);
		const url = source.attachments?.[0]?.url?.split('?')[0];
		expect(url).toBeTruthy();
		if (!url) {
			throw new Error('Expected the source attachment to have a URL');
		}
		const result = await createBuilder<{
			refreshed_urls: Array<{original: string; refreshed: string}>;
		}>(harness, world.b.owner.token)
			.post('/attachments/refresh-urls')
			.body({attachment_urls: [url]})
			.expect(HTTP_STATUS.OK)
			.execute();
		expect(result.refreshed_urls[0]?.original).toBe(url);
		expect(result.refreshed_urls[0]?.refreshed).toBe(signAttachmentUrl(url));
		expect(result.refreshed_urls[0]?.refreshed).not.toBe(url);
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
