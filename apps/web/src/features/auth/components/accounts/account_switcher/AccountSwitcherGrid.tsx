// SPDX-License-Identifier: AGPL-3.0-or-later

import {DragItemType, type AccountTileDragItem} from '@app/features/app/components/layout/types/DndTypes';
import {useAccountAvatarURL} from '@app/features/auth/AccountAvatarUtils';
import {getAccountDisplayLabels, resolveAccountInstanceLabel} from '@app/features/auth/AccountDisplayUtils';
import {
	AccountSwitcherAddTile,
	AccountSwitcherTileView,
	ADD_ACCOUNT_TILE_KEY,
	AccountTileLineTone,
	type AccountMenuTrigger,
	type AccountSwitcherTileModel,
} from '@app/features/auth/components/accounts/account_switcher/AccountSwitcherTile';
import styles from '@app/features/auth/components/accounts/account_switcher/AccountSwitcherOverlay.module.css';
import {
	CONNECTION_OFFLINE_DESCRIPTOR,
	CURRENT_ACCOUNT_DESCRIPTOR,
	HAS_UNREAD_MESSAGES_DESCRIPTOR,
	ON_INSTANCE_DESCRIPTOR,
	RECONNECTING_DESCRIPTOR,
	SLOT_POSITION_DESCRIPTOR,
} from '@app/features/auth/components/accounts/account_switcher/AccountSwitcherMessages';
import {getAccountTileActivity, AccountTileConnection} from '@app/features/auth/components/accounts/account_switcher/AccountSwitcherActivity';
import {useAccountInstanceBadge} from '@app/features/auth/components/accounts/account_switcher/useAccountInstanceBadge';
import {getAccountKey} from '@app/features/auth/state/AccountStorageKey';
import type {InstanceInfo} from '@app/features/auth/flow/instance_selector/InstanceDirectoryStorage';
import {msg} from '@lingui/core/macro';
import type {Account} from '@app/features/platform/state/AuthSession';
import type {SwitcherAvatarMediaSize} from '@app/features/auth/components/accounts/account_switcher/AccountSwitcherNavigation';
import {useLingui} from '@lingui/react/macro';
import {observer} from 'mobx-react-lite';
import {useDrag, useDrop} from 'react-dnd';
import type React from 'react';

interface ReorderProps {
	readonly order: ReadonlyArray<string>;
	readonly enabled: boolean;
	readonly isReordering: boolean;
	readonly animateLayout: boolean;
	readonly onMoveTile: (accountKey: string, index: number) => void;
	readonly onDragEnd: () => void;
	readonly onDropTile: () => void;
}

export interface AccountSwitcherGridProps {
	readonly gridRef: React.RefCallback<HTMLUListElement>;
	readonly accounts: ReadonlyArray<Account>;
	readonly slotByKey: ReadonlyMap<string, number>;
	readonly currentAccountKey: string | null;
	readonly showInstance: boolean;
	readonly knownInstances: ReadonlyArray<InstanceInfo>;
	readonly mediaSize: SwitcherAvatarMediaSize;
	readonly reorder: ReorderProps;
	readonly showAddTile: boolean;
	readonly activeKey: string | null;
	readonly isManaging: boolean;
	readonly pendingKey: string | null;
	readonly menuKey: string | null;
	readonly isBusy: boolean;
	readonly onFocusTile: (key: string) => void;
	readonly onActivate: (accountKey: string, event: React.MouseEvent<HTMLButtonElement>) => void;
	readonly onOpenMenu: (accountKey: string, trigger: AccountMenuTrigger) => void;
	readonly onAdd: () => void;
	readonly onKeyDown: (event: React.KeyboardEvent<HTMLUListElement>) => void;
	readonly 'data-flx'?: string;
}

