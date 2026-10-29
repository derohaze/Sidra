// SPDX-License-Identifier: AGPL-3.0-or-later

const ACTIVITY_STREAMS_CONTEXT = 'https://www.w3.org/ns/activitystreams';
const SECURITY_CONTEXT = 'https://w3id.org/security/v1';

export const ACTIVITY_PUB_CONTENT_TYPE = 'application/activity+json';
export const WEBFINGER_CONTENT_TYPE = 'application/jrd+json';

function actorUrl(apiPublic: string): string {
	return `${apiPublic.replace(/\/+$/u, '')}/activitypub/actor`;
}

export function activityPubKeyId(apiPublic: string): string {
	return `${actorUrl(apiPublic)}#main-key`;
}

export function buildActivityPubActor(apiPublic: string, publicKeyPem: string) {
	const id = actorUrl(apiPublic);
	const url = new URL(id);
	return {
		'@context': [ACTIVITY_STREAMS_CONTEXT, SECURITY_CONTEXT],
		id,
		type: 'Application',
		preferredUsername: url.hostname,
		inbox: `${id}/inbox`,
		outbox: `${id}/outbox`,
		manuallyApprovesFollowers: true,
		publicKey: {id: activityPubKeyId(apiPublic), owner: id, publicKeyPem},
	};
}

export function buildActivityPubOutbox(apiPublic: string) {
	const id = `${actorUrl(apiPublic)}/outbox`;
	return {'@context': ACTIVITY_STREAMS_CONTEXT, id, type: 'OrderedCollection', totalItems: 0, orderedItems: []};
}

export function buildWebFinger(apiPublic: string, resource: string | undefined) {
	const id = actorUrl(apiPublic);
	const url = new URL(id);
	const acct = `${url.hostname}@${url.host}`;
	const requested = resource?.trim() ?? '';
	if (requested.toLowerCase() !== `acct:${acct}`.toLowerCase() && requested !== id) return null;
	return {subject: `acct:${acct}`, links: [{rel: 'self', type: ACTIVITY_PUB_CONTENT_TYPE, href: id}]};
}
