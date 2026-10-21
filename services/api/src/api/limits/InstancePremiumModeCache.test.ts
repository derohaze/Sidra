// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	getCachedInstancePremiumMode,
	setCachedInstancePremiumMode,
} from '@app/api/limits/InstancePremiumModeCache';
import {describe, expect, it} from 'vitest';

// This file runs in the isolated module-registry project: it asserts the value the
// module holds before LimitConfigService has completed its first refresh, which is
// only observable with a fresh module registry.
describe('InstancePremiumModeCache', () => {
	it('fails closed before the first config refresh', () => {
		expect(getCachedInstancePremiumMode()).toBe('mirror');
	});

	it('stores the configured policy after a refresh', () => {
		setCachedInstancePremiumMode('everyone');
		expect(getCachedInstancePremiumMode()).toBe('everyone');

		setCachedInstancePremiumMode('mirror');
		expect(getCachedInstancePremiumMode()).toBe('mirror');
	});
});
