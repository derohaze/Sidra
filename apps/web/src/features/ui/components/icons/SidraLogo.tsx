// SPDX-License-Identifier: AGPL-3.0-or-later

import {resolveAppShellBranding} from '@app/features/app/state/AppShellBranding';
import RuntimeConfig from '@app/features/app/state/RuntimeConfig';
import {type BrandSvgProps, getDataFlx, getImageSizingProps} from '@app/features/ui/components/icons/BrandImageUtils';
import {SidraIconMark} from '@app/features/ui/components/icons/SidraIconMark';
import {msg} from '@lingui/core/macro';
import {useLingui} from '@lingui/react/macro';
import {observer} from 'mobx-react-lite';

const APPLICATION_LOGO_DESCRIPTOR = msg({
	message: '{productName} application logo',
	comment: 'Accessible label for the application logo.',
});

export const SidraLogo = observer((props: BrandSvgProps) => {
	const {i18n} = useLingui();
	const branding = resolveAppShellBranding(RuntimeConfig.getSnapshotOrNull());
	const ariaLabel = i18n._(APPLICATION_LOGO_DESCRIPTOR, {productName: branding.productName});
	if (branding.logoUrl !== null) {
		return (
			<img
				{...getImageSizingProps(props)}
				src={branding.logoUrl}
				alt={ariaLabel}
				data-flx={getDataFlx(props, 'ui.icons.sidra-logo.img')}
			/>
		);
	}
	return <SidraIconMark aria-label={ariaLabel} data-flx="ui.icons.sidra-logo.img" {...props} />;
});
