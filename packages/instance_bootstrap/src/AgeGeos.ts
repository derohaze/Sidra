// SPDX-License-Identifier: AGPL-3.0-or-later

import ageGeos from '@sidra/constants/src/AgeGeos.json' with {type: 'json'};
import type {GeoEntry} from '@sidra/instance_bootstrap/src/Types';

export const AGE_RESTRICTED_GEOS: ReadonlyArray<GeoEntry> = ageGeos.ageRestrictedGeos;
export const AGE_BLOCKED_GEOS: ReadonlyArray<GeoEntry> = ageGeos.ageBlockedGeos;
