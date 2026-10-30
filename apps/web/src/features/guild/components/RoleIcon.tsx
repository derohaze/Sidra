// SPDX-License-Identifier: AGPL-3.0-or-later

import styles from '@app/features/guild/components/RoleIcon.module.css';
import type {GuildRole} from '@app/features/guild/models/GuildRole';
import * as AvatarUtils from '@app/features/user/utils/AvatarUtils';
import {clsx} from 'clsx';
import type React from 'react';

export const RoleIcon: React.FC<{role: Pick<GuildRole, 'id' | 'icon' | 'unicodeEmoji'>; sizePx?: number; className?: string}> = ({
	role,
	sizePx,
	className,
}) => {
	const url = role.icon?.startsWith('data:') ? role.icon : AvatarUtils.getRoleIconURL({id: role.id, icon: role.icon});
	const style = sizePx ? ({'--role-icon-size': `${sizePx}px`} as React.CSSProperties) : undefined;
	if (!url && !role.unicodeEmoji) return null;
	return (
		<span className={clsx(styles.icon, className)} style={style} aria-hidden="true" data-flx="guild.role-icon">
			{url ? <img className={styles.image} src={url} alt="" draggable={false} /> : role.unicodeEmoji}
		</span>
	);
};
