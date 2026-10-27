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
import {BADGE_IDS, openBadgeDb} from './badges-db';

const PORT = Number(process.env.PORT ?? 3000);
const DATA_DIR = process.env.DATA_DIR ?? '/data';
const SIDRA_API_URL = (process.env.SIDRA_API_URL ?? 'http://api:8080').replace(/\/$/, '');
const SIDRA_ORIGIN = process.env.SIDRA_ORIGIN ?? 'http://localhost:3131';
const SIDRA_CLIENT_ORIGINS = new Set([
	new URL(SIDRA_ORIGIN).origin,
	'sidra-app://app',
	...(process.env.SIDRA_CLIENT_ORIGINS ?? '').split(',').map((origin) => origin.trim()).filter(Boolean),
]);
const SIDRA_CLIENT_METHODS = new Set(['GET', 'HEAD', 'PUT', 'POST', 'DELETE']);
const SIDRA_CLIENT_HEADERS = new Set(['authorization', 'content-type', 'range', 'x-forwarded-for']);

/** Keep in sync with PROFILE_EFFECTS in apps/web/src/features/user/components/profile_effects/registry.ts. */
const EFFECT_IDS = new Set(
	(
		process.env.SIDRA_EFFECT_IDS ??
		'spark_surge,sakura_drift,snowfall,ember,starlight,heartbeat,rainy_day,bubbles,confetti,glitch,synthwave,gilded_banner,' +
			'seraph,moonwing,halo_light,feather_fall,stardust_veil'
	)
		.split(',')
		.map((id) => id.trim())
		.filter(Boolean),
);
const VIDEO_FRAME_IDS = ['seraph', 'moonwing', 'halo_light', 'feather_fall', 'stardust_veil'] as const;
/**
 * Effects only premium users may pick (the "Angelic" collection). Keep in sync with PREMIUM_PROFILE_EFFECT_IDS in
 * apps/web/src/features/user/utils/ProfileEffectIds.ts.
 */
const PREMIUM_EFFECT_IDS = new Set(
	(process.env.SIDRA_PREMIUM_EFFECT_IDS ?? 'seraph,moonwing,halo_light,feather_fall,stardust_veil')
		.split(',')
		.map((id) => id.trim())
		.filter(Boolean),
);
/** Video effects are retired from the effect picker; their existing stored choices are exposed as frames below. */
const DISABLED_EFFECT_IDS = new Set(
	(process.env.SIDRA_DISABLED_EFFECT_IDS ?? VIDEO_FRAME_IDS.join(','))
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
	(process.env.SIDRA_FRAME_IDS ?? `starlit_sparkles,candle_drip,eclipse,rose_filigree,kitty_ears,${VIDEO_FRAME_IDS.join(',')}`)
		.split(',')
		.map((id) => id.trim())
		.filter(Boolean),
);
const PREMIUM_FRAME_IDS = new Set(
	(process.env.SIDRA_PREMIUM_FRAME_IDS ?? VIDEO_FRAME_IDS.join(','))
		.split(',')
		.map((id) => id.trim())
		.filter(Boolean),
);
const FRAME_ASSET_DIR = process.env.SIDRA_FRAME_ASSET_DIR ?? `${import.meta.dir}/../frames`;
const MAX_IDS = 200;
const SNOWFLAKE = /^\d{1,20}$/;

const db = new Database(`${DATA_DIR}/sidra.sqlite`, {create: true});
db.exec('PRAGMA journal_mode = WAL;');
db.exec(
	'CREATE TABLE IF NOT EXISTS profile_effects (user_id TEXT PRIMARY KEY, effect TEXT NOT NULL, updated_at INTEGER NOT NULL)',
);
const badgeDb = openBadgeDb(db);
const ADMIN_USER_IDS = new Set(
	(process.env.SIDRA_ADMIN_USER_IDS ?? '')
		.split(',')
		.map((id) => id.trim())
		.filter((id) => SNOWFLAKE.test(id)),
);
const ADMIN_ACLS = new Set(['*', 'user:update:flags']);
const upsertEffect = db.prepare(
	'INSERT INTO profile_effects (user_id, effect, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(user_id) DO UPDATE SET effect = ?2, updated_at = ?3',
);
const deleteEffect = db.prepare('DELETE FROM profile_effects WHERE user_id = ?1');
db.exec(
	'CREATE TABLE IF NOT EXISTS profile_frames (user_id TEXT PRIMARY KEY, frame TEXT NOT NULL, updated_at INTEGER NOT NULL)',
);
const upsertFrame = db.prepare(
	'INSERT INTO profile_frames (user_id, frame, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(user_id) DO UPDATE SET frame = ?2, updated_at = ?3',
);
const deleteFrame = db.prepare('DELETE FROM profile_frames WHERE user_id = ?1');

