// SPDX-License-Identifier: AGPL-3.0-or-later

import {activityPubKeyId, buildActivityPubActor, buildActivityPubOutbox, buildWebFinger} from '@app/api/activity_pub/ActivityPub';
import {describe, expect, it} from 'vitest';

const API_PUBLIC = 'https://chat.onsidra.com/api/';

describe('ActivityPub documents', () => {
	it('publishes the signing key under its actor key ID', () => {
		const actor = buildActivityPubActor(API_PUBLIC, '-----BEGIN PUBLIC KEY-----\nkey\n-----END PUBLIC KEY-----');
		expect(actor.id).toBe('https://chat.onsidra.com/api/activitypub/actor');
		expect(actor.publicKey).toEqual({
			id: activityPubKeyId(API_PUBLIC),
			owner: actor.id,
			publicKeyPem: '-----BEGIN PUBLIC KEY-----\nkey\n-----END PUBLIC KEY-----',
		});
		expect(actor.type).toBe('Application');
	});

	it('advertises an empty outbox and resolves only its own WebFinger resource', () => {
		expect(buildActivityPubOutbox(API_PUBLIC).totalItems).toBe(0);
		expect(buildWebFinger(API_PUBLIC, 'acct:chat.onsidra.com@chat.onsidra.com')).not.toBeNull();
		expect(buildWebFinger(API_PUBLIC, 'acct:someone-else@example.com')).toBeNull();
	});
});
