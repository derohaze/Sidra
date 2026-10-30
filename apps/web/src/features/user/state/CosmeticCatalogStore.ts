// SPDX-License-Identifier: AGPL-3.0-or-later

import RuntimeConfig from '@app/features/app/state/RuntimeConfig';
import Authentication from '@app/features/auth/state/Authentication';
import {Logger} from '@app/features/platform/utils/AppLogger';
import SessionManager from '@app/features/platform/state/AuthSession';
import {sidraServiceBaseUrl} from '@app/features/user/utils/SidraService';
import {makeAutoObservable, observable, runInAction} from 'mobx';

const logger = new Logger('CosmeticCatalogStore');
const REFRESH_AFTER_MS = 60_000;

export type CosmeticKind = 'badge' | 'avatar_frame' | 'profile_effect';

export interface CosmeticAsset {
	role: string;
	storage_key: string;
	mime_type: string;
	version: number;
	is_current: number;
}

export interface CosmeticCatalogItem {
	id: string;
	kind: CosmeticKind;
	name: string;
	description: string;
	collection: string;
	sort_order: number;
	enabled: boolean;
	premium_required: boolean;
	assignment_required: boolean;
	renderer: string;
	renderer_config: Record<string, unknown>;
	asset_version: number;
	legacy_origin: string | null;
	assets: Array<CosmeticAsset>;
}

class CosmeticCatalogStore {
	private readonly items = observable.map<string, ReadonlyArray<CosmeticCatalogItem>>();
	private readonly unavailableIds = new Map<string, ReadonlySet<string>>();
	private readonly fetchedAt = new Map<string, number>();
	private readonly etags = new Map<string, string>();
	private readonly inFlight = new Set<string>();
	private readonly guildBadges = observable.map<string, ReadonlyArray<string>>();
	private readonly guildFetchedAt = new Map<string, number>();
	private readonly pendingGuilds = new Set<string>();
	private readonly inFlightGuilds = new Set<string>();
	private readonly guildUrls = new Map<string, string>();
	private readonly assignedIds = new Map<string, ReadonlySet<string>>();
	private readonly assignedFetchedAt = new Map<string, number>();
	private readonly assignedInFlight = new Set<string>();
	private guildTimer: ReturnType<typeof setTimeout> | null = null;

	constructor() {
		makeAutoObservable<CosmeticCatalogStore, 'items' | 'unavailableIds' | 'fetchedAt' | 'etags' | 'inFlight' | 'guildBadges' | 'guildFetchedAt' | 'pendingGuilds' | 'inFlightGuilds' | 'guildUrls' | 'assignedIds' | 'assignedFetchedAt' | 'assignedInFlight' | 'guildTimer'>(
			this,
			{items: false, unavailableIds: false, fetchedAt: false, etags: false, inFlight: false, guildBadges: false, guildFetchedAt: false, pendingGuilds: false, inFlightGuilds: false, guildUrls: false, assignedIds: false, assignedFetchedAt: false, assignedInFlight: false, guildTimer: false},
			{autoBind: true},
		);
	}

	getItems(kind: CosmeticKind): ReadonlyArray<CosmeticCatalogItem> {
		const baseUrl = sidraServiceBaseUrl();
		const key = this.key(baseUrl, kind);
		this.request(kind, baseUrl, key);
		return this.items.get(key) ?? [];
	}

	getCachedItems(kind: CosmeticKind): ReadonlyArray<CosmeticCatalogItem> {
		return this.items.get(this.key(sidraServiceBaseUrl(), kind)) ?? [];
	}

	getItem(kind: CosmeticKind, id: string): CosmeticCatalogItem | undefined {
		return this.getItems(kind).find((item) => item.id === id);
	}

	getCachedItem(kind: CosmeticKind, id: string): CosmeticCatalogItem | undefined {
		return this.getCachedItems(kind).find((item) => item.id === id);
	}

