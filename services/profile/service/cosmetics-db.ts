// SPDX-License-Identifier: AGPL-3.0-or-later

import type {Database} from 'bun:sqlite';

export type CosmeticKind = 'badge' | 'avatar_frame' | 'profile_effect';

export interface BuiltInCosmetic {
	id: string;
	kind: CosmeticKind;
	name: string;
	description: string;
	collection: string;
	sortOrder: number;
	enabled: boolean;
	premiumRequired: boolean;
	assignmentRequired: boolean;
	renderer: string;
	rendererConfig: Record<string, unknown>;
	legacyOrigin: string;
}

const VIDEO_SPILL = {
	spillTop: 0.22,
	spillBottom: 0.06,
	spillSides: 0.045,
	innerTop: 0.04,
	innerBottom: 0.02,
	innerSides: 0.02,
};

export const BUILT_IN_COSMETICS: ReadonlyArray<BuiltInCosmetic> = [
	{ id: 'staff', kind: 'badge', name: 'Sidra Staff', description: 'Part of the team that builds Sidra.', collection: 'Sidra', sortOrder: 0, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'badge_icon', rendererConfig: {}, legacyOrigin: 'app-badges/staff.png' },
	{ id: 'og', kind: 'badge', name: 'OG', description: 'Here since the very beginning.', collection: 'Sidra', sortOrder: 1, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'badge_icon', rendererConfig: {}, legacyOrigin: 'app-badges/og.png' },
	{ id: 'developer', kind: 'badge', name: 'Developer', description: 'Builds bots, apps or code for Sidra.', collection: 'Sidra', sortOrder: 2, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'badge_icon', rendererConfig: {}, legacyOrigin: 'app-badges/developer.png' },
	{ id: 'moderator', kind: 'badge', name: 'Moderator', description: 'Helps keep Sidra communities safe.', collection: 'Sidra', sortOrder: 3, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'badge_icon', rendererConfig: {}, legacyOrigin: 'app-badges/moderator.png' },
	{ id: 'partner', kind: 'badge', name: 'Partner', description: 'Runs a partnered community.', collection: 'Sidra', sortOrder: 4, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'badge_icon', rendererConfig: {}, legacyOrigin: 'app-badges/partner.png' },
	{ id: 'verified', kind: 'badge', name: 'Verified', description: 'Identity confirmed by the Sidra team.', collection: 'Sidra', sortOrder: 5, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'badge_icon', rendererConfig: {}, legacyOrigin: 'app-badges/verified.png' },
	{ id: 'subscriber', kind: 'badge', name: 'Subscriber', description: 'Supports Sidra with a subscription.', collection: 'Sidra', sortOrder: 6, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'badge_icon', rendererConfig: {}, legacyOrigin: 'app-badges/subscriber.png' },
	{ id: 'booster', kind: 'badge', name: 'Booster', description: 'Boosts a community they love.', collection: 'Sidra', sortOrder: 7, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'badge_icon', rendererConfig: {}, legacyOrigin: 'app-badges/booster.png' },
	{ id: 'early_supporter', kind: 'badge', name: 'Early Supporter', description: 'Backed Sidra early on.', collection: 'Sidra', sortOrder: 8, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'badge_icon', rendererConfig: {}, legacyOrigin: 'app-badges/early_supporter.png' },
	{ id: 'bug_hunter', kind: 'badge', name: 'Bug Hunter', description: 'Found and reported bugs in Sidra.', collection: 'Sidra', sortOrder: 9, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'badge_icon', rendererConfig: {}, legacyOrigin: 'app-badges/bug_hunter.png' },
	{ id: 'starlit_sparkles', kind: 'avatar_frame', name: 'Starlit Sparkles', description: 'A crown of cyan, pink and violet sparkles that twinkle down your card.', collection: 'Frames', sortOrder: 0, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'image_layers', rendererConfig: {pieces: [{name:'top', role:'top', anchor:'top', x:-0.058, y:-0.1457, w:1.113, h:0.2391}, {name:'bottom', role:'bottom', anchor:'bottom', x:-0.0336, y:-0.0736, w:1.075, h:0.155}]}, legacyOrigin: 'frames/starlit_sparkles' },
	{ id: 'candle_drip', kind: 'avatar_frame', name: 'Candle Drip', description: 'Neon candles flicker on a ledge of dripping teal wax.', collection: 'Frames', sortOrder: 1, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'image_layers', rendererConfig: {pieces: [{name:'top', role:'top', anchor:'top', x:-0.0257, y:-0.3382, w:1.0486, h:0.6215}, {name:'bottom', role:'bottom', anchor:'bottom', x:-0.0275, y:-0.2056, w:1.0556, h:0.3387}]}, legacyOrigin: 'frames/candle_drip' },
	{ id: 'eclipse', kind: 'avatar_frame', name: 'Eclipse', description: 'A blazing sun breaks through billowing amber smoke.', collection: 'Frames', sortOrder: 2, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'image_layers', rendererConfig: {pieces: [{name:'top', role:'top', anchor:'top', x:-0.0647, y:-0.2596, w:1.1265, h:0.3015}, {name:'bottom', role:'bottom', anchor:'bottom', x:-0.0359, y:-0.0789, w:1.0669, h:0.1852}]}, legacyOrigin: 'frames/eclipse' },
	{ id: 'rose_filigree', kind: 'avatar_frame', name: 'Rose Filigree', description: 'Ivory roses and silver filigree scrolls curling down your card.', collection: 'Frames', sortOrder: 3, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'image_layers', rendererConfig: {pieces: [{name:'top', role:'top', anchor:'top', x:-0.0625, y:-0.1792, w:1.1264, h:0.6268}, {name:'bottom', role:'bottom', anchor:'bottom', x:0.0823, y:-0.1028, w:0.8276, h:0.2122}]}, legacyOrigin: 'frames/rose_filigree' },
	{ id: 'kitty_ears', kind: 'avatar_frame', name: 'Kitty Ears', description: 'A sleepy white kitty peeks over your card and holds on with both paws.', collection: 'Frames', sortOrder: 4, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'image_layers', rendererConfig: {pieces: [{name:'top', role:'top', anchor:'top', x:-0.0275, y:-0.3162, w:1.055, h:0.3203}, {name:'paw', role:'bottom', anchor:'bottom', x:-0.045, y:-0.135, w:0.25, h:0.2143}, {name:'paw-right', role:'bottom', anchor:'bottom', x:0.795, y:-0.135, w:0.25, h:0.2143}]}, legacyOrigin: 'frames/kitty_ears' },
	{ id: 'seraph', kind: 'avatar_frame', name: 'Seraph', description: 'Luminous feathered wings and a halo rise above your card and sweep down the edges.', collection: 'Angelic', sortOrder: 5, enabled: true, premiumRequired: true, assignmentRequired: false, renderer: 'video_frame', rendererConfig: {...VIDEO_SPILL, position:'50% 20%'}, legacyOrigin: 'effects/seraph' },
	{ id: 'moonwing', kind: 'avatar_frame', name: 'Moonwing', description: 'Pale silver butterflies flutter above and along the edges of your card.', collection: 'Angelic', sortOrder: 6, enabled: true, premiumRequired: true, assignmentRequired: false, renderer: 'video_frame', rendererConfig: {...VIDEO_SPILL, position:'50% 30%'}, legacyOrigin: 'effects/moonwing' },
	{ id: 'halo_light', kind: 'avatar_frame', name: 'Halo Light', description: 'A golden halo pours soft rays over the top and edges of your card.', collection: 'Angelic', sortOrder: 7, enabled: true, premiumRequired: true, assignmentRequired: false, renderer: 'video_frame', rendererConfig: {...VIDEO_SPILL, position:'50% 10%'}, legacyOrigin: 'effects/halo_light' },
	{ id: 'feather_fall', kind: 'avatar_frame', name: 'Feather Fall', description: 'White feathers drift around the top and sides of your card, catching the light.', collection: 'Angelic', sortOrder: 8, enabled: true, premiumRequired: true, assignmentRequired: false, renderer: 'video_frame', rendererConfig: {...VIDEO_SPILL, position:'50% 30%'}, legacyOrigin: 'effects/feather_fall' },
	{ id: 'stardust_veil', kind: 'avatar_frame', name: 'Stardust Veil', description: 'A fine veil of silver stardust frames your card and twinkles.', collection: 'Angelic', sortOrder: 9, enabled: true, premiumRequired: true, assignmentRequired: false, renderer: 'video_frame', rendererConfig: {...VIDEO_SPILL, position:'50% 40%'}, legacyOrigin: 'effects/stardust_veil' },
	{ id: 'spark_surge', kind: 'profile_effect', name: 'Spark Surge', description: 'Neon flares, lightning and popping sparks.', collection: 'Effects', sortOrder: 0, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'builtin_svg', rendererConfig: {rendererId:'spark_surge'}, legacyOrigin: 'renderer:spark_surge' },
	{ id: 'sakura_drift', kind: 'profile_effect', name: 'Sakura Drift', description: 'Blossoming branches frame your card and shed petals.', collection: 'Effects', sortOrder: 1, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'builtin_svg', rendererConfig: {rendererId:'sakura_drift'}, legacyOrigin: 'renderer:sakura_drift' },
	{ id: 'snowfall', kind: 'profile_effect', name: 'Snowfall', description: 'An icy frame with icicles, frost and falling snow.', collection: 'Effects', sortOrder: 2, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'builtin_svg', rendererConfig: {rendererId:'snowfall'}, legacyOrigin: 'renderer:snowfall' },
	{ id: 'ember', kind: 'profile_effect', name: 'Ember', description: 'Flames climb your card while sparks spiral up.', collection: 'Effects', sortOrder: 3, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'builtin_svg', rendererConfig: {rendererId:'ember'}, legacyOrigin: 'renderer:ember' },
	{ id: 'starlight', kind: 'profile_effect', name: 'Starlight', description: 'A night-sky frame with constellations and shooting stars.', collection: 'Effects', sortOrder: 4, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'builtin_svg', rendererConfig: {rendererId:'starlight'}, legacyOrigin: 'renderer:starlight' },
	{ id: 'heartbeat', kind: 'profile_effect', name: 'Heartbeat', description: 'Lace, a satin bow and glossy hearts that beat.', collection: 'Effects', sortOrder: 5, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'builtin_svg', rendererConfig: {rendererId:'heartbeat'}, legacyOrigin: 'renderer:heartbeat' },
	{ id: 'rainy_day', kind: 'profile_effect', name: 'Rainy Day', description: 'Rain on glass, storm clouds and an umbrella.', collection: 'Effects', sortOrder: 6, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'builtin_svg', rendererConfig: {rendererId:'rainy_day'}, legacyOrigin: 'renderer:rainy_day' },
	{ id: 'bubbles', kind: 'profile_effect', name: 'Bubbles', description: 'Shimmering bubbles that wobble, rise and pop.', collection: 'Effects', sortOrder: 7, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'builtin_svg', rendererConfig: {rendererId:'bubbles'}, legacyOrigin: 'renderer:bubbles' },
	{ id: 'confetti', kind: 'profile_effect', name: 'Confetti', description: 'Party poppers, bunting and tumbling confetti.', collection: 'Effects', sortOrder: 8, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'builtin_svg', rendererConfig: {rendererId:'confetti'}, legacyOrigin: 'renderer:confetti' },
	{ id: 'glitch', kind: 'profile_effect', name: 'Glitch', description: 'A glitching HUD frame with a target on your avatar.', collection: 'Effects', sortOrder: 9, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'builtin_svg', rendererConfig: {rendererId:'glitch'}, legacyOrigin: 'renderer:glitch' },
	{ id: 'synthwave', kind: 'profile_effect', name: 'Synthwave', description: 'A neon sunset over a rolling retro grid.', collection: 'Effects', sortOrder: 10, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'builtin_svg', rendererConfig: {rendererId:'synthwave'}, legacyOrigin: 'renderer:synthwave' },
	{ id: 'gilded_banner', kind: 'profile_effect', name: 'Gilded Banner', description: 'A regal banner with a gold crest, amber gem and gilded trim.', collection: 'Effects', sortOrder: 11, enabled: true, premiumRequired: false, assignmentRequired: false, renderer: 'builtin_svg', rendererConfig: {rendererId:'gilded_banner'}, legacyOrigin: 'renderer:gilded_banner' },
	{ id: 'seraph', kind: 'profile_effect', name: 'Seraph', description: 'Luminous feathered wings unfold above your card beneath a soft halo.', collection: 'Angelic', sortOrder: 12, enabled: false, premiumRequired: true, assignmentRequired: false, renderer: 'legacy_video', rendererConfig: {rendererId:'seraph'}, legacyOrigin: 'effects/seraph' },
	{ id: 'moonwing', kind: 'profile_effect', name: 'Moonwing', description: 'Pale silver butterflies flutter along the edges of your card.', collection: 'Angelic', sortOrder: 13, enabled: false, premiumRequired: true, assignmentRequired: false, renderer: 'legacy_video', rendererConfig: {rendererId:'moonwing'}, legacyOrigin: 'effects/moonwing' },
	{ id: 'halo_light', kind: 'profile_effect', name: 'Halo Light', description: 'A golden halo pours soft rays of light down your card.', collection: 'Angelic', sortOrder: 14, enabled: false, premiumRequired: true, assignmentRequired: false, renderer: 'legacy_video', rendererConfig: {rendererId:'halo_light'}, legacyOrigin: 'effects/halo_light' },
	{ id: 'feather_fall', kind: 'profile_effect', name: 'Feather Fall', description: 'White feathers drift down your card, catching the light.', collection: 'Angelic', sortOrder: 15, enabled: false, premiumRequired: true, assignmentRequired: false, renderer: 'legacy_video', rendererConfig: {rendererId:'feather_fall'}, legacyOrigin: 'effects/feather_fall' },
	{ id: 'stardust_veil', kind: 'profile_effect', name: 'Stardust Veil', description: 'A fine veil of silver stardust frames your card and twinkles.', collection: 'Angelic', sortOrder: 16, enabled: false, premiumRequired: true, assignmentRequired: false, renderer: 'legacy_video', rendererConfig: {rendererId:'stardust_veil'}, legacyOrigin: 'effects/stardust_veil' },
];

