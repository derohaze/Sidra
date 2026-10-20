// SPDX-License-Identifier: AGPL-3.0-or-later

import {APIErrorCodes} from '@sidra/constants/src/ApiErrorCodes';
import {ForbiddenError} from '@sidra/errors/src/domains/core/ForbiddenError';
import type {SidraErrorData} from '@sidra/errors/src/SidraError';

type PremiumPurchaseBlockedReason = 'lifetime' | 'existing_subscription' | 'purchase_disabled';

type PremiumPurchaseBlockingProvider = 'stripe' | 'app_store' | 'google_play';

interface PremiumPurchaseBlockedData extends SidraErrorData {
	provider?: PremiumPurchaseBlockingProvider;
}

export class PremiumPurchaseBlockedError extends ForbiddenError {
	constructor(reason: PremiumPurchaseBlockedReason = 'purchase_disabled', data: PremiumPurchaseBlockedData = {}) {
		super({
			code: APIErrorCodes.PREMIUM_PURCHASE_BLOCKED,
			data: {
				...data,
				reason,
			},
		});
	}
}
