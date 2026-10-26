// SPDX-License-Identifier: AGPL-3.0-or-later

import {createPublicInternetRequestUrlPolicy} from '@pkgs/http_client/src/PublicInternetRequestUrlPolicy';
import {describe, expect, it, vi} from 'vitest';

const context = {phase: 'initial', redirectCount: 0} as const;

describe('PublicInternetRequestUrlPolicy single-label hosts', () => {
	it('rejects single-label hosts unless private addresses are explicitly allowed', async () => {
		const lookupHost = vi.fn(async () => ['10.0.0.5']);
		const policy = createPublicInternetRequestUrlPolicy({lookupHost});

		await expect(policy.validate(new URL('https://myservice'), context)).rejects.toThrow('Hostname is not a valid FQDN');
		expect(lookupHost).not.toHaveBeenCalled();
	});

	it('resolves a single-label host when private addresses are allowed', async () => {
		const lookupHost = vi.fn(async () => ['10.0.0.5']);
		const policy = createPublicInternetRequestUrlPolicy({allowPrivateAddresses: true, lookupHost});

		await expect(policy.validate(new URL('https://myservice'), context)).resolves.toBeUndefined();
		expect(lookupHost).toHaveBeenCalledWith('myservice');
	});

	it('still rejects malformed single labels with private addresses allowed', async () => {
		const lookupHost = vi.fn(async () => ['10.0.0.5']);
		const policy = createPublicInternetRequestUrlPolicy({allowPrivateAddresses: true, lookupHost});

		await expect(policy.validate(new URL('https://bad_label'), context)).rejects.toThrow('Hostname is not a valid FQDN');
		expect(lookupHost).not.toHaveBeenCalled();
	});
});
