// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Sidra sidecar: small bits of per-user state that Sidra's API has no field for (the profile effect and profile frame
// each user picked, badges). Served by the edge at /sidra/* (Caddy strips the prefix).
//
//   GET  /effects?ids=1,2,3   → {"1": "snowfall", "3": "none"}   (only ids with a stored choice)
//   PUT  /effects/@me          body {"effect": "<id>" | "none" | null}   (null clears → client falls back to default rule)
//   GET  /badges?ids=1,2,3    → {"1": ["og","staff"]}           (only ids with badges; public)
//   GET  /badges/@me/manage   → {"can_manage": bool}             (is the caller badge staff?)
//   PUT  /badges/:userId       body {"badges": ["og", ...]}      (staff only; replaces the set)
//   POST /badges/:userId/:id   DELETE /badges/:userId/:id         (staff only; grant / revoke one)
// Badge artwork is served by the public static CDN at /app-badges/<id>.png and <id>@64.png.
//   GET  /frames?ids=1,2,3    → {"1": "starlit_sparkles"}       (only ids with a stored choice)
//   PUT  /frames/@me           body {"frame": "<id>" | "none" | null}   (null clears; default is no frame)
//   GET  /frame-assets/<frameId>/<name>.webp                      (still frame artwork, from ./frames)
//   GET  /effect-assets/<effectId>/<name>.(mp4|webm|webp)          (video effects and frames, from ./effects; Range-aware)
//
// Premium effects and frames can only be saved by premium accounts or users holding a premium badge. The client only
// renders a stored premium pick while its owner is still premium.
//   GET  /health               → "ok"
//
// Writes are authenticated by forwarding the caller's Authorization header to Sidra's API (GET /v1/users/@me).
// Badge staff = Sidra instance admins (`acls` contains "*" or "user:update:flags", or `is_staff`), plus any id in
// SIDRA_ADMIN_USER_IDS. badges-cli.ts edits the same database without HTTP.

import {Database} from 'bun:sqlite';
import {createHash, timingSafeEqual} from 'node:crypto';
import {openBadgeDb} from './badges-db';
import {
	catalogBadgeOrder,
	createCosmetic,
	CosmeticCatalogCapacityError,
	ensureCosmeticsSchema,
	findCosmetic,
	insertCosmeticAsset,
	listAssignedCosmeticIds,
	listCosmeticAssets,
	countCosmetics,
	listCosmetics,
	isSafeCosmeticRenderer,
	setCosmeticArchived,
	updateCosmetic,
	type CosmeticInput,
	type CosmeticKind,
} from './cosmetics-db';

const PORT = Number(process.env.PORT ?? 3000);
const DATA_DIR = process.env.DATA_DIR ?? '/data';
const SIDRA_API_URL = (process.env.SIDRA_API_URL ?? 'http://api:8080').replace(/\/$/, '');
const PROFILE_SERVICE_TOKEN = process.env.SIDRA_PROFILE_SERVICE_TOKEN ?? '';
const SIDRA_ORIGIN = process.env.SIDRA_ORIGIN ?? 'http://localhost:3131';
const SIDRA_CLIENT_ORIGINS = new Set([
	new URL(SIDRA_ORIGIN).origin,
	'sidra-app://app',
	...(process.env.SIDRA_CLIENT_ORIGINS ?? '').split(',').map((origin) => origin.trim()).filter(Boolean),
]);
const SIDRA_CLIENT_METHODS = new Set(['GET', 'HEAD', 'PUT', 'POST', 'DELETE']);
const SIDRA_CLIENT_HEADERS = new Set(['authorization', 'content-type', 'range', 'x-forwarded-for']);

const REMOVED_ANGELIC_EFFECT_IDS = ['seraph', 'moonwing', 'halo_light', 'feather_fall', 'stardust_veil'] as const;
const REMOVED_ANGELIC_EFFECT_ID_SET = new Set<string>(REMOVED_ANGELIC_EFFECT_IDS);
/** Keep in sync with PROFILE_EFFECTS in apps/web/src/features/user/components/profile_effects/registry.ts. */
const EFFECT_IDS = new Set(
	(
		process.env.SIDRA_EFFECT_IDS ??
		'spark_surge,sakura_drift,snowfall,ember,starlight,heartbeat,rainy_day,bubbles,confetti,glitch,synthwave,gilded_banner'
	)
		.split(',')
		.map((id) => id.trim())
		.filter((id) => Boolean(id) && !REMOVED_ANGELIC_EFFECT_ID_SET.has(id)),
);
/**
 * Premium effects. Keep in sync with PREMIUM_PROFILE_EFFECT_IDS in apps/web/src/features/user/utils/ProfileEffectIds.ts.
 */