export function ensureCosmeticsSchema(db: Database, now = Date.now()): void {
	db.exec('PRAGMA foreign_keys = ON');
	db.exec(`
		CREATE TABLE IF NOT EXISTS cosmetic_catalog (
			internal_id TEXT NOT NULL PRIMARY KEY,
			id TEXT NOT NULL,
			kind TEXT NOT NULL CHECK(kind IN ('badge', 'avatar_frame', 'profile_effect')),
			name TEXT NOT NULL,
			description TEXT NOT NULL DEFAULT '',
			collection TEXT NOT NULL DEFAULT '',
			sort_order INTEGER NOT NULL DEFAULT 0,
			enabled INTEGER NOT NULL DEFAULT 1,
			published INTEGER NOT NULL DEFAULT 1,
			premium_required INTEGER NOT NULL DEFAULT 0,
			assignment_required INTEGER NOT NULL DEFAULT 0,
			renderer TEXT NOT NULL,
			renderer_config_json TEXT NOT NULL DEFAULT '{}',
			availability_json TEXT NOT NULL DEFAULT '{}',
			metadata_json TEXT NOT NULL DEFAULT '{}',
			legacy_origin TEXT,
			asset_version INTEGER NOT NULL DEFAULT 1,
			created_at INTEGER NOT NULL,
			updated_at INTEGER NOT NULL,
			archived_at INTEGER,
			UNIQUE(kind, id)
		);
		CREATE TABLE IF NOT EXISTS cosmetic_assets (
			asset_id TEXT NOT NULL PRIMARY KEY,
			cosmetic_internal_id TEXT NOT NULL REFERENCES cosmetic_catalog(internal_id) ON DELETE RESTRICT,
			role TEXT NOT NULL,
			storage_key TEXT NOT NULL,
			original_filename TEXT NOT NULL,
			mime_type TEXT NOT NULL,
			file_size INTEGER NOT NULL,
			sha256 TEXT NOT NULL,
			width INTEGER,
			height INTEGER,
			duration_ms INTEGER,
			version INTEGER NOT NULL,
			created_at INTEGER NOT NULL,
			is_current INTEGER NOT NULL DEFAULT 1,
			UNIQUE(cosmetic_internal_id, role, version)
		);
		CREATE INDEX IF NOT EXISTS cosmetic_assets_current_idx ON cosmetic_assets(cosmetic_internal_id, role, is_current);
		CREATE TABLE IF NOT EXISTS cosmetic_user_assignments (
			assignment_id INTEGER PRIMARY KEY AUTOINCREMENT,
			cosmetic_internal_id TEXT NOT NULL REFERENCES cosmetic_catalog(internal_id) ON DELETE RESTRICT,
			user_id TEXT NOT NULL,
			assigned_at INTEGER NOT NULL,
			assigned_by TEXT,
			source TEXT NOT NULL,
			revoked_at INTEGER
		);
		CREATE INDEX IF NOT EXISTS cosmetic_user_assignments_active_idx ON cosmetic_user_assignments(user_id, cosmetic_internal_id, revoked_at);
		CREATE TABLE IF NOT EXISTS guild_badge_assignments (
			assignment_id INTEGER PRIMARY KEY AUTOINCREMENT,
			cosmetic_internal_id TEXT NOT NULL REFERENCES cosmetic_catalog(internal_id) ON DELETE RESTRICT,
			guild_id TEXT NOT NULL,
			assigned_at INTEGER NOT NULL,
			assigned_by TEXT,
			source TEXT NOT NULL,
			revoked_at INTEGER
		);
		CREATE INDEX IF NOT EXISTS guild_badge_assignments_active_idx ON guild_badge_assignments(guild_id, cosmetic_internal_id, revoked_at);
	`);
	const insert = db.prepare(`
		INSERT OR IGNORE INTO cosmetic_catalog (
			internal_id, id, kind, name, description, collection, sort_order, enabled, published,
			premium_required, assignment_required, renderer, renderer_config_json, legacy_origin,
			asset_version, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, 1, ?, ?)
	`);
	db.transaction(() => {
		for (const item of BUILT_IN_COSMETICS) {
			insert.run(
				`builtin:${item.kind}:${item.id}`,
				item.id,
				item.kind,
				item.name,
				item.description,
				item.collection,
				item.sortOrder,
				item.enabled ? 1 : 0,
				item.premiumRequired ? 1 : 0,
				item.assignmentRequired ? 1 : 0,
				item.renderer,
				JSON.stringify(item.rendererConfig),
				item.legacyOrigin,
				now,
				now,
			);
		}
		const legacyTable = db.query("SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = 'user_badges'").get();
		if (legacyTable) {
			// Keep every legacy row and project it into the canonical assignment catalog idempotently.
			db.exec(`
				INSERT INTO cosmetic_user_assignments (cosmetic_internal_id, user_id, assigned_at, source)
				SELECT c.internal_id, b.user_id, b.granted_at, 'legacy'
				FROM user_badges b JOIN cosmetic_catalog c ON c.kind = 'badge' AND c.id = b.badge_id
				WHERE NOT EXISTS (
					SELECT 1 FROM cosmetic_user_assignments a
					WHERE a.cosmetic_internal_id = c.internal_id AND a.user_id = b.user_id AND a.revoked_at IS NULL
				)
			`);
		}
	})();
}