// --- auth: Authorization header → user id (cached briefly so a burst of saves costs one API call) ---

interface Caller {
	userId: string;
	isAdmin: boolean;
	isPremium: boolean;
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
		const caller = {userId, isAdmin, isPremium};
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
	const premiumRows = rows.filter((row) => PREMIUM_EFFECT_IDS.has(row.effect));
	const badges = premiumRows.length > 0 ? badgeDb.lookup(premiumRows.map((row) => row.user_id)) : {};
	for (const row of rows) {
		if (DISABLED_EFFECT_IDS.has(row.effect)) continue;
		if (PREMIUM_EFFECT_IDS.has(row.effect) && !hasPremiumBadge(badges[row.user_id])) continue;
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
	if (effect !== null && effect !== 'none' && !(typeof effect === 'string' && EFFECT_IDS.has(effect))) {
		return json({error: 'unknown effect'}, 400);
	}
	if (typeof effect === 'string' && DISABLED_EFFECT_IDS.has(effect)) return json({error: 'effect unavailable'}, 400);
	if (
		typeof effect === 'string' &&
		PREMIUM_EFFECT_IDS.has(effect) &&
		!caller.isPremium &&
		!hasPremiumBadge(badgeDb.lookup([userId])[userId])
	) {
		return json({error: 'premium required'}, 403);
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
	for (const row of rows) result[row.user_id] = row.frame;
	// Preserve users' old video-effect selections as frames without overwriting an explicit frame choice.
	const legacyRows = db
		.query(
			`SELECT user_id, effect FROM profile_effects WHERE user_id IN (${ids.map(() => '?').join(',')}) AND effect IN (${VIDEO_FRAME_IDS.map(() => '?').join(',')})`,
		)
		.all(...ids, ...VIDEO_FRAME_IDS) as Array<{user_id: string; effect: string}>;
	for (const row of legacyRows) {
		if (!(row.user_id in result)) result[row.user_id] = row.effect;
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
	if (frame !== null && frame !== 'none' && !(typeof frame === 'string' && FRAME_IDS.has(frame))) {
		return json({error: 'unknown frame'}, 400);
	}
	if (
		typeof frame === 'string' &&
		PREMIUM_FRAME_IDS.has(frame) &&
		!caller.isPremium &&
		!hasPremiumBadge(badgeDb.lookup([userId])[userId])
	) {
		return json({error: 'premium required'}, 403);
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

async function requireAdmin(request: Request): Promise<Caller | Response> {
	const caller = await resolveCaller(request.headers.get('authorization'), request.headers.get('x-forwarded-for'));
	if (!caller) return json({error: 'unauthorized'}, 401);
	if (!caller.isAdmin) return json({error: 'forbidden'}, 403);
	if (!allowWrite(caller.userId)) return json({error: 'slow down'}, 429);
	return caller;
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
		if (!Array.isArray(body?.badges) || body.badges.some((id) => typeof id !== 'string' || !BADGE_IDS.has(id))) {
			return json({error: 'unknown badge'}, 400);
		}
		badgeDb.set(userId, body.badges as Array<string>);
	} else {
		if (!BADGE_IDS.has(badgeId)) return json({error: 'unknown badge'}, 400);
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

console.log(`sidra-svc listening on :${PORT} (${EFFECT_IDS.size} effects, ${PREMIUM_EFFECT_IDS.size} premium, ${FRAME_IDS.size} frames, ${BADGE_IDS.size} badges)`);
