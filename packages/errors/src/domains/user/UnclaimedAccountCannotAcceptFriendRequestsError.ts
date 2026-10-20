// SPDX-License-Identifier: AGPL-3.0-or-later

import {APIErrorCodes} from '@sidra/constants/src/ApiErrorCodes';
import {BadRequestError} from '@sidra/errors/src/domains/core/BadRequestError';

export class UnclaimedAccountCannotAcceptFriendRequestsError extends BadRequestError {
	constructor() {
		super({code: APIErrorCodes.UNCLAIMED_ACCOUNT_CANNOT_ACCEPT_FRIEND_REQUESTS});
	}
}
