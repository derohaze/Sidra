// SPDX-License-Identifier: AGPL-3.0-or-later

import {APIErrorCodes} from '@sidra/constants/src/ApiErrorCodes';
import {ForbiddenError} from '@sidra/errors/src/domains/core/ForbiddenError';
import type {EnforcementNotice} from '@sidra/schema/src/domains/auth/EnforcementNoticeSchemas';

export class AccountTemporarilySuspendedError extends ForbiddenError {
	constructor(notice: EnforcementNotice) {
		super({code: APIErrorCodes.ACCOUNT_SUSPENDED_TEMPORARILY, data: {notice}});
	}
}