	getGuildBadges(guildId: string): ReadonlyArray<string> {
		const baseUrl = sidraServiceBaseUrl();
		const key = this.key(baseUrl, guildId);
		if (guildId && Date.now() - (this.guildFetchedAt.get(key) ?? 0) >= REFRESH_AFTER_MS) {
			this.requestGuildBadges(baseUrl, guildId, key);
		}
		return this.guildBadges.get(key) ?? [];
	}

	isUnavailable(kind: CosmeticKind, id: string): boolean {
		const baseUrl = sidraServiceBaseUrl();
		const key = this.key(baseUrl, kind);
		this.request(kind, baseUrl, key);
		return this.unavailableIds.get(key)?.has(id) ?? false;
	}

	isUnavailableCached(kind: CosmeticKind, id: string): boolean {
		return this.unavailableIds.get(this.key(sidraServiceBaseUrl(), kind))?.has(id) ?? false;
	}

	getAssignedIds(kind: CosmeticKind, userId: string): ReadonlySet<string> | undefined {
		if (userId !== Authentication.currentUserId) return undefined;
		const baseUrl = sidraServiceBaseUrl();
		const key = this.key(baseUrl, `${kind}:${userId}`);
		if (Date.now() - (this.assignedFetchedAt.get(key) ?? 0) >= REFRESH_AFTER_MS) {
			this.requestAssignedIds(baseUrl, kind, key);
		}
		return this.assignedIds.get(key);
	}

	assetUrl(item: CosmeticCatalogItem, role: string): string | null {
		const asset = item.assets.find((candidate) => candidate.role === role && candidate.is_current === 1);
		const endpoint = RuntimeConfig.getSnapshotOrNull()?.staticCdnEndpoint?.replace(/\/+$/, '');
		if (!asset || !endpoint || !/^cosmetics\/[a-z0-9/_-]+\.[a-z0-9]+$/i.test(asset.storage_key)) return null;
		return `${endpoint}/${asset.storage_key}?v=${asset.version}`;
	}

	private request(kind: CosmeticKind, baseUrl: string, key: string): void {
		if (this.inFlight.has(key)) return;
		const fetchedAt = this.fetchedAt.get(key) ?? 0;
		if (Date.now() - fetchedAt < REFRESH_AFTER_MS) return;
		this.inFlight.add(key);
		void this.fetchKind(kind, baseUrl, key);
	}

	private requestGuildBadges(baseUrl: string, guildId: string, key: string): void {
		if (!guildId || this.pendingGuilds.has(key) || this.inFlightGuilds.has(key)) return;
		this.pendingGuilds.add(key);
		this.guildUrls.set(key, baseUrl);
		if (!this.guildTimer) this.guildTimer = setTimeout(() => void this.fetchGuildBadges(), 40);
	}

	private requestAssignedIds(baseUrl: string, kind: CosmeticKind, key: string): void {
		if (this.assignedInFlight.has(key)) return;
		this.assignedInFlight.add(key);
		void this.fetchAssignedIds(baseUrl, kind, key);
	}

	private async fetchGuildBadges(): Promise<void> {
		this.guildTimer = null;
		const keys = [...this.pendingGuilds];
		this.pendingGuilds.clear();
		const grouped = new Map<string, Array<string>>();
		for (const key of keys) {
			const baseUrl = this.guildUrls.get(key);
			if (!baseUrl) continue;
			const ids = grouped.get(baseUrl) ?? [];
			ids.push(key.slice(baseUrl.length + 1));
			grouped.set(baseUrl, ids);
		}
		for (const [baseUrl, ids] of grouped) {
			for (let offset = 0; offset < ids.length; offset += 100) {
				const batch = ids.slice(offset, offset + 100);
				const batchKeys = batch.map((id) => this.key(baseUrl, id));
				for (const key of batchKeys) this.inFlightGuilds.add(key);
				try {
					const response = await fetch(`${baseUrl}/guild-badges?ids=${batch.join(',')}`, {headers: {Accept: 'application/json'}});
					if (!response.ok) throw new Error(`HTTP ${response.status}`);
					const payload = (await response.json()) as Record<string, unknown>;
					runInAction(() => {
						for (const [index, id] of batch.entries()) {
							const badges = payload[id];
							const key = batchKeys[index]!;
							this.guildBadges.set(key, Array.isArray(badges) ? badges.filter((badge): badge is string => typeof badge === 'string') : []);
							this.guildFetchedAt.set(key, Date.now());
						}
					});
				} catch (error) {
					logger.warn('Failed to load guild badges', error);
					for (const key of batchKeys) this.guildFetchedAt.set(key, Date.now() - REFRESH_AFTER_MS + 15_000);
				} finally {
					for (const key of batchKeys) this.inFlightGuilds.delete(key);
				}
			}
		}
	}

