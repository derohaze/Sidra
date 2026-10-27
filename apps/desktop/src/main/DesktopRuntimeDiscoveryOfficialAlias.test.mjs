// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from 'node:assert/strict';
import {beforeEach, describe, test} from 'node:test';
import {installElectronStub, installTestModuleStub} from './LocalAppTestSupport.test.mjs';

const NETWORK_KEY = '__sidraDesktopDiscoveryAliasTestNetwork__';
const network = {served: new Map(), fetched: [], anchored: []};
globalThis[NETWORK_KEY] = network;

const app = {isPackaged: false};
installElectronStub({app});
installTestModuleStub(
	'@electron/main/SelectedInstanceFetch',
	`const network = globalThis[${JSON.stringify(NETWORK_KEY)}];
	export function getDesktopSelectedInstanceClient() {
		return {
			async fetch({url, expectedOrigin}) {
				network.fetched.push({url, expectedOrigin});
				const document = network.served.get(new URL(url).origin);
				if (document === undefined || !url.endsWith('/.well-known/sidra')) {
					return {ok: false, status: 404, headers: {}, body: null};
				}
				return {
					ok: true,
					status: 200,
					headers: {'content-type': 'application/json'},
					body: Buffer.from(JSON.stringify(document), 'utf8'),
				};
			},
		};
	}`,
);
installTestModuleStub(
	'@electron/main/DesktopOutboundHTTP',
	`const network = globalThis[${JSON.stringify(NETWORK_KEY)}];
	export const DesktopAddressRequirement = Object.freeze({ANY: 'any', PUBLIC: 'public'});
	export const requireDesktopHTTPOrigin = (value) => new URL(value).origin;
	export const isDesktopHostResolutionFailure = () => false;
	export function getDesktopOutboundHTTP() {
		return {
			async registerAnchoredOrigins(request) {
				network.anchored.push(request);
				return 'public';
			},
		};
	}`,
);

const {desktopRuntimeInitialInput, resolveDesktopRuntimePlan} = await import('@electron/main/DesktopRuntimeDiscovery');
const {BUILD_CHANNEL} = await import('@electron/common/BuildChannel');
const {CHANNEL_APP_URLS} = await import('@electron/common/Constants');
const {DEPLOYED_OFFICIAL_DOCUMENT} = await import('@sidra/instance_bootstrap/src/__tests__/DiscoveryFixtures');

function officialDocument(clientOrigin) {
	return {
		...DEPLOYED_OFFICIAL_DOCUMENT,
		endpoints: {
			...DEPLOYED_OFFICIAL_DOCUMENT.endpoints,
			api: `${clientOrigin}/api`,
			api_client: `${clientOrigin}/api`,
			webapp: clientOrigin,
		},
	};
}

const CHANNELS = Object.freeze([
	{migrated: 'https://onsidra.com', official: 'https://web.onsidra.com'},
	{migrated: 'https://canary.onsidra.com', official: 'https://web.canary.onsidra.com'},
]);

describe('desktop discovery for an account stored on the migrated official domain', () => {
	beforeEach(() => {
		network.served.clear();
		network.fetched.length = 0;
		network.anchored.length = 0;
		for (const {migrated, official} of CHANNELS) {
			network.served.set(migrated, officialDocument(official));
			network.served.set(official, officialDocument(official));
		}
	});

	for (const {migrated, official} of CHANNELS) {
		test(`${migrated}/api resolves the official instance at ${official}/api`, async () => {
			const plan = await resolveDesktopRuntimePlan({input: `${migrated}/api`, signal: null});

			assert.equal(plan.instanceKey, `${official}/api`);
			assert.equal(plan.endpoints.apiEndpoint, `${official}/api`);
			assert.deepEqual(
				network.fetched.map((request) => new URL(request.url).origin),
				[official],
			);
			assert.equal(network.fetched[0].expectedOrigin, official);
			assert.equal(network.anchored.length, 1);
			assert.equal(network.anchored[0].anchorOrigin, official);
		});

		test(`${official}/api keeps resolving as itself`, async () => {
			const plan = await resolveDesktopRuntimePlan({input: `${official}/api`, signal: null});

			assert.equal(plan.instanceKey, `${official}/api`);
			assert.deepEqual(
				network.fetched.map((request) => new URL(request.url).origin),
				[official],
			);
		});
	}

	test('an alias domain resolves the API endpoint it declares', async () => {
		network.served.set('https://chat.example.test', officialDocument('https://web.onsidra.com'));

		const plan = await resolveDesktopRuntimePlan({input: 'https://chat.example.test/api', signal: null});

		assert.equal(plan.instanceKey, 'https://web.onsidra.com/api');
		assert.equal(plan.endpoints.apiEndpoint, 'https://web.onsidra.com/api');
		assert.equal(network.anchored.length, 1);
		assert.equal(network.anchored[0].anchorOrigin, 'https://web.onsidra.com');
	});
});


describe('desktop startup instance', () => {
	test('uses the local instance for an unpackaged app and the channel instance for a packaged app', () => {
		try {
			app.isPackaged = false;
			assert.equal(desktopRuntimeInitialInput(), `${CHANNEL_APP_URLS.development}/api`);
			app.isPackaged = true;
			assert.equal(desktopRuntimeInitialInput(), `${CHANNEL_APP_URLS[BUILD_CHANNEL]}/api`);
		} finally {
			app.isPackaged = false;
		}
	});
	test('respects an explicit development endpoint', () => {
		const defaultApp = process.defaultApp;
		try {
			process.defaultApp = true;
			process.argv.push('--sidra-instance=http://127.0.0.1:9000/api');
			assert.equal(desktopRuntimeInitialInput(), 'http://127.0.0.1:9000/api');
		} finally {
			process.argv.pop();
			process.defaultApp = defaultApp;
		}
	});
});
