// SPDX-License-Identifier: AGPL-3.0-or-later

import {AuthLoginStep, DesktopHandoffMode, selectAuthLoginStep} from '@app/features/auth/flow/auth_login_core/AuthLoginStepTypes';
import {reduceAuthLoginFlow} from '@app/features/auth/flow/auth_login_core/useAuthLoginFlow';
import {describe, expect, test} from 'vitest';

function selectStep(overrides: Partial<Parameters<typeof selectAuthLoginStep>[0]> = {}) {
	return selectAuthLoginStep({
		desktopHandoff: false,
		handoffMode: DesktopHandoffMode.IDLE,
		hasIpAuthorizationChallenge: false,
		hasStoredAccounts: false,
		isSsoEnforced: false,
		shouldShowBrowserStep: false,
		clientPermission: null,
		shouldShowClientPreferencesStep: false,
		shouldShowInstanceStep: false,
		shouldShowMethodStep: false,
		showAccountSelector: false,
		...overrides,
	});
}

describe('desktop sign-in method selection', () => {
	test('shows method choices before credentials when no method was selected', () => {
		expect(selectStep({shouldShowMethodStep: true})).toBe(AuthLoginStep.METHOD);
	});

	test('routes email/password and passkey selections to credentials', () => {
		expect(selectStep()).toBe(AuthLoginStep.CREDENTIALS);
	});

	test('keeps browser sign-in available as its own step', () => {
		expect(selectStep({shouldShowBrowserStep: true})).toBe(AuthLoginStep.BROWSER);
	});

	test('keeps optional SSO on the method screen and enforced SSO on the SSO step', () => {
		expect(selectStep({shouldShowMethodStep: true, isSsoEnforced: false})).toBe(AuthLoginStep.METHOD);
		expect(selectStep({shouldShowMethodStep: true, isSsoEnforced: true})).toBe(AuthLoginStep.SSO);
	});

	test('returns to method choices from an email/password credential step', () => {
		const methodState = reduceAuthLoginFlow(
			{
				showAccountSelector: false,
				hasCompletedInstanceStep: true,
				hasSelectedLoginMethod: false,
				showBrowserStep: false,
				credentialsBackTarget: AuthLoginStep.METHOD,
				methodBackTarget: AuthLoginStep.INSTANCE,
				prefillIdentifier: null,
				error: null,
			},
			{type: 'selectEmailMethod'},
		);
		expect(selectStep({shouldShowMethodStep: !methodState.hasSelectedLoginMethod})).toBe(AuthLoginStep.CREDENTIALS);
		const returned = reduceAuthLoginFlow(methodState, {type: 'backFromCredentials', allowReturnToAccountList: false});
		expect(selectStep({shouldShowMethodStep: !returned.hasSelectedLoginMethod})).toBe(AuthLoginStep.METHOD);
	});
});
