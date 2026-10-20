// SPDX-License-Identifier: AGPL-3.0-or-later

import {describe, expect, it} from 'vitest';
import {SIDRA_BADGE_IDS} from './SidraBadgeConstants';

describe('Sidra badge catalog', () => {
	it('has unique ids', () => {
		expect(new Set(SIDRA_BADGE_IDS).size).toBe(SIDRA_BADGE_IDS.length);
	});

	it('exposes the expected product badge catalog', () => {
		expect(SIDRA_BADGE_IDS).toEqual([
			'staff',
			'og',
			'developer',
			'moderator',
			'partner',
			'verified',
			'subscriber',
			'booster',
			'early_supporter',
			'bug_hunter',
		]);
	});
});
