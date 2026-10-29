// SPDX-License-Identifier: AGPL-3.0-or-later

import {z} from 'zod';

export const CosmeticKindSchema = z.enum(['badge', 'avatar_frame', 'profile_effect']);

export const CosmeticCatalogQuery = z.object({
	kind: CosmeticKindSchema,
	search: z.string().max(100).optional(),
	include_archived: z.enum(['true', 'false']).optional(),
	limit: z.coerce.number().int().min(1).max(100).optional(),
	offset: z.coerce.number().int().min(0).max(100_000).optional(),
});

const CosmeticSlug = z.string().regex(/^[a-z0-9]+(?:_[a-z0-9]+)*$/).max(64);

export const CosmeticCreateRequest = z.object({
	id: CosmeticSlug,
	kind: CosmeticKindSchema,
	name: z.string().trim().min(1).max(100),
	description: z.string().max(1000).optional(),
	collection: z.string().max(100).optional(),
	sortOrder: z.number().int().min(-10_000).max(10_000).optional(),
	enabled: z.boolean().optional(),
	published: z.boolean().optional(),
	premiumRequired: z.boolean().optional(),
	assignmentRequired: z.boolean().optional(),
	renderer: z.enum(['badge_icon', 'image_layers', 'video_frame', 'builtin_svg', 'video_effect']),
	rendererConfig: z.record(z.string(), z.unknown()).optional(),
	availability: z.record(z.string(), z.unknown()).optional(),
	metadata: z.record(z.string(), z.unknown()).optional(),
});

export const CosmeticUpdateRequest = CosmeticCreateRequest.omit({id: true, kind: true}).partial();

export const CosmeticIdParams = z.object({
	kind: CosmeticKindSchema,
	id: CosmeticSlug,
});

export const CosmeticAssignmentParams = CosmeticIdParams.extend({
	target: z.enum(['user', 'guild']),
	target_id: z.string().regex(/^\d{1,20}$/),
});

export const CosmeticAssetParams = CosmeticIdParams.extend({
	asset_id: z.string().min(1).max(64),
});

