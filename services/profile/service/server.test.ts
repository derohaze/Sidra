// SPDX-License-Identifier: AGPL-3.0-or-later

import {mkdtemp, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {expect, test} from 'bun:test';

const VIDEO_FRAME_IDS = ['seraph', 'moonwing', 'halo_light', 'feather_fall', 'stardust_veil'] as const;
const PREMIUM_USER_ID = '100000000000000001';
const FREE_USER_ID = '100000000000000002';
const LEGACY_USER_ID = '100000000000000003';
const EXPLICIT_NONE_USER_ID = '100000000000000004';

test('premium video frames save, render outside the card, and preserve old effect choices', async () => {
	const dataDir = await mkdtemp(join(tmpdir(), 'sidra-profile-frames-'));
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
			SIDRA_ORIGIN: 'http://localhost:3131',
			SIDRA_CLIENT_ORIGINS: 'http://localhost:3000,http://127.0.0.1:3000',
			SIDRA_EFFECT_IDS: VIDEO_FRAME_IDS.join(','),
			SIDRA_PREMIUM_EFFECT_IDS: VIDEO_FRAME_IDS.join(','),
			SIDRA_DISABLED_EFFECT_IDS: '',
			SIDRA_FRAME_IDS: `starlit_sparkles,candle_drip,eclipse,rose_filigree,kitty_ears,${VIDEO_FRAME_IDS.join(',')}`,
			SIDRA_PREMIUM_FRAME_IDS: VIDEO_FRAME_IDS.join(','),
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

		for (const frame of VIDEO_FRAME_IDS) {
			const response = await fetch(`http://127.0.0.1:${sidecarPort}/frames/@me`, {
				method: 'PUT',
				headers: {
					Authorization: 'premium-session',
					'Content-Type': 'application/json',
					Origin: 'http://localhost:3000',
				},
				body: JSON.stringify({frame}),
			});
			expect(response.status).toBe(200);
			expect(response.headers.get('access-control-allow-origin')).toBe('http://localhost:3000');

			const denied = await fetch(`http://127.0.0.1:${sidecarPort}/frames/@me`, {
				method: 'PUT',
				headers: {Authorization: 'free-session', 'Content-Type': 'application/json'},
				body: JSON.stringify({frame}),
			});
			expect(denied.status).toBe(403);

			const asset = await fetch(`http://127.0.0.1:${sidecarPort}/effect-assets/${frame}/loop.webm`, {
				method: 'GET',
				headers: {Range: 'bytes=0-0'},
			});
			expect(asset.status).toBe(206);
			expect(asset.headers.get('content-type')).toBe('video/webm');
			expect(asset.headers.get('content-length')).toBe('1');
			await asset.body?.cancel();
		}

		const saved = await fetch(`http://127.0.0.1:${sidecarPort}/frames?ids=${PREMIUM_USER_ID}`);
		expect(await saved.json()).toEqual({[PREMIUM_USER_ID]: VIDEO_FRAME_IDS.at(-1)});

		const legacyEffect = await fetch(`http://127.0.0.1:${sidecarPort}/effects/@me`, {
			method: 'PUT',
			headers: {Authorization: 'legacy-session', 'Content-Type': 'application/json'},
			body: JSON.stringify({effect: 'seraph'}),
		});
		expect(legacyEffect.status).toBe(200);

		const explicitNone = await fetch(`http://127.0.0.1:${sidecarPort}/frames/@me`, {
			method: 'PUT',
			headers: {Authorization: 'explicit-none-session', 'Content-Type': 'application/json'},
			body: JSON.stringify({frame: 'none'}),
		});
		expect(explicitNone.status).toBe(200);

		const perksDisabled = await fetch(`http://127.0.0.1:${sidecarPort}/frames/@me`, {
			method: 'PUT',
			headers: {Authorization: 'disabled-premium-session', 'Content-Type': 'application/json'},
			body: JSON.stringify({frame: 'seraph'}),
		});
		expect(perksDisabled.status).toBe(403);

		const legacyChoices = await fetch(`http://127.0.0.1:${sidecarPort}/frames?ids=${LEGACY_USER_ID},${EXPLICIT_NONE_USER_ID}`);
		expect(await legacyChoices.json()).toEqual({[LEGACY_USER_ID]: 'seraph', [EXPLICIT_NONE_USER_ID]: 'none'});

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
