// SPDX-License-Identifier: AGPL-3.0-or-later

import {getPolicy, isExtensionAllowed} from '@sidra/constants/src/AssetFormatPolicy';
import {describe, expect, it} from 'vitest';

describe('role icon image policy', () => {
	it('accepts static role icon formats within the bounded upload policy', () => {
		expect(getPolicy('role_icon')).toMatchObject({
			animated: 'never',
			maxBytes: 256 * 1024,
			dims: {min: 32, max: 1024},
		});
		expect(isExtensionAllowed('role_icon', 'png')).toBe(true);
		expect(isExtensionAllowed('role_icon', 'gif')).toBe(false);
	});
});