export interface CosmeticCatalogRecord {
	internal_id: string;
	id: string;
	kind: CosmeticKind;
	name: string;
	description: string;
	collection: string;
	sort_order: number;
	enabled: number;
	published: number;
	premium_required: number;
	assignment_required: number;
	renderer: string;
	renderer_config_json: string;
	availability_json: string;
	metadata_json: string;
	legacy_origin: string | null;
	asset_version: number;
	created_at: number;
	updated_at: number;
	archived_at: number | null;
}

export interface CosmeticAssetRecord {
	asset_id: string;
	cosmetic_internal_id: string;
	role: string;
	storage_key: string;
	original_filename: string;
	mime_type: string;
	file_size: number;
	sha256: string;
	width: number | null;
	height: number | null;
	duration_ms: number | null;
	version: number;
	created_at: number;
	is_current: number;
}

export interface CosmeticInput {
	id: string;
	kind: CosmeticKind;
	name: string;
	description?: string;
	collection?: string;
	sortOrder?: number;
	enabled?: boolean;
	published?: boolean;
	premiumRequired?: boolean;
	assignmentRequired?: boolean;
	renderer: string;
	rendererConfig?: Record<string, unknown>;
	availability?: Record<string, unknown>;
	metadata?: Record<string, unknown>;
}

