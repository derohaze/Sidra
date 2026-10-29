// SPDX-License-Identifier: AGPL-3.0-or-later

import RuntimeConfig from '@app/features/app/state/RuntimeConfig';
import {Logger} from '@app/features/platform/utils/AppLogger';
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
	private readonly items = observable.map<CosmeticKind, ReadonlyArray<CosmeticCatalogItem>>();
	private readonly fetchedAt = new Map<CosmeticKind, number>();
	private readonly etags = new Map<CosmeticKind, string>();
	private readonly inFlight = new Set<CosmeticKind>();
	private readonly guildBadges = observable.map<string, ReadonlyArray<string>>();
	private readonly pendingGuilds = new Set<string>();
	private readonly inFlightGuilds = new Set<string>();
	private guildTimer: ReturnType<typeof setTimeout> | null = null;

	constructor() {
		makeAutoObservable<CosmeticCatalogStore, 'items' | 'fetchedAt' | 'etags' | 'inFlight' | 'guildBadges' | 'pendingGuilds' | 'inFlightGuilds' | 'guildTimer'>(
			this,
			{items: false, fetchedAt: false, etags: false, inFlight: false, guildBadges: false, pendingGuilds: false, inFlightGuilds: false, guildTimer: false},
			{autoBind: true},
		);
	}

	getItems(kind: CosmeticKind): ReadonlyArray<CosmeticCatalogItem> {
		this.request(kind);
		return this.items.get(kind) ?? [];
	}

	getItem(kind: CosmeticKind, id: string): CosmeticCatalogItem | undefined {
		return this.getItems(kind).find((item) => item.id === id);
	}

	getGuildBadges(guildId: string): ReadonlyArray<string> {
		if (guildId && !this.guildBadges.has(guildId)) this.requestGuildBadges(guildId);
		return this.guildBadges.get(guildId) ?? [];
	}

	assetUrl(item: CosmeticCatalogItem, role: string): string | null {
		const asset = item.assets.find((candidate) => candidate.role === role && candidate.is_current === 1);
		const endpoint = RuntimeConfig.getSnapshotOrNull()?.staticCdnEndpoint?.replace(/\/+$/, '');
		if (!asset || !endpoint || !/^cosmetics\/[a-z0-9/_-]+\.[a-z0-9]+$/i.test(asset.storage_key)) return null;
		return `${endpoint}/${asset.storage_key}?v=${asset.version}`;
	}

	private request(kind: CosmeticKind): void {
		if (this.inFlight.has(kind)) return;
		const fetchedAt = this.fetchedAt.get(kind) ?? 0;
		if (Date.now() - fetchedAt < REFRESH_AFTER_MS) return;
		this.inFlight.add(kind);
		void this.fetchKind(kind);
	}

	private requestGuildBadges(guildId: string): void {
		if (!guildId || this.pendingGuilds.has(guildId) || this.inFlightGuilds.has(guildId)) return;
		this.pendingGuilds.add(guildId);
		if (!this.guildTimer) this.guildTimer = setTimeout(() => void this.fetchGuildBadges(), 40);
	}

	private async fetchGuildBadges(): Promise<void> {
		this.guildTimer = null;
		const ids = [...this.pendingGuilds];
		this.pendingGuilds.clear();
		for (let offset = 0; offset < ids.length; offset += 100) {
			const batch = ids.slice(offset, offset + 100);
			for (const id of batch) this.inFlightGuilds.add(id);
			try {
				const response = await fetch(`${sidraServiceBaseUrl()}/guild-badges?ids=${batch.join(',')}`, {headers: {Accept: 'application/json'}});
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				const payload = (await response.json()) as Record<string, unknown>;
				runInAction(() => {
					for (const id of batch) {
						const badges = payload[id];
						this.guildBadges.set(id, Array.isArray(badges) ? badges.filter((badge): badge is string => typeof badge === 'string') : []);
					}
				});
			} catch (error) {
				logger.warn('Failed to load guild badges', error);
			} finally {
				for (const id of batch) this.inFlightGuilds.delete(id);
			}
		}
	}

	private async fetchKind(kind: CosmeticKind): Promise<void> {
		try {
			const headers: Record<string, string> = {Accept: 'application/json'};
			const etag = this.etags.get(kind);
			if (etag) headers['If-None-Match'] = etag;
			const response = await fetch(`${sidraServiceBaseUrl()}/catalog/${kind}`, {headers});
			if (response.status === 304) {
				runInAction(() => this.fetchedAt.set(kind, Date.now()));
				return;
			}
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const body = (await response.json()) as {items?: unknown};
			if (!Array.isArray(body.items)) throw new Error('Invalid catalog response');
			const items = body.items.filter((item): item is CosmeticCatalogItem => {
				if (!item || typeof item !== 'object') return false;
				const candidate = item as Partial<CosmeticCatalogItem>;
				return candidate.kind === kind && typeof candidate.id === 'string' && typeof candidate.name === 'string';
			});
			const nextEtag = response.headers.get('ETag');
			runInAction(() => {
				this.items.set(kind, items);
				this.fetchedAt.set(kind, Date.now());
				if (nextEtag) this.etags.set(kind, nextEtag);
			});
		} catch (error) {
			logger.warn(`Failed to load ${kind} catalog`, error);
			runInAction(() => this.fetchedAt.set(kind, Date.now() - REFRESH_AFTER_MS + 15_000));
		} finally {
			this.inFlight.delete(kind);
		}
	}
}

export default new CosmeticCatalogStore();
