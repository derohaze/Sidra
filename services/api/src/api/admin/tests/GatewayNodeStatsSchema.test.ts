// SPDX-License-Identifier: AGPL-3.0-or-later

import {NodeStatsResponse} from '@sidra/schema/src/domains/admin/AdminSchemas';
import {describe, expect, it} from 'vitest';

describe('Admin Gateway node statistics schema', () => {
	it('accepts null counters and memory for nodes that did not answer', () => {
		const response = NodeStatsResponse.parse({
			status: 'healthy',
			sessions: 1,
			session_resumes_total: 0,
			websocket_dispatches_total: 0,
			websocket_dispatch_drops_total: 0,
			guilds: 0,
			presences: 0,
			calls: 0,
			memory: {total: '100', processes: '60', system: '40'},
			process_count: 10,
			process_limit: 20,
			uptime_seconds: 100,
			node_count: 1,
			nodes: [
				{
					node_id: 'gateway@unavailable',
					status: 'unavailable',
					sessions: null,
					session_resumes_total: null,
					websocket_dispatches_total: null,
					websocket_dispatch_drops_total: null,
					guilds: null,
					presences: null,
					calls: null,
					memory: {total: null, processes: null, system: null},
					process_count: null,
					process_limit: null,
					uptime_seconds: null,
				},
			],
		});

		expect(response.nodes[0]?.sessions).toBeNull();
		expect(response.nodes[0]?.memory.total).toBeNull();
	});
});
