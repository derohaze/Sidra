// SPDX-License-Identifier: AGPL-3.0-or-later

import * as Modal from '@app/features/app/components/dialogs/Modal';
import {Button} from '@app/features/ui/button/Button';
import * as ModalCommands from '@app/features/ui/commands/ModalCommands';
import * as ToastCommands from '@app/features/ui/commands/ToastCommands';
import FocusRing from '@app/features/ui/focus_ring/FocusRing';
import {ProfilePreview} from '@app/features/user/components/profile/ProfilePreview';
import styles from '@app/features/user/components/profile_frames/ProfileFramePicker.module.css';
import {ProfileFrameThumbnail} from '@app/features/user/components/profile_frames/ProfileFrameThumbnail';
import {getProfileFrameDefinition, PROFILE_FRAMES} from '@app/features/user/components/profile_frames/registry';
import type {User} from '@app/features/user/models/User';
import CosmeticCatalogStore from '@app/features/user/state/CosmeticCatalogStore';
import ProfileFrameStore from '@app/features/user/state/ProfileFrameStore';
import SidraBadgeStore from '@app/features/user/state/SidraBadgeStore';
import * as AvatarUtils from '@app/features/user/utils/AvatarUtils';
import {hasPremiumBadge} from '@app/features/user/utils/ProfileEffectIds';
import {isProfileFrameId} from '@app/features/user/utils/ProfileFrameIds';
import {
	canUseProfileFrame,
	getOwnProfileFrameChoice,
	isPremiumProfileFrame,
	type ProfileFrameChoice,
} from '@app/features/user/utils/ProfileFrames';
import {msg} from '@lingui/core/macro';
import {Trans, useLingui} from '@lingui/react/macro';
import {LockSimpleIcon, ProhibitIcon} from '@phosphor-icons/react';
import {clsx} from 'clsx';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {useState} from 'react';

const CHANGE_PROFILE_FRAME_DESCRIPTOR = msg({
	message: 'Change profile frame',
	comment: 'Title of the modal where the user picks a decorative frame for their profile card.',
});
const NONE_DESCRIPTOR = msg({
	message: 'None',
	comment: 'Profile frame picker tile meaning "no profile frame".',
});
const NO_FRAME_DESCRIPTION_DESCRIPTOR = msg({
	message: 'Your profile card without a frame.',
	comment: 'Shown under the preview in the profile frame picker when "None" is selected.',
});
const COULDNT_SAVE_DESCRIPTOR = msg({
	message: "Couldn't save your profile frame. Try again.",
	comment: 'Error toast when saving the profile frame fails.',
});
const PROFILE_FRAME_UPDATED_DESCRIPTOR = msg({
	message: 'Profile frame updated',
	comment: 'Success toast after saving the profile frame.',
});
const PREMIUM_FRAME_HINT_DESCRIPTOR = msg({
	message: 'Premium profile frame',
	comment: 'Shown when a user without premium selects a locked profile frame.',
});

const TILE_CARD_WIDTH = 112;

interface ProfileFramePickerModalProps {
	user: User;
}

