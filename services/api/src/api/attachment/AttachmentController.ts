// SPDX-License-Identifier: AGPL-3.0-or-later

import {signAttachmentUrl} from '@app/api/attachment/AttachmentUrls';
import {createChannelID} from '@app/api/BrandedTypes';
import {Config} from '@app/api/Config';
import {viewerFromCtx} from '@app/api/experiment/ChannelThreadsGate';
import {LoginRequired} from '@app/api/middleware/AuthMiddleware';
import {RateLimitMiddleware} from '@app/api/middleware/RateLimitMiddleware';
import {OpenAPI} from '@app/api/middleware/ResponseTypeMiddleware';
import {RateLimitConfigs} from '@app/api/RateLimitConfig';
import type {HonoApp} from '@app/api/types/HonoEnv';
import {Validator} from '@app/api/Validator';
import {
	RefreshAttachmentUrlsRequest,
	RefreshAttachmentUrlsResponse,
} from '@sidra/schema/src/domains/message/AttachmentSchemas';
import {attachmentStorageKeyFromUrl} from '@pkgs/media_proxy_utils/src/AttachmentUrlSignature';

const CHANNEL_SEGMENT_REGEX = /^[0-9]{1,20}$/u;

/**
 * Attachment URLs are capability URLs, but handing out a fresh signature for
 * every URL the caller names would turn an expired capability back into access
 * permanently. The storage key carries the channel id, so the caller must still
 * be able to view that channel.
 */
function attachmentChannelId(url: string): bigint | null {
	const storageKey = attachmentStorageKeyFromUrl(url, Config.endpoints.media);
	const segments = storageKey?.split('/');
	if (!segments || segments.length < 4 || segments[0] !== 'attachments') {
		return null;
	}
	const channelSegment = segments[1] as string;
	if (!CHANNEL_SEGMENT_REGEX.test(channelSegment)) {
		return null;
	}
	return BigInt(channelSegment);
}

export function AttachmentController(app: HonoApp) {
	app.post(
		'/attachments/refresh-urls',
		RateLimitMiddleware(RateLimitConfigs.ATTACHMENT_URLS_REFRESH),
		LoginRequired,
		Validator('json', RefreshAttachmentUrlsRequest),
		OpenAPI({
			operationId: 'refresh_attachment_urls',
			summary: 'Refresh attachment URLs',
			responseSchema: RefreshAttachmentUrlsResponse,
			statusCode: 200,
			security: ['botToken', 'sessionToken'],
			tags: ['Messages'],
			description:
				'Reissues the expiring signature on attachment URLs. Returns one entry per requested URL, in the order they were requested, each pairing the URL exactly as it was sent with a freshly signed copy. A URL that is not an attachment URL of this instance is returned unchanged. The caller must be able to view the channel an attachment belongs to.',
		}),
		async (ctx) => {
			const urls = ctx.req.valid('json').attachment_urls;
			const userId = ctx.get('user').id;
			const viewer = viewerFromCtx(ctx);
			const channelAuth = ctx.get('channelService').channelData.auth;
			const checkedChannels = new Set<string>();
			for (const url of urls) {
				const channelId = attachmentChannelId(url);
				if (channelId === null || checkedChannels.has(channelId.toString())) {
					continue;
				}
				checkedChannels.add(channelId.toString());
				await channelAuth.getChannelAuthenticated({
					userId,
					channelId: createChannelID(channelId),
					viewer,
				});
			}
			return ctx.json({
				refreshed_urls: urls.map((original) => ({original, refreshed: signAttachmentUrl(original)})),
			});
		},
	);
}
