// SPDX-License-Identifier: AGPL-3.0-or-later

import {beforeEach, describe, expect, test, vi} from 'vitest';

const mocks = vi.hoisted(() => {
	let beforeScopeChange: ((event: {previousScope: string; nextScope: string}) => void) | undefined;
	let scopeChange: ((event: {previousScope: string; nextScope: string}) => Promise<void>) | undefined;
	const configureOptions: Array<{scheduler?: (callback: () => void) => void}> = [];
	const registerBefore = vi.fn((listener: typeof beforeScopeChange) => {
		beforeScopeChange = listener;
		return () => undefined;
	});
	const registerAfter = vi.fn((listener: typeof scopeChange) => {
		scopeChange = listener;
		return () => undefined;
	});
	return {
		appStorage: {
			getItem: vi.fn(async () => null),
			setItem: vi.fn(async () => undefined),
			removeItem: vi.fn(async () => undefined),
			subscribe: vi.fn(() => () => undefined),
		},
		beforeScopeChange: () => beforeScopeChange,
		scopeChange: () => scopeChange,
		configureOptions,
		registerBefore,
		registerAfter,
		configurePersistable: vi.fn((_config: unknown, options: {scheduler?: (callback: () => void) => void}) => {
			configureOptions.push(options);
		}),
		makePersistable: vi.fn(async () => undefined),
		pausePersisting: vi.fn(),
		hydrateStore: vi.fn(async () => undefined),
		startPersisting: vi.fn(),
		stopPersisting: vi.fn(),
	};
});

vi.mock('@app/features/platform/state/PersistentStorage', () => ({
	default: mocks.appStorage,
	onBeforeAppStorageScopeChange: mocks.registerBefore,
	subscribeAppStorageScope: mocks.registerAfter,
}));

vi.mock('@app/features/platform/utils/AppLogger', () => ({
	Logger: class {
		debug(): void {}
		error(): void {}
	},
}));

vi.mock('mobx-persist-store', () => ({
	configurePersistable: mocks.configurePersistable,
	makePersistable: mocks.makePersistable,
	pausePersisting: mocks.pausePersisting,
	hydrateStore: mocks.hydrateStore,
	startPersisting: mocks.startPersisting,
	stopPersisting: mocks.stopPersisting,
}));

describe('MobX persistence during storage scope changes', () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
		mocks.configureOptions.length = 0;
	});

	test('flushes pending writes and pauses stores before the scoped cache is swapped', async () => {
		const {makePersistent} = await import('@app/features/platform/utils/MobXPersistence');
		const order: Array<string> = [];
		mocks.pausePersisting.mockImplementation(() => order.push('pause'));
		mocks.startPersisting.mockImplementation(() => order.push('resume'));
		await makePersistent({value: 0}, 'scope-change-test', ['value']);

		const schedule = mocks.configureOptions[0]?.scheduler;
		expect(schedule).toBeTypeOf('function');
		schedule?.(() => order.push('flush'));
		await mocks.beforeScopeChange()?.({previousScope: 'account-a', nextScope: 'account-b'});

		expect(order).toEqual(['flush', 'pause']);
		await mocks.scopeChange()?.({previousScope: 'account-a', nextScope: 'account-b'});
		expect(order).toEqual(['flush', 'pause', 'resume']);
	});

	test('resumes a store when scope hydration fails so later changes can persist', async () => {
		const {makePersistent} = await import('@app/features/platform/utils/MobXPersistence');
		const store = {value: 0};
		await makePersistent(store, 'failed-scope-hydration', ['value']);
		mocks.hydrateStore.mockRejectedValueOnce(new Error('cache unavailable'));

		await mocks.beforeScopeChange()?.({previousScope: 'account-a', nextScope: 'account-b'});
		await mocks.scopeChange()?.({previousScope: 'account-a', nextScope: 'account-b'});

		expect(mocks.pausePersisting).toHaveBeenCalledTimes(1);
		expect(mocks.startPersisting).toHaveBeenCalledTimes(1);
	});

	test('resumes every store even when a rehydration listener throws', async () => {
		const {makePersistent} = await import('@app/features/platform/utils/MobXPersistence');
		await makePersistent({value: 0}, 'throwing-scope-listener', ['value'], {
			onRehydrated: () => {
				throw new Error('listener failed');
			},
		});

		await mocks.beforeScopeChange()?.({previousScope: 'account-a', nextScope: 'account-b'});
		await mocks.scopeChange()?.({previousScope: 'account-a', nextScope: 'account-b'});

		expect(mocks.startPersisting).toHaveBeenCalledTimes(1);
	});
});
