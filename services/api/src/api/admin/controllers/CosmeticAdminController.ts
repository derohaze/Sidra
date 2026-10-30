// SPDX-License-Identifier: AGPL-3.0-or-later

import {createHash, randomUUID} from 'node:crypto';
import {basename} from 'node:path';
import sharp from 'sharp';
import {AdminAuditReadActions} from '@app/api/admin/AdminAuditActions';
import {recordAdminRead, recordAdminWrite} from '@app/api/admin/AdminAuditRecorder';
import {Config} from '@app/api/Config';
import {requireAdminACL} from '@app/api/middleware/AdminMiddleware';
import {RateLimitMiddleware} from '@app/api/middleware/RateLimitMiddleware';
import {OpenAPI} from '@app/api/middleware/ResponseTypeMiddleware';
import {AdminRateLimitConfigs} from '@app/api/rate_limit_configs/AdminRateLimitConfig';
import type {HonoApp, HonoEnv} from '@app/api/types/HonoEnv';
import {Validator} from '@app/api/Validator';
import {AdminACLs} from '@sidra/constants/src/AdminACLs';
import {
	CosmeticAssignmentParams,
	CosmeticCatalogQuery,
	CosmeticCreateRequest,
	CosmeticIdParams,
	CosmeticUpdateRequest,
} from '@sidra/schema/src/domains/admin/AdminCosmeticSchemas';
import type {Context} from 'hono';

const PROFILE_SERVICE_URL = (process.env.SIDRA_PROFILE_SERVICE_URL ?? 'http://127.0.0.1:3010').replace(/\/$/, '');
const PROFILE_SERVICE_TOKEN = process.env.SIDRA_PROFILE_SERVICE_TOKEN ?? '';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 32 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 40_000_000;

async function profileServiceRequest(ctx: Context<HonoEnv>, path: string, init: RequestInit = {}) {
	const headers = new Headers(init.headers);
	if (PROFILE_SERVICE_TOKEN.length < 32) throw new Error('SIDRA_PROFILE_SERVICE_TOKEN must be at least 32 characters');
	headers.set('x-sidra-profile-service-token', PROFILE_SERVICE_TOKEN);
	headers.set('x-sidra-actor-id', ctx.get('adminUserId').toString());
	headers.set('accept', 'application/json');
	return fetch(`${PROFILE_SERVICE_URL}${path}`, {...init, headers, signal: AbortSignal.timeout(10_000)});
}

async function relayJson(response: Response): Promise<Response> {
	const body = await response.text();
	return new Response(body, {
		status: response.status,
		headers: {'Content-Type': response.headers.get('content-type') ?? 'application/json'},
	});
}

function uploadKind(bytes: Uint8Array): {mimeType: string; extension: string; image: boolean} | null {
	if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
		return {mimeType: 'image/png', extension: 'png', image: true};
	}
	if (bytes.length >= 12 && Buffer.from(bytes.subarray(0, 4)).toString('ascii') === 'RIFF' && Buffer.from(bytes.subarray(8, 12)).toString('ascii') === 'WEBP') {
		return {mimeType: 'image/webp', extension: 'webp', image: true};
	}
	if (bytes.length >= 12 && Buffer.from(bytes.subarray(4, 8)).toString('ascii') === 'ftyp') {
		return {mimeType: 'video/mp4', extension: 'mp4', image: false};
	}
	if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
		return {mimeType: 'video/webm', extension: 'webm', image: false};
	}
	return null;
}

