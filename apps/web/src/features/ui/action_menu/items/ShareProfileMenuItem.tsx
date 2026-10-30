// SPDX-License-Identifier: AGPL-3.0-or-later

import {ShareProfileModal} from '@app/features/messaging/components/modals/ShareProfileModal';
import {CopyLinkIcon} from '@app/features/ui/action_menu/ContextMenuIcons';
import {MenuItem} from '@app/features/ui/action_menu/MenuItem';
import * as ModalCommands from '@app/features/ui/commands/ModalCommands';
import {modal} from '@app/features/ui/commands/ModalCommands';
import type {User} from '@app/features/user/models/User';
import {msg} from '@lingui/core/macro';
import {useLingui} from '@lingui/react/macro';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {useCallback} from 'react';

const SHARE_PROFILE_DESCRIPTOR = msg({
	message: 'Share Profile',
	comment: 'Context menu action that opens a dialog to share a user profile in chats and channels.',
});

interface ShareProfileMenuItemProps {
	user: User;
	onClose: () => void;
}

export const ShareProfileMenuItem: React.FC<ShareProfileMenuItemProps> = observer(({user, onClose}) => {
	const {i18n} = useLingui();
	const handleShare = useCallback(() => {
		ModalCommands.pushAfterBottomSheetClose(
			onClose,
			modal(() => <ShareProfileModal user={user} />),
		);
	}, [onClose, user]);

	return (
		<MenuItem
			icon={<CopyLinkIcon size={16} data-flx="ui.action-menu.items.share-profile-menu-item.copy-link-icon" />}
			onClick={handleShare}
			data-flx="ui.action-menu.items.share-profile-menu-item.menu-item.share-profile"
		>
			{i18n._(SHARE_PROFILE_DESCRIPTOR)}
		</MenuItem>
	);
});
