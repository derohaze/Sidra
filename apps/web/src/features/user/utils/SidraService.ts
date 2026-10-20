// SPDX-License-Identifier: AGPL-3.0-or-later

import RuntimeConfig from '@app/features/app/state/RuntimeConfig';

/** Base URL of the Sidra sidecar: the API endpoint with `/api` swapped for `/sidra` (same origin by default). */
export function sidraServiceBaseUrl(): string {
	const api = RuntimeConfig.apiEndpoint?.trim();
	if (!api) return '/sidra';
	return `${api.replace(/\/+$/, '').replace(/\/api$/, '')}/sidra`;
}
