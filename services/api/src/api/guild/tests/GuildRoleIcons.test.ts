// SPDX-License-Identifier: AGPL-3.0-or-later

import {createTestAccount} from '@app/api/auth/tests/AuthTestUtils';
import {createGuild, createRole} from '@app/api/guild/tests/GuildTestUtils';
import {getPngDataUrl} from '@app/api/emoji/tests/EmojiTestUtils';
import {type ApiTestHarness, createApiTestHarness} from '@app/api/test/ApiTestHarness';
import {HTTP_STATUS} from '@app/api/test/TestConstants';
import {createBuilder} from '@app/api/test/TestRequestBuilder';
import {afterEach, beforeEach, describe, expect, test} from 'vitest';

describe('Guild role icons', () => {
	let harness: ApiTestHarness;
	beforeEach(async () => {
		harness = await createApiTestHarness();
	});
	afterEach(async () => {
		await harness?.shutdown();
	});

	test('creates emoji icons and uploads, replaces, and removes image icons', async () => {
		const owner = await createTestAccount(harness);
		const guild = await createGuild(harness, owner.token, 'Role icon guild');
		const emojiRole = await createBuilder(harness, owner.token)
			.post(`/guilds/${guild.id}/roles`)
			.body({name: 'Emoji role', unicode_emoji: '⭐'})
			.expect(HTTP_STATUS.OK)
			.execute();
		expect(emojiRole as {icon: string | null; unicode_emoji: string | null}).toMatchObject({
			icon: null,
			unicode_emoji: '⭐',
		});

		const role = await createRole(harness, owner.token, guild.id, {name: 'Image role'});
		const uploaded = await createBuilder(harness, owner.token)
			.patch(`/guilds/${guild.id}/roles/${role.id}`)
			.body({icon: getPngDataUrl()})
			.expect(HTTP_STATUS.OK)
			.execute();
		const uploadedRole = uploaded as {icon: string | null; unicode_emoji: string | null};
		expect(uploadedRole.icon).toBeTruthy();
		expect(uploadedRole.unicode_emoji).toBeNull();

		const removed = await createBuilder(harness, owner.token)
			.patch(`/guilds/${guild.id}/roles/${role.id}`)
			.body({icon: null})
			.expect(HTTP_STATUS.OK)
			.execute();
		expect(removed).toMatchObject({icon: null, unicode_emoji: null});
	});

	test('rejects invalid role icons and icons on the everyone role', async () => {
		const owner = await createTestAccount(harness);
		const guild = await createGuild(harness, owner.token, 'Role icon validation guild');
		await createBuilder(harness, owner.token)
			.patch(`/guilds/${guild.id}/roles/${guild.id}`)
			.body({unicode_emoji: '⭐'})
			.expect(HTTP_STATUS.BAD_REQUEST)
			.execute();
		await createBuilder(harness, owner.token)
			.post(`/guilds/${guild.id}/roles`)
			.body({name: 'Invalid image', icon: Buffer.from('not an image').toString('base64')})
			.expect(HTTP_STATUS.BAD_REQUEST)
			.execute();
	});
});