export function CosmeticAdminController(app: HonoApp) {
	app.get('/cosmetics/:kind/:id/:role/:file', async (ctx) => {
		const {kind, id, role, file} = ctx.req.param();
		const match = /^([a-f0-9]{64})\.(png|webp|mp4|webm)$/.exec(file);
		if (!['badge', 'avatar_frame', 'profile_effect'].includes(kind) || !/^[a-z0-9_-]{1,64}$/.test(id) || !/^[a-z0-9_-]{1,32}$/.test(role) || !match) {
			return ctx.json({error: 'not found'}, 404);
		}
		const storage = ctx.get('storageService');
		const key = `cosmetics/${kind}/${id}/${role}/${file}`;
		const metadata = await storage.getObjectMetadata(Config.s3.buckets.cdn, key);
		if (!metadata || metadata.contentLength > MAX_VIDEO_BYTES) return ctx.json({error: 'not found'}, 404);
		const bytes = await storage.readObject(Config.s3.buckets.cdn, key, MAX_VIDEO_BYTES);
		return new Response(bytes, {
			headers: {
				'Content-Type': metadata.contentType,
				'Cache-Control': 'public, max-age=31536000, immutable',
				ETag: `"${match[1]}"`,
			},
		});
	});

	app.get(
		'/admin/cosmetics',
		RateLimitMiddleware(AdminRateLimitConfigs.ADMIN_LOOKUP),
		requireAdminACL(AdminACLs.COSMETIC_CATALOG_VIEW),
		Validator('query', CosmeticCatalogQuery),
		OpenAPI({
			operationId: 'list_admin_cosmetics',
			summary: 'List cosmetic catalog entries',
			description: 'Lists the selected badge, avatar frame, or profile effect catalog.',
			responseSchema: null,
			security: ['adminApiKey'],
			tags: ['Admin'],
		}),
		async (ctx) => {
			const query = new URLSearchParams();
			for (const [key, value] of Object.entries(ctx.req.valid('query'))) {
				if (value !== undefined) query.set(key, String(value));
			}
			const response = await profileServiceRequest(ctx, `/internal/cosmetics?${query}`);
			if (!response.ok) return relayJson(response);
			await recordAdminRead(ctx, {targetType: 'cosmetic_catalog', targetId: 0n, action: AdminAuditReadActions.GET_COSMETIC_CATALOG, metadata: {kind: query.get('kind')}});
			const payload = (await response.json()) as {items?: Array<{legacy_origin?: string | null; assets?: Array<{storage_key: string; [key: string]: unknown}>}>};
			const cdn = Config.endpoints.staticCdn.replace(/\/$/, '');
			return ctx.json({
				...payload,
				items: (payload.items ?? []).map((item) => ({
					...item,
					assets: (item.assets ?? []).map((asset) => ({...asset, url: `${cdn}/${asset.storage_key}`})),
					legacy_url: item.legacy_origin?.startsWith('app-badges/')
						? `${cdn}/${item.legacy_origin}`
						: item.legacy_origin?.startsWith('frames/')
							? `${Config.endpoints.webApp.replace(/\/$/, '')}/sidra/frame-assets/${item.legacy_origin.slice('frames/'.length)}/top.webp`
							: item.legacy_origin?.startsWith('effects/')
								? `${Config.endpoints.webApp.replace(/\/$/, '')}/sidra/effect-assets/${item.legacy_origin.slice('effects/'.length)}/poster.webp`
								: null,
				})),
			});
		},
	);

	app.post(
		'/admin/cosmetics',
		RateLimitMiddleware(AdminRateLimitConfigs.ADMIN_BULK_OPERATION),
		requireAdminACL(AdminACLs.COSMETIC_CATALOG_MANAGE),
		Validator('json', CosmeticCreateRequest),
		OpenAPI({operationId: 'create_admin_cosmetic', summary: 'Create a cosmetic', description: 'Creates a draft or published database-managed cosmetic.', responseSchema: null, security: ['adminApiKey'], tags: ['Admin']}),
		async (ctx) => {
			const body = ctx.req.valid('json');
			const response = await profileServiceRequest(ctx, '/internal/cosmetics', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
			if (response.ok) await recordAdminWrite(ctx, {targetType: 'cosmetic_catalog', targetId: 0n, action: 'create_cosmetic', metadata: {kind: body.kind, cosmetic_id: body.id}});
			return relayJson(response);
		},
	);

	app.patch(
		'/admin/cosmetics/:kind/:id',
		RateLimitMiddleware(AdminRateLimitConfigs.ADMIN_BULK_OPERATION),
		requireAdminACL(AdminACLs.COSMETIC_CATALOG_MANAGE),
		Validator('param', CosmeticIdParams),
		Validator('json', CosmeticUpdateRequest),
		OpenAPI({operationId: 'update_admin_cosmetic', summary: 'Update a cosmetic', description: 'Updates cosmetic metadata and safe renderer configuration.', responseSchema: null, security: ['adminApiKey'], tags: ['Admin']}),
		async (ctx) => {
			const {kind, id} = ctx.req.valid('param');
			const response = await profileServiceRequest(ctx, `/internal/cosmetics/${kind}/${id}`, {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(ctx.req.valid('json'))});
			if (response.ok) await recordAdminWrite(ctx, {targetType: 'cosmetic_catalog', targetId: 0n, action: 'update_cosmetic', metadata: {kind, cosmetic_id: id}});
			return relayJson(response);
		},
	);

	for (const action of ['archive', 'restore'] as const) {
		app.post(
			`/admin/cosmetics/:kind/:id/${action}`,
			RateLimitMiddleware(AdminRateLimitConfigs.ADMIN_BULK_OPERATION),
			requireAdminACL(AdminACLs.COSMETIC_CATALOG_MANAGE),
			Validator('param', CosmeticIdParams),
			OpenAPI({operationId: `${action}_admin_cosmetic`, summary: `${action} a cosmetic`, description: `${action} a cosmetic while preserving its history and assignments.`, responseSchema: null, security: ['adminApiKey'], tags: ['Admin']}),
			async (ctx) => {
				const {kind, id} = ctx.req.valid('param');
				const response = await profileServiceRequest(ctx, `/internal/cosmetics/${kind}/${id}/${action}`, {method: 'POST'});
				if (response.ok) await recordAdminWrite(ctx, {targetType: 'cosmetic_catalog', targetId: 0n, action: `${action}_cosmetic`, metadata: {kind, cosmetic_id: id}});
				return relayJson(response);
			},
		);
	}

	for (const method of ['post', 'delete'] as const) {
		app[method](
			'/admin/cosmetics/:kind/:id/assignments/:target/:target_id',
			RateLimitMiddleware(AdminRateLimitConfigs.ADMIN_BULK_OPERATION),
			requireAdminACL(AdminACLs.COSMETIC_CATALOG_MANAGE),
			Validator('param', CosmeticAssignmentParams),
			OpenAPI({operationId: `${method}_admin_cosmetic_assignment`, summary: `${method === 'post' ? 'Assign' : 'Revoke'} a cosmetic`, description: 'Assigns or revokes a user or guild cosmetic.', responseSchema: null, security: ['adminApiKey'], tags: ['Admin']}),
			async (ctx) => {
				const {kind, id, target, target_id} = ctx.req.valid('param');
				const response = await profileServiceRequest(ctx, `/internal/cosmetics/${kind}/${id}/assign/${target}/${target_id}`, {method: method.toUpperCase()});
				if (response.ok) await recordAdminWrite(ctx, {targetType: target, targetId: BigInt(target_id), action: method === 'post' ? 'assign_cosmetic' : 'revoke_cosmetic', metadata: {kind, cosmetic_id: id}});
				return relayJson(response);
			},
		);
	}

	app.post(
		'/admin/cosmetics/:kind/:id/assets',
		RateLimitMiddleware(AdminRateLimitConfigs.ADMIN_BULK_OPERATION),
		requireAdminACL(AdminACLs.COSMETIC_CATALOG_MANAGE),
		Validator('param', CosmeticIdParams),
		OpenAPI({operationId: 'upload_admin_cosmetic_asset', summary: 'Upload a cosmetic asset', description: 'Validates an image or video file, stores it by content hash, and registers an immutable asset revision.', responseSchema: null, requestBodyRequired: true, security: ['adminApiKey'], tags: ['Admin']}),
		async (ctx) => {
			const {kind, id} = ctx.req.valid('param');
			let form: FormData;
			try { form = await ctx.req.raw.formData(); } catch { return ctx.json({error: 'multipart form data required'}, 400); }
			const file = form.get('file');
			const role = form.get('role');
			if (!(file instanceof File) || typeof role !== 'string' || !/^[a-z0-9_-]{1,32}$/.test(role)) return ctx.json({error: 'file and valid role are required'}, 400);
			if (file.size > MAX_VIDEO_BYTES) return ctx.json({error: 'file is too large'}, 413);
			const raw = new Uint8Array(await file.arrayBuffer());
			const detected = uploadKind(raw);
			if (!detected) return ctx.json({error: 'unsupported or invalid file signature'}, 415);
			if (raw.length > (detected.image ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES)) return ctx.json({error: 'file is too large'}, 413);
			const preserveOriginal = form.get('preserve_original') === 'true';
			let bytes = raw;
			let width: number | null = null;
			let height: number | null = null;
			let mimeType = detected.mimeType;
			let extension = detected.extension;
			if (detected.image) {
				try {
					const image = sharp(raw, {failOn: 'error', limitInputPixels: MAX_IMAGE_PIXELS});
					const metadata = await image.metadata();
					if (!metadata.width || !metadata.height || metadata.width * metadata.height > MAX_IMAGE_PIXELS) return ctx.json({error: 'image dimensions are invalid'}, 400);
					width = metadata.width;
					height = metadata.height;
					if (!preserveOriginal) {
						bytes = new Uint8Array(await image.rotate().webp({quality: 90}).toBuffer());
						mimeType = 'image/webp';
						extension = 'webp';
					}
				} catch { return ctx.json({error: 'image could not be decoded safely'}, 400); }
			}
			const sha256 = createHash('sha256').update(bytes).digest('hex');
			const storageKey = `cosmetics/${kind}/${id}/${role}/${sha256}.${extension}`;
			const catalogResponse = await profileServiceRequest(ctx, `/internal/cosmetics/${kind}/${encodeURIComponent(id)}`);
			if (!catalogResponse.ok) {
				return relayJson(catalogResponse);
			}
			const catalog = (await catalogResponse.json()) as {item?: {id: string; assets?: Array<{role: string; storage_key: string; version: number}>}};
			const current = catalog.item;
			if (!current) return ctx.json({error: 'cosmetic not found'}, 404);
			const assetUrl = `${Config.endpoints.staticCdn.replace(/\/$/, '')}/${storageKey}`;
			const existing = current.assets?.find((asset) => asset.role === role && asset.storage_key === storageKey);
			if (existing) return ctx.json({asset: {...existing, url: assetUrl}}, 200);
			const version = Math.max(0, ...(current.assets ?? []).filter((asset) => asset.role === role).map((asset) => asset.version)) + 1;
			const storage = ctx.get('storageService');
			const bucket = Config.s3.buckets.cdn;
			if (!bucket) return ctx.json({error: 'static asset storage is not configured'}, 503);
			await storage.uploadObject({bucket, key: storageKey, body: bytes, contentType: mimeType});
			if (await storage.computeObjectSha256(bucket, storageKey) !== sha256) {
				await storage.deleteObject(bucket, storageKey);
				return ctx.json({error: 'stored asset hash mismatch'}, 502);
			}
			const assetMetadata = {
				asset_id: randomUUID(),
				role,
				storage_key: storageKey,
				original_filename: basename(file.name || 'upload').slice(0, 255),
				mime_type: mimeType,
				file_size: bytes.length,
				sha256,
				width,
				height,
				duration_ms: null,
				version,
			};
			const saved = await profileServiceRequest(ctx, `/internal/cosmetic-assets/${kind}/${id}`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(assetMetadata)});
			if (!saved.ok) {
				const retryResponse = await profileServiceRequest(ctx, `/internal/cosmetics/${kind}/${encodeURIComponent(id)}`);
				if (retryResponse.ok) {
					const retryCatalog = (await retryResponse.json()) as {item?: {assets?: Array<{role: string; storage_key: string; sha256: string; version: number}>}};
					const retryAsset = retryCatalog.item?.assets?.find((asset) => asset.role === role && asset.storage_key === storageKey && asset.sha256 === sha256);
					if (retryAsset) return ctx.json({asset: {...retryAsset, url: assetUrl}}, 200);
				}
				return relayJson(saved);
			}
			await recordAdminWrite(ctx, {targetType: 'cosmetic_catalog', targetId: 0n, action: 'upload_cosmetic_asset', metadata: {kind, cosmetic_id: id, asset_role: role, asset_sha256: sha256, asset_version: version}});
			return ctx.json({asset: {...assetMetadata, url: assetUrl}}, 201);
		},
	);
}
