// SPDX-License-Identifier: AGPL-3.0-or-later

import styles from '@app/features/user/components/profile/profile_card/ProfileCardLayout.module.css';
import {ProfileEffect, profileEffectHostClassName} from '@app/features/user/components/profile_effects/ProfileEffect';
import {
	getProfileFrameSpill,
	ProfileFrame,
	profileFramePadClassName,
} from '@app/features/user/components/profile_frames/ProfileFrame';
import {Trans} from '@lingui/react/macro';
import {clsx} from 'clsx';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {useMemo} from 'react';

interface ProfileCardLayoutProps {
	borderColor: string;
	showPreviewLabel?: boolean;
	hoverRef?: (instance: HTMLDivElement | null) => void;
	className?: string;
	style?: React.CSSProperties;
	frameWidth?: number;
	/** Animated profile effect drawn in front of / behind the card. */
	effect?: string | null;
	/** Profile frame drawn around the card; the wrapper is padded so the frame's spill counts toward its size. */
	frame?: string | null;
	/** Reserve the profile frame's horizontal spill; useful when the containing surface clips message content. */
	reserveSideSpill?: boolean;
	/** Skip catalog requests when the card is rendering a saved profile snapshot. */
	loadCosmeticCatalog?: boolean;
	children: React.ReactNode;
}

export const ProfileCardLayout: React.FC<ProfileCardLayoutProps> = observer(
	({
		borderColor,
		showPreviewLabel = false,
		hoverRef,
		className,
		style,
		effect,
		frame,
		reserveSideSpill = false,
		frameWidth = 300,
		loadCosmeticCatalog = true,
		children,
	}) => {
		// Sidra: the card keeps a neutral hairline border; the accent colour lives on the banner (exposed as a variable).
		const cardStyle = useMemo<React.CSSProperties>(
			() => ({...style, '--profile-accent-color': borderColor}) as React.CSSProperties,
			[borderColor, style],
		);
		// Reserve room for the frame at this card's rendered width.
		const frameSpill = getProfileFrameSpill(frame, frameWidth, loadCosmeticCatalog);
		const sideSpill = reserveSideSpill
			? {left: frameSpill.left, right: frameSpill.right}
			: {left: 0, right: 0};
		const wrapperStyle =
			frameSpill.top || frameSpill.bottom || sideSpill.left || sideSpill.right
				? {
						paddingTop: frameSpill.top,
						paddingBottom: frameSpill.bottom,
						paddingLeft: sideSpill.left,
						paddingRight: sideSpill.right,
					}
				: undefined;
		const profileCard = (
			<div
				ref={hoverRef}
				className={clsx(styles.profileCard, profileEffectHostClassName, className)}
				style={cardStyle}
				data-flx="user.profile.profile-card.profile-card-layout.profile-card"
			>
				{effect && (
					<ProfileEffect
						effect={effect}
						loadCatalog={loadCosmeticCatalog}
						radius={6}
						data-flx="user.profile.profile-card.profile-card-layout.profile-effect"
					/>
				)}
				{children}
			</div>
		);
		return (
			<div
				className={wrapperStyle ? profileFramePadClassName : undefined}
				style={wrapperStyle}
				data-flx="user.profile.profile-card.profile-card-layout.div"
			>
				{showPreviewLabel && (
					<div className={styles.previewLabel} data-flx="user.profile.profile-card.profile-card-layout.preview-label">
						<Trans>Profile preview</Trans>
					</div>
				)}
				{frame ? (
					<div className={styles.frameStage} data-flx="user.profile.profile-card.profile-card-layout.frame-stage">
						{profileCard}
						<ProfileFrame frame={frame} loadCatalog={loadCosmeticCatalog} />
					</div>
				) : (
					profileCard
				)}
			</div>
		);
	},
);
