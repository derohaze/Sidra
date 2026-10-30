// SPDX-License-Identifier: AGPL-3.0-or-later

import {AssetCropModal, AssetType} from '@app/features/expressions/components/modals/AssetCropModal';
import {EmojiPickerPopout} from '@app/features/emoji/components/popouts/EmojiPickerPopout';
import {RoleIcon} from '@app/features/guild/components/RoleIcon';
import styles from '@app/features/guild/components/modals/guild_tabs/guild_roles_tab/RoleIconField.module.css';
import * as ModalCommands from '@app/features/ui/commands/ModalCommands';
import {modal} from '@app/features/ui/commands/ModalCommands';
import {Popout} from '@app/features/ui/popover/PopoverPopout';
import {Button} from '@app/features/ui/button/Button';
import {openFilePicker} from '@app/features/messaging/utils/FilePickerUtils';
import {readBlobAsDataUrl} from '@app/features/platform/utils/BlobDataUrl';
import {getAcceptString, getPolicy} from '@sidra/constants/src/AssetFormatPolicy';
import {Trans} from '@lingui/react/macro';
import {SmileyIcon} from '@phosphor-icons/react';
import type React from 'react';

interface RoleIconFieldProps {
	guildId: string;
	role: {id: string; icon: string | null; unicodeEmoji: string | null};
	disabled: boolean;
	onChange: (value: {icon: string | null; unicode_emoji: string | null}) => void;
}

export const RoleIconField: React.FC<RoleIconFieldProps> = ({guildId, role, disabled, onChange}) => {
	const pickImage = async () => {
		const [file] = await openFilePicker({accept: getAcceptString('role_icon')});
		if (!file) return;
		const imageUrl = await readBlobAsDataUrl(file);
		ModalCommands.push(
			modal(() => (
				<AssetCropModal
					assetType={AssetType.ROLE_ICON}
					imageUrl={imageUrl}
					sizeLimitBytes={getPolicy('role_icon').maxBytes}
					onCropComplete={async (blob) => {
						onChange({icon: await readBlobAsDataUrl(blob), unicode_emoji: null});
						ModalCommands.pop();
					}}
				/>
			)),
		);
	};
	const clear = () => onChange({icon: null, unicode_emoji: null});
	return (
		<div className={styles.field}>
			<div className={styles.preview}>
				<RoleIcon role={role} sizePx={24} />
			</div>
			<div className={styles.actions}>
				<Button variant="secondary" small onClick={() => void pickImage()} disabled={disabled}>
					<Trans>Upload image</Trans>
				</Button>
				<Popout
					position="right-start"
					render={({onClose}) => (
						<EmojiPickerPopout
							channelId={guildId}
							handleSelect={(emoji) => {
								if (emoji.surrogates) onChange({icon: null, unicode_emoji: emoji.surrogates});
								onClose();
							}}
							onClose={onClose}
						/>
					)}
					>
						<Button variant="secondary" small disabled={disabled} leftIcon={<SmileyIcon size={18} />}>
							<Trans>Choose emoji</Trans>
						</Button>
					</Popout>
				{(role.icon || role.unicodeEmoji) && (
					<Button variant="secondary" small onClick={clear} disabled={disabled}>
						<Trans>Remove</Trans>
					</Button>
				)}
			</div>
		</div>
	);
};