const PREMIUM_EFFECT_IDS = new Set(
	(process.env.SIDRA_PREMIUM_EFFECT_IDS ?? '')
		.split(',')
		.map((id) => id.trim())
		.filter((id) => Boolean(id) && !REMOVED_ANGELIC_EFFECT_ID_SET.has(id)),
);
/** Effect ids hidden from the effect picker. */
const DISABLED_EFFECT_IDS = new Set(
	(process.env.SIDRA_DISABLED_EFFECT_IDS ?? '')
		.split(',')
		.map((id) => id.trim())
		.filter(Boolean),
);
/** Badges that make a user premium. Keep in sync with PREMIUM_BADGE_IDS in ProfileEffectIds.ts. */
const PREMIUM_BADGES = new Set(
	(process.env.SIDRA_PREMIUM_BADGES ?? 'subscriber,staff')
		.split(',')
		.map((id) => id.trim())
		.filter(Boolean),
);
const EFFECT_ASSET_DIR = process.env.SIDRA_EFFECT_ASSET_DIR ?? `${import.meta.dir}/../effects`;
/** Keep in sync with PROFILE_FRAME_IDS in apps/web/src/features/user/utils/ProfileFrameIds.ts. */
const FRAME_IDS = new Set(
	(process.env.SIDRA_FRAME_IDS ?? 'starlit_sparkles,candle_drip,eclipse,rose_filigree,kitty_ears')
		.split(',')
		.map((id) => id.trim())
		.filter((id) => Boolean(id) && !REMOVED_ANGELIC_EFFECT_ID_SET.has(id)),
);
const FRAME_ASSET_DIR = process.env.SIDRA_FRAME_ASSET_DIR ?? `${import.meta.dir}/../frames`;
const MAX_IDS = 200;
const SNOWFLAKE = /^\d{1,20}$/;

const db = new Database(`${DATA_DIR}/sidra.sqlite`, {create: true});
db.exec('PRAGMA journal_mode = WAL;');
db.exec(
	'CREATE TABLE IF NOT EXISTS profile_effects (user_id TEXT PRIMARY KEY, effect TEXT NOT NULL, updated_at INTEGER NOT NULL)',
);
db.exec('CREATE TABLE IF NOT EXISTS profile_frames (user_id TEXT PRIMARY KEY, frame TEXT NOT NULL, updated_at INTEGER NOT NULL)');
ensureCosmeticsSchema(db);
function removeAngelicEffects(): void {
	db.exec('CREATE TABLE IF NOT EXISTS profile_service_migrations (id TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)');
	const remove = db.transaction(() => {
		const result = db
			.query('INSERT OR IGNORE INTO profile_service_migrations (id, applied_at) VALUES (?, ?)')
			.run('removed-angelic-profile-effects-v1', Date.now());
		if (result.changes === 0) return;
		db.query(`DELETE FROM profile_effects WHERE effect IN (${REMOVED_ANGELIC_EFFECT_IDS.map(() => '?').join(',')})`).run(...REMOVED_ANGELIC_EFFECT_IDS);
		db.query(`DELETE FROM profile_frames WHERE frame IN (${REMOVED_ANGELIC_EFFECT_IDS.map(() => '?').join(',')})`).run(...REMOVED_ANGELIC_EFFECT_IDS);
		const cosmetics = db
			.query(`SELECT internal_id FROM cosmetic_catalog WHERE kind IN ('avatar_frame', 'profile_effect') AND id IN (${REMOVED_ANGELIC_EFFECT_IDS.map(() => '?').join(',')})`)
			.all(...REMOVED_ANGELIC_EFFECT_IDS) as Array<{internal_id: string}>;
		for (const {internal_id} of cosmetics) {
			db.query('DELETE FROM cosmetic_assets WHERE cosmetic_internal_id = ?').run(internal_id);
			db.query('DELETE FROM cosmetic_user_assignments WHERE cosmetic_internal_id = ?').run(internal_id);
			db.query('DELETE FROM guild_badge_assignments WHERE cosmetic_internal_id = ?').run(internal_id);
			db.query('DELETE FROM cosmetic_catalog WHERE internal_id = ?').run(internal_id);
		}
	});
	remove();
}
removeAngelicEffects();
const badgeDb = openBadgeDb(db);
const ADMIN_USER_IDS = new Set(
	(process.env.SIDRA_ADMIN_USER_IDS ?? '')
		.split(',')
		.map((id) => id.trim())
		.filter((id) => SNOWFLAKE.test(id)),
);
const ADMIN_ACLS = new Set(['*', 'user:update:flags', 'cosmetic_catalog:manage']);
const upsertEffect = db.prepare(
	'INSERT INTO profile_effects (user_id, effect, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(user_id) DO UPDATE SET effect = ?2, updated_at = ?3',
);
const deleteEffect = db.prepare('DELETE FROM profile_effects WHERE user_id = ?1');
const upsertFrame = db.prepare(
	'INSERT INTO profile_frames (user_id, frame, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(user_id) DO UPDATE SET frame = ?2, updated_at = ?3',
);
const deleteFrame = db.prepare('DELETE FROM profile_frames WHERE user_id = ?1');

// --- auth: Authorization header → user id (cached briefly so a burst of saves costs one API call) ---

interface Caller {
	userId: string;
	isAdmin: boolean;
	isPremium: boolean;
	acls: ReadonlySet<string>;
}

const authCache = new Map<string, Caller & {expires: number}>();

