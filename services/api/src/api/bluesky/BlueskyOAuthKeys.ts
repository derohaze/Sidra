// SPDX-License-Identifier: AGPL-3.0-or-later

import {readFile} from 'node:fs/promises';
import {isAbsolute} from 'node:path';
import type {BlueskyOAuthKeyConfig} from '@app/api/config/APIConfig';
import {JoseKey} from '@atproto/jwk-jose';

export async function loadSigningKey(config: BlueskyOAuthKeyConfig, index: number): Promise<JoseKey> {
	const field = `Bluesky OAuth keys[${index}]`;
	let keyData = config.private_key;
	if (keyData == null) {
		const keyPath = config.private_key_path;
		if (!keyPath) {
			throw new Error(`${field} requires private_key or private_key_path`);
		}
		if (typeof keyPath !== 'string' || !isAbsolute(keyPath)) {
			throw new Error(`${field}.private_key_path must be absolute`);
		}
		try {
			keyData = await readFile(keyPath, 'utf-8');
		} catch {
			throw new Error(`${field}.private_key_path could not be read`);
		}
	}
	let key: JoseKey;
	try {
		key = await JoseKey.fromImportable(keyData, config.kid);
	} catch {
		throw new Error(`${field} must contain valid PEM or JWK key material`);
	}
	try {
		if (!key.matches({usage: 'sign', alg: 'ES256'})) return key;
		const publicJwk = key.publicJwk;
		if (!publicJwk) {
			throw new Error(`${field} has no advertised public key`);
		}
		const publicKey = await JoseKey.fromJWK(publicJwk);
		const jwt = await key.createJwt({alg: 'ES256'}, {});
		await publicKey.verifyJwt(jwt);
	} catch {
		throw new Error(`${field} must support ES256 signing with its advertised public key`);
	}
	return key;
}
