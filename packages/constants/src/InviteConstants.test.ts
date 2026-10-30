// SPDX-License-Identifier: AGPL-3.0-or-later

import {describe, expect, it} from 'vitest';
import {isReservedDirectInviteSegment} from './InviteConstants';

describe('isReservedDirectInviteSegment', () => {
	it.each(['login', 'channels', 'passkey-bridge', 'API'])('reserves the root segment %s', (segment) => {
		expect(isReservedDirectInviteSegment(segment)).toBe(true);
	});

	it('keeps normal community invite names available', () => {
		expect(isReservedDirectInviteSegment('sidra-community')).toBe(false);
	});
});
