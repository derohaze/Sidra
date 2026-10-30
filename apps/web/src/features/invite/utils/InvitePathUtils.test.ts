// SPDX-License-Identifier: AGPL-3.0-or-later

import {describe, expect, it} from 'vitest';
import {isDirectInvitePathname} from './InvitePathUtils';

describe('isDirectInvitePathname', () => {
	it.each(['/CFDwtKg', '/custom-community', '/CFDwtKg/login'])('accepts direct invite path %s', (pathname) => {
		expect(isDirectInvitePathname(pathname)).toBe(true);
	});

	it.each([
		'/invite/CFDwtKg',
		'/login',
		'/register',
		'/channels/@me',
		'/health',
		'/passkey-bridge',
		'/x',
		'/bad_code',
		'/custom/code',
	])(
		'rejects non-direct invite path %s',
		(pathname) => {
			expect(isDirectInvitePathname(pathname)).toBe(false);
		},
	);
});
