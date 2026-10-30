// SPDX-License-Identifier: AGPL-3.0-or-later

import {SmtpTlsModes, smtpTlsModeFromSecure} from '@sidra/constants/src/SmtpConstants';
import {describe, expect, it} from 'vitest';

describe('smtpTlsModeFromSecure', () => {
	it('uses implicit TLS on port 465', () => {
		expect(smtpTlsModeFromSecure(true, 465)).toBe(SmtpTlsModes.IMPLICIT);
	});

	it('uses STARTTLS when a secure configuration has no port', () => {
		expect(smtpTlsModeFromSecure(true, undefined)).toBe(SmtpTlsModes.STARTTLS);
		expect(smtpTlsModeFromSecure(true, null)).toBe(SmtpTlsModes.STARTTLS);
	});

	it('uses STARTTLS on ports other than 465', () => {
		expect(smtpTlsModeFromSecure(true, 2525)).toBe(SmtpTlsModes.STARTTLS);
	});

	it('uses opportunistic TLS when secure is false', () => {
		expect(smtpTlsModeFromSecure(false, 465)).toBe(SmtpTlsModes.OPPORTUNISTIC);
	});

	it('leaves the mode unset when secure is unset', () => {
		expect(smtpTlsModeFromSecure(undefined, 465)).toBeNull();
	});
});
