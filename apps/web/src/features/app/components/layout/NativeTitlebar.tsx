// SPDX-License-Identifier: AGPL-3.0-or-later

import {NativeWindowControls} from '@app/features/app/components/layout/NativeWindowControls';
import {getElectronAPI, type NativePlatform} from '@app/features/ui/utils/NativeUtils';
import {useWindowTitleLabel} from '@app/features/app/components/layout/WindowTitleStrip';
import {NATIVE_TITLEBAR_CLASS} from '@sidra/desktop_ipc/src/NativeTitlebarShell';
import type React from 'react';
import {useLayoutEffect} from 'react';

const STARTUP_NATIVE_TITLEBAR_ID = 'sidra-startup-native-titlebar';

interface NativeTitlebarProps {
	platform: NativePlatform;
}

export const NativeTitlebar: React.FC<NativeTitlebarProps> = ({platform}) => {
	const isMacOS = platform === 'macos';
	const titleLabel = useWindowTitleLabel();
	useLayoutEffect(() => {
		const startupTitlebar = document.getElementById(STARTUP_NATIVE_TITLEBAR_ID);
		if (startupTitlebar != null) {
			startupTitlebar.remove();
		}
	}, []);
	const handleDoubleClick = () => {
		const electronApi = getElectronAPI();
		if (!electronApi?.windowMaximize) return;
		electronApi.windowMaximize();
	};
	const brand = (
		<div className={NATIVE_TITLEBAR_CLASS.left} data-flx="app.native-titlebar.left">
			<span className={NATIVE_TITLEBAR_CLASS.wordmark} data-flx="app.native-titlebar.wordmark">Sidra</span>
		</div>
	);
	return (
		<div
			role="group"
			className={NATIVE_TITLEBAR_CLASS.root}
			onDoubleClick={isMacOS ? undefined : handleDoubleClick}
			data-platform={platform}
			data-native-titlebar=""
			data-flx="app.native-titlebar.titlebar"
		>
			{isMacOS ? (
				<>
					<div className={NATIVE_TITLEBAR_CLASS.spacer} data-flx="app.native-titlebar.spacer" />
					{brand}
					<div className={NATIVE_TITLEBAR_CLASS.center} data-flx="app.native-titlebar.center">
						<span className={NATIVE_TITLEBAR_CLASS.label} data-flx="app.native-titlebar.label">{titleLabel}</span>
					</div>
				</>
			) : (
				<>
					{brand}
					<div className={NATIVE_TITLEBAR_CLASS.spacer} data-flx="app.native-titlebar.spacer" />
					<div className={NATIVE_TITLEBAR_CLASS.center} data-flx="app.native-titlebar.center">
						<span className={NATIVE_TITLEBAR_CLASS.label} data-flx="app.native-titlebar.label">{titleLabel}</span>
					</div>
					<NativeWindowControls data-flx="app.native-titlebar.controls" />
				</>
			)}
		</div>
	);
};
