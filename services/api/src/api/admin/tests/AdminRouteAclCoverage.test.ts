// SPDX-License-Identifier: AGPL-3.0-or-later

import {createTestAccount} from '@app/api/auth/tests/AuthTestUtils';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {HTTP_STATUS} from '@app/api/test/TestConstants';
import {APIErrorCodes} from '@sidra/constants/src/ApiErrorCodes';
import {afterAll, beforeAll, describe, expect, test} from 'vitest';

const ADMIN_PREFIX = '/admin/';
const ROUTE_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH']);
// Only AdminMiddleware's own guards emit these; a generic handler 403 would not.
const ACL_DENIAL_CODES = new Set<string>([APIErrorCodes.MISSING_PERMISSIONS, APIErrorCodes.MISSING_ACL]);

interface AdminRoute {
	method: string;
	path: string;
}

/**
 * Enumerates the mounted route table rather than the source, so a route added
 * through any controller, sub-app or group is still covered.
 */
function collectAdminRoutes(harness: ApiTestHarness): Array<AdminRoute> {
	const seen = new Set<string>();
	const routes: Array<AdminRoute> = [];
	for (const route of harness.app.routes) {
		const method = route.method.toUpperCase();
		if (!ROUTE_METHODS.has(method)) continue;
		if (route.path !== '/admin' && !route.path.startsWith(ADMIN_PREFIX)) continue;
		const key = `${method} ${route.path}`;
		if (seen.has(key)) continue;
		seen.add(key);
		routes.push({method, path: route.path});
	}
	return routes.sort((a, b) => `${a.method} ${a.path}`.localeCompare(`${b.method} ${b.path}`));
}

function concretePath(path: string): string {
	return path.replace(/:([A-Za-z0-9_]+)(\{[^}]*\})?/g, '1');
}

interface RouteResponse {
	status: number;
	code: string | null;
}

async function requestRoute(harness: ApiTestHarness, route: AdminRoute, token: string | null): Promise<RouteResponse> {
	const response = await harness.requestJson({
		path: concretePath(route.path),
		method: route.method,
		body: BODY_METHODS.has(route.method) ? {} : undefined,
		headers: token === null ? {} : {Authorization: token},
	});
	const text = await response.text();
	let code: string | null = null;
	if (text.length > 0) {
		try {
			code = (JSON.parse(text) as {code?: string}).code ?? null;
		} catch {
			code = null;
		}
	}
	return {status: response.status, code};
}

function formatFailures(failures: Array<{route: AdminRoute; detail: string}>): string {
	return failures.map(({route, detail}) => `${route.method} ${route.path} -> ${detail}`).join('\n');
}

describe('Admin route ACL coverage', () => {
	let harness: ApiTestHarness;
	beforeAll(async () => {
		harness = await createApiTestHarness();
	});
	afterAll(async () => {
		await harness?.shutdown();
	});
	test('the mounted route table exposes the expected admin surface', () => {
		const routes = collectAdminRoutes(harness);
		// Guard against a vacuous pass if route collection ever silently breaks.
		expect(routes.length).toBeGreaterThan(100);
		expect(routes.some((route) => route.path === '/admin/users/:user_id/acls')).toBe(true);
	});
	test('every admin route rejects an unauthenticated request with 401', async () => {
		const failures: Array<{route: AdminRoute; detail: string}> = [];
		for (const route of collectAdminRoutes(harness)) {
			const {status, code} = await requestRoute(harness, route, null);
			if (status !== HTTP_STATUS.UNAUTHORIZED) {
				failures.push({route, detail: `${status} code=${code} (expected ${HTTP_STATUS.UNAUTHORIZED})`});
			}
		}
		expect(formatFailures(failures), formatFailures(failures)).toBe('');
	});
	test('every admin route rejects a signed-in non-admin with the admin ACL denial', async () => {
		const plainUser = await createTestAccount(harness);
		const failures: Array<{route: AdminRoute; detail: string}> = [];
		for (const route of collectAdminRoutes(harness)) {
			const {status, code} = await requestRoute(harness, route, plainUser.token);
			if (status !== HTTP_STATUS.FORBIDDEN || code === null || !ACL_DENIAL_CODES.has(code)) {
				failures.push({route, detail: `${status} code=${code} (expected 403 with MISSING_PERMISSIONS/MISSING_ACL)`});
			}
		}
		expect(formatFailures(failures), formatFailures(failures)).toBe('');
	});
});
