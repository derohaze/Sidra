// SPDX-License-Identifier: AGPL-3.0-or-later

import {makePersistent} from '@app/features/platform/utils/MobXPersistence';
import {makeAutoObservable} from 'mobx';

/** Every profile effect id. Keep in sync with the allow-list in services/profile/service/server.ts and the registry in
 * features/user/components/profile_effects/registry.ts. */
export const PROFILE_EFFECT_IDS = [
	'spark_surge',
	'sakura_drift',
	'snowfall',
	'ember',
	'starlight',
	'heartbeat',
	'rainy_day',
	'bubbles',
	'confetti',
	'glitch',
	'synthwave',
	'gilded_banner',
	// The Angelic collection (premium, video effects).
	'seraph',
	'moonwing',
	'halo_light',
	'feather_fall',
	'stardust_veil',
] as const;

export type ProfileEffectId = (typeof PROFILE_EFFECT_IDS)[number];

/** Effects switched off for now: hidden from the picker and never shown. Keep in sync with DISABLED_EFFECT_IDS in
 * services/profile/service/server.ts. */
export const DISABLED_PROFILE_EFFECT_IDS: ReadonlySet<string> = new Set([
	'seraph',
	'moonwing',
	'halo_light',
	'feather_fall',
	'stardust_veil',
]);
/** What can be stored for a user: an effect, or 'none' for an explicit "no effect". */
export type ProfileEffectChoice = string | 'none';

/**
 * Effects only premium users (see PREMIUM_BADGE_IDS) may pick. The sidecar enforces this too: keep in sync with
 * PREMIUM_EFFECT_IDS / PREMIUM_BADGES in services/profile/service/server.ts.
 */
export const PREMIUM_PROFILE_EFFECT_IDS: ReadonlySet<ProfileEffectId> = new Set<ProfileEffectId>([
	'seraph',
	'moonwing',
	'halo_light',
	'feather_fall',
	'stardust_veil',
]);

/** Holding any of these Sidra badges makes a user premium. */
export const PREMIUM_BADGE_IDS: ReadonlySet<string> = new Set(['subscriber', 'staff']);

export function isPremiumProfileEffect(id: string): boolean {
	return (PREMIUM_PROFILE_EFFECT_IDS as ReadonlySet<string>).has(id as ProfileEffectId);
}

export function hasPremiumBadge(badgeIds: ReadonlyArray<string>): boolean {
	return badgeIds.some((id) => PREMIUM_BADGE_IDS.has(id));
}

export function isProfileEffectId(value: unknown): value is ProfileEffectId {
	return typeof value === 'string' && (PROFILE_EFFECT_IDS as ReadonlyArray<string>).includes(value);
}

class ProfileEffectPreferences {
	/**
	 * Legacy per-device opt-out from before choices were stored server-side. ProfileEffectStore clears it when the
	 * account's stored choice is first loaded, without copying a device preference to the shared account choice.
	 */
	showOwnProfileEffect = true;

	constructor() {
		makeAutoObservable(this, {}, {autoBind: true});
		void makePersistent(this, 'SidraProfileEffectPreferences', ['showOwnProfileEffect']);
	}

	setShowOwnProfileEffect(value: boolean): void {
		this.showOwnProfileEffect = value;
	}
}

export const ProfileEffectPrefs = new ProfileEffectPreferences();
