// SPDX-License-Identifier: AGPL-3.0-or-later

import {APIErrorCodes} from '@sidra/constants/src/ApiErrorCodes';
import type {ValueOf} from '@sidra/constants/src/ValueOf';
import {ForbiddenError} from '@sidra/errors/src/domains/core/ForbiddenError';

export const SsoRequiredReasons = {
	SIGN_IN: 'sign_in',
	MANAGED_CREDENTIALS: 'managed_credentials',
	NO_ACCOUNT: 'no_account',
} as const;

export type SsoRequiredReason = ValueOf<typeof SsoRequiredReasons>;

export class SsoRequiredError extends ForbiddenError {
	constructor(reason: SsoRequiredReason) {
		super({code: APIErrorCodes.SSO_REQUIRED, messageVariables: {reason}});
		this.name = 'SsoRequiredError';
	}
}
