// SPDX-License-Identifier: AGPL-3.0-or-later

import {showDmActionErrorModal} from '@app/features/app/components/alerts/DmActionErrorModal';
import {showGenericErrorModal} from '@app/features/app/components/alerts/GenericErrorModalCommands';
import * as Modal from '@app/features/app/components/dialogs/Modal';
import type {ForwardDestination} from '@app/features/app/components/dialogs/shared/ForwardDefaultDestinations';
import {MAX_FORWARD_DESTINATIONS} from '@app/features/app/components/dialogs/shared/ForwardDestinationSelection';
import selectorStyles from '@app/features/app/components/dialogs/shared/SelectorModalStyles.module.css';
import {useForwardDestinations} from '@app/features/app/components/dialogs/shared/UseForwardDestinations';
import * as PrivateChannelCommands from '@app/features/channel/commands/PrivateChannelCommands';
import * as MessageCommands from '@app/features/messaging/commands/MessageCommands';
import {ForwardDestinationIcon} from '@app/features/messaging/components/modals/ForwardDestinationIcon';
import styles from '@app/features/messaging/components/modals/ShareProfileModal.module.css';
import {buildProfileShareUrl, createProfileShareSnapshot} from '@app/features/messaging/utils/ProfileShareUtils';
import {Logger} from '@app/features/platform/utils/AppLogger';
import {COPY_LINK_DESCRIPTOR} from '@app/features/i18n/utils/CommonMessageDescriptors';
import {CopyLinkIcon} from '@app/features/ui/action_menu/ContextMenuIcons';
import {Button} from '@app/features/ui/button/Button';
import {Checkbox} from '@app/features/ui/checkbox/Checkbox';
import * as ModalCommands from '@app/features/ui/commands/ModalCommands';
import * as TextCopyCommands from '@app/features/ui/commands/TextCopyCommands';
import * as ToastCommands from '@app/features/ui/commands/ToastCommands';
import {Input} from '@app/features/ui/components/form/FormInput';
import {Scroller} from '@app/features/ui/components/Scroller';
import FocusRing from '@app/features/ui/focus_ring/FocusRing';
import type {User} from '@app/features/user/models/User';
import ProfileEffectStore from '@app/features/user/state/ProfileEffectStore';
import ProfileFrameStore from '@app/features/user/state/ProfileFrameStore';
import SidraBadgeStore from '@app/features/user/state/SidraBadgeStore';
import Users from '@app/features/user/state/Users';
import UserProfile from '@app/features/user/state/UserProfile';
import {blockIfAccountLimited, showAccountLimitedModal} from '@app/features/user/utils/AccountLimitUtils';
import {getDefaultProfileEffect} from '@app/features/user/utils/ProfileEffects';
import {msg} from '@lingui/core/macro';
import {Trans, useLingui} from '@lingui/react/macro';
import {MagnifyingGlassIcon} from '@phosphor-icons/react';
import * as SnowflakeUtils from '@sidra/snowflake/src/SnowflakeUtils';
import {clsx} from 'clsx';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {type MouseEvent, useCallback, useRef, useState} from 'react';

const logger = new Logger('ShareProfileModal');
const SHARE_PROFILE_DESCRIPTOR = msg({
	message: 'Share Profile',
	comment: 'Title of the dialog for sharing a profile to chats and channels.',
});
const SEARCH_DESCRIPTOR = msg({
	message: 'Search',
	comment: 'Placeholder and accessible label of the share profile destination search field.',
});
const ADD_OPTIONAL_MESSAGE_DESCRIPTOR = msg({
	message: 'Add an optional message…',
	comment: 'Placeholder in the optional message field when sharing a profile.',
});
const SHARE_FAILED_DESCRIPTOR = msg({
	message: 'Could not share profile',
	comment: 'Error title when sending a profile card to chats fails.',
});
const SHARE_FAILED_MESSAGE_DESCRIPTOR = msg({
	message: 'Try again in a moment.',
	comment: 'Error body when sending a profile card to chats fails.',
});
const PROFILE_SHARED_DESCRIPTOR = msg({
	message: 'Profile shared',
	comment: 'Success toast after sharing a profile card.',
});
const PROFILE_SHARED_SOME_DESCRIPTOR = msg({
	message: 'Profile shared to some destinations',
	comment: 'Toast after sharing a profile card succeeded in some but not all selected chats and channels.',
});
const SELECTED_DESTINATION_COUNT_DESCRIPTOR = msg({
	message: '{selectedCount}/{selectionLimit} selected',
	comment: 'Selection count in the share profile dialog footer. Preserve both placeholders.',
});

