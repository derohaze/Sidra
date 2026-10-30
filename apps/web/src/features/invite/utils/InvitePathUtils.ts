// SPDX-License-Identifier: AGPL-3.0-or-later

import {isReservedDirectInviteSegment} from '@sidra/constants/src/InviteConstants';

export function isDirectInvitePathname(pathname: string): boolean {
	const match = /^\/([a-zA-Z0-9-]{2,32})(?:\/login)?$/.exec(pathname);
	return match != null && !isReservedDirectInviteSegment(match[1]);
}
