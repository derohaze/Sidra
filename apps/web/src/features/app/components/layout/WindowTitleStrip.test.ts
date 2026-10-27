import {describe, expect, it} from 'vitest';

import {labelFromDocumentTitle} from '@app/features/app/components/layout/WindowTitleStrip';

describe('labelFromDocumentTitle', () => {
	it('shows the product name when no page title is active', () => {
		expect(labelFromDocumentTitle('Sidra')).toBe('Sidra');
	});

	it('shows the current server after the channel title', () => {
		expect(labelFromDocumentTitle('Sidra | #general | Sidra community')).toBe('Sidra community');
	});

	it('removes unread prefixes before selecting the current page', () => {
		expect(labelFromDocumentTitle('(3) Sidra | Settings')).toBe('Settings');
	});
});
