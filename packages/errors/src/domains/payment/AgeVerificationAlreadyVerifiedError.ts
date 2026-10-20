// SPDX-License-Identifier: AGPL-3.0-or-later

import {APIErrorCodes} from '@sidra/constants/src/ApiErrorCodes';
import {SidraError} from '@sidra/errors/src/SidraError';

export class AgeVerificationAlreadyVerifiedError extends SidraError {
	constructor() {
		super({
			code: APIErrorCodes.AGE_VERIFICATION_ALREADY_VERIFIED,
			status: 400,
		});
	}
}
