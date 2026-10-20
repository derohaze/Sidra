// SPDX-License-Identifier: AGPL-3.0-or-later

import {APIErrorCodes} from '@sidra/constants/src/ApiErrorCodes';
import {BadRequestError} from '@sidra/errors/src/domains/core/BadRequestError';

export class UnclaimedAccountCannotSendFriendRequestsError extends BadRequestError {
	constructor() {
		super({code: APIErrorCodes.UNCLAIMED_ACCOUNT_CANNOT_SEND_FRIEND_REQUESTS});
	}
}
