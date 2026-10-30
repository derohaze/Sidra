// SPDX-License-Identifier: AGPL-3.0-or-later

import Accessibility from '@app/features/accessibility/state/Accessibility';
import styles from '@app/features/user/components/profile_frames/ProfileFrame.module.css';
import {ProfileFrameVideo} from '@app/features/user/components/profile_frames/ProfileFrameVideo';
import CosmeticCatalogStore, {type CosmeticCatalogItem} from '@app/features/user/state/CosmeticCatalogStore';
import {
	getProfileFrameDefinition,
	getProfileFrameSpill,
	profileFrameAssetUrl,
	profileFrameVideoAssetUrl,
} from '@app/features/user/components/profile_frames/registry';
import {isProfileFrameId, type ProfileFrameId} from '@app/features/user/utils/ProfileFrameIds';
import {sidraServiceBaseUrl} from '@app/features/user/utils/SidraService';
import {clsx} from 'clsx';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {useId, useLayoutEffect, useRef, useState} from 'react';

interface ProfileFrameProps {
	frame: string | null | undefined;
	loadCatalog?: boolean;
	/** Draw a still frame (no twinkle/flicker), as under reduced motion. */
	still?: boolean;
	/**
	 * Keep the artwork inside the card (the top band starts at the card's top edge instead of rising above it) — for
	 * hosts that can't let anything spill out, like the mobile sheet.
	 */
	contain?: boolean;
	/**
	 * Give an ancestor (the closest match of `selector`) top/bottom margins for the frame's spill — less `inset`, the
	 * card's distance from that ancestor's edges — and cap its height to match, so a centred dialog stays on screen
	 * with its frame (the profile modal).
	 */
	reserveSpaceOn?: {selector: string; inset?: number};
	className?: string;
}

interface Size {
	width: number;
	height: number;
}

function numeric(value: unknown, min: number, max: number): number | null {
	return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null;
}

function dynamicPieces(item: CosmeticCatalogItem | undefined): Array<{name: string; role: string; anchor: 'top' | 'bottom'; x: number; y: number; w: number; h: number}> {
	if (!item || item.renderer !== 'image_layers' || !Array.isArray(item.renderer_config.pieces)) return [];
	return item.renderer_config.pieces.flatMap((value) => {
		if (!value || typeof value !== 'object') return [];
		const piece = value as Record<string, unknown>;
		const name = typeof piece.name === 'string' && /^[a-z0-9_-]{1,32}$/i.test(piece.name) ? piece.name : null;
		const anchor = piece.anchor === 'top' || piece.anchor === 'bottom' ? piece.anchor : null;
		const x = numeric(piece.x, -1, 2);
		const y = numeric(piece.y, -2, 2);
		const w = numeric(piece.w, 0.01, 2.5);
		const h = numeric(piece.h, 0.01, 2.5);
		const role = typeof piece.role === 'string' && /^[a-z0-9_-]{1,32}$/i.test(piece.role) ? piece.role : name ?? '';
		return name && anchor && x != null && y != null && w != null && h != null ? [{name, role, anchor, x, y, w, h}] : [];
	});
}

function dynamicVideo(item: CosmeticCatalogItem | undefined) {
	if (!item || item.renderer !== 'video_frame') return null;
	const config = item.renderer_config;
	const values = ['spillTop', 'spillBottom', 'spillSides', 'innerTop', 'innerBottom', 'innerSides'].map((key) => numeric(config[key], 0, 1));
	if (values.some((value) => value == null)) return null;
	const position = typeof config.position === 'string' && /^[0-9]+%\s+[0-9]+%$/.test(config.position) ? config.position : '50% 30%';
	return {spillTop: values[0]!, spillBottom: values[1]!, spillSides: values[2]!, innerTop: values[3]!, innerBottom: values[4]!, innerSides: values[5]!, position};
}

/**
 * A profile frame: absolutely positioned over the card that contains it (the card must be `position: relative`; it
 * should not clip, or the top band can't rise above it). Measures the card and lays the artwork out in card widths, so
 * it fits any card size. Never takes pointer events.
 */
