// SPDX-License-Identifier: AGPL-3.0-or-later

import type {User} from '@app/features/user/models/User';
import ProfileFrameStore from '@app/features/user/state/ProfileFrameStore';
import SidraBadgeStore from '@app/features/user/state/SidraBadgeStore';
import CosmeticCatalogStore from '@app/features/user/state/CosmeticCatalogStore';
import {hasPremiumBadge} from '@app/features/user/utils/ProfileEffectIds';
import {
	isPremiumProfileFrame,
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

/** The frame to draw on this user's card, or null. Reading it from an observer subscribes and queues a batched lookup. */
export function getProfileFrame(
	user: FrameUser | null | undefined,
	profilePremiumType?: number | null,
): string | null {
	if (user == null || user.bot || user.system) return null;
	const stored = ProfileFrameStore.getChoice(user.id);
	if (stored == null || stored === 'none') return null;
	const catalogItem = CosmeticCatalogStore.getItem('avatar_frame', stored);
	if ((catalogItem?.premium_required || isPremiumProfileFrame(stored)) && !hasPremiumFrameAccess(user, profilePremiumType)) return null;
	return stored;
}

/** The current user's choice for the settings UI ('none' when nothing is stored, undefined while loading). */
export function getOwnProfileFrameChoice(user: FrameUser): ProfileFrameChoice | undefined {
	const stored = ProfileFrameStore.getChoice(user.id);
	if (stored === undefined) return undefined;
	const item = stored != null && stored !== 'none' ? CosmeticCatalogStore.getItem('avatar_frame', stored) : undefined;
	if (stored != null && stored !== 'none' && (item?.premium_required || isPremiumProfileFrame(stored)) && !hasPremiumFrameAccess(user)) {
		return 'none';
	}
	return stored ?? 'none';
}
