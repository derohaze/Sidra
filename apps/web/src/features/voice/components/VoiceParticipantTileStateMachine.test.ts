// SPDX-License-Identifier: AGPL-3.0-or-later

import {shouldShowTileControlPill} from '@app/features/voice/components/VoiceParticipantTileStateMachine';
import {describe, expect, test} from 'vitest';

describe('shouldShowTileControlPill', () => {
	test('hides tile controls when participant metadata is hidden', () => {
		expect(
			shouldShowTileControlPill({
				isFocusedPlaceholderTile: false,
				showParticipantMetadata: false,
				showStreamAudioControls: true,
				showSpectatorPill: false,
				showGroupHiddenPill: false,
				showDeviceCollapseControl: false,
			}),
		).toBe(false);
	});

	test('shows tile controls when participant metadata and a control are visible', () => {
		expect(
			shouldShowTileControlPill({
				isFocusedPlaceholderTile: false,
				showParticipantMetadata: true,
				showStreamAudioControls: true,
				showSpectatorPill: false,
				showGroupHiddenPill: false,
				showDeviceCollapseControl: false,
			}),
		).toBe(true);
	});
});