interface ShareProfileModalProps {
	user: User;
}

async function openShareDestinations(destinations: ReadonlyArray<ForwardDestination>): Promise<Array<string>> {
	const channelIds: Array<string> = [];
	for (const destination of destinations) {
		channelIds.push(
			destination.type === 'channel' ? destination.id : await PrivateChannelCommands.ensureDMChannel(destination.id),
		);
	}
	return channelIds;
}

export const ShareProfileModal: React.FC<ShareProfileModalProps> = observer(({user}) => {
	const {i18n} = useLingui();
	const searchRef = useRef<HTMLInputElement>(null);
	const [optionalMessage, setOptionalMessage] = useState('');
	const [isSending, setIsSending] = useState(false);
	const {options, filterText, selected, selectedKeys, setFilterText, toggleDestination} = useForwardDestinations({
		mediaSelection: undefined,
	});
	const profile = UserProfile.getProfile(user.id);
	const storedEffect = ProfileEffectStore.getCachedChoice(user.id);
	const storedFrame = ProfileFrameStore.getCachedChoice(user.id);
	const snapshot = createProfileShareSnapshot(user, profile, {
		profileEffect:
			user.bot || user.system || storedEffect === undefined || storedEffect === 'none'
				? null
				: (storedEffect ?? getDefaultProfileEffect(user)),
		profileFrame:
			user.bot || user.system || storedFrame == null || storedFrame === 'none' ? null : storedFrame,
		sidraBadgeIds: SidraBadgeStore.getCachedBadges(user.id),
	});
	const profileUrl = buildProfileShareUrl(user.id, snapshot);
	const maxMessageLength = Math.max(0, (Users.currentUser?.maxMessageLength ?? 2000) - profileUrl.length - 2);
	const handleCopyLink = useCallback(() => {
		void TextCopyCommands.copy(i18n, profileUrl);
	}, [i18n, profileUrl]);
	const handleShare = useCallback(async () => {
		if (selected.length === 0 || isSending || blockIfAccountLimited()) return;
		const content = [optionalMessage.trim(), profileUrl].filter(Boolean).join('\n\n');
		if (content.length > (Users.currentUser?.maxMessageLength ?? 2000)) {
			showGenericErrorModal({
				title: i18n._(SHARE_FAILED_DESCRIPTOR),
				message: i18n._(SHARE_FAILED_MESSAGE_DESCRIPTOR),
				dataFlx: 'messaging.share-profile-modal.message-too-long.generic-error-modal',
			});
			return;
		}
		setIsSending(true);
		try {
			const channelIds = await openShareDestinations(selected);
			const results = await Promise.allSettled(
				channelIds.map(async (channelId, index) => {
					const nonce = SnowflakeUtils.fromTimestamp(Date.now() + index);
					if (!MessageCommands.reserveSend(channelId, nonce)) return false;
					return (await MessageCommands.send(channelId, {content, nonce})) !== null;
				}),
			);
			const sentCount = results.filter((result) => result.status === 'fulfilled' && result.value).length;
			if (sentCount === 0) {
				const firstError = results.find((result) => result.status === 'rejected');
				if (firstError?.status === 'rejected') {
					showDmActionErrorModal(firstError.reason);
				} else if (Users.currentUser?.accountLimited === true) {
					showAccountLimitedModal();
				} else {
					showGenericErrorModal({
						title: i18n._(SHARE_FAILED_DESCRIPTOR),
						message: i18n._(SHARE_FAILED_MESSAGE_DESCRIPTOR),
						dataFlx: 'messaging.share-profile-modal.send-failed.generic-error-modal',
					});
				}
				return;
			}
			ToastCommands.createToast({
				type: sentCount === selected.length ? 'success' : 'error',
				children:
					sentCount === selected.length ? i18n._(PROFILE_SHARED_DESCRIPTOR) : i18n._(PROFILE_SHARED_SOME_DESCRIPTOR),
			});
			ModalCommands.pop();
		} catch (error) {
			logger.error('Failed to share profile:', error);
			showDmActionErrorModal(error);
		} finally {
			setIsSending(false);
		}
	}, [i18n, isSending, optionalMessage, profileUrl, selected]);

	return (
		<Modal.Root
			size="small"
			centered
			className={selectorStyles.selectorRoot}
			initialFocusRef={searchRef}
			data-flx="messaging.share-profile-modal.modal-root"
		>
			<Modal.Header title={i18n._(SHARE_PROFILE_DESCRIPTOR)} data-flx="messaging.share-profile-modal.modal-header">
				<div className={selectorStyles.headerSearch} data-flx="messaging.share-profile-modal.search-container">
					<Input
						ref={searchRef}
						type="text"
						value={filterText}
						onChange={(event) => setFilterText(event.target.value)}
						placeholder={i18n._(SEARCH_DESCRIPTOR)}
						aria-label={i18n._(SEARCH_DESCRIPTOR)}
						maxLength={100}
						leftIcon={<MagnifyingGlassIcon className={selectorStyles.searchIcon} weight="bold" />}
						className={selectorStyles.headerSearchInput}
						data-flx="messaging.share-profile-modal.search-input"
					/>
				</div>
				<p className={styles.subtitle}>
					<Trans>Select where you want to share this profile.</Trans>
				</p>
			</Modal.Header>
			<Modal.Content
				padding="none"
				className={selectorStyles.selectorContent}
				data-flx="messaging.share-profile-modal.modal-content"
			>
				<div
					className={selectorStyles.listContainer}
					data-flx="messaging.share-profile-modal.destination-list-container"
				>
					<Scroller className={selectorStyles.scroller} key="share-profile-destination-list" fade={false}>
						{options.length === 0 ? (
							<div className={selectorStyles.emptyState}>
								<Trans>No chats or channels found</Trans>
							</div>
						) : (
							<div className={selectorStyles.itemList}>
								{options.map((option) => {
									const isSelected = selectedKeys.has(option.key);
									const isDisabled = !isSelected && selected.length >= MAX_FORWARD_DESTINATIONS;
									return (
										<FocusRing key={option.key} offset={-2} enabled={!isDisabled}>
											<button
												type="button"
												onClick={() => toggleDestination(option.destination)}
												disabled={isDisabled}
												aria-pressed={isSelected}
												className={clsx(
													selectorStyles.itemButton,
													isSelected && selectorStyles.itemButtonSelected,
													isDisabled && selectorStyles.itemButtonDisabled,
												)}
												data-flx="messaging.share-profile-modal.destination-button"
											>
												<div className={selectorStyles.itemContent}>
													<ForwardDestinationIcon option={option} />
													<div className={selectorStyles.itemInfo}>
														<span className={selectorStyles.itemName}>{option.displayName}</span>
														{option.detail != null && (
															<span className={selectorStyles.itemSecondary}>{option.detail}</span>
														)}
													</div>
												</div>
												<div className={selectorStyles.itemAction}>
													<Checkbox checked={isSelected} disabled={isDisabled} aria-hidden={true} />
												</div>
											</button>
										</FocusRing>
									);
								})}
							</div>
						)}
					</Scroller>
				</div>
				<Input
					className={styles.optionalMessage}
					type="text"
					value={optionalMessage}
					onChange={(event) => setOptionalMessage(event.target.value)}
					placeholder={i18n._(ADD_OPTIONAL_MESSAGE_DESCRIPTOR)}
					maxLength={maxMessageLength}
					aria-label={i18n._(ADD_OPTIONAL_MESSAGE_DESCRIPTOR)}
					data-flx="messaging.share-profile-modal.optional-message-input"
				/>
			</Modal.Content>
			<Modal.Footer data-flx="messaging.share-profile-modal.modal-footer">
				<span className={styles.selectionLimit}>
					{i18n._(SELECTED_DESTINATION_COUNT_DESCRIPTOR, {
						selectedCount: selected.length,
						selectionLimit: MAX_FORWARD_DESTINATIONS,
					})}
				</span>
				<Button
					variant="secondary"
					leftIcon={<CopyLinkIcon size={16} data-flx="messaging.share-profile-modal.copy-link-icon" />}
					onClick={handleCopyLink}
					data-flx="messaging.share-profile-modal.copy-link-button"
				>
					{i18n._(COPY_LINK_DESCRIPTOR)}
				</Button>
				<Button
					variant="secondary"
					onClick={() => ModalCommands.pop()}
					data-flx="messaging.share-profile-modal.cancel-button"
				>
					<Trans>Cancel</Trans>
				</Button>
				<Button
					onClick={(event: MouseEvent<HTMLButtonElement>) => {
						event.preventDefault();
						void handleShare();
					}}
					disabled={selected.length === 0 || isSending}
					submitting={isSending}
					data-flx="messaging.share-profile-modal.share-button"
				>
					<Trans>Send</Trans>
				</Button>
			</Modal.Footer>
		</Modal.Root>
	);
});
