// SPDX-License-Identifier: AGPL-3.0-or-later

import RuntimeConfig from '@app/features/app/state/RuntimeConfig';
import CosmeticCatalogStore from '@app/features/user/state/CosmeticCatalogStore';
import {SIDRA_BADGE_ART_VERSION, SIDRA_STATIC_PATHS} from '@sidra/constants/src/BrandConstants';
import {SIDRA_BADGE_IDS, type SidraBadgeId} from '@sidra/constants/src/SidraBadgeConstants';
import type {MessageDescriptor} from '@lingui/core';
import {msg} from '@lingui/core/macro';

export interface SidraBadge {
	id: SidraBadgeId;
	name: MessageDescriptor;
	description: MessageDescriptor;
}

const BADGE_COPY: Record<SidraBadgeId, Omit<SidraBadge, 'id'>> = {
	staff: {
		name: msg({message: 'Sidra Staff', comment: 'Profile badge name.'}),
		description: msg({message: 'Part of the team that builds Sidra.', comment: 'Profile badge description.'}),
	},
	og: {
		name: msg({message: 'OG', comment: 'Profile badge name: one of the very first people on Sidra.'}),
		description: msg({message: 'Here since the very beginning.', comment: 'Profile badge description.'}),
	},
	developer: {
		name: msg({message: 'Developer', comment: 'Profile badge name.'}),
		description: msg({message: 'Builds bots, apps or code for Sidra.', comment: 'Profile badge description.'}),
	},
	moderator: {
		name: msg({message: 'Moderator', comment: 'Profile badge name.'}),
		description: msg({message: 'Helps keep Sidra communities safe.', comment: 'Profile badge description.'}),
	},
	partner: {
		name: msg({message: 'Partner', comment: 'Profile badge name.'}),
		description: msg({message: 'Runs a partnered community.', comment: 'Profile badge description.'}),
	},
	verified: {
		name: msg({message: 'Verified', comment: 'Profile badge name.'}),
		description: msg({message: 'Identity confirmed by the Sidra team.', comment: 'Profile badge description.'}),
	},
	subscriber: {
		name: msg({message: 'Subscriber', comment: 'Profile badge name: has a paid Sidra subscription.'}),
		description: msg({message: 'Supports Sidra with a subscription.', comment: 'Profile badge description.'}),
	},
	booster: {
		name: msg({message: 'Booster', comment: 'Profile badge name.'}),
		description: msg({message: 'Boosts a community they love.', comment: 'Profile badge description.'}),
	},
	early_supporter: {
		name: msg({message: 'Early Supporter', comment: 'Profile badge name.'}),
		description: msg({message: 'Backed Sidra early on.', comment: 'Profile badge description.'}),
	},
	bug_hunter: {
		name: msg({message: 'Bug Hunter', comment: 'Profile badge name.'}),
		description: msg({message: 'Found and reported bugs in Sidra.', comment: 'Profile badge description.'}),
	},
};

/** One catalog drives app, website, and profile badge order and artwork. */
export const SIDRA_BADGES: ReadonlyArray<SidraBadge> = SIDRA_BADGE_IDS.map((id) => ({id, ...BADGE_COPY[id]}));

const BY_ID = new Map<string, SidraBadge>(SIDRA_BADGES.map((badge) => [badge.id, badge]));

export function getSidraBadge(id: string): SidraBadge | undefined {
	return BY_ID.get(id);
}

/** Known ids only, deduplicated, in catalog order. */
export function sortSidraBadgeIds(ids: Iterable<string>): Array<string> {
	const wanted = new Set(ids);
	const known = SIDRA_BADGES.filter((badge) => wanted.delete(badge.id)).map((badge) => badge.id);
	const catalog = CosmeticCatalogStore.getItems('badge');
	const rank = new Map(catalog.map((badge, index) => [badge.id, badge.sort_order || index]));
	return [...known, ...wanted].sort((a, b) => (rank.get(a) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b) ?? Number.MAX_SAFE_INTEGER) || a.localeCompare(b));
}

export function sidraBadgeImageUrl(id: string, size: 64 | 128 = 64): string {
	const cosmetic = CosmeticCatalogStore.getItem('badge', id);
	if (cosmetic) {
		const managedAsset =
			CosmeticCatalogStore.assetUrl(cosmetic, `icon_${size}`) ??
			CosmeticCatalogStore.assetUrl(cosmetic, 'icon') ??
			CosmeticCatalogStore.assetUrl(cosmetic, 'badge');
		if (managedAsset) return managedAsset;
	}
	const endpoint = RuntimeConfig.getSnapshotOrNull()?.staticCdnEndpoint?.replace(/\/+$/, '');
	if (!endpoint) return `${SIDRA_STATIC_PATHS.BADGES}/${id}${size === 64 ? '@64' : ''}.png?v=${SIDRA_BADGE_ART_VERSION}`;
	return `${endpoint}${SIDRA_STATIC_PATHS.BADGES}/${id}${size === 64 ? '@64' : ''}.png?v=${SIDRA_BADGE_ART_VERSION}`;
}
