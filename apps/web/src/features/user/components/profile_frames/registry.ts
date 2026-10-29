// SPDX-License-Identifier: AGPL-3.0-or-later

import {
	CandleOverlay,
	EclipseOverlay,
	type FrameOverlay,
	KittyOverlay,
	RoseOverlay,
	StarlitOverlay,
} from '@app/features/user/components/profile_frames/overlays';
import {PROFILE_FRAME_IDS, type ProfileFrameId} from '@app/features/user/utils/ProfileFrameIds';
import CosmeticCatalogStore from '@app/features/user/state/CosmeticCatalogStore';
import {sidraServiceBaseUrl} from '@app/features/user/utils/SidraService';
import type {MessageDescriptor} from '@lingui/core';
import {msg} from '@lingui/core/macro';

/**
 * Every Sidra profile frame. A frame is illustrated artwork hugging the card's outline: a rich band along the top
 * that rises above the card, optional trims, and a piece along the bottom edge. Still artwork lives in
 * services/profile/frames/<id>/<piece>.webp; animated video frames reuse loop assets in services/profile/effects.
 *
 * To add one:
 *  1. add its id to PROFILE_FRAME_IDS (features/user/utils/ProfileFrameIds.ts) and to FRAME_IDS in
 *     services/profile/service/server.ts (or the SIDRA_FRAME_IDS env var of the sidra-svc container);
 *  2. put still pieces in services/profile/frames/<id>/ (transparent WebP, ~1280px wide for bands) and describe their
 *     placement below, in card widths (see FramePiece), or configure a video asset;
 *  3. optionally add a small animated SVG overlay (overlays.tsx). The picker tiles render it automatically.
 */

/** Bump when artwork changes so browsers fetch the new files. */
const ASSET_VERSION = 3;

