// SPDX-License-Identifier: AGPL-3.0-or-later

import {describe, expect, it} from 'vitest';
import {SIDRA_AVATAR_ART_VERSION, SIDRA_DEFAULT_AVATAR_COLORS, SIDRA_STATIC_PATHS} from './BrandConstants';

describe('Sidra static brand assets', () => {
	it('defines the shared avatar CDN path and cache version', () => {
		expect(SIDRA_STATIC_PATHS.AVATARS).toBe('/avatars');
		expect(SIDRA_AVATAR_ART_VERSION).toBe('1');
	});

	it('defines one palette color for every generated default avatar', () => {
		expect(SIDRA_DEFAULT_AVATAR_COLORS).toEqual([0x4641d9, 0xf0b100, 0x00bba7, 0x2b7fff, 0xad46ff, 0x6a7282]);
		expect(new Set(SIDRA_DEFAULT_AVATAR_COLORS).size).toBe(SIDRA_DEFAULT_AVATAR_COLORS.length);
	});
});