export const ProfileFrame: React.FC<ProfileFrameProps> = observer(({
	frame,
	loadCatalog = true,
	still = false,
	contain = false,
	reserveSpaceOn,
	className,
}) => {
	const rootRef = useRef<HTMLDivElement>(null);
	const [size, setSize] = useState<Size | null>(null);
	const idPrefix = `pfr${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
	const reducedMotion = Accessibility.useReducedMotion || still;

	useLayoutEffect(() => {
		if (!frame) return;
		const element = rootRef.current;
		if (!element) return;
		const update = () => {
			const next = {width: element.offsetWidth, height: element.offsetHeight};
			setSize((prev) => (prev && prev.width === next.width && prev.height === next.height ? prev : next));
		};
		update();
		const ownerWindow = element.ownerDocument.defaultView;
		if (!ownerWindow || typeof ownerWindow.ResizeObserver === 'undefined') return;
		const observer = new ownerWindow.ResizeObserver(update);
		observer.observe(element);
		return () => observer.disconnect();
	}, [frame]);

	const catalogItem = frame
		? loadCatalog
			? CosmeticCatalogStore.getItem('avatar_frame', frame)
			: CosmeticCatalogStore.getCachedItem('avatar_frame', frame)
		: undefined;
	const staticDefinition = frame && !catalogItem && isProfileFrameId(frame) ? getProfileFrameDefinition(frame) : null;
	const dynamicItem = catalogItem;
	const pieces = dynamicItem ? dynamicPieces(dynamicItem) : staticDefinition?.pieces ?? [];
	const video = dynamicItem ? dynamicVideo(dynamicItem) : staticDefinition?.video ?? null;
	const spillTop = frame && size ? getProfileFrameSpill(frame, size.width, loadCatalog).top : 0;
	const spillBottom = frame && size ? getProfileFrameSpill(frame, size.width, loadCatalog).bottom : 0;
	const reserveSelector = reserveSpaceOn?.selector;
	const reserveInset = reserveSpaceOn?.inset ?? 0;
	useLayoutEffect(() => {
		const host = reserveSelector ? rootRef.current?.closest<HTMLElement>(reserveSelector) : null;
		const top = Math.max(0, spillTop - reserveInset);
		const bottom = Math.max(0, spillBottom - reserveInset);
		if (!host || (!top && !bottom)) return;
		const previous = {marginTop: host.style.marginTop, marginBottom: host.style.marginBottom, maxHeight: host.style.maxHeight};
		host.style.marginTop = `${top}px`;
		host.style.marginBottom = `${bottom}px`;
		host.style.maxHeight = `calc(100svh - 4rem - ${top + bottom}px)`;
		return () => {
			host.style.marginTop = previous.marginTop;
			host.style.marginBottom = previous.marginBottom;
			host.style.maxHeight = previous.maxHeight;
		};
	}, [reserveSelector, reserveInset, spillTop, spillBottom]);

	if (
		!frame ||
		(loadCatalog
			? CosmeticCatalogStore.isUnavailable('avatar_frame', frame)
			: CosmeticCatalogStore.isUnavailableCached('avatar_frame', frame))
	)
		return null;
	const ready = size != null && size.width > 0 && size.height > 0;
	const Overlay = staticDefinition?.Overlay;
	let shiftTop = 0;
	let shiftBottom = 0;
	if (ready && contain) {
		const spill = getProfileFrameSpill(frame, size.width, loadCatalog);
		shiftTop = spill.top;
		shiftBottom = -spill.bottom;
	}
	return (
		<div
			ref={rootRef}
			className={clsx(styles.root, video && styles.screen, className)}
			aria-hidden="true"
			data-profile-frame={frame}
			data-still={reducedMotion ? '' : undefined}
			data-flx="user.profile-frame"
		>
			{ready && video && (
				<ProfileFrameVideo
					frame={frame}
					width={size.width}
					height={size.height}
					spillTop={contain ? 0 : spillTop}
					spillBottom={contain ? 0 : spillBottom}
					spillSides={contain ? 0 : video.spillSides * size.width}
					innerTop={contain ? 0 : video.innerTop * size.width}
					innerBottom={contain ? 0 : video.innerBottom * size.width}
					innerSides={contain ? 0 : video.innerSides * size.width}
					position={video.position}
					still={reducedMotion}
					assets={dynamicItem ? {
						poster: CosmeticCatalogStore.assetUrl(dynamicItem, 'poster') ?? legacyVideoUrl(frame, dynamicItem, 'poster.webp'),
						webm: CosmeticCatalogStore.assetUrl(dynamicItem, 'webm_loop') ?? legacyVideoUrl(frame, dynamicItem, 'loop.webm'),
						mp4: CosmeticCatalogStore.assetUrl(dynamicItem, 'mp4_loop') ?? legacyVideoUrl(frame, dynamicItem, 'loop.mp4'),
					} : undefined}
				/>
			)}
			{ready &&
				pieces.map((piece) => {
					const u = size.width;
						const top =
						piece.anchor === 'top' ? piece.y * u + shiftTop : size.height + piece.y * u + shiftBottom;
						const source =
							(dynamicItem && CosmeticCatalogStore.assetUrl(dynamicItem, piece.role ?? piece.name)) ||
							legacyFrameUrl(frame, dynamicItem, piece.name);
						if (!source) return null;
					return (
						<img
							key={piece.name}
							className={styles.piece}
							src={source}
							alt=""
							draggable={false}
							decoding="async"
							style={{left: piece.x * u, top, width: piece.w * u, height: piece.h * u}}
						/>
					);
				})}
			{ready && Overlay && (
				<svg
					className={styles.svg}
					width={size.width}
					height={size.height}
					aria-hidden="true"
				>
					<g transform={shiftTop ? `translate(0 ${shiftTop})` : undefined}>
						<Overlay width={size.width} height={size.height} idPrefix={idPrefix} />
					</g>
				</svg>
			)}
		</div>
	);
});

ProfileFrame.displayName = 'ProfileFrame';

function legacyFrameUrl(frame: string, item: CosmeticCatalogItem | undefined, piece: string): string | null {
	if (item?.legacy_origin?.startsWith('frames/')) {
		const id = item.legacy_origin.slice('frames/'.length);
		return `${sidraServiceBaseUrl()}/frame-assets/${id}/${piece}.webp`;
	}
	return !item && isProfileFrameId(frame) ? profileFrameAssetUrl(frame, piece) : null;
}

function legacyVideoUrl(frame: string, item: CosmeticCatalogItem, asset: 'loop.webm' | 'loop.mp4' | 'poster.webp'): string | null {
	const id = item.legacy_origin?.startsWith('effects/') ? item.legacy_origin.slice('effects/'.length) : isProfileFrameId(frame) ? frame : null;
	return id ? profileFrameVideoAssetUrl(id, asset) : null;
}

export {getProfileFrameSpill} from '@app/features/user/components/profile_frames/registry';
export const profileFrameModalRootClassName = styles.modalRootFramed;
/** Put on a wrapper padded for a frame's spill (see ProfileCardLayout). */
export const profileFramePadClassName = styles.framePad;
