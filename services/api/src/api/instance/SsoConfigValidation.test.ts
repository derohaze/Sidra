// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	isTestSsoProvider,
	normalizeAndValidateSsoConfig,
	normalizeTrustedDomains,
} from '@app/api/instance/SsoConfigValidation';
import {InputValidationError} from '@sidra/errors/src/domains/core/InputValidationError';
import {describe, expect, it} from 'vitest';

function ssoConfig(overrides: {authorizationUrl?: string | null; tokenUrl?: string | null} = {}) {
	return {
		enabled: true,
		enforced: false,
		issuer: null,
		authorizationUrl: 'test',
		tokenUrl: 'test',
		userInfoUrl: null,
		jwksUrl: null,
		clientId: 'client',
		allowedEmailDomains: [],
		...overrides,
	};
}

describe('isTestSsoProvider', () => {
	it('recognises the placeholder provider only when test mode is enabled', () => {
		expect(isTestSsoProvider({authorizationUrl: 'test', tokenUrl: null}, true)).toBe(true);
		expect(isTestSsoProvider({authorizationUrl: null, tokenUrl: 'test'}, true)).toBe(true);
		expect(isTestSsoProvider({authorizationUrl: 'test-provider', tokenUrl: null}, true)).toBe(true);
	});

	it('never recognises the placeholder provider outside test mode', () => {
		expect(isTestSsoProvider({authorizationUrl: 'test', tokenUrl: null}, false)).toBe(false);
		expect(isTestSsoProvider({authorizationUrl: null, tokenUrl: 'test'}, false)).toBe(false);
		expect(isTestSsoProvider({authorizationUrl: 'test', tokenUrl: 'test'}, false)).toBe(false);
		expect(isTestSsoProvider({authorizationUrl: 'test-provider', tokenUrl: null}, false)).toBe(false);
	});
});

describe('normalizeAndValidateSsoConfig placeholder endpoints', () => {
	it('accepts placeholder endpoints in test mode', async () => {
		const result = await normalizeAndValidateSsoConfig(ssoConfig(), {testModeEnabled: true});
		expect(result.ready).toBe(true);
		expect(result.authorizationUrl).toBe('test');
	});

	it('rejects a placeholder authorization endpoint outside test mode', async () => {
		await expect(
			normalizeAndValidateSsoConfig(ssoConfig({tokenUrl: null}), {testModeEnabled: false}),
		).rejects.toBeInstanceOf(InputValidationError);
	});

	it('rejects a placeholder token endpoint outside test mode', async () => {
		await expect(
			normalizeAndValidateSsoConfig(ssoConfig({authorizationUrl: null}), {testModeEnabled: false}),
		).rejects.toBeInstanceOf(InputValidationError);
	});
});

describe('normalizeTrustedDomains', () => {
	it('normalizes IDNs and wildcard domains and removes duplicates', () => {
		expect(
			normalizeTrustedDomains(
				[' EXAMPLE.com ', '*.example.com', 'bücher.example', 'example.com'],
				'app_public.branding.trusted_domains',
			),
		).toEqual(['example.com', '*.example.com', 'xn--bcher-kva.example']);
	});

	it.each([
		'https://example.com',
		'user@example.com',
		'example.com/path',
		'127.0.0.1',
		'*.com',
		'bad.*.example.com',
	])('rejects unsafe entry %s', (domain) => {
		expect(() => normalizeTrustedDomains([domain], 'app_public.branding.trusted_domains')).toThrow(
			InputValidationError,
		);
	});

	it('limits the list size and entry length', () => {
		expect(() => normalizeTrustedDomains(Array.from({length: 51}, (_, index) => `host${index}.example`), 'domains')).toThrow(
			InputValidationError,
		);
		expect(() => normalizeTrustedDomains([`${'a'.repeat(250)}.example`], 'domains')).toThrow(InputValidationError);
	});
});
