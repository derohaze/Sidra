// SPDX-License-Identifier: AGPL-3.0-or-later

import {APIErrorCodes} from '@sidra/constants/src/ApiErrorCodes';
import {SidraError} from '@sidra/errors/src/SidraError';

export class StripeInvalidProductError extends SidraError {
	constructor() {
		super({
			code: APIErrorCodes.STRIPE_INVALID_PRODUCT,
			status: 400,
		});
	}
}
