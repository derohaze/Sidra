// SPDX-License-Identifier: AGPL-3.0-or-later

import styles from '@app/features/user/components/profile_frames/ProfileFrame.module.css';
import {profileFrameVideoAssetUrl} from '@app/features/user/components/profile_frames/registry';
import type React from 'react';
import {useRef} from 'react';

interface ProfileFrameVideoProps {
	frame: string;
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
	assets?: {poster?: string | null; webm?: string | null; mp4?: string | null};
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
	assets,
}) => {
	const videos = useRef<Array<HTMLVideoElement | null>>([]);
	const topEdge = spillTop + innerTop;
	const bottomEdge = spillBottom + innerBottom;
	const sideEdge = spillSides + innerSides;
	const fade = Math.max(8, width * 0.06);
	const useEdgeMask = topEdge > 0 || bottomEdge > 0 || sideEdge > 0;
	const edgeMask = [
		`linear-gradient(to bottom, #000 0, #000 ${Math.max(0, topEdge - fade)}px, transparent ${topEdge + fade}px)`,
		`linear-gradient(to bottom, transparent calc(100% - ${bottomEdge + fade}px), #000 calc(100% - ${Math.max(0, bottomEdge - fade)}px))`,
		`linear-gradient(to right, #000 0, #000 ${Math.max(0, sideEdge - fade)}px, transparent ${sideEdge + fade}px)`,
		`linear-gradient(to right, transparent calc(100% - ${sideEdge + fade}px), #000 calc(100% - ${Math.max(0, sideEdge - fade)}px))`,
	].join(', ');
	const bounds: React.CSSProperties = {
		left: -spillSides,
		top: -spillTop,
		width: width + spillSides * 2,
		height: height + spillTop + spillBottom,
	};
	const style: React.CSSProperties = {
		maskImage: useEdgeMask ? edgeMask : undefined,
		WebkitMaskImage: useEdgeMask ? edgeMask : undefined,
		maskComposite: useEdgeMask ? 'add' : undefined,
		WebkitMaskComposite: useEdgeMask ? 'source-over' : undefined,
	};
	const poster = assets?.poster ?? profileFrameVideoAssetUrl(frame, 'poster.webp');
	const totalHeight = height + spillTop + spillBottom;
	const totalWidth = width + spillSides * 2;
	// The source artwork is 600 × 900. Keep its top and bottom at their natural proportions;
	// only the sides between them adapt to a taller or shorter card.
	const cap = Math.min(totalWidth * 0.4, totalHeight / 2);
	const sourceHeight = totalWidth * 1.5;
	const slices = !assets && ['seraph', 'moonwing', 'halo_light', 'feather_fall', 'stardust_veil'].includes(frame) ? [
		{top: 0, height: cap, media: {top: 0, height: sourceHeight}},
		{top: cap, height: Math.max(0, totalHeight - cap * 2), media: {top: -cap, height: totalHeight, objectPosition: position}},
		{top: totalHeight - cap, height: cap, media: {bottom: 0, height: sourceHeight}},
	] : [{top: 0, height: totalHeight, media: {top: 0, height: totalHeight, objectPosition: position}}];
	return (
		<div className={styles.videoBounds} style={bounds}>
			<div className={styles.videoEdges} style={style}>
				{slices.map((slice, index) => (
					<div className={styles.videoSlice} style={{top: slice.top, height: slice.height}} key={index}>
						{still ? (
							<img className={styles.video} style={slice.media} src={poster} alt="" draggable={false} decoding="async" />
						) : (
							<video
								key={`${frame}:${poster}:${assets?.webm ?? ''}:${assets?.mp4 ?? ''}`}
								ref={(element) => { videos.current[index] = element; }}
								className={styles.video}
								style={slice.media}
								poster={poster}
								muted loop playsInline autoPlay preload="metadata" disablePictureInPicture disableRemotePlayback aria-hidden="true" tabIndex={-1}
								onTimeUpdate={index === 0 ? (event) => {
									const time = event.currentTarget.currentTime;
									for (const other of videos.current.slice(1)) {
										if (other && other.readyState > 0 && Math.abs(other.currentTime - time) > 0.2) other.currentTime = time;
									}
								} : undefined}
							>
								<source src={assets?.webm ?? profileFrameVideoAssetUrl(frame, 'loop.webm')} type='video/webm; codecs="vp9"' />
								<source src={assets?.mp4 ?? profileFrameVideoAssetUrl(frame, 'loop.mp4')} type="video/mp4" />
							</video>
						)}
					</div>
				))}
			</div>
		</div>
	);
};