	private async fetchKind(kind: CosmeticKind, baseUrl: string, key: string): Promise<void> {
		try {
			const headers: Record<string, string> = {Accept: 'application/json'};
			const etag = this.etags.get(key);
			if (etag) headers['If-None-Match'] = etag;
			const response = await fetch(`${baseUrl}/catalog/${kind}?limit=100&offset=0`, {headers});
			if (response.status === 304) {
				runInAction(() => this.fetchedAt.set(key, Date.now()));
				return;
			}
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const body = (await response.json()) as {items?: unknown; total?: unknown; unavailable_ids?: unknown};
			if (!Array.isArray(body.items)) throw new Error('Invalid catalog response');
			const items = new Map<string, CosmeticCatalogItem>();
			const addItems = (values: Array<unknown>) => {
				for (const item of values) {
					if (!item || typeof item !== 'object') continue;
				const candidate = item as Partial<CosmeticCatalogItem>;
					if (candidate.kind === kind && typeof candidate.id === 'string' && typeof candidate.name === 'string') {
						items.set(candidate.id, candidate as CosmeticCatalogItem);
					}
				}
			};
			addItems(body.items);
			const total = typeof body.total === 'number' && Number.isFinite(body.total) ? body.total : body.items.length;
			for (let offset = 100; offset < total; offset += 100) {
				const page = await fetch(`${baseUrl}/catalog/${kind}?limit=100&offset=${offset}`, {headers: {Accept: 'application/json'}});
				if (!page.ok) throw new Error(`HTTP ${page.status}`);
				const pageBody = (await page.json()) as {items?: unknown};
				if (!Array.isArray(pageBody.items)) throw new Error('Invalid catalog page');
				addItems(pageBody.items);
			}
			const nextEtag = response.headers.get('ETag');
			runInAction(() => {
				this.items.set(key, [...items.values()]);
				this.unavailableIds.set(key, new Set(Array.isArray(body.unavailable_ids) ? body.unavailable_ids.filter((id): id is string => typeof id === 'string') : []));
				this.fetchedAt.set(key, Date.now());
				if (nextEtag) this.etags.set(key, nextEtag);
			});
		} catch (error) {
			logger.warn(`Failed to load ${kind} catalog`, error);
			runInAction(() => this.fetchedAt.set(key, Date.now() - REFRESH_AFTER_MS + 15_000));
		} finally {
			this.inFlight.delete(key);
		}
	}

	private async fetchAssignedIds(baseUrl: string, kind: CosmeticKind, key: string): Promise<void> {
		try {
			const token = SessionManager.token;
			if (!token) throw new Error('Not signed in');
			const response = await fetch(`${baseUrl}/cosmetics/@me/assignments?kind=${kind}`, {
				headers: {Accept: 'application/json', Authorization: token},
			});
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const body = (await response.json()) as {ids?: unknown};
			const ids = new Set(Array.isArray(body.ids) ? body.ids.filter((id): id is string => typeof id === 'string') : []);
			runInAction(() => {
				this.assignedIds.set(key, ids);
				this.assignedFetchedAt.set(key, Date.now());
			});
		} catch (error) {
			logger.warn('Failed to load assigned cosmetics', error);
			this.assignedFetchedAt.set(key, Date.now() - REFRESH_AFTER_MS + 15_000);
		} finally {
			this.assignedInFlight.delete(key);
		}
	}

	private key(baseUrl: string, value: string): string {
		return `${baseUrl}\n${value}`;
	}
}

export default new CosmeticCatalogStore();
