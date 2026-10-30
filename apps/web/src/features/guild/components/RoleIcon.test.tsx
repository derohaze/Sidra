// SPDX-License-Identifier: AGPL-3.0-or-later

import {RoleIcon} from '@app/features/guild/components/RoleIcon';
import {renderToStaticMarkup} from 'react-dom/server';

describe('RoleIcon', () => {
	it('renders unicode emoji icons', () => {
		const html = renderToStaticMarkup(
			<RoleIcon role={{id: '1', icon: null, unicodeEmoji: '🪻'}} />,
		);

		expect(html).toContain('🪻');
		expect(html).toContain('guild.role-icon');
	});

	it('renders uploaded image icons', () => {
		const html = renderToStaticMarkup(
			<RoleIcon role={{id: '1', icon: 'data:image/png;base64,aGVsbG8=', unicodeEmoji: null}} />,
		);

		expect(html).toContain('<img');
		expect(html).toContain('data:image/png;base64,aGVsbG8=');
	});

	it('omits roles without an icon', () => {
		expect(renderToStaticMarkup(<RoleIcon role={{id: '1', icon: null, unicodeEmoji: null}} />)).toBe('');
	});
});
