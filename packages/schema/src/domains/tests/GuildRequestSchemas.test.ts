// SPDX-License-Identifier: AGPL-3.0-or-later

import {TemplateChannel} from '@sidra/schema/src/domains/guild/GuildTemplateSchemas';
import {GuildRoleCreateRequest, GuildRoleUpdateRequest} from '@sidra/schema/src/domains/guild/GuildRequestSchemas';
import {describe, expect, it} from 'vitest';

describe('TemplateChannel permission overwrites', () => {
	it.each([
		['role', 0],
		['member', 1],
		['0', 0],
		[1, 1],
		[42, 42],
	])('normalizes the imported overwrite type %j', (type, expected) => {
		const channel = TemplateChannel.parse({
			id: '1',
			type: 0,
			position: 0,
			permission_overwrites: [{id: '2', type, allow: '8', deny: '0'}],
		});
		expect(channel.permission_overwrites).toEqual([{id: '2', type: expected, allow: '8', deny: '0'}]);
	});

	it.each(['invalid', 'NaN', 'Infinity', Number.NaN, Number.POSITIVE_INFINITY])(
		'rejects nonfinite overwrite type %j',
		(type) => {
			expect(
				TemplateChannel.safeParse({
					id: '1',
					type: 0,
					position: 0,
					permission_overwrites: [{id: '2', type, allow: '8', deny: '0'}],
				}).success,
			).toBe(false);
		},
	);
});

describe('Guild role icon requests', () => {
	it('accepts one Unicode emoji or one image', () => {
		expect(GuildRoleCreateRequest.safeParse({name: 'Icon role', unicode_emoji: '⭐'}).success).toBe(true);
		expect(GuildRoleUpdateRequest.safeParse({icon: 'data:image/png;base64,AA=='}).success).toBe(true);
		expect(GuildRoleUpdateRequest.safeParse({unicode_emoji: '⭐'}).success).toBe(true);
	});

	it('rejects non-emoji values and simultaneous image and emoji icons', () => {
		expect(GuildRoleUpdateRequest.safeParse({unicode_emoji: 'not an emoji'}).success).toBe(false);
		expect(GuildRoleUpdateRequest.safeParse({icon: 'AA==', unicode_emoji: '⭐'}).success).toBe(false);
	});
});