const BUILTIN_EFFECT_RENDERERS = new Set([
	'spark_surge', 'sakura_drift', 'snowfall', 'ember', 'starlight', 'heartbeat',
	'rainy_day', 'bubbles', 'confetti', 'glitch', 'synthwave', 'gilded_banner',
]);

function finiteInRange(value: unknown, min: number, max: number): value is number {
	return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function isSafeCosmeticRenderer(kind: CosmeticKind, renderer: string, config: Record<string, unknown>): boolean {
	if (kind === 'badge') return renderer === 'badge_icon';
	if (kind === 'avatar_frame' && renderer === 'video_frame') {
		return ['spillTop', 'spillBottom', 'spillSides', 'innerTop', 'innerBottom', 'innerSides'].every((key) => finiteInRange(config[key], 0, 1));
	}
	if (kind === 'profile_effect' && renderer === 'builtin_svg') {
		return typeof config.rendererId === 'string' && BUILTIN_EFFECT_RENDERERS.has(config.rendererId);
	}
	if (kind === 'profile_effect' && renderer === 'video_effect') {
		return (config.blend == null || config.blend === 'screen' || config.blend === 'normal') &&
			(config.position == null || (typeof config.position === 'string' && /^[0-9]+%\s+[0-9]+%$/.test(config.position)));
	}
	if (kind === 'profile_effect' && renderer === 'legacy_video') {
		return typeof config.rendererId === 'string' && ['seraph', 'moonwing', 'halo_light', 'feather_fall', 'stardust_veil'].includes(config.rendererId);
	}
	if ((kind === 'avatar_frame' || kind === 'profile_effect') && renderer === 'image_layers') {
		if (!Array.isArray(config.pieces) || config.pieces.length < 1 || config.pieces.length > 12) return false;
		return config.pieces.every((value) => {
			if (!value || typeof value !== 'object') return false;
			const piece = value as Record<string, unknown>;
			const validKey = (candidate: unknown) => typeof candidate === 'string' && /^[a-z0-9_-]{1,32}$/i.test(candidate);
			if (!validKey(piece.name) || !validKey(piece.role) || !finiteInRange(piece.x, -1, 2) || !finiteInRange(piece.y, -2, 2) || !finiteInRange(piece.w, 0.01, 2.5) || !finiteInRange(piece.h, 0.01, 2.5)) return false;
			if (kind === 'avatar_frame') return piece.anchor === 'top' || piece.anchor === 'bottom';
			return piece.layer == null || piece.layer === 'front' || piece.layer === 'back';
		});
	}
	return false;
}

export function findCosmetic(db: Database, kind: CosmeticKind, id: string): CosmeticCatalogRecord | null {
	return (db.query('SELECT * FROM cosmetic_catalog WHERE kind = ? AND id = ?').get(kind, id) as CosmeticCatalogRecord | null) ?? null;
}

export function listCosmetics(
	db: Database,
	kind: CosmeticKind,
	options: {includeArchived?: boolean; includeUnpublished?: boolean; offset?: number; limit?: number; search?: string} = {},
): Array<CosmeticCatalogRecord> {
	const where = ['kind = ?'];
	const params: Array<string | number> = [kind];
	if (!options.includeArchived) where.push('archived_at IS NULL');
	if (!options.includeUnpublished) where.push('published = 1');
	if (options.search) {
		where.push('(id LIKE ? OR name LIKE ? OR description LIKE ?)');
		const search = `%${options.search}%`;
		params.push(search, search, search);
	}
	const limit = Math.max(1, Math.min(100, options.limit ?? 50));
	const offset = Math.max(0, options.offset ?? 0);
	return db
		.query(`SELECT * FROM cosmetic_catalog WHERE ${where.join(' AND ')} ORDER BY sort_order, id LIMIT ? OFFSET ?`)
		.all(...params, limit, offset) as Array<CosmeticCatalogRecord>;
}

export function createCosmetic(db: Database, cosmetic: CosmeticInput, now = Date.now()): CosmeticCatalogRecord {
	if (!/^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(cosmetic.id)) throw new Error('invalid cosmetic id');
	const internalId = `custom:${cosmetic.kind}:${cosmetic.id}`;
	db.query(`
		INSERT INTO cosmetic_catalog (
			internal_id, id, kind, name, description, collection, sort_order, enabled, published,
			premium_required, assignment_required, renderer, renderer_config_json, availability_json,
			metadata_json, asset_version, created_at, updated_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
	`).run(
		internalId,
		cosmetic.id,
		cosmetic.kind,
		cosmetic.name.trim(),
		cosmetic.description?.trim() ?? '',
		cosmetic.collection?.trim() ?? '',
		cosmetic.sortOrder ?? 0,
		cosmetic.enabled === false ? 0 : 1,
		cosmetic.published === false ? 0 : 1,
		cosmetic.premiumRequired ? 1 : 0,
		cosmetic.assignmentRequired ? 1 : 0,
		cosmetic.renderer,
		JSON.stringify(cosmetic.rendererConfig ?? {}),
		JSON.stringify(cosmetic.availability ?? {}),
		JSON.stringify(cosmetic.metadata ?? {}),
		now,
		now,
	);
	return findCosmetic(db, cosmetic.kind, cosmetic.id)!;
}

export function updateCosmetic(db: Database, kind: CosmeticKind, id: string, patch: Partial<CosmeticInput>, now = Date.now()): CosmeticCatalogRecord | null {
	const current = findCosmetic(db, kind, id);
	if (!current) return null;
	const next = {
		name: patch.name?.trim() ?? current.name,
		description: patch.description?.trim() ?? current.description,
		collection: patch.collection?.trim() ?? current.collection,
		sortOrder: patch.sortOrder ?? current.sort_order,
		enabled: patch.enabled === undefined ? current.enabled : patch.enabled ? 1 : 0,
		published: patch.published === undefined ? current.published : patch.published ? 1 : 0,
		premiumRequired: patch.premiumRequired === undefined ? current.premium_required : patch.premiumRequired ? 1 : 0,
		assignmentRequired: patch.assignmentRequired === undefined ? current.assignment_required : patch.assignmentRequired ? 1 : 0,
		renderer: patch.renderer ?? current.renderer,
		rendererConfig: patch.rendererConfig === undefined ? current.renderer_config_json : JSON.stringify(patch.rendererConfig),
		availability: patch.availability === undefined ? current.availability_json : JSON.stringify(patch.availability),
		metadata: patch.metadata === undefined ? current.metadata_json : JSON.stringify(patch.metadata),
	};
	db.query(`
		UPDATE cosmetic_catalog SET name = ?, description = ?, collection = ?, sort_order = ?, enabled = ?, published = ?,
			premium_required = ?, assignment_required = ?, renderer = ?, renderer_config_json = ?, availability_json = ?,
			metadata_json = ?, updated_at = ? WHERE kind = ? AND id = ?
	`).run(
		next.name,
		next.description,
		next.collection,
		next.sortOrder,
		next.enabled,
		next.published,
		next.premiumRequired,
		next.assignmentRequired,
		next.renderer,
		next.rendererConfig,
		next.availability,
		next.metadata,
		now,
		kind,
		id,
	);
	return findCosmetic(db, kind, id);
}

export function setCosmeticArchived(db: Database, kind: CosmeticKind, id: string, archived: boolean, now = Date.now()): boolean {
	const result = db
		.query('UPDATE cosmetic_catalog SET archived_at = ?, updated_at = ? WHERE kind = ? AND id = ?')
		.run(archived ? now : null, now, kind, id);
	return result.changes > 0;
}

export function listCosmeticAssets(db: Database, internalId: string): Array<CosmeticAssetRecord> {
	return db
		.query('SELECT * FROM cosmetic_assets WHERE cosmetic_internal_id = ? ORDER BY role, version DESC')
		.all(internalId) as Array<CosmeticAssetRecord>;
}

export function insertCosmeticAsset(db: Database, asset: Omit<CosmeticAssetRecord, 'created_at' | 'is_current'>, now = Date.now()): void {
	db.transaction(() => {
		db.query('UPDATE cosmetic_assets SET is_current = 0 WHERE cosmetic_internal_id = ? AND role = ?').run(
			asset.cosmetic_internal_id,
			asset.role,
		);
		db.query(`
			INSERT INTO cosmetic_assets (
				asset_id, cosmetic_internal_id, role, storage_key, original_filename, mime_type, file_size, sha256,
				width, height, duration_ms, version, created_at, is_current
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
		`).run(
			asset.asset_id,
			asset.cosmetic_internal_id,
			asset.role,
			asset.storage_key,
			asset.original_filename,
			asset.mime_type,
			asset.file_size,
			asset.sha256,
			asset.width,
			asset.height,
			asset.duration_ms,
			asset.version,
			now,
		);
	})();
}

export function listAssignedCosmeticIds(db: Database, kind: CosmeticKind, subjectId: string, subject: 'user' | 'guild'): Array<string> {
	const table = subject === 'user' ? 'cosmetic_user_assignments' : 'guild_badge_assignments';
	const subjectColumn = subject === 'user' ? 'user_id' : 'guild_id';
	const rows = db.query(`
		SELECT c.id FROM ${table} a JOIN cosmetic_catalog c ON c.internal_id = a.cosmetic_internal_id
		WHERE c.kind = ? AND a.${subjectColumn} = ? AND a.revoked_at IS NULL
		ORDER BY c.sort_order, c.id
	`).all(kind, subjectId) as Array<{id: string}>;
	return rows.map(({id}) => id);
}

export function catalogBadgeOrder(db: Database): Array<string> {
	return (db.query("SELECT id FROM cosmetic_catalog WHERE kind = 'badge' AND enabled = 1 AND archived_at IS NULL ORDER BY sort_order, id").all() as Array<{id: string}>).map((row) => row.id);
}
