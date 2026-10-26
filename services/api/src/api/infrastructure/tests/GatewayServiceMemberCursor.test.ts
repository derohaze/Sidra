// SPDX-License-Identifier: AGPL-3.0-or-later

import {createGuildID, createUserID} from '@app/api/BrandedTypes';
import {GatewayRpcClient} from '@app/api/infrastructure/GatewayRpcClient';
import {GatewayService} from '@app/api/infrastructure/GatewayService';
import {afterEach, describe, expect, it} from 'vitest';

describe('GatewayService member list cursor', () => {
	afterEach(async () => {
		await GatewayRpcClient.resetForTests();
	});

	it('starts at the first member when the cursor is zero', async () => {
		const calls: Array<Record<string, unknown>> = [];
		GatewayRpcClient.createForTests({
			async call(_method: string, params: Record<string, unknown>): Promise<unknown> {
				calls.push(params);
				return {members: [], total: 0};
			},
			async destroy(): Promise<void> {},
		});
		const service = new GatewayService();

		await service.listGuildMembersCursor({guildId: createGuildID(1n), limit: 1000, after: createUserID(0n)});
		await service.listGuildMembersCursor({guildId: createGuildID(1n), limit: 1000, after: createUserID(5n)});

		expect(calls).toEqual([
			{guild_id: '1', limit: 1000},
			{guild_id: '1', limit: 1000, after: '5'},
		]);
	});
});