export const ProfileFramePickerModal: React.FC<ProfileFramePickerModalProps> = observer(({user}) => {
	const {i18n} = useLingui();
	const current = getOwnProfileFrameChoice(user) ?? 'none';
	const [selected, setSelected] = useState<ProfileFrameChoice>(current);
	const [hovered, setHovered] = useState<ProfileFrameChoice | null>(null);
	const saving = ProfileFrameStore.saving;
	const avatarUrl = AvatarUtils.getUserAvatarURL({id: user.id, avatar: user.avatar}, false, 80);
	const selectedCatalog = selected !== 'none' ? CosmeticCatalogStore.getItem('avatar_frame', selected) : undefined;
	const selectedStatic = selected !== 'none' && !selectedCatalog && isProfileFrameId(selected) ? getProfileFrameDefinition(selected) : null;
	const selectedName = selectedStatic ? i18n._(selectedStatic.name) : selectedCatalog?.name ?? i18n._(NONE_DESCRIPTOR);
	const selectedDescription = selectedStatic ? i18n._(selectedStatic.description) : selectedCatalog?.description ?? i18n._(NO_FRAME_DESCRIPTION_DESCRIPTOR);
	const isPremiumUser = user.isPremium() || hasPremiumBadge(SidraBadgeStore.getBadges(user.id));
	const isLocked = (choice: ProfileFrameChoice) => {
		if (choice === 'none') return false;
		const item = CosmeticCatalogStore.getItem('avatar_frame', choice);
		const premiumRequired = item ? item.premium_required : isPremiumProfileFrame(choice);
		return premiumRequired && !isPremiumUser;
	};
	const selectedLocked = isLocked(selected);
	const dynamicFrames = CosmeticCatalogStore.getItems('avatar_frame').filter(
		(item) => !isProfileFrameId(item.id) && canUseProfileFrame(user, item.id, true),
	);
	const availableStaticFrames = PROFILE_FRAMES.filter((definition) => canUseProfileFrame(user, definition.id, true));

	const handleApply = async () => {
		if (selected === current) {
			ModalCommands.pop();
			return;
		}
		if (selectedLocked) return;
		try {
			await ProfileFrameStore.saveOwnChoice(selected);
			ToastCommands.createToast({type: 'success', children: i18n._(PROFILE_FRAME_UPDATED_DESCRIPTOR)});
			ModalCommands.pop();
		} catch {
			ToastCommands.createToast({type: 'error', children: i18n._(COULDNT_SAVE_DESCRIPTOR)});
		}
	};

	const renderTile = (choice: ProfileFrameChoice, name: string) => {
		const isSelected = selected === choice;
		const locked = isLocked(choice);
		return (
			<FocusRing key={choice} offset={-2} data-flx="user.profile-frame-picker.tile.focus-ring">
				<button
					type="button"
					className={clsx(styles.tile, isSelected && styles.tileSelected)}
					onClick={() => setSelected(choice)}
					onMouseEnter={() => setHovered(choice)}
					onMouseLeave={() => setHovered((value) => (value === choice ? null : value))}
					onFocus={() => setHovered(choice)}
					onBlur={() => setHovered((value) => (value === choice ? null : value))}
					aria-pressed={isSelected}
					aria-label={locked ? `${name}, ${i18n._(PREMIUM_FRAME_HINT_DESCRIPTOR)}` : name}
					data-flx={`user.profile-frame-picker.tile.${choice}`}
				>
					<div className={styles.tileStage}>
						<div className={styles.tileCardSlot}>
							{choice === 'none' ? (
								<ProfileFrameThumbnail frame={null} width={TILE_CARD_WIDTH} avatarUrl={avatarUrl}>
									<div className={styles.noneIcon}>
										<ProhibitIcon size={28} weight="bold" />
									</div>
								</ProfileFrameThumbnail>
							) : (
								<ProfileFrameThumbnail
									frame={choice}
									width={TILE_CARD_WIDTH}
									animate={hovered === choice || isSelected}
									avatarUrl={avatarUrl}
								/>
							)}
						</div>
					</div>
					{locked && (
						<span className={styles.tileLock} aria-hidden="true">
							<LockSimpleIcon size={14} weight="bold" />
						</span>
					)}
					<span className={styles.tileName}>{name}</span>
				</button>
			</FocusRing>
		);
	};

	return (
		<Modal.Root
			onClose={() => ModalCommands.pop()}
			size="large"
			className={styles.modalRoot}
			data-flx="user.profile-frame-picker.modal-root"
		>
			<Modal.Header title={i18n._(CHANGE_PROFILE_FRAME_DESCRIPTOR)} data-flx="user.profile-frame-picker.header" />
			<Modal.Content data-flx="user.profile-frame-picker.content">
				<div className={styles.body}>
					<div className={styles.gridColumn}>
						<div className={styles.columnLabel}>
							<Trans>Frames</Trans>
						</div>
						<div className={styles.grid} role="group" data-flx="user.profile-frame-picker.grid">
							{renderTile('none', i18n._(NONE_DESCRIPTOR))}
							{availableStaticFrames.map((definition) => renderTile(definition.id, i18n._(definition.name)))}
							{dynamicFrames.map((item) => renderTile(item.id, item.name))}
						</div>
					</div>
					<div className={styles.previewColumn} data-flx="user.profile-frame-picker.preview">
						<div className={styles.columnLabel} style={{alignSelf: 'stretch'}}>
							<Trans>Preview</Trans>
						</div>
						<div className={styles.previewStage}>
							<ProfilePreview
								user={user}
								previewFrame={selected === 'none' ? null : selected}
								showMembershipInfo={false}
								showMessageButton={false}
								showPreviewLabel={false}
								data-flx="user.profile-frame-picker.profile-preview"
							/>
						</div>
						<div className={styles.previewMeta}>
							<span className={styles.previewName}>
								{selected === 'none' ? i18n._(NONE_DESCRIPTOR) : selectedName}
							</span>
							<span className={styles.previewDescription}>
								{selected === 'none' ? i18n._(NO_FRAME_DESCRIPTION_DESCRIPTOR) : selectedDescription}
							</span>
							{selectedLocked && (
								<span className={styles.previewLocked} data-flx="user.profile-frame-picker.locked-note">
									<LockSimpleIcon size={12} weight="bold" aria-hidden="true" />
									{i18n._(PREMIUM_FRAME_HINT_DESCRIPTOR)}
								</span>
							)}
						</div>
					</div>
				</div>
			</Modal.Content>
			<Modal.Footer data-flx="user.profile-frame-picker.footer">
				<Button
					variant="secondary"
					small
					onClick={() => ModalCommands.pop()}
					data-flx="user.profile-frame-picker.button.cancel"
				>
					<Trans>Cancel</Trans>
				</Button>
				<Button
					variant="primary"
					small
					onClick={handleApply}
					submitting={saving}
					disabled={selectedLocked}
					data-flx="user.profile-frame-picker.button.apply"
				>
					<Trans>Apply</Trans>
				</Button>
			</Modal.Footer>
		</Modal.Root>
	);
});

ProfileFramePickerModal.displayName = 'ProfileFramePickerModal';
