// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later

import {installRuntimeBootstrap} from '@app/features/platform/state/__fixtures__/RuntimeBootstrapFixture';
import {
	getProfileFrameSpill,
	PROFILE_FRAMES,
} from '@app/features/user/components/profile_frames/registry';
import {PROFILE_EFFECT_IDS} from '@app/features/user/utils/ProfileEffectIds';
import {PROFILE_FRAME_IDS} from '@app/features/user/utils/ProfileFrameIds';
import type {CosmeticCatalogItem} from '@app/features/user/state/CosmeticCatalogStore';
import {beforeEach, describe, expect, test, vi} from 'vitest';

const mocks = vi.hoisted(() => ({getItem: vi.fn()}));

vi.mock('@lingui/core/macro', () => ({msg: (descriptor: unknown) => descriptor}));
vi.mock('@app/features/user/state/CosmeticCatalogStore', () => ({default: {getItem: mocks.getItem}}));

const REMOVED_ANGELIC_COSMETIC_IDS: ReadonlyArray<string> = [
	'seraph',
	'moonwing',
	'halo_light',
	'feather_fall',
	'stardust_veil',
];

beforeEach(() => {
	installRuntimeBootstrap();
	mocks.getItem.mockReset();
});

describe('removed profile cosmetics', () => {
	test.each(REMOVED_ANGELIC_COSMETIC_IDS)('%s is no longer available', (id) => {
		expect(PROFILE_FRAMES.some((frame) => frame.id === id)).toBe(false);
		expect((PROFILE_EFFECT_IDS as ReadonlyArray<string>).includes(id)).toBe(false);
		expect((PROFILE_FRAME_IDS as ReadonlyArray<string>).includes(id)).toBe(false);
	});
});

test('uses edited built-in catalog renderer geometry before the static frame definition', () => {
	const item: CosmeticCatalogItem = {
		id: 'starlit_sparkles',
		kind: 'avatar_frame',
		name: 'Edited frame',
		description: '',
		collection: 'Frames',
		sort_order: 0,
		enabled: true,
		premium_required: false,
		assignment_required: false,
		renderer: 'image_layers',
		renderer_config: {pieces: [{name: 'top', role: 'top', anchor: 'top', x: 0, y: -0.7, w: 1, h: 0.1}]},
		asset_version: 2,
		legacy_origin: 'frames/starlit_sparkles',
		assets: [],
	};
	mocks.getItem.mockReturnValue(item);

	expect(getProfileFrameSpill('starlit_sparkles', 300).top).toBe(219);
});
