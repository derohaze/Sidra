// SPDX-License-Identifier: AGPL-3.0-or-later

import {resolveAppShellBranding} from '@app/features/app/state/AppShellBranding';
import RuntimeConfig from '@app/features/app/state/RuntimeConfig';
import {type BrandSvgProps, getDataFlx, getImageSizingProps} from '@app/features/ui/components/icons/BrandImageUtils';
import {SIDRA_TREE_PATH} from '@app/features/ui/components/icons/SidraIconMark';
import {SIDRA_BRAND_PRIMARY_COLOR} from '@sidra/constants/src/BrandConstants';
import {msg} from '@lingui/core/macro';
import {useLingui} from '@lingui/react/macro';
import {observer} from 'mobx-react-lite';

const APPLICATION_WORDMARK_DESCRIPTOR = msg({
	message: '{productName} wordmark',
	comment: 'Accessible label for the application wordmark.',
});

interface SidraWordmarkProps extends BrandSvgProps {
	variant?: 'default' | 'monochrome';
}

export const SidraWordmark = observer(({variant = 'default', ...props}: SidraWordmarkProps) => {
	const {i18n} = useLingui();
	const branding = resolveAppShellBranding(RuntimeConfig.getSnapshotOrNull());
	const productName = branding.productName;
	const ariaLabel = i18n._(APPLICATION_WORDMARK_DESCRIPTOR, {productName});
	if (branding.wordmarkUrl !== null) {
		return (
			<img
				{...getImageSizingProps(props)}
				src={branding.wordmarkUrl}
				alt={ariaLabel}
				data-flx={getDataFlx(props, 'ui.icons.sidra-wordmark.img')}
			/>
		);
	}
	return (
		<svg
			xmlns="http://www.w3.org/2000/svg"
			viewBox="0 0 250 64"
			role="img"
			aria-label={ariaLabel}
			data-flx={getDataFlx(props, 'ui.icons.sidra-wordmark.img')}
			{...props}
		>
			<path
				fill={variant === 'monochrome' ? 'currentColor' : `var(--brand-primary, ${SIDRA_BRAND_PRIMARY_COLOR})`}
				transform="translate(3 1) scale(0.6)"
				d={SIDRA_TREE_PATH}
			/>
			<text
				x="75"
				y="44"
				fill="currentColor"
				fontFamily="Inter, var(--font-sans), Helvetica, Arial, sans-serif"
				fontSize="38"
				fontWeight="600"
				letterSpacing="-1"
			>
				{productName}
			</text>
		</svg>
	);
});
