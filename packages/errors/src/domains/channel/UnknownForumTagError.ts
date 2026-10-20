// SPDX-License-Identifier: AGPL-3.0-or-later

import {APIErrorCodes} from '@sidra/constants/src/ApiErrorCodes';
import {NotFoundError} from '@sidra/errors/src/domains/core/NotFoundError';

export class UnknownForumTagError extends NotFoundError {
	constructor() {
		super({code: APIErrorCodes.UNKNOWN_FORUM_TAG});
	}
}
