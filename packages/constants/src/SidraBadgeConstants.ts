// SPDX-License-Identifier: AGPL-3.0-or-later

import brand from '../../../config/branding.json';

export type SidraBadgeId =
	| 'staff'
	| 'og'
	| 'developer'
	| 'moderator'
	| 'partner'
	| 'verified'
	| 'subscriber'
	| 'booster'
	| 'early_supporter'
	| 'bug_hunter';

/** Canonical badge catalog order; used by the client and profile service. */
export const SIDRA_BADGE_IDS = brand.badgeIds as ReadonlyArray<SidraBadgeId>;
