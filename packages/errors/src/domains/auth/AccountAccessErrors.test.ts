// SPDX-License-Identifier: AGPL-3.0-or-later

import {APIErrorCodes} from '@sidra/constants/src/ApiErrorCodes';
import {SsoRequiredError, SsoRequiredReasons} from '@sidra/errors/src/domains/auth/SsoRequiredError';
import {FriendsDisabledError} from '@sidra/errors/src/domains/user/FriendsDisabledError';
import {ErrorCodeToI18nKey} from '@sidra/errors/src/i18n/ErrorCodeMappings';
import {ERROR_I18N_MESSAGES} from '@sidra/errors/src/i18n/ErrorI18nMessages';
import {describe, expect, it} from 'vitest';

describe('account access errors', () => {
	it('keeps the SSO requirement reason in the forbidden error response', () => {
		const error = new SsoRequiredError(SsoRequiredReasons.NO_ACCOUNT);

		expect(error.code).toBe(APIErrorCodes.SSO_REQUIRED);
		expect(error.status).toBe(403);
		expect(error.messageVariables).toEqual({reason: 'no_account'});
		expect(ErrorCodeToI18nKey[APIErrorCodes.SSO_REQUIRED]).toBe('auth_and_oauth.sso_required');
		expect(ERROR_I18N_MESSAGES['auth_and_oauth.sso_required']).toContain('no_account');
	});

	it('returns a localized friend-request-disabled error', () => {
		const error = new FriendsDisabledError();

		expect(error.code).toBe(APIErrorCodes.FRIENDS_DISABLED);
		expect(error.status).toBe(400);
		expect(ErrorCodeToI18nKey[APIErrorCodes.FRIENDS_DISABLED]).toBe('friends_and_dms.friends_disabled');
		expect(ERROR_I18N_MESSAGES['friends_and_dms.friends_disabled']).toBe(
			'Friend requests are disabled on this instance.',
		);
	});
});
