// SPDX-License-Identifier: AGPL-3.0-or-later

import {Headers as HttpHeaders} from '@sidra/constants/src/Headers';
import type {MiddlewareHandler} from 'hono';

function resolveSidraVersion(): string {
	const value = process.env.BUILD_VERSION?.trim();
	return value && value.length > 0 ? value : 'dev';
}

export function applySidraVersionHeader(response: Response, version = resolveSidraVersion()): Response {
	const headers = new Headers(response.headers);
	headers.set(HttpHeaders.X_SIDRA_VERSION, version);
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

export function sidraVersionHeader(version = resolveSidraVersion()): MiddlewareHandler {
	return async (c, next) => {
		await next();
		c.res.headers.set(HttpHeaders.X_SIDRA_VERSION, version);
	};
}
