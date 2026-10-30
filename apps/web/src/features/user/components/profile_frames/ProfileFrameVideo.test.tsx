// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-or-later

import {ProfileFrameVideo} from '@app/features/user/components/profile_frames/ProfileFrameVideo';
import {act, createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {describe, expect, test, vi} from 'vitest';

vi.mock('@lingui/core/macro', () => ({msg: (descriptor: unknown) => descriptor}));
vi.mock('@app/features/user/utils/SidraService', () => ({sidraServiceBaseUrl: () => '/sidra'}));

describe('profile frame video source updates', () => {
	test.each(['poster', 'webm', 'mp4'] as const)('remounts when the %s asset changes', async (asset) => {
		const assets = {poster: '/frame.webp', webm: '/frame.webm', mp4: '/frame.mp4'};
		const props = {
			frame: 'starlit_sparkles',
			width: 300,
			height: 400,
			spillTop: 0,
			spillBottom: 0,
			spillSides: 0,
			innerTop: 0,
			innerBottom: 0,
			innerSides: 0,
			position: 'center',
			still: false,
			assets,
		};
		const container = document.createElement('div');
		const root = createRoot(container);
		Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {value: true, configurable: true});
		await act(async () => root.render(createElement(ProfileFrameVideo, props)));
		const previousVideo = container.querySelector('video');

		await act(async () =>
			root.render(
				createElement(ProfileFrameVideo, {
					...props,
					assets: {...assets, [asset]: `/updated.${asset === 'poster' ? 'webp' : asset}`},
				}),
			),
		);

		expect(container.querySelector('video')).not.toBe(previousVideo);
		await act(async () => root.unmount());
	});
});
