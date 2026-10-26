// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	MOVE_LEFT_DESCRIPTOR,
	MOVE_RIGHT_DESCRIPTOR,
} from '@app/features/auth/components/accounts/account_switcher/AccountSwitcherMessages';
import {
	COPY_USER_ID_DESCRIPTOR,
	SIGN_OUT_DESCRIPTOR,
} from '@app/features/i18n/utils/CommonMessageDescriptors';
import {SIGN_IN_AGAIN_DESCRIPTOR} from '@app/features/auth/components/accounts/account_switcher_modal/AccountPickerShared';
import {MenuGroup} from '@app/features/ui/action_menu/MenuGroup';
import {MenuItem} from '@app/features/ui/action_menu/MenuItem';
import {useLingui} from '@lingui/react/macro';
import {ArrowLeftIcon, ArrowRightIcon, CopyIcon, SignInIcon, SignOutIcon} from '@phosphor-icons/react';
import type React from 'react';

export interface AccountSwitcherAccountMenuProps {
	readonly isExpired: boolean;
	readonly onMoveLeft: (() => void) | null;
	readonly onMoveRight: (() => void) | null;
	readonly onSignInAgain: () => void;
	readonly onCopyUserId: () => void;
	readonly onSignOut: () => void;
	readonly 'data-flx'?: string;
}

export function AccountSwitcherAccountMenu({
	isExpired,
	onMoveLeft,
	onMoveRight,
	onSignInAgain,
	onCopyUserId,
	onSignOut,
	'data-flx': dataFlx,
}: AccountSwitcherAccountMenuProps): React.ReactElement {
	const {i18n} = useLingui();
	return (
		<MenuGroup data-flx={dataFlx}>
			{onMoveLeft == null ? null : (
				<MenuItem icon={<ArrowLeftIcon size={18} />} onClick={onMoveLeft}>
					{i18n._(MOVE_LEFT_DESCRIPTOR)}
				</MenuItem>
			)}
			{onMoveRight == null ? null : (
				<MenuItem icon={<ArrowRightIcon size={18} />} onClick={onMoveRight}>
					{i18n._(MOVE_RIGHT_DESCRIPTOR)}
				</MenuItem>
			)}
			{isExpired ? (
				<MenuItem icon={<SignInIcon size={18} />} onClick={onSignInAgain}>
					{i18n._(SIGN_IN_AGAIN_DESCRIPTOR)}
				</MenuItem>
			) : null}
			<MenuItem icon={<CopyIcon size={18} />} onClick={onCopyUserId}>
				{i18n._(COPY_USER_ID_DESCRIPTOR)}
			</MenuItem>
			<MenuItem danger icon={<SignOutIcon size={18} />} onClick={onSignOut}>
				{i18n._(SIGN_OUT_DESCRIPTOR)}
			</MenuItem>
		</MenuGroup>
	);
}
