// SPDX-License-Identifier: AGPL-3.0-or-later

import {SubMenu as MenuItemSubmenu} from '@app/features/ui/action_menu/ContextMenu';
import {StaffUserControlsMenuItems} from '@app/features/ui/action_menu/items/StaffUserControlsMenuItems';
import {MenuGroup} from '@app/features/ui/action_menu/MenuGroup';
import type {User} from '@app/features/user/models/User';
import {msg} from '@lingui/core/macro';
import {useLingui} from '@lingui/react/macro';
import type React from 'react';

const STAFF_CONTROLS_DESCRIPTOR = msg({
	message: 'Staff controls',
	comment: 'Menu item that opens staff controls for a community member.',
});

export const StaffControlsMenuItem: React.FC<{user: User}> = ({user}) => {
	const {i18n} = useLingui();
	return (
		<MenuItemSubmenu
			label={i18n._(STAFF_CONTROLS_DESCRIPTOR)}
			render={() => (
				<MenuGroup data-flx="ui.action-menu.items.staff-controls-menu-item.staff-controls-menu-group">
					<StaffUserControlsMenuItems user={user} />
				</MenuGroup>
			)}
			data-flx="ui.action-menu.items.staff-controls-menu-item.menu-item-submenu"
		/>
	);
};
