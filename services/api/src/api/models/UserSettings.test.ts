// SPDX-License-Identifier: AGPL-3.0-or-later

import {createUserID} from '@app/api/BrandedTypes';
import {UserSettings} from '@app/api/models/UserSettings';
import {type LocaleCode, Locales} from '@sidra/constants/src/Locales';
import {describe, expect, test} from 'vitest';

describe('UserSettings', () => {
	test('falls back to en-US for a legacy unsupported stored locale', () => {
		const row = UserSettings.getDefaultUserSettings({
			userId: createUserID(1n),
			locale: Locales.EN_US,
			isAdult: false,
		});

		const legacyLocale: string = 'he';
		const settings = new UserSettings({...row, locale: legacyLocale as LocaleCode});

		expect(settings.locale).toBe(Locales.EN_US);
	});
});
