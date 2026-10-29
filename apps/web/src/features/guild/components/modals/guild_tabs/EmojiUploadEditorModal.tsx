// SPDX-License-Identifier: AGPL-3.0-or-later

import {AssetCropModal, AssetType} from '@app/features/expressions/components/modals/AssetCropModal';
import * as GuildEmojiCommands from '@app/features/expressions/commands/GuildEmojiCommands';
import {Input} from '@app/features/ui/components/form/FormInput';
import {msg} from '@lingui/core/macro';
import {Trans, useLingui} from '@lingui/react/macro';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {useEffect, useMemo, useState} from 'react';
import styles from './EmojiUploadEditorModal.module.css';

const EMOJI_NAME_DESCRIPTOR = msg({
	message: 'Emoji name',
	comment: 'Label for the custom emoji name field in the upload crop modal.',
});
const UPLOAD_TO_DESCRIPTOR = msg({
	message: 'Upload to',
	comment: 'Label identifying the community that will receive this emoji.',
});
const EMOJI_NAME_HELP_DESCRIPTOR = msg({
	message: 'Use 2–32 letters, numbers, or underscores.',
	comment: 'Helper text for valid custom emoji names.',
});

interface EmojiUploadEditorModalProps {
	file: File;
	guildName: string;
	maxSizeBytes: number;
	onComplete: (file: File) => void;
}

export const EmojiUploadEditorModal: React.FC<EmojiUploadEditorModalProps> = observer(
	({file, guildName, maxSizeBytes, onComplete}) => {
		const {i18n} = useLingui();
		const [name, setName] = useState(() => GuildEmojiCommands.sanitizeEmojiName(file.name));
		const imageUrl = useMemo(() => URL.createObjectURL(file), [file]);
		const normalizedName = GuildEmojiCommands.sanitizeEmojiName(name);

		useEffect(() => () => URL.revokeObjectURL(imageUrl), [imageUrl]);

		const sidePanel = (
			<div className={styles.details} data-flx="guild.guild-tabs.emoji-upload-editor.details">
				<div className={styles.previewSection}>
					<span className={styles.sectionLabel}><Trans>Preview</Trans></span>
					<div className={styles.previewCard}>
						<div className={styles.emojiPreview}>
							<img src={imageUrl} alt="" />
							<span className={styles.previewName}>{normalizedName}</span>
						</div>
						<div className={styles.dimensionPreview}>
							<img src={imageUrl} alt="" />
						</div>
					</div>
				</div>
				<Input
					label={i18n._(EMOJI_NAME_DESCRIPTOR)}
					value={name}
					maxLength={32}
					autoComplete="off"
					onChange={(event) => setName(event.target.value.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 32))}
					footer={i18n._(EMOJI_NAME_HELP_DESCRIPTOR)}
					data-flx="guild.guild-tabs.emoji-upload-editor.name-input"
				/>
				<div className={styles.uploadTarget}>
					<span className={styles.sectionLabel}>{i18n._(UPLOAD_TO_DESCRIPTOR)}</span>
					<strong className={styles.guildName}>{guildName}</strong>
				</div>
				<div className={styles.sizeNote}>
					<Trans>Square crop · 128×128 px</Trans>
				</div>
			</div>
		);

		return (
			<AssetCropModal
				imageUrl={imageUrl}
				assetType={AssetType.EMOJI}
				sizeLimitBytes={maxSizeBytes}
				sidePanel={sidePanel}
				onCropComplete={(blob) => {
					const type = blob.type || 'image/png';
					const extension = type === 'image/gif' ? 'gif' : type === 'image/webp' ? 'webp' : type === 'image/avif' ? 'avif' : 'png';
					onComplete(new File([blob], `${normalizedName}.${extension}`, {type}));
				}}
				data-flx="guild.guild-tabs.emoji-upload-editor.asset-crop-modal"
			/>
		);
	},
);

EmojiUploadEditorModal.displayName = 'EmojiUploadEditorModal';