const AccountTile = observer(function AccountTile({
	account,
	props,
}: {
	readonly account: Account;
	readonly props: AccountSwitcherGridProps;
}) {
	const {i18n} = useLingui();
	const accountKey = getAccountKey(account);
	const isCurrent = accountKey === props.currentAccountKey;
	const isExpired = account.isValid === false;
	const labels = getAccountDisplayLabels(account);
	const activity = getAccountTileActivity(accountKey, isCurrent);
	const instanceBadge = useAccountInstanceBadge(account, props.knownInstances, props.showInstance);
	const avatarUrl = useAccountAvatarURL(account, props.mediaSize);
	const displayName = labels.available ? labels.displayLabel : account.userId;
	const instanceLabel = resolveAccountInstanceLabel(account);
	let secondLine = labels.available ? labels.usernameLabel : '';
	let secondLineTone: AccountSwitcherTileModel['secondLineTone'] = AccountTileLineTone.MUTED;
	if (isExpired) {
		secondLine = i18n._(SIGN_IN_AGAIN_LABEL);
		secondLineTone = AccountTileLineTone.DANGER;
	} else if (!isCurrent && activity.connection === AccountTileConnection.RECONNECTING) {
		secondLine = i18n._(RECONNECTING_DESCRIPTOR);
		secondLineTone = AccountTileLineTone.WARNING;
	} else if (!isCurrent && activity.connection === AccountTileConnection.OFFLINE) {
		secondLine = i18n._(CONNECTION_OFFLINE_DESCRIPTOR);
	}
	const slot = props.slotByKey.get(accountKey);
	const statusParts = [
		isCurrent ? i18n._(CURRENT_ACCOUNT_DESCRIPTOR) : '',
		instanceLabel == null ? '' : i18n._(ON_INSTANCE_DESCRIPTOR, {instanceLabel}),
		isExpired ? i18n._(EXPIRED_ACCOUNT_LABEL) : '',
		activity.mentionCount > 0
			? i18n._(MENTIONS_DESCRIPTOR, {count: activity.mentionCount})
			: activity.hasUnread
				? i18n._(HAS_UNREAD_MESSAGES_DESCRIPTOR)
				: '',
		slot == null ? '' : i18n._(SLOT_POSITION_DESCRIPTOR, {slot: slot + 1}),
	].filter(Boolean);
	const tile: AccountSwitcherTileModel = {
		accountKey,
		displayName,
		secondLine,
		secondLineTone,
		avatarUrl,
		instanceBadge,
		isCurrent,
		isExpired,
		mentionCount: activity.mentionCount,
		hasUnread: activity.hasUnread,
		ariaLabel: [displayName, ...statusParts].join(', '),
	};
	const [{isDragging}, dragRef] = useDrag<AccountTileDragItem, void, {isDragging: boolean}>(
		() => ({
			type: DragItemType.ACCOUNT_TILE,
			item: {type: DragItemType.ACCOUNT_TILE, accountKey},
			canDrag: props.reorder.enabled,
			collect: (monitor) => ({isDragging: monitor.isDragging()}),
			end: props.reorder.onDragEnd,
		}),
		[accountKey, props.reorder.enabled, props.reorder.onDragEnd],
	);
	const [, dropRef] = useDrop<AccountTileDragItem>(
		() => ({
			accept: DragItemType.ACCOUNT_TILE,
			canDrop: (item) => props.reorder.enabled && item.accountKey !== accountKey,
			hover: (item) => {
				if (item.accountKey !== accountKey) props.reorder.onMoveTile(item.accountKey, props.reorder.order.indexOf(accountKey));
			},
			drop: () => props.reorder.onDropTile(),
		}),
		[accountKey, props.reorder],
	);
	return (
		<AccountSwitcherTileView
			tile={tile}
			drag={{
				isDragging,
				isReordering: props.reorder.isReordering,
				animateLayout: props.reorder.animateLayout,
				dragRef: (node) => dragRef(node),
				dropRef: (node) => dropRef(node),
			}}
			isActive={props.activeKey === accountKey}
			isManaging={props.isManaging}
			isPending={props.pendingKey === accountKey}
			isDimmed={props.pendingKey != null && props.pendingKey !== accountKey}
			isMenuOpen={props.menuKey === accountKey}
			disabled={props.isBusy || props.pendingKey != null}
			onFocusTile={props.onFocusTile}
			onActivate={props.onActivate}
			onOpenMenu={props.onOpenMenu}
		/>
	);
});

const SIGN_IN_AGAIN_LABEL = msg({message: 'Sign in again', comment: 'Account switcher status for an expired account.'});
const EXPIRED_ACCOUNT_LABEL = msg({message: 'Session expired', comment: 'Account switcher status for an expired account.'});
const MENTIONS_DESCRIPTOR = msg({message: '{count} mentions', comment: 'Accessible account switcher status for mentions.'});
const ADD_ACCOUNT_LABEL = msg({message: 'Add an account', comment: 'Accessible label on the add account tile.'});

export function AccountSwitcherGrid(props: AccountSwitcherGridProps): React.ReactElement {
	const {i18n} = useLingui();
	return (
		<ul ref={props.gridRef} className={styles.grid} onKeyDown={props.onKeyDown} data-flx={props['data-flx']}>
			{props.accounts.map((account) => (
				<AccountTile key={getAccountKey(account)} account={account} props={props} />
			))}
			{props.showAddTile ? (
				<AccountSwitcherAddTile
					label={i18n._(ADD_ACCOUNT_LABEL)}
					isActive={props.activeKey === ADD_ACCOUNT_TILE_KEY}
					isDimmed={props.isBusy}
					disabled={props.isBusy}
					onFocusTile={props.onFocusTile}
					onAdd={props.onAdd}
				/>
			) : null}
		</ul>
	);
}
