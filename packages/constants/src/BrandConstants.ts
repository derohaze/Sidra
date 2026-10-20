// SPDX-License-Identifier: AGPL-3.0-or-later

import brand from '../../../config/branding.json';

export const SIDRA_BRAND_NAME = brand.name;
export const SIDRA_PRIMARY_DOMAIN = brand.domain;
export const SIDRA_BRAND_PRIMARY_COLOR = brand.primaryColor;
export const SIDRA_PUBLIC_ORIGIN = `https://${SIDRA_PRIMARY_DOMAIN}`;
export const SIDRA_SUPPORT_EMAIL = brand.supportEmail;

/** Public static paths are shared by the website, clients, and admin UI. */
export const SIDRA_STATIC_PATHS = {
	AVATARS: brand.staticPaths.avatars,
	BADGES: brand.staticPaths.badges,
} as const;

export const SIDRA_BADGE_ART_VERSION = String(brand.badgeArtVersion);
export const SIDRA_AVATAR_ART_VERSION = String(brand.avatarArtVersion);
export const SIDRA_DEFAULT_AVATAR_COLORS: ReadonlyArray<number> = Object.freeze(
	brand.defaultAvatarColors.map((color) => Number.parseInt(color.slice(1), 16)),
);
