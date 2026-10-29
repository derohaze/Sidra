// SPDX-License-Identifier: AGPL-3.0-or-later

import * as ThemeProfileCommands from '@app/features/theme/commands/ThemeProfileCommands';
import ThemeEditTarget from '@app/features/theme/state/ThemeEditTarget';
import * as ThemeStudioCommands from '@app/features/theme_studio/commands/ThemeStudioCommands';
import MobileLayout from '@app/features/ui/state/MobileLayout';

export function setEditedCustomThemeCss(css: string | null): void {
	ThemeProfileCommands.setCustomThemeCss(css, ThemeEditTarget.target);
}

export function canOpenQuickCssEditor(): boolean {
	return !MobileLayout.enabled;
}

export function openQuickCssEditor(): void {
	if (!canOpenQuickCssEditor()) return;
	ThemeStudioCommands.openThemeStudioSection('quickCss');
}

export function focusOrOpenQuickCssEditor(): void {
	openQuickCssEditor();
}

export function openThemesSettings(): void {
	ThemeStudioCommands.openThemeStudioSection('library');
}