async function resolveCaller(authorization: string | null, forwardedFor: string | null): Promise<Caller | null> {
	if (!authorization || authorization.length > 512) return null;
	const cached = authCache.get(authorization);
	if (cached && cached.expires > Date.now()) return cached;
	try {
		const response = await fetch(`${SIDRA_API_URL}/v1/users/@me`, {
			// Sidra's API rejects requests without a client IP header (it trusts the edge's X-Forwarded-For); pass the
			// caller's on.
			headers: {
				Authorization: authorization,
				Origin: SIDRA_ORIGIN,
				Accept: 'application/json',
				'X-Forwarded-For': forwardedFor || '127.0.0.1',
			},
			signal: AbortSignal.timeout(5000),
		});
		if (!response.ok) return null;
		const body = (await response.json()) as {
			id?: unknown;
			username?: unknown;
			is_staff?: unknown;
			acls?: unknown;
			premium_type?: unknown;
			premium_perks_disabled?: unknown;
			traits?: unknown;
		};
		const userId = typeof body.id === 'string' && SNOWFLAKE.test(body.id) ? body.id : null;
		if (!userId) return null;
		const acls = Array.isArray(body.acls) ? body.acls : [];
		const isAdmin =
			body.is_staff === true || ADMIN_USER_IDS.has(userId) || acls.some((acl) => ADMIN_ACLS.has(String(acl)));
		const traits = Array.isArray(body.traits) ? body.traits : [];
		const isPremium =
			body.premium_perks_disabled !== true &&
			((typeof body.premium_type === 'number' && body.premium_type > 0) || traits.includes('premium'));
		if (typeof body.username === 'string') badgeDb.rememberName(userId, body.username);
		const caller = {userId, isAdmin, isPremium, acls: new Set(acls.map(String))};
		if (authCache.size > 5000) authCache.clear();
		authCache.set(authorization, {...caller, expires: Date.now() + 60_000});
		return caller;
	} catch (error) {
		console.error('auth lookup failed', error);
		return null;
	}
}

// --- light rate limit for writes: 20 per minute per user ---

const writes = new Map<string, number[]>();

function allowWrite(userId: string): boolean {
	const now = Date.now();
	const recent = (writes.get(userId) ?? []).filter((t) => now - t < 60_000);
	if (recent.length >= 20) {
		writes.set(userId, recent);
		return false;
	}
	recent.push(now);
	writes.set(userId, recent);
	if (writes.size > 10_000) writes.clear();
	return true;
}

function json(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store'},
	});
}

function withClientCors(request: Request, response: Response): Response {
	const origin = request.headers.get('origin');
	if (!origin || !SIDRA_CLIENT_ORIGINS.has(origin)) return response;
	const headers = new Headers(response.headers);
	headers.set('Access-Control-Allow-Origin', origin);
	headers.set('Access-Control-Allow-Credentials', 'true');
	const vary = headers.get('Vary');
	headers.set('Vary', vary ? `${vary}, Origin` : 'Origin');
	return new Response(response.body, {status: response.status, statusText: response.statusText, headers});
}

function handlePreflight(request: Request): Response {
	const origin = request.headers.get('origin');
	const method = request.headers.get('access-control-request-method')?.toUpperCase();
	const requestedHeaders = (request.headers.get('access-control-request-headers') ?? '')
		.split(',')
		.map((header) => header.trim().toLowerCase())
		.filter(Boolean);
	if (
		!origin ||
		!SIDRA_CLIENT_ORIGINS.has(origin) ||
		!method ||
		!SIDRA_CLIENT_METHODS.has(method) ||
		requestedHeaders.some((header) => !SIDRA_CLIENT_HEADERS.has(header))
	) {
		return new Response(null, {status: 403});
	}
	return new Response(null, {
		status: 204,
		headers: {
			'Access-Control-Allow-Origin': origin,
			'Access-Control-Allow-Credentials': 'true',
			'Access-Control-Allow-Methods': 'GET, HEAD, PUT, POST, DELETE, OPTIONS',
			'Access-Control-Allow-Headers': 'Authorization, Content-Type, Range, X-Forwarded-For',
			'Access-Control-Max-Age': '600',
			Vary: 'Origin',
		},
	});
}

function getEffects(url: URL): Response {
	const ids = [
		...new Set(
			(url.searchParams.get('ids') ?? '')
				.split(',')
				.map((id) => id.trim())
				.filter((id) => SNOWFLAKE.test(id)),
		),
	];
	if (ids.length > MAX_IDS) return json({error: `at most ${MAX_IDS} ids`}, 400);
	if (ids.length === 0) return json({});
	const rows = db
		.query(`SELECT user_id, effect FROM profile_effects WHERE user_id IN (${ids.map(() => '?').join(',')})`)
		.all(...ids) as Array<{user_id: string; effect: string}>;
	const result: Record<string, string> = {};
	const premiumRows = rows.filter((row) => findCosmetic(db, 'profile_effect', row.effect)?.premium_required === 1);
	const badges = premiumRows.length > 0 ? badgeDb.lookup(premiumRows.map((row) => row.user_id)) : {};
	for (const row of rows) {
		if (REMOVED_ANGELIC_EFFECT_ID_SET.has(row.effect)) continue;
		if (row.effect === 'none') {
			result[row.user_id] = 'none';
			continue;
		}
		const definition = findCosmetic(db, 'profile_effect', row.effect);
		if (!definition?.enabled || definition.published !== 1 || definition.archived_at != null) continue;
		if (definition.premium_required && !hasPremiumBadge(badges[row.user_id])) continue;
		if (definition.assignment_required && !listAssignedCosmeticIds(db, 'profile_effect', row.user_id, 'user').includes(row.effect)) continue;
		result[row.user_id] = row.effect;
	}
	return json(result);
}

function hasPremiumBadge(badges: ReadonlyArray<string> | undefined): boolean {
	return (badges ?? []).some((id) => PREMIUM_BADGES.has(id));
}

