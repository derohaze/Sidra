// SPDX-License-Identifier: AGPL-3.0-or-later

import {LimitResolver} from '@app/features/app/utils/LimitResolverAdapter';
import {isLimitToggleEnabled} from '@app/features/app/utils/LimitUtils';
import {MAX_SCREEN_SHARE_BITRATE} from '@sidra/constants/src/LimitConstants';

/**
 * Higher video quality is a paid feature. It must be gated only by the resolved
 * `feature_higher_video_quality` limit, which the API derives from the account's
 * authoritative entitlement state and exposes through the user traits array.
 *
 * The transport a call happens to use (P2P vs SFU) is not an entitlement signal.
 * Treating it as one let Free accounts capture and publish premium resolution and
 * frame-rate streams in any channel that negotiated P2P.
 */
export function hasHigherVideoQuality(): boolean {
	return isLimitToggleEnabled(
		{
			feature_higher_video_quality: LimitResolver.resolve({
				key: 'feature_higher_video_quality',
				fallback: 0,
			}),
		},
		'feature_higher_video_quality',
	);
}

export function getScreenShareBitrateCeilingBps(): number {
	return LimitResolver.resolve({key: 'max_screen_share_bitrate', fallback: MAX_SCREEN_SHARE_BITRATE});
}