export interface FramePiece {
	/** File name in services/profile/frames/<id>/, without `.webp`. */
	name: string;
	role?: string;
	/** 'top': `y` is measured from the card's top edge; 'bottom': from its bottom edge. */
	anchor: 'top' | 'bottom';
	/** Position and size in card widths, relative to the card's left edge and the anchor edge (negative = up/left). */
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface ProfileFrameVideoDefinition {
	position: string;
	spillTop: number;
	spillBottom: number;
	spillSides: number;
	innerTop: number;
	innerBottom: number;
	innerSides: number;
}

export interface ProfileFrameDefinition {
	id: ProfileFrameId;
	name: MessageDescriptor;
	description: MessageDescriptor;
	pieces: ReadonlyArray<FramePiece>;
	Overlay?: FrameOverlay;
	video?: ProfileFrameVideoDefinition;
}

const VIDEO_FRAME_SPILL = {
	spillTop: 0.22,
	spillBottom: 0.06,
	spillSides: 0.045,
	innerTop: 0.04,
	innerBottom: 0.02,
	innerSides: 0.02,
} as const;

const DEFINITIONS: Record<ProfileFrameId, Omit<ProfileFrameDefinition, 'id'>> = {
	starlit_sparkles: {
		name: msg({message: 'Starlit Sparkles', comment: 'Name of a profile frame: a crown of glowing sparkles.'}),
		description: msg({
			message: 'A crown of cyan, pink and violet sparkles that twinkle down your card.',
			comment: 'Short description of the Starlit Sparkles profile frame.',
		}),
		pieces: [
			{name: 'top', anchor: 'top', x: -0.058, y: -0.1457, w: 1.113, h: 0.2391},
			{name: 'bottom', anchor: 'bottom', x: -0.0336, y: -0.0736, w: 1.075, h: 0.155},
		],
		Overlay: StarlitOverlay,
	},
	candle_drip: {
		name: msg({message: 'Candle Drip', comment: 'Name of a profile frame: neon candles with dripping wax.'}),
		description: msg({
			message: 'Neon candles flicker on a ledge of dripping teal wax.',
			comment: 'Short description of the Candle Drip profile frame.',
		}),
		pieces: [
			{name: 'top', anchor: 'top', x: -0.0257, y: -0.3382, w: 1.0486, h: 0.6215},
			{name: 'bottom', anchor: 'bottom', x: -0.0275, y: -0.2056, w: 1.0556, h: 0.3387},
		],
		Overlay: CandleOverlay,
	},
	eclipse: {
		name: msg({
			message: 'Blazing Sun',
			comment: 'Name of a profile frame: a bright sun breaking through amber smoke clouds.',
		}),
		description: msg({
			message: 'A blazing sun breaks through billowing amber smoke.',
			comment: 'Short description of the Eclipse profile frame.',
		}),
		pieces: [
			{name: 'top', anchor: 'top', x: -0.0647, y: -0.2596, w: 1.1265, h: 0.3015},
			{name: 'bottom', anchor: 'bottom', x: -0.0359, y: -0.0789, w: 1.0669, h: 0.1852},
		],
		Overlay: EclipseOverlay,
	},
	rose_filigree: {
		name: msg({message: 'Rose Filigree', comment: 'Name of a profile frame: white roses and silver scrollwork.'}),
		description: msg({
			message: 'Ivory roses and silver filigree scrolls curling down your card.',
			comment: 'Short description of the Rose Filigree profile frame.',
		}),
		pieces: [
			{name: 'top', anchor: 'top', x: -0.0625, y: -0.1792, w: 1.1264, h: 0.6268},
			{name: 'bottom', anchor: 'bottom', x: 0.0823, y: -0.1028, w: 0.8276, h: 0.2122},
		],
		Overlay: RoseOverlay,
	},
	kitty_ears: {
		name: msg({message: 'Kitty Ears', comment: 'Name of a profile frame: a white cat peeking over the card.'}),
		description: msg({
			message: 'A sleepy white kitty peeks over your card and holds on with both paws.',
			comment: 'Short description of the Kitty Ears profile frame.',
		}),
		pieces: [
			{name: 'top', anchor: 'top', x: -0.0275, y: -0.3162, w: 1.055, h: 0.3203},
			{name: 'paw', anchor: 'bottom', x: -0.045, y: -0.135, w: 0.25, h: 0.2143},
			{name: 'paw-right', anchor: 'bottom', x: 1 - 0.25 + 0.045, y: -0.135, w: 0.25, h: 0.2143},
		],
		Overlay: KittyOverlay,
	},
	seraph: {
		name: msg({message: 'Seraph', comment: 'Name of a premium profile frame with luminous angel wings and a halo.'}),
		description: msg({
			message: 'Luminous feathered wings and a halo rise above your card and sweep down the edges.',
			comment: 'Short description of the Seraph profile frame.',
		}),
		pieces: [],
		video: {...VIDEO_FRAME_SPILL, position: '50% 20%'},
	},
	moonwing: {
		name: msg({message: 'Moonwing', comment: 'Name of a premium profile frame with silver butterflies.'}),
		description: msg({
			message: 'Pale silver butterflies flutter above and along the edges of your card.',
			comment: 'Short description of the Moonwing profile frame.',
		}),
		pieces: [],
		video: {...VIDEO_FRAME_SPILL, position: '50% 30%'},
	},
	halo_light: {
		name: msg({message: 'Halo Light', comment: 'Name of a premium profile frame with a golden halo.'}),
		description: msg({
			message: 'A golden halo pours soft rays over the top and edges of your card.',
			comment: 'Short description of the Halo Light profile frame.',
		}),
		pieces: [],
		video: {...VIDEO_FRAME_SPILL, position: '50% 10%'},
	},
	feather_fall: {
		name: msg({message: 'Feather Fall', comment: 'Name of a premium profile frame with drifting white feathers.'}),
		description: msg({
			message: 'White feathers drift around the top and sides of your card, catching the light.',
			comment: 'Short description of the Feather Fall profile frame.',
		}),
		pieces: [],
		video: {...VIDEO_FRAME_SPILL, position: '50% 30%'},
	},
	stardust_veil: {
		name: msg({message: 'Stardust Veil', comment: 'Name of a premium profile frame with silver sparkles.'}),
		description: msg({
			message: 'A fine veil of silver stardust frames your card and twinkles.',
			comment: 'Short description of the Stardust Veil profile frame.',
		}),
		pieces: [],
		video: {...VIDEO_FRAME_SPILL, position: '50% 40%'},
	},
};

export const PROFILE_FRAMES: ReadonlyArray<ProfileFrameDefinition> = PROFILE_FRAME_IDS.map((id) => ({
	id,
	...DEFINITIONS[id],
}));

export function getProfileFrameDefinition(id: ProfileFrameId): ProfileFrameDefinition {
	return {id, ...DEFINITIONS[id]};
}

export function profileFrameAssetUrl(id: ProfileFrameId, piece: string): string {
	return `${sidraServiceBaseUrl()}/frame-assets/${id}/${piece}.webp?v=${ASSET_VERSION}`;
}

const VIDEO_ASSET_VERSION = 2;

export function profileFrameVideoAssetUrl(id: string, file: 'loop.webm' | 'loop.mp4' | 'poster.webp'): string {
	return `${sidraServiceBaseUrl()}/effect-assets/${id}/${file}?v=${VIDEO_ASSET_VERSION}`;
}

/** Room overlays (twinkles) may take beyond the artwork, in card widths. */
const OVERLAY_MARGIN = 0.03;

/**
 * How far a frame reaches beyond the card at a given card width, in px: `top` above the top edge, `bottom` below the
 * bottom edge. Hosts pad by this so popouts are positioned (and kept on screen) with the frame included.
 */
export function getProfileFrameSpill(
	id: string | null | undefined,
	cardWidth: number,
): {top: number; bottom: number} {
	if (!id) return {top: 0, bottom: 0};
	if (!PROFILE_FRAME_IDS.includes(id as ProfileFrameId)) {
		const item = CosmeticCatalogStore.getItem('avatar_frame', id);
		if (!item) return {top: 0, bottom: 0};
		const config = item.renderer_config;
		const pieces = Array.isArray(config.pieces) ? config.pieces : [];
		let top = 0;
		let bottom = 0;
		for (const value of pieces) {
			if (!value || typeof value !== 'object') continue;
			const piece = value as Record<string, unknown>;
			const y = piece.y;
			const h = piece.h;
			if (typeof y !== 'number' || !Number.isFinite(y) || typeof h !== 'number' || !Number.isFinite(h)) continue;
			if (piece.anchor === 'top') top = Math.max(top, Math.max(0, -y));
			else if (piece.anchor === 'bottom') bottom = Math.max(bottom, Math.max(0, y + h));
		}
		if (item.renderer === 'video_frame') {
			const spillTop = config.spillTop;
			const spillBottom = config.spillBottom;
			if (typeof spillTop === 'number' && spillTop >= 0 && spillTop <= 1) top = Math.max(top, spillTop);
			if (typeof spillBottom === 'number' && spillBottom >= 0 && spillBottom <= 1) bottom = Math.max(bottom, spillBottom);
		}
		return {
			top: Math.ceil(Math.min(2, top + OVERLAY_MARGIN) * cardWidth),
			bottom: Math.ceil(Math.min(2, bottom + (bottom > 0 ? OVERLAY_MARGIN : 0)) * cardWidth),
		};
	}
	const frameId = id as ProfileFrameId;
	let top = 0;
	let bottom = 0;
	for (const piece of DEFINITIONS[frameId].pieces) {
		if (piece.anchor === 'top') top = Math.max(top, -piece.y);
		else bottom = Math.max(bottom, piece.y + piece.h);
	}
	const video = DEFINITIONS[frameId].video;
	if (video) {
		top = Math.max(top, video.spillTop);
		bottom = Math.max(bottom, video.spillBottom);
	}
	return {
		top: Math.ceil((top + OVERLAY_MARGIN) * cardWidth),
		bottom: Math.ceil((bottom + (bottom > 0 ? OVERLAY_MARGIN : 0)) * cardWidth),
	};
}