async function putOwnEffect(request: Request): Promise<Response> {
	const caller = await resolveCaller(
		request.headers.get('authorization'),
		request.headers.get('x-forwarded-for'),
	);
	if (!caller) return json({error: 'unauthorized'}, 401);
	const userId = caller.userId;
	let body: {effect?: unknown};
	try {
		body = (await request.json()) as {effect?: unknown};
	} catch {
		return json({error: 'invalid json'}, 400);
	}
	const effect = body?.effect;
	if (typeof effect === 'string' && REMOVED_ANGELIC_EFFECT_ID_SET.has(effect)) return json({error: 'unknown effect'}, 400);
	const definition = typeof effect === 'string' && effect !== 'none' ? findCosmetic(db, 'profile_effect', effect) : null;
	if (effect !== null && effect !== 'none' && (!definition || !definition.enabled || definition.published !== 1 || definition.archived_at != null)) {
		return json({error: 'unknown effect'}, 400);
	}
	if (typeof effect === 'string' && DISABLED_EFFECT_IDS.has(effect)) return json({error: 'effect unavailable'}, 400);
	if (
		typeof effect === 'string' &&
		definition?.premium_required &&
		!caller.isPremium &&
		!hasPremiumBadge(badgeDb.lookup([userId])[userId])
	) {
		return json({error: 'premium required'}, 403);
	}
	if (typeof effect === 'string' && definition?.assignment_required && !listAssignedCosmeticIds(db, 'profile_effect', userId, 'user').includes(effect)) {
		return json({error: 'assignment required'}, 403);
	}
	if (!allowWrite(userId)) return json({error: 'slow down'}, 429);
	if (effect === null) deleteEffect.run(userId);
	else upsertEffect.run(userId, effect, Date.now());
	return json({user_id: userId, effect});
}

function getFrames(url: URL): Response {
	const ids = parseIds(url);
	if (ids instanceof Response) return ids;
	if (ids.length === 0) return json({});
	const rows = db
		.query(`SELECT user_id, frame FROM profile_frames WHERE user_id IN (${ids.map(() => '?').join(',')})`)
		.all(...ids) as Array<{user_id: string; frame: string}>;
	const result: Record<string, string> = {};
	for (const row of rows) {
		if (REMOVED_ANGELIC_EFFECT_ID_SET.has(row.frame)) continue;
		if (row.frame === 'none') {
			result[row.user_id] = 'none';
			continue;
		}
		const definition = findCosmetic(db, 'avatar_frame', row.frame);
		if (!definition?.enabled || definition.published !== 1 || definition.archived_at != null) continue;
		if (definition.assignment_required && !listAssignedCosmeticIds(db, 'avatar_frame', row.user_id, 'user').includes(row.frame)) continue;
		result[row.user_id] = row.frame;
	}
	return json(result);
}

async function putOwnFrame(request: Request): Promise<Response> {
	const caller = await resolveCaller(request.headers.get('authorization'), request.headers.get('x-forwarded-for'));
	if (!caller) return json({error: 'unauthorized'}, 401);
	const userId = caller.userId;
	let body: {frame?: unknown};
	try {
		body = (await request.json()) as {frame?: unknown};
	} catch {
		return json({error: 'invalid json'}, 400);
	}
	const frame = body?.frame;
	if (typeof frame === 'string' && REMOVED_ANGELIC_EFFECT_ID_SET.has(frame)) return json({error: 'unknown frame'}, 400);
	const definition = typeof frame === 'string' && frame !== 'none' ? findCosmetic(db, 'avatar_frame', frame) : null;
	if (frame !== null && frame !== 'none' && (!definition || !definition.enabled || definition.published !== 1 || definition.archived_at != null)) {
		return json({error: 'unknown frame'}, 400);
	}
	if (
		typeof frame === 'string' &&
		definition?.premium_required &&
		!caller.isPremium &&
		!hasPremiumBadge(badgeDb.lookup([userId])[userId])
	) {
		return json({error: 'premium required'}, 403);
	}
	if (typeof frame === 'string' && definition?.assignment_required && !listAssignedCosmeticIds(db, 'avatar_frame', userId, 'user').includes(frame)) {
		return json({error: 'assignment required'}, 403);
	}
	if (!allowWrite(userId)) return json({error: 'slow down'}, 429);
	if (frame === null) deleteFrame.run(userId);
	else upsertFrame.run(userId, frame, Date.now());
	return json({user_id: userId, frame});
}

const FRAME_ASSET = /^\/frame-assets\/([a-z_]+)\/([a-z0-9_-]+)\.(webp|png)$/;

async function getFrameAsset(pathname: string): Promise<Response> {
	const match = FRAME_ASSET.exec(pathname);
	if (!match || !FRAME_IDS.has(match[1])) return json({error: 'not found'}, 404);
	const file = Bun.file(`${FRAME_ASSET_DIR}/${match[1]}/${match[2]}.${match[3]}`);
	if (!(await file.exists())) return json({error: 'not found'}, 404);
	return new Response(file, {
		headers: {'Content-Type': `image/${match[3]}`, 'Cache-Control': 'public, max-age=86400'},
	});
}

const EFFECT_ASSET = /^\/effect-assets\/([a-z_]+)\/([a-z0-9_-]+)\.(mp4|webm|webp)$/;
const EFFECT_ASSET_TYPES: Record<string, string> = {mp4: 'video/mp4', webm: 'video/webm', webp: 'image/webp'};

