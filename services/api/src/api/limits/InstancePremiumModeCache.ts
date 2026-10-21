// SPDX-License-Identifier: AGPL-3.0-or-later

import type {InstancePremiumMode} from '@app/api/instance/InstanceConfigRepository';

/**
 * Fail closed. The persisted policy is only read asynchronously during
 * LimitConfigService initialization, so until that first refresh lands this cache
 * must not be able to grant every user premium features.
 */
let cachedPremiumMode: InstancePremiumMode = 'mirror';

export function getCachedInstancePremiumMode(): InstancePremiumMode {
	return cachedPremiumMode;
}

export function setCachedInstancePremiumMode(mode: InstancePremiumMode): void {
	cachedPremiumMode = mode;
}
