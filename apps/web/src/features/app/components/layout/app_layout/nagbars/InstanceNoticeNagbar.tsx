// SPDX-License-Identifier: AGPL-3.0-or-later

import {Nagbar} from '@app/features/app/components/layout/Nagbar';
import {NagbarButton} from '@app/features/app/components/layout/NagbarButton';
import {NagbarContent} from '@app/features/app/components/layout/NagbarContent';
import {NAGBAR_TONES, NagbarToneKind} from '@app/features/app/components/layout/NagbarTones';
import RuntimeConfig from '@app/features/app/state/RuntimeConfig';
import {openExternalUrlWithWarning} from '@app/features/messaging/utils/ExternalLinkUtils';
import NagbarState from '@app/features/ui/state/Nagbar';
import {msg} from '@lingui/core/macro';
import {useLingui} from '@lingui/react/macro';
import {observer} from 'mobx-react-lite';
import {useCallback} from 'react';

const OPEN_NOTICE_LINK_DESCRIPTOR = msg({
	message: 'Learn more',
	comment: 'Button on an instance notice banner that opens the administrator-provided link.',
});

export const InstanceNoticeNagbar = observer(function InstanceNoticeNagbar({isMobile}: {readonly isMobile: boolean}) {
	const {i18n} = useLingui();
	const notice = RuntimeConfig.instanceNotice;
	const handleDismiss = useCallback(() => {
		if (notice != null) NagbarState.dismissInstanceNotice(notice.id);
	}, [notice]);
	const handleOpenLink = useCallback(() => {
		if (notice?.url) openExternalUrlWithWarning(notice.url);
	}, [notice]);
	if (notice == null || NagbarState.getInstanceNoticeDismissed(notice.id)) return null;
	const tone = NAGBAR_TONES[NagbarToneKind.NEUTRAL];
	return (
		<Nagbar
			isMobile={isMobile}
			backgroundColor={tone.backgroundColor}
			textColor={tone.textColor}
			dismissible
			onDismiss={handleDismiss}
			data-flx="app.app-layout.nagbars.instance-notice-nagbar.nagbar"
		>
			<NagbarContent
				isMobile={isMobile}
				onDismiss={handleDismiss}
				message={notice.message}
				actions={
					notice.url ? (
						<NagbarButton
							isMobile={isMobile}
							onClick={handleOpenLink}
							data-flx="app.app-layout.nagbars.instance-notice-nagbar.learn-more"
						>
							{i18n._(OPEN_NOTICE_LINK_DESCRIPTOR)}
						</NagbarButton>
					) : null
				}
				data-flx="app.app-layout.nagbars.instance-notice-nagbar.content"
			/>
		</Nagbar>
	);
});
