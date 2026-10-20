// SPDX-License-Identifier: AGPL-3.0-or-later

type SidraDebugObject = NonNullable<Window['__SIDRA_DEBUG__']>;

export function getSidraDebugObject(): SidraDebugObject | null {
	if (typeof window === 'undefined') {
		return null;
	}
	const existing = window.__SIDRA_DEBUG__;
	if (existing === undefined || existing === null) {
		const created: SidraDebugObject = {};
		window.__SIDRA_DEBUG__ = created;
		return created;
	}
	if (typeof existing !== 'object' || Array.isArray(existing)) {
		return null;
	}
	return existing;
}
