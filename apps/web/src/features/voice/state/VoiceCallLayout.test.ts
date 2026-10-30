// SPDX-License-Identifier: AGPL-3.0-or-later

import VoiceCallLayout from '@app/features/voice/state/VoiceCallLayout';
import {afterEach, describe, expect, test} from 'vitest';

describe('VoiceCallLayout', () => {
	afterEach(() => VoiceCallLayout.reset());

	test('clears a pinned participant when returning to grid layout', () => {
		VoiceCallLayout.setPinnedParticipant('user-1');

		VoiceCallLayout.setLayoutMode('grid');

		expect(VoiceCallLayout.layoutMode).toBe('grid');
		expect(VoiceCallLayout.pinnedParticipantIdentity).toBeNull();
		expect(VoiceCallLayout.pinnedParticipantSource).toBeNull();
	});
});
