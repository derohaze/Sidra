// SPDX-License-Identifier: AGPL-3.0-or-later

import type {User} from '@app/features/user/models/User';
import ProfileFrameStore from '@app/features/user/state/ProfileFrameStore';
import SidraBadgeStore from '@app/features/user/state/SidraBadgeStore';
import CosmeticCatalogStore from '@app/features/user/state/CosmeticCatalogStore';
import {hasPremiumBadge, REMOVED_PROFILE_COSMETIC_IDS} from '@app/features/user/utils/ProfileEffectIds';
import {
	isPremiumProfileFrame,
	isProfileFrameId,
	type ProfileFrameChoice,
} from '@app/features/user/utils/ProfileFrameIds';

/**
 * Sidra profile frames: illustrated art hugging the outline of a profile card (see
 * features/user/components/profile_frames). A user's choice is stored by the Sidra sidecar (/sidra/frames) so
 * everyone sees it. Nobody has a frame by default.
 */
export {
	isPremiumProfileFrame,
	isProfileFrameId,
	PREMIUM_PROFILE_FRAME_IDS,
	PROFILE_FRAME_IDS,
	type ProfileFrameChoice,
	type ProfileFrameId,
} from '@app/features/user/utils/ProfileFrameIds';

type FrameUser = Pick<User, 'id' | 'isPremium' | 'premiumPerksDisabled'> & {bot?: boolean; system?: boolean};

function hasPremiumFrameAccess(user: FrameUser, profilePremiumType?: number | null): boolean {
	const isAccountPremium = user.premiumPerksDisabled !== true && (profilePremiumType == null ? user.isPremium() : profilePremiumType > 0);
	return isAccountPremium || hasPremiumBadge(SidraBadgeStore.getBadges(user.id));
}

export function canUseProfileFrame(user: FrameUser, frame: string, requireAssignment = false): boolean {
	if (REMOVED_PROFILE_COSMETIC_IDS.has(frame)) return false;
	if (CosmeticCatalogStore.isUnavailable('avatar_frame', frame)) return false;
	const item = CosmeticCatalogStore.getItem('avatar_frame', frame);
	if (!item && !isProfileFrameId(frame)) return false;
	if (item && !item.enabled) return false;
	if (requireAssignment && item?.assignment_required) {
		const assignedIds = CosmeticCatalogStore.getAssignedIds('avatar_frame', user.id);
		if (!assignedIds?.has(frame)) return false;
	}
	const premiumRequired = item ? item.premium_required : isPremiumProfileFrame(frame);
	return !premiumRequired || hasPremiumFrameAccess(user);
}

/** The frame to draw on this user's card, or null. Reading it from an observer subscribes and queues a batched lookup. */
export function getProfileFrame(
	user: FrameUser | null | undefined,
	profilePremiumType?: number | null,
): string | null {
	if (user == null || user.bot || user.system) return null;
	const stored = ProfileFrameStore.getChoice(user.id);
	if (stored == null || stored === 'none') return null;
	if (REMOVED_PROFILE_COSMETIC_IDS.has(stored)) return null;
	const catalogItem = CosmeticCatalogStore.getItem('avatar_frame', stored);
	if (!catalogItem && !isProfileFrameId(stored)) return null;
	if (CosmeticCatalogStore.isUnavailable('avatar_frame', stored) || (catalogItem && !catalogItem.enabled)) return null;
	const premiumRequired = catalogItem ? catalogItem.premium_required : isPremiumProfileFrame(stored);
	if (premiumRequired && !hasPremiumFrameAccess(user, profilePremiumType)) return null;
	return stored;
}

/** The current user's choice for the settings UI ('none' when nothing is stored, undefined while loading). */
export function getOwnProfileFrameChoice(user: FrameUser): ProfileFrameChoice | undefined {
	const stored = ProfileFrameStore.getChoice(user.id);
	if (stored === undefined) return undefined;
	const item = stored != null && stored !== 'none' ? CosmeticCatalogStore.getItem('avatar_frame', stored) : undefined;
	if (stored != null && stored !== 'none' && !canUseProfileFrame(user, stored, true)) {
		return 'none';
	}
	return stored ?? 'none';
}
