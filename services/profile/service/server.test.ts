// SPDX-License-Identifier: AGPL-3.0-or-later

import {mkdtemp, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Database} from 'bun:sqlite';
import {expect, test} from 'bun:test';
import {createCosmetic, ensureCosmeticsSchema} from './cosmetics-db';

const ANGELIC_EFFECT_IDS = ['seraph', 'moonwing', 'halo_light', 'feather_fall', 'stardust_veil'] as const;
const PREMIUM_USER_ID = '100000000000000001';
const FREE_USER_ID = '100000000000000002';
const LEGACY_USER_ID = '100000000000000003';
const EXPLICIT_NONE_USER_ID = '100000000000000004';
const PROFILE_SERVICE_TOKEN = 'sidra-test-profile-service-token-0000000000000000000000000000';

test('removed Angelic cosmetics are purged and unavailable', async () => {
	const dataDir = await mkdtemp(join(tmpdir(), 'sidra-profile-frames-'));
	const legacyDb = new Database(join(dataDir, 'sidra.sqlite'));
	legacyDb.exec(`
		CREATE TABLE profile_effects (user_id TEXT PRIMARY KEY, effect TEXT NOT NULL, updated_at INTEGER NOT NULL);
		CREATE TABLE profile_frames (user_id TEXT PRIMARY KEY, frame TEXT NOT NULL, updated_at INTEGER NOT NULL);
	`);
	ensureCosmeticsSchema(legacyDb);
	for (const id of ANGELIC_EFFECT_IDS) {
		for (const kind of ['avatar_frame', 'profile_effect'] as const) {
			legacyDb.query(`
				INSERT INTO cosmetic_catalog (internal_id, id, kind, name, renderer, created_at, updated_at)
				VALUES (?, ?, ?, ?, ?, ?, ?)
			`).run(`builtin:${kind}:${id}`, id, kind, id, kind === 'avatar_frame' ? 'video_frame' : 'video_effect', Date.now(), Date.now());
		}
	}
	legacyDb.exec('CREATE TABLE user_badges (user_id TEXT NOT NULL, badge_id TEXT NOT NULL, granted_at INTEGER NOT NULL, PRIMARY KEY (user_id, badge_id))');
	legacyDb.query('INSERT INTO user_badges VALUES (?, ?, ?)').run(PREMIUM_USER_ID, 'subscriber', Date.now());
	legacyDb.query('INSERT INTO user_badges VALUES (?, ?, ?)').run(LEGACY_USER_ID, 'subscriber', Date.now());
	legacyDb.query('INSERT INTO profile_frames VALUES (?, ?, ?)').run(LEGACY_USER_ID, 'seraph', Date.now());
	legacyDb.query('INSERT INTO profile_effects VALUES (?, ?, ?)').run(PREMIUM_USER_ID, 'moonwing', Date.now());
	legacyDb.close();
	const api = Bun.serve({
		hostname: '127.0.0.1',
		port: 0,
		fetch(request) {
			const authorization = request.headers.get('authorization');
			const users: Record<string, {id: string; premium: boolean; perksDisabled: boolean}> = {
				'premium-session': {id: PREMIUM_USER_ID, premium: true, perksDisabled: false},
				'free-session': {id: FREE_USER_ID, premium: false, perksDisabled: false},
				'disabled-premium-session': {id: PREMIUM_USER_ID, premium: true, perksDisabled: true},
				'legacy-session': {id: LEGACY_USER_ID, premium: true, perksDisabled: false},
				'explicit-none-session': {id: EXPLICIT_NONE_USER_ID, premium: true, perksDisabled: false},
			};
			const user = authorization ? users[authorization] : undefined;
			if (!user) {
				return Response.json({error: 'unauthorized'}, {status: 401});
			}
			return Response.json({
				id: user.id,
				username: user.premium ? 'premium-user' : 'free-user',
				is_staff: false,
				acls: [],
				premium_type: user.premium ? 1 : 0,
				premium_perks_disabled: user.perksDisabled,
				traits: [],
			});
		},
	});
	const portProbe = Bun.serve({hostname: '127.0.0.1', port: 0, fetch: () => new Response()});
	const sidecarPort = portProbe.port;
	portProbe.stop(true);
	const sidecar = Bun.spawn([process.execPath, 'run', join(import.meta.dir, 'server.ts')], {
		stdout: 'ignore',
		stderr: 'inherit',
		env: {
			...process.env,
			PORT: String(sidecarPort),
			DATA_DIR: dataDir,
			SIDRA_API_URL: `http://127.0.0.1:${api.port}`,
			SIDRA_PROFILE_SERVICE_TOKEN: PROFILE_SERVICE_TOKEN,
			SIDRA_ORIGIN: 'http://localhost:3131',
			SIDRA_CLIENT_ORIGINS: 'http://localhost:3000,http://127.0.0.1:3000',
			SIDRA_EFFECT_IDS: ANGELIC_EFFECT_IDS.join(','),
			SIDRA_PREMIUM_EFFECT_IDS: ANGELIC_EFFECT_IDS.join(','),
			SIDRA_DISABLED_EFFECT_IDS: '',
			SIDRA_FRAME_IDS: 'starlit_sparkles,candle_drip,eclipse,rose_filigree,kitty_ears',
		},
	});

	try {
		let ready = false;
		for (let attempt = 0; attempt < 80 && !ready; attempt++) {
			ready = await fetch(`http://127.0.0.1:${sidecarPort}/health`).then(
				(response) => response.ok,
				() => false,
			);
			if (!ready) await Bun.sleep(50);
		}
		expect(ready).toBe(true);
		const publicCatalog = await fetch(`http://127.0.0.1:${sidecarPort}/catalog/badge`);
		expect(publicCatalog.status).toBe(200);
		for (const kind of ['avatar_frame', 'profile_effect']) {
			const catalog = await fetch(`http://127.0.0.1:${sidecarPort}/catalog/${kind}`).then((response) => response.json());
			expect(catalog.items.map((item: {id: string}) => item.id)).not.toEqual(expect.arrayContaining(ANGELIC_EFFECT_IDS));
			expect(catalog.unavailable_ids).not.toEqual(expect.arrayContaining(ANGELIC_EFFECT_IDS));
		}
		const publicGuildBadges = await fetch(`http://127.0.0.1:${sidecarPort}/guild-badges?ids=123456789012345678`);
		expect(publicGuildBadges.status).toBe(200);
		const privateAssignments = await fetch(`http://127.0.0.1:${sidecarPort}/cosmetics/@me/assignments?kind=badge`);
		expect(privateAssignments.status).toBe(401);
		const untrustedInternal = await fetch(`http://127.0.0.1:${sidecarPort}/internal/cosmetics?kind=badge`);
		expect(untrustedInternal.status).toBe(401);
		const trustedInternal = await fetch(`http://127.0.0.1:${sidecarPort}/internal/cosmetics?kind=badge`, {
			headers: {'x-sidra-profile-service-token': PROFILE_SERVICE_TOKEN, 'x-sidra-actor-id': PREMIUM_USER_ID},
		});
		expect(trustedInternal.status).toBe(200);
		const internalAdminHeaders = {
			'x-sidra-profile-service-token': PROFILE_SERVICE_TOKEN,
			'x-sidra-actor-id': PREMIUM_USER_ID,
			'Content-Type': 'application/json',
		};
		const catalogDb = new Database(join(dataDir, 'sidra.sqlite'));
		ensureCosmeticsSchema(catalogDb);
		for (let index = 0; index < 100; index++) {
			createCosmetic(catalogDb, {id: `capacity_${index}`, kind: 'badge', name: `Capacity ${index}`, renderer: 'badge_icon'});
		}
		catalogDb.close();
		const overflow = await fetch(`http://127.0.0.1:${sidecarPort}/internal/cosmetics`, {
			method: 'POST',
			headers: internalAdminHeaders,
			body: JSON.stringify({id: 'capacity_overflow', kind: 'badge', name: 'Capacity overflow', renderer: 'badge_icon'}),
		});
		expect(overflow.status).toBe(400);
		const catalogEtag = async () =>
			(await fetch(`http://127.0.0.1:${sidecarPort}/catalog/badge`)).headers.get('etag');
		let beforeUpload = await catalogEtag();
		for (const [version, sha256] of [[1, 'a'.repeat(64)], [2, 'b'.repeat(64)]] as const) {
			const uploaded = await fetch(`http://127.0.0.1:${sidecarPort}/internal/cosmetic-assets/badge/staff`, {
				method: 'POST',
				headers: {
					'x-sidra-profile-service-token': PROFILE_SERVICE_TOKEN,
					'x-sidra-actor-id': PREMIUM_USER_ID,
					'Content-Type': 'application/json',
				},
				body: JSON.stringify({
					asset_id: `test-asset-${version}`,
					role: 'icon',
					storage_key: `cosmetics/badge/staff/icon/${sha256}.png`,
					original_filename: 'badge.png',
					mime_type: 'image/png',
					file_size: 9,
					sha256,
					version,
				}),
			});
			expect(uploaded.status).toBe(200);
			const afterUpload = await catalogEtag();
			expect(afterUpload).not.toBe(beforeUpload);
			beforeUpload = afterUpload;
		}
		const preflight = await fetch(`http://127.0.0.1:${sidecarPort}/frames/@me`, {
			method: 'OPTIONS',
			headers: {
				Origin: 'http://localhost:3000',
				'Access-Control-Request-Method': 'PUT',
				'Access-Control-Request-Headers': 'authorization,content-type',
			},
		});
		expect(preflight.status).toBe(204);
		expect(preflight.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');
		const untrustedPreflight = await fetch(`http://127.0.0.1:${sidecarPort}/frames/@me`, {
			method: 'OPTIONS',
			headers: {
				Origin: 'http://untrusted.example',
				'Access-Control-Request-Method': 'PUT',
				'Access-Control-Request-Headers': 'authorization,content-type',
			},
		});
		expect(untrustedPreflight.status).toBe(403);

		for (const effect of ANGELIC_EFFECT_IDS) {
			const response = await fetch(`http://127.0.0.1:${sidecarPort}/effects/@me`, {
				method: 'PUT',
				headers: {
					Authorization: 'premium-session',
					'Content-Type': 'application/json',
					Origin: 'http://localhost:3000',
				},
				body: JSON.stringify({effect}),
			});
			expect(response.status).toBe(400);
			expect(response.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');

			const denied = await fetch(`http://127.0.0.1:${sidecarPort}/effects/@me`, {
				method: 'PUT',
				headers: {Authorization: 'free-session', 'Content-Type': 'application/json'},
				body: JSON.stringify({effect}),
			});
			expect(denied.status).toBe(400);

			const asset = await fetch(`http://127.0.0.1:${sidecarPort}/effect-assets/${effect}/loop.webm`, {
				method: 'GET',
				headers: {Range: 'bytes=0-0'},
			});
			expect(asset.status).toBe(404);
		}

		const saved = await fetch(`http://127.0.0.1:${sidecarPort}/effects?ids=${PREMIUM_USER_ID}`);
		expect(await saved.json()).toEqual({});

		const explicitNone = await fetch(`http://127.0.0.1:${sidecarPort}/frames/@me`, {
			method: 'PUT',
			headers: {Authorization: 'explicit-none-session', 'Content-Type': 'application/json'},
			body: JSON.stringify({frame: 'none'}),
		});
		expect(explicitNone.status).toBe(200);

		const perksDisabled = await fetch(`http://127.0.0.1:${sidecarPort}/effects/@me`, {
			method: 'PUT',
			headers: {Authorization: 'disabled-premium-session', 'Content-Type': 'application/json'},
			body: JSON.stringify({effect: 'seraph'}),
		});
		expect(perksDisabled.status).toBe(400);

		const legacyChoices = await fetch(`http://127.0.0.1:${sidecarPort}/frames?ids=${LEGACY_USER_ID},${EXPLICIT_NONE_USER_ID}`);
		expect(await legacyChoices.json()).toEqual({[EXPLICIT_NONE_USER_ID]: 'none'});

		const legacyEffectChoice = await fetch(
			`http://127.0.0.1:${sidecarPort}/effects?ids=${LEGACY_USER_ID},${EXPLICIT_NONE_USER_ID}`,
		);
		expect(await legacyEffectChoice.json()).toEqual({});
	} finally {
		if (sidecar.exitCode === null) {
			sidecar.kill();
			await sidecar.exited;
		}
		api.stop(true);
		await rm(dataDir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
	}
});
