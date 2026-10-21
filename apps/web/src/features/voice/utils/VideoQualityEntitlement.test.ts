// SPDX-License-Identifier: AGPL-3.0-or-later

import {hasHigherVideoQuality} from '@app/features/voice/utils/VideoQualityEntitlement';
import {beforeEach, describe, expect, it, vi} from 'vitest';

const mocks = vi.hoisted(() => ({
	resolveLimit: vi.fn(),
	isActiveVoiceChannelP2p: vi.fn(),
}));

vi.mock('@app/features/app/utils/LimitResolverAdapter', () => ({
	LimitResolver: {
		resolve: (options: unknown) => mocks.resolveLimit(options),
	},
}));

vi.mock('@app/features/voice/state/ChannelP2pStatus', () => ({
	isActiveVoiceChannelP2p: () => mocks.isActiveVoiceChannelP2p(),
}));

describe('hasHigherVideoQuality', () => {
	beforeEach(() => {
		mocks.resolveLimit.mockReset();
		mocks.isActiveVoiceChannelP2p.mockReset();
	});

	it('denies higher quality to a free user whose call negotiated P2P', () => {
		mocks.resolveLimit.mockReturnValue(0);
		mocks.isActiveVoiceChannelP2p.mockReturnValue(true);

		expect(hasHigherVideoQuality()).toBe(false);
		expect(mocks.isActiveVoiceChannelP2p).not.toHaveBeenCalled();
	});

	it('denies higher quality to a free user on an SFU call', () => {
		mocks.resolveLimit.mockReturnValue(0);
		mocks.isActiveVoiceChannelP2p.mockReturnValue(false);

		expect(hasHigherVideoQuality()).toBe(false);
	});

	it('grants higher quality from the resolved entitlement limit alone', () => {
		mocks.resolveLimit.mockReturnValue(1);
		mocks.isActiveVoiceChannelP2p.mockReturnValue(false);

		expect(hasHigherVideoQuality()).toBe(true);
		expect(mocks.resolveLimit).toHaveBeenCalledWith({key: 'feature_higher_video_quality', fallback: 0});
	});

	it('fails closed when the limit cannot be resolved', () => {
		mocks.resolveLimit.mockReturnValue(Number.NaN);
		mocks.isActiveVoiceChannelP2p.mockReturnValue(true);

		expect(hasHigherVideoQuality()).toBe(false);
	});
});
