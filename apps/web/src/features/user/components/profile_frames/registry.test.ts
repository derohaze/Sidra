// SPDX-License-Identifier: AGPL-3.0-or-later

import {installRuntimeBootstrap} from '@app/features/platform/state/__fixtures__/RuntimeBootstrapFixture';
import {getProfileEffectsInCollection} from '@app/features/user/components/profile_effects/registry';
import {ProfileFrameVideo} from '@app/features/user/components/profile_frames/ProfileFrameVideo';
import {
	getProfileFrameDefinition,
	getProfileFrameSpill,
	PROFILE_FRAMES,
} from '@app/features/user/components/profile_frames/registry';
import {DISABLED_PROFILE_EFFECT_IDS} from '@app/features/user/utils/ProfileEffectIds';
import {PREMIUM_PROFILE_FRAME_IDS, type ProfileFrameId} from '@app/features/user/utils/ProfileFrameIds';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {beforeEach, describe, expect, test, vi} from 'vitest';

vi.mock('@lingui/core/macro', () => ({msg: (descriptor: unknown) => descriptor}));

const VIDEO_FRAME_IDS: ReadonlyArray<ProfileFrameId> = [
	'seraph',
	'moonwing',
	'halo_light',
	'feather_fall',
	'stardust_veil',
];

beforeEach(() => {
	installRuntimeBootstrap();
});

describe('animated premium profile frames', () => {
	test.each(VIDEO_FRAME_IDS)('%s is a frame, not an effect choice', (id) => {
		expect(PREMIUM_PROFILE_FRAME_IDS.has(id)).toBe(true);
		expect(PROFILE_FRAMES.some((frame) => frame.id === id)).toBe(true);
		expect(DISABLED_PROFILE_EFFECT_IDS.has(id)).toBe(true);
		expect(getProfileEffectsInCollection('angelic').some((effect) => effect.id === id)).toBe(false);
		expect(getProfileFrameSpill(id, 300).top).toBeGreaterThan(0);
	});

	test.each(VIDEO_FRAME_IDS)('%s renders a masked looping video that spills outside the card', (id) => {
		const definition = getProfileFrameDefinition(id).video!;
		const spill = getProfileFrameSpill(id, 300);
		const markup = renderToStaticMarkup(
			createElement(ProfileFrameVideo, {
				frame: id,
				width: 300,
				height: 400,
				spillTop: spill.top,
				spillBottom: spill.bottom,
				spillSides: definition.spillSides * 300,
				innerTop: definition.innerTop * 300,
				innerBottom: definition.innerBottom * 300,
				innerSides: definition.innerSides * 300,
				position: definition.position,
				still: false,
			}),
		);

		expect(markup).toContain(`effect-assets/${id}/loop.webm`);
		expect(markup).toContain(`effect-assets/${id}/loop.mp4`);
		expect(markup).toContain('autoPlay=""');
		expect(markup).toContain('mask-image:linear-gradient');
		expect(markup).toContain(`top:-${spill.top}px`);
	});
});
