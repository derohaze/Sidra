// SPDX-License-Identifier: AGPL-3.0-or-later

import styles from '@app/features/user/components/profile_frames/ProfileFrame.module.css';
import {profileFrameVideoAssetUrl} from '@app/features/user/components/profile_frames/registry';
import type {ProfileFrameId} from '@app/features/user/utils/ProfileFrameIds';
import type React from 'react';

interface ProfileFrameVideoProps {
	frame: ProfileFrameId;
	width: number;
	height: number;
	spillTop: number;
	spillBottom: number;
	spillSides: number;
	innerTop: number;
	innerBottom: number;
	innerSides: number;
	position: string;
	still: boolean;
}

export const ProfileFrameVideo: React.FC<ProfileFrameVideoProps> = ({
	frame,
	width,
	height,
	spillTop,
	spillBottom,
	spillSides,
	innerTop,
	innerBottom,
	innerSides,
	position,
	still,
}) => {
	const topEdge = spillTop + innerTop;
	const bottomEdge = spillBottom + innerBottom;
	const sideEdge = spillSides + innerSides;
	const useEdgeMask = topEdge > 0 || bottomEdge > 0 || sideEdge > 0;
	const edgeMask = [
		`linear-gradient(to bottom, #000 0, #000 ${topEdge}px, transparent ${topEdge}px)`,
		`linear-gradient(to bottom, transparent 0, transparent calc(100% - ${bottomEdge}px), #000 calc(100% - ${bottomEdge}px), #000 100%)`,
		`linear-gradient(to right, #000 0, #000 ${sideEdge}px, transparent ${sideEdge}px)`,
		`linear-gradient(to right, transparent 0, transparent calc(100% - ${sideEdge}px), #000 calc(100% - ${sideEdge}px), #000 100%)`,
	].join(', ');
	const style: React.CSSProperties = {
		left: -spillSides,
		top: -spillTop,
		width: width + spillSides * 2,
		height: height + spillTop + spillBottom,
		objectPosition: position,
		maskImage: useEdgeMask ? edgeMask : undefined,
		WebkitMaskImage: useEdgeMask ? edgeMask : undefined,
		maskComposite: useEdgeMask ? 'add' : undefined,
		WebkitMaskComposite: useEdgeMask ? 'source-over' : undefined,
	};
	const poster = profileFrameVideoAssetUrl(frame, 'poster.webp');
	if (still) {
		return <img className={styles.video} style={style} src={poster} alt="" draggable={false} decoding="async" />;
	}
	return (
		<video
			className={styles.video}
			style={style}
			poster={poster}
			muted
			loop
			playsInline
			autoPlay
			preload="metadata"
			disablePictureInPicture
			disableRemotePlayback
			aria-hidden="true"
			tabIndex={-1}
		>
			<source src={profileFrameVideoAssetUrl(frame, 'loop.webm')} type='video/webm; codecs="vp9"' />
			<source src={profileFrameVideoAssetUrl(frame, 'loop.mp4')} type="video/mp4" />
		</video>
	);
};