/** Video effect artwork. Honours single byte ranges, which Safari needs before it will play a video. */
async function getEffectAsset(request: Request, pathname: string): Promise<Response> {
	const match = EFFECT_ASSET.exec(pathname);
	if (!match || !EFFECT_IDS.has(match[1])) return json({error: 'not found'}, 404);
	const file = Bun.file(`${EFFECT_ASSET_DIR}/${match[1]}/${match[2]}.${match[3]}`);
	if (!(await file.exists())) return json({error: 'not found'}, 404);
	const headers: Record<string, string> = {
		'Content-Type': EFFECT_ASSET_TYPES[match[3]],
		'Cache-Control': 'public, max-age=86400',
		'Accept-Ranges': 'bytes',
	};
	const size = file.size;
	const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
	if (range && (range[1] || range[2])) {
		let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
		let end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
		if (start >= size || start > end) {
			return new Response(null, {status: 416, headers: {...headers, 'Content-Range': `bytes */${size}`}});
		}
		start = Math.max(0, start);
		end = Math.max(start, end);
		return new Response(file.slice(start, end + 1), {
			status: 206,
			headers: {...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1)},
		});
	}
	return new Response(file, {headers});
}

function parseIds(url: URL): Array<string> | Response {
	const ids = [
		...new Set(
			(url.searchParams.get('ids') ?? '')
				.split(',')
				.map((id) => id.trim())
				.filter((id) => SNOWFLAKE.test(id)),
		),
	];
	if (ids.length > MAX_IDS) return json({error: `at most ${MAX_IDS} ids`}, 400);
	return ids;
}

function getBadges(url: URL): Response {
	const ids = parseIds(url);
	if (ids instanceof Response) return ids;
		return json(badgeDb.lookup(ids));
}

const COSMETIC_KINDS = new Set<CosmeticKind>(['badge', 'avatar_frame', 'profile_effect']);
const COSMETIC_SLUG = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;

function catalogVersion(kind: CosmeticKind): string {
	const row = db
		.query('SELECT count(*) AS count, coalesce(max(updated_at), 0) AS updated_at FROM cosmetic_catalog WHERE kind = ? AND archived_at IS NULL AND published = 1')
		.get(kind) as {count: number; updated_at: number};
	const assets = db.query(`
		SELECT c.id, a.role, a.version, a.sha256
		FROM cosmetic_catalog c LEFT JOIN cosmetic_assets a ON a.cosmetic_internal_id = c.internal_id AND a.is_current = 1
		WHERE c.kind = ? AND c.archived_at IS NULL AND c.published = 1
		ORDER BY c.id, a.role
	`).all(kind) as Array<{id: string; role: string | null; version: number | null; sha256: string | null}>;
	const assetVersion = createHash('sha256').update(assets.map(({id, role, version, sha256}) => `${id}:${role ?? ''}:${version ?? ''}:${sha256 ?? ''}`).join('\n')).digest('hex').slice(0, 16);
	return `${row.count}-${row.updated_at}-${assetVersion}`;
}

function cosmeticResponse(record: ReturnType<typeof findCosmetic>) {
	if (!record) return null;
	return {
		id: record.id,
		kind: record.kind,
		name: record.name,
		description: record.description,
		collection: record.collection,
		sort_order: record.sort_order,
		enabled: record.enabled === 1,
		published: record.published === 1,
		premium_required: record.premium_required === 1,
		assignment_required: record.assignment_required === 1,
		renderer: record.renderer,
		renderer_config: JSON.parse(record.renderer_config_json),
		availability: JSON.parse(record.availability_json),
		metadata: JSON.parse(record.metadata_json),
		asset_version: record.asset_version,
		legacy_origin: record.legacy_origin,
		archived_at: record.archived_at,
		assets: listCosmeticAssets(db, record.internal_id),
	};
}

