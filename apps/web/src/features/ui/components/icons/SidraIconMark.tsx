// SPDX-License-Identifier: AGPL-3.0-or-later

import {msg} from '@lingui/core/macro';
import {SIDRA_BRAND_PRIMARY_COLOR} from '@sidra/constants/src/BrandConstants';
import type React from 'react';

export const APPLICATION_ICON_DESCRIPTOR = msg({
	message: '{productName} application icon',
	comment: 'Accessible label for the Sidra application icon.',
});

export const SIDRA_TREE_PATH = [
	'M50 4C42 13 37 20 37 27C37 35 42 41 50 48C58 41 63 35 63 27C63 20 58 13 50 4Z',
	'M7 24C18 25 28 27 34 33C39 38 41 44 40 50C31 53 23 52 16 46C10 40 8 33 7 24Z',
	'M93 24C82 25 72 27 66 33C61 38 59 44 60 50C69 53 77 52 84 46C90 40 92 33 93 24Z',
	'M1 56C14 55 25 57 32 64C37 69 39 75 38 81C28 85 19 84 11 78C5 72 2 64 1 56Z',
	'M99 56C86 55 75 57 68 64C63 69 61 75 62 81C72 85 81 84 89 78C95 72 98 64 99 56Z',
	'M46 96V78L18 57H10V51H20L46 71V55L32 43L36 39L50 52L64 39L68 43L54 55V71L80 51H90V57H82L54 78V96Z',
].join(' ');

/** Sidra app icon: a rounded square in the brand colour with the white spark. */
export const SidraIconMark = (props: React.SVGProps<SVGSVGElement>) => (
	<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" data-flx="ui.icons.sidra-icon.img" {...props}>
		<rect fill={`var(--brand-primary, ${SIDRA_BRAND_PRIMARY_COLOR})`} height={64} rx={14} width={64} data-flx="ui.icons.sidra-icon.rect" />
		<path fill="#fff" transform="translate(5 2) scale(0.56)" d={SIDRA_TREE_PATH} data-flx="ui.icons.sidra-icon.path" />
	</svg>
);

/** The bare Sidra tree mark in currentColor. */
export const SidraTreeMark = (props: React.SVGProps<SVGSVGElement>) => (
	<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" {...props}>
		<path fill="currentColor" transform="translate(2 0) scale(0.6)" d={SIDRA_TREE_PATH} />
	</svg>
);
