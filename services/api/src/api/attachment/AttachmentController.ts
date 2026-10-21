// SPDX-License-Identifier: AGPL-3.0-or-later

import {signAttachmentUrl} from '@app/api/attachment/AttachmentUrls';
import {
	type AttachmentID,
	type ChannelID,
	createAttachmentID,
	createChannelID,
	type UserID,
	type WebhookID,
} from '@app/api/BrandedTypes';
import {Config} from '@app/api/Config';
import type {ChannelAuthService} from '@app/api/channel/services/channel_data/ChannelAuthService';
import type {ThreadViewer} from '@app/api/experiment/ChannelThreadsGate';
import {viewerFromCtx} from '@app/api/experiment/ChannelThreadsGate';
import {LoginRequired} from '@app/api/middleware/AuthMiddleware';
import {RateLimitMiddleware} from '@app/api/middleware/RateLimitMiddleware';
import {OpenAPI} from '@app/api/middleware/ResponseTypeMiddleware';
import {getChannelRepository} from '@app/api/middleware/ServiceSingletons';
import {RateLimitConfigs} from '@app/api/RateLimitConfig';
import type {HonoApp} from '@app/api/types/HonoEnv';
import {Validator} from '@app/api/Validator';
import {attachmentStorageKeyFromUrl} from '@pkgs/media_proxy_utils/src/AttachmentUrlSignature';
import {SidraError} from '@sidra/errors/src/SidraError';
import {
	RefreshAttachmentUrlsRequest,
	RefreshAttachmentUrlsResponse,
} from '@sidra/schema/src/domains/message/AttachmentSchemas';

const CHANNEL_SEGMENT_REGEX = /^[0-9]{1,20}$/u;

/**
 * Attachment URLs are capability URLs, but handing out a fresh signature for
 * every URL the caller names would turn an expired capability back into access
 * permanently. The storage key carries the channel id, so the caller must still
 * be able to view that channel.
 */
interface AttachmentReference {
	channelId: ChannelID;
	attachmentId: bigint;
	filename: string;
}

function attachmentReference(url: string): AttachmentReference | null {
	const storageKey = attachmentStorageKeyFromUrl(url, Config.endpoints.media);
	const segments = storageKey?.split('/');
	if (segments?.length !== 4 || segments[0] !== 'attachments') {
		return null;
	}
	const channelSegment = segments[1] as string;
	const attachmentSegment = segments[2] as string;
	const filename = segments[3] as string;
	if (!CHANNEL_SEGMENT_REGEX.test(channelSegment) || !CHANNEL_SEGMENT_REGEX.test(attachmentSegment) || !filename) {
		return null;
	}
	return {
		channelId: createChannelID(BigInt(channelSegment)),
		attachmentId: BigInt(attachmentSegment),
		filename,
	};
}

function isChannelAccessDenied(error: unknown): boolean {
	return error instanceof SidraError && (error.status === 403 || error.status === 404);
}

async function canViewChannel(
	channelAuth: ChannelAuthService,
	userId: UserID,
	channelId: ChannelID,
	viewer: ThreadViewer,
): Promise<boolean> {
	try {
		await channelAuth.getChannelAuthenticated({userId, channelId, viewer});
		return true;
	} catch (error) {
		if (isChannelAccessDenied(error)) return false;
		throw error;
	}
}

async function canRefreshCrosspostedAttachment({
	userId,
	viewer,
	channelAuth,
	channelId,
	attachmentId,
	filename,
}: {
	userId: UserID;
	viewer: ThreadViewer;
	channelAuth: ChannelAuthService;
	channelId: ChannelID;
	attachmentId: AttachmentID;
	filename: string;
}): Promise<boolean> {
	const channelRepository = getChannelRepository();
	const messageId = await channelRepository.messages.lookupAttachmentByChannelAndFilename(
		channelId,
		attachmentId,
		filename,
	);
	if (!messageId) return false;

	const pageSize = 100;
	let afterWebhookId: WebhookID | undefined;
	while (true) {
		const crossposts = await channelRepository.crossposts.listBySourceMessage(messageId, {
			afterWebhookId,
			limit: pageSize,
		});
		for (const crosspost of crossposts) {
			if (crosspost.state !== 'delivered') continue;
			if (!(await canViewChannel(channelAuth, userId, crosspost.target_channel_id, viewer))) continue;
			const copy = await channelRepository.messages.getMessage(
				crosspost.target_channel_id,
				crosspost.target_message_id,
			);
			if (copy?.attachments.some((attachment) => attachment.id === attachmentId)) {
				return true;
			}
		}
		if (crossposts.length < pageSize) return false;
		afterWebhookId = crossposts[crossposts.length - 1]!.webhook_id;
	}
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
				'Reissues expiring signatures when the caller can view the source channel or a delivered crosspost containing the attachment. Returns one entry per requested URL in request order; inaccessible and non-attachment URLs remain unchanged.',
		}),
		async (ctx) => {
			const urls = ctx.req.valid('json').attachment_urls;
			const userId = ctx.get('user').id;
			const viewer = viewerFromCtx(ctx);
			const channelAuth = ctx.get('channelService').channelData.auth;
			const authorizationCache = new Map<string, Promise<boolean>>();
			const refreshedUrls = await Promise.all(
				urls.map(async (original) => {
					const reference = attachmentReference(original);
					if (!reference) return {original, refreshed: original};
					const storageKey = `${reference.channelId}/${reference.attachmentId}/${reference.filename}`;
					let canRefresh = authorizationCache.get(storageKey);
					if (!canRefresh) {
						canRefresh = (async () => {
							if (await canViewChannel(channelAuth, userId, reference.channelId, viewer)) return true;
							return canRefreshCrosspostedAttachment({
								userId,
								viewer,
								channelAuth,
								...reference,
								attachmentId: createAttachmentID(reference.attachmentId),
							});
						})();
						authorizationCache.set(storageKey, canRefresh);
					}
					return {original, refreshed: (await canRefresh) ? signAttachmentUrl(original) : original};
				}),
			);
			return ctx.json({
				refreshed_urls: refreshedUrls,
			});
		},
	);
}