function getPublicCatalog(request: Request, kind: CosmeticKind): Response {
	const version = catalogVersion(kind);
	const etag = `W/"${kind}-${version}"`;
	if (request.headers.get('if-none-match') === etag) return new Response(null, {status: 304, headers: {ETag: etag, 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300'}});
	const catalogUrl = new URL(request.url);
	const rawLimit = Number(catalogUrl.searchParams.get('limit') ?? 100);
	const rawOffset = Number(catalogUrl.searchParams.get('offset') ?? 0);
	const limit = Math.max(1, Math.min(100, Number.isFinite(rawLimit) ? rawLimit : 100));
	const offset = Math.max(0, Number.isFinite(rawOffset) ? rawOffset : 0);
	const items = listCosmetics(db, kind, {limit, offset, enabledOnly: true}).map((record) => cosmeticResponse(record));
	const total = countCosmetics(db, kind, {enabledOnly: true});
	const unavailableIds = (db.query("SELECT id FROM cosmetic_catalog WHERE kind = ? AND internal_id LIKE 'builtin:%' AND (enabled = 0 OR published = 0 OR archived_at IS NOT NULL)").all(kind) as Array<{id: string}>).map(({id}) => id);
	return new Response(JSON.stringify({version, items, total, unavailable_ids: unavailableIds}), {
		headers: {'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300', ETag: etag},
	});
}

function getGuildBadges(url: URL): Response {
	const ids = parseIds(url);
	if (ids instanceof Response) return ids;
	if (ids.length === 0) return json({});
	const rows = db.query(`
		SELECT a.guild_id, c.id FROM guild_badge_assignments a
		JOIN cosmetic_catalog c ON c.internal_id = a.cosmetic_internal_id
		WHERE a.guild_id IN (${ids.map(() => '?').join(',')}) AND a.revoked_at IS NULL
			AND c.kind = 'badge' AND c.enabled = 1 AND c.published = 1 AND c.archived_at IS NULL
		ORDER BY c.sort_order, c.id
	`).all(...ids) as Array<{guild_id: string; id: string}>;
	const result: Record<string, Array<string>> = {};
	for (const row of rows) (result[row.guild_id] ??= []).push(row.id);
	return json(result);
}

async function getOwnCosmeticAssignments(request: Request, url: URL): Promise<Response> {
	const caller = await resolveCaller(request.headers.get('authorization'), request.headers.get('x-forwarded-for'));
	if (!caller) return json({error: 'unauthorized'}, 401);
	const kind = url.searchParams.get('kind');
	if (!kind || !COSMETIC_KINDS.has(kind as CosmeticKind)) return json({error: 'invalid kind'}, 400);
	return json({ids: listAssignedCosmeticIds(db, kind as CosmeticKind, caller.userId, 'user')});
}

async function handleCosmeticAdmin(request: Request, url: URL): Promise<Response> {
	const segments = url.pathname.split('/').filter(Boolean).slice(2);
	const actorId = internalActorId(request);
	if (actorId instanceof Response) return actorId;
	if (segments.length === 0 && request.method === 'GET') {
		const kind = url.searchParams.get('kind');
		if (!kind || !COSMETIC_KINDS.has(kind as CosmeticKind)) return json({error: 'invalid kind'}, 400);
		const filters = {
			includeArchived: url.searchParams.get('include_archived') === 'true',
			includeUnpublished: true,
			search: url.searchParams.get('search') ?? undefined,
		};
		const items = listCosmetics(db, kind as CosmeticKind, {
			...filters,
			limit: Number(url.searchParams.get('limit') ?? 50),
			offset: Number(url.searchParams.get('offset') ?? 0),
		}).map((record) => cosmeticResponse(record));
		const total = countCosmetics(db, kind as CosmeticKind, filters);
		return json({items, total});
	}
	if (segments.length === 0 && request.method === 'POST') {
		let body: CosmeticInput;
		try { body = (await request.json()) as CosmeticInput; } catch { return json({error: 'invalid json'}, 400); }
		if (!body || !COSMETIC_KINDS.has(body.kind) || !COSMETIC_SLUG.test(body.id) || typeof body.name !== 'string' || !body.name.trim() || typeof body.renderer !== 'string' || !isSafeCosmeticRenderer(body.kind, body.renderer, body.rendererConfig ?? {})) return json({error: 'invalid cosmetic or renderer configuration'}, 400);
		if (REMOVED_ANGELIC_EFFECT_ID_SET.has(body.id)) return json({error: 'invalid cosmetic or renderer configuration'}, 400);
		const existing = findCosmetic(db, body.kind, body.id);
		if (existing) return json({error: 'cosmetic already exists'}, 409);
		let record: ReturnType<typeof createCosmetic>;
		try {
			record = createCosmetic(db, body);
		} catch (error) {
			if (error instanceof CosmeticCatalogCapacityError) return json({error: error.message}, 400);
			throw error;
		}
		console.log(`cosmetics: ${actorId} created ${body.kind}/${body.id}`);
		return json({item: cosmeticResponse(record)}, 201);
	}
	const [kind, id, action, subject, subjectId] = segments;
	if (!COSMETIC_KINDS.has(kind as CosmeticKind) || !id || !COSMETIC_SLUG.test(id)) return json({error: 'not found'}, 404);
	const cosmeticKind = kind as CosmeticKind;
	const current = findCosmetic(db, cosmeticKind, id);
	if (!current) return json({error: 'not found'}, 404);
	if (REMOVED_ANGELIC_EFFECT_ID_SET.has(id)) return json({error: 'not found'}, 404);
	if (request.method === 'GET' && segments.length === 2) return json({item: cosmeticResponse(current)});
	if (request.method === 'PATCH' && segments.length === 2) {
		let body: Partial<CosmeticInput>;
		try { body = (await request.json()) as Partial<CosmeticInput>; } catch { return json({error: 'invalid json'}, 400); }
		if (body.id !== undefined || body.kind !== undefined) return json({error: 'id and kind are immutable'}, 400);
		const renderer = body.renderer ?? current.renderer;
		const rendererConfig = body.rendererConfig ?? (JSON.parse(current.renderer_config_json) as Record<string, unknown>);
		if (!isSafeCosmeticRenderer(cosmeticKind, renderer, rendererConfig)) {
			return json({error: 'invalid renderer configuration'}, 400);
		}
		const updated = updateCosmetic(db, cosmeticKind, id, body);
		return json({item: cosmeticResponse(updated)});
	}
	if (request.method === 'POST' && segments.length === 3 && (action === 'archive' || action === 'restore')) {
		if (!setCosmeticArchived(db, cosmeticKind, id, action === 'archive')) return json({error: 'not found'}, 404);
		return json({item: cosmeticResponse(findCosmetic(db, cosmeticKind, id))});
	}
	if (segments.length === 5 && action === 'assign' && (subject === 'user' || subject === 'guild')) {
		if (!SNOWFLAKE.test(subjectId) || (subject === 'guild' && cosmeticKind !== 'badge')) return json({error: 'invalid assignment target'}, 400);
		const now = Date.now();
		const table = subject === 'user' ? 'cosmetic_user_assignments' : 'guild_badge_assignments';
		const idColumn = subject === 'user' ? 'user_id' : 'guild_id';
		if (request.method === 'POST') {
			db.query(`INSERT INTO ${table} (cosmetic_internal_id, ${idColumn}, assigned_at, assigned_by, source) SELECT ?, ?, ?, ?, 'admin' WHERE NOT EXISTS (SELECT 1 FROM ${table} WHERE cosmetic_internal_id = ? AND ${idColumn} = ? AND revoked_at IS NULL)`).run(current.internal_id, subjectId, now, actorId, current.internal_id, subjectId);
		} else if (request.method === 'DELETE') {
			db.query(`UPDATE ${table} SET revoked_at = ? WHERE cosmetic_internal_id = ? AND ${idColumn} = ? AND revoked_at IS NULL`).run(now, current.internal_id, subjectId);
			if (cosmeticKind === 'badge' && subject === 'user') badgeDb.revoke(subjectId, id);
		} else return json({error: 'method not allowed'}, 405);
		return json({success: true, assigned: request.method === 'POST'});
	}
	return json({error: 'not found'}, 404);
}

async function handleCosmeticAssetMetadata(request: Request, url: URL): Promise<Response> {
	const actorId = internalActorId(request);
	if (actorId instanceof Response) return actorId;
	const [, , , kind, id] = url.pathname.split('/');
	if (!COSMETIC_KINDS.has(kind as CosmeticKind) || !id) return json({error: 'not found'}, 404);
	const record = findCosmetic(db, kind as CosmeticKind, id);
	if (!record) return json({error: 'not found'}, 404);
	let body: Record<string, unknown>;
	try { body = (await request.json()) as Record<string, unknown>; } catch { return json({error: 'invalid json'}, 400); }
	if (
		typeof body.asset_id !== 'string' || typeof body.role !== 'string' || !/^[a-z0-9_-]{1,32}$/.test(body.role) ||
		typeof body.storage_key !== 'string' || !body.storage_key.startsWith(`cosmetics/${kind}/${id}/${body.role}/`) ||
		typeof body.original_filename !== 'string' || typeof body.mime_type !== 'string' ||
		typeof body.file_size !== 'number' || !Number.isInteger(body.file_size) || body.file_size < 1 || body.file_size > 32 * 1024 * 1024 ||
		typeof body.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(body.sha256) ||
		typeof body.version !== 'number' || !Number.isInteger(body.version) || body.version < 1
	) return json({error: 'invalid asset metadata'}, 400);
	const validImage = body.mime_type === 'image/png' || body.mime_type === 'image/webp';
	const validVideo = body.mime_type === 'video/webm' || body.mime_type === 'video/mp4';
	const rendererConfig = JSON.parse(record.renderer_config_json) as Record<string, unknown>;
	const configuredRoles = Array.isArray(rendererConfig.pieces)
		? rendererConfig.pieces.map((piece) => piece && typeof piece === 'object' ? (piece as Record<string, unknown>).role : null)
		: [];
	const allowed = kind === 'badge'
		? validImage && ['icon', 'icon_64', 'icon_128', 'badge'].includes(body.role)
		: record.renderer === 'video_frame' || record.renderer === 'video_effect'
			? (body.role === 'poster' && validImage) || (['webm_loop', 'mp4_loop'].includes(body.role) && validVideo)
			: validImage && (['thumbnail', 'preview', 'icon'].includes(body.role) || configuredRoles.includes(body.role));
	const extension = body.mime_type === 'image/png' ? 'png' : body.mime_type === 'image/webp' ? 'webp' : body.mime_type === 'video/webm' ? 'webm' : body.mime_type === 'video/mp4' ? 'mp4' : '';
	if (!allowed || !body.storage_key.endsWith(`/${body.sha256}.${extension}`)) return json({error: 'asset role, media type, or content hash is invalid'}, 400);
	insertCosmeticAsset(db, {
		asset_id: body.asset_id,
		cosmetic_internal_id: record.internal_id,
		role: body.role,
		storage_key: body.storage_key,
		original_filename: body.original_filename.slice(0, 255),
		mime_type: body.mime_type,
		file_size: body.file_size,
		sha256: body.sha256,
		width: typeof body.width === 'number' ? body.width : null,
		height: typeof body.height === 'number' ? body.height : null,
		duration_ms: typeof body.duration_ms === 'number' ? body.duration_ms : null,
		version: body.version,
	});
	db.query('UPDATE cosmetic_catalog SET asset_version = ?, updated_at = ? WHERE internal_id = ?').run(body.version, Date.now(), record.internal_id);
	console.log(`cosmetics: ${actorId} uploaded ${kind}/${id}/${body.role}`);
	return json({assets: listCosmeticAssets(db, record.internal_id)});
}

async function requireAdmin(request: Request): Promise<Caller | Response> {
	const caller = await resolveCaller(request.headers.get('authorization'), request.headers.get('x-forwarded-for'));
	if (!caller) return json({error: 'unauthorized'}, 401);
	if (!caller.isAdmin) return json({error: 'forbidden'}, 403);
	if (!allowWrite(caller.userId)) return json({error: 'slow down'}, 429);
	return caller;
}

function internalActorId(request: Request): string | Response {
	const token = request.headers.get('x-sidra-profile-service-token') ?? '';
	const provided = Buffer.from(token);
	const expected = Buffer.from(PROFILE_SERVICE_TOKEN);
	if (expected.length < 32 || provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
		return json({error: 'unauthorized'}, 401);
	}
	const actorId = request.headers.get('x-sidra-actor-id') ?? '';
	if (!SNOWFLAKE.test(actorId)) return json({error: 'invalid actor'}, 400);
	if (!allowWrite(actorId)) return json({error: 'slow down'}, 429);
	return actorId;
}

async function handleBadgeWrite(request: Request, userId: string, badgeId: string | null): Promise<Response> {
	if (!SNOWFLAKE.test(userId)) return json({error: 'bad user id'}, 400);
	const caller = await requireAdmin(request);
	if (caller instanceof Response) return caller;
	if (badgeId == null) {
		let body: {badges?: unknown};
		try {
			body = (await request.json()) as {badges?: unknown};
		} catch {
			return json({error: 'invalid json'}, 400);
		}
		if (!Array.isArray(body?.badges) || body.badges.some((id) => typeof id !== 'string' || !badgeDb.validIds().has(id))) {
			return json({error: 'unknown badge'}, 400);
		}
		badgeDb.set(userId, body.badges as Array<string>);
	} else {
		if (!badgeDb.validIds().has(badgeId)) return json({error: 'unknown badge'}, 400);
		if (request.method === 'POST') badgeDb.grant(userId, badgeId);
		else badgeDb.revoke(userId, badgeId);
	}
	console.log(`badges: ${caller.userId} ${request.method} ${userId} ${badgeId ?? '(set)'}`);
	return json({user_id: userId, badges: badgeDb.lookup([userId])[userId] ?? []});
}

const BADGE_WRITE = /^\/badges\/(\d{1,20})(?:\/([a-z_]+))?$/;

Bun.serve({
	hostname: process.env.HOST || "0.0.0.0",
	port: PORT,
	async fetch(request) {
		const url = new URL(request.url);
		if (request.method === 'OPTIONS') return handlePreflight(request);
		try {
			if (url.pathname === '/health') return withClientCors(request, new Response('ok'));
			const catalogMatch = /^\/catalog\/(badge|avatar_frame|profile_effect)$/.exec(url.pathname);
			if (catalogMatch && request.method === 'GET') {
				return withClientCors(request, getPublicCatalog(request, catalogMatch[1] as CosmeticKind));
			}
			if (url.pathname === '/guild-badges' && request.method === 'GET') return withClientCors(request, getGuildBadges(url));
			if (url.pathname === '/cosmetics/@me/assignments' && request.method === 'GET') {
				return withClientCors(request, await getOwnCosmeticAssignments(request, url));
			}
			if (url.pathname === '/internal/cosmetics' || url.pathname.startsWith('/internal/cosmetics/')) {
				return withClientCors(request, await handleCosmeticAdmin(request, url));
			}
			if (url.pathname.startsWith('/internal/cosmetic-assets/') && request.method === 'POST') {
				return withClientCors(request, await handleCosmeticAssetMetadata(request, url));
			}
			if (url.pathname === '/effects' && request.method === 'GET') return withClientCors(request, getEffects(url));
			if (url.pathname === '/effects/@me' && request.method === 'PUT') {
				return withClientCors(request, await putOwnEffect(request));
			}
			if (url.pathname === '/frames' && request.method === 'GET') return withClientCors(request, getFrames(url));
			if (url.pathname === '/frames/@me' && request.method === 'PUT') {
				return withClientCors(request, await putOwnFrame(request));
			}
			if (url.pathname.startsWith('/frame-assets/') && request.method === 'GET') {
				return withClientCors(request, await getFrameAsset(url.pathname));
			}
			if (url.pathname.startsWith('/effect-assets/') && (request.method === 'GET' || request.method === 'HEAD')) {
				return withClientCors(request, await getEffectAsset(request, url.pathname));
			}
			if (url.pathname === '/badges' && request.method === 'GET') return withClientCors(request, getBadges(url));
			if (url.pathname === '/badges/@me/manage' && request.method === 'GET') {
				const caller = await resolveCaller(
					request.headers.get('authorization'),
					request.headers.get('x-forwarded-for'),
				);
				return withClientCors(request, json({can_manage: caller?.isAdmin ?? false}));
			}
			const badgeWrite = BADGE_WRITE.exec(url.pathname);
			if (badgeWrite) {
				const [, userId, badgeId] = badgeWrite;
				if (!badgeId && request.method === 'PUT') {
					return withClientCors(request, await handleBadgeWrite(request, userId, null));
				}
				if (badgeId && (request.method === 'POST' || request.method === 'DELETE')) {
					return withClientCors(request, await handleBadgeWrite(request, userId, badgeId));
				}
			}
			return withClientCors(request, json({error: 'not found'}, 404));
		} catch (error) {
			console.error(error);
			return withClientCors(request, json({error: 'internal error'}, 500));
		}
	},
});

console.log(`sidra-svc listening on :${PORT} (${EFFECT_IDS.size} effects, ${PREMIUM_EFFECT_IDS.size} premium, ${FRAME_IDS.size} frames, ${catalogBadgeOrder(db).length} badges)`);
