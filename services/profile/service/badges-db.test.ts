// SPDX-License-Identifier: AGPL-3.0-or-later

import {expect, test} from 'bun:test';
import {SIDRA_BADGE_IDS} from '../../../packages/constants/src/SidraBadgeConstants';
import {BADGE_ORDER, sortBadges} from './badges-db';

test('profile service and client share the canonical badge order', () => {
	expect(BADGE_ORDER).toEqual(SIDRA_BADGE_IDS);
});

test('badge sorting ignores unknown IDs, removes duplicates, and keeps catalog order', () => {
	expect(sortBadges(['bug_hunter', 'unknown', 'staff', 'staff'])).toEqual(['staff', 'bug_hunter']);
});

test('every canonical badge has both shared CDN image sizes', async () => {
	for (const badgeId of SIDRA_BADGE_IDS) {
		for (const suffix of ['', '@64']) {
			const file = Bun.file(new URL(`../../../assets/static/app-badges/${badgeId}${suffix}.png`, import.meta.url));
			expect(await file.exists()).toBe(true);
		}
	}
});
