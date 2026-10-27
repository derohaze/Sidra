// SPDX-License-Identifier: AGPL-3.0-or-later

import {getAccountKey} from '@app/features/auth/state/AccountStorageKey';
import {ACTIVE_ACCOUNT_DESCRIPTOR} from '@app/features/i18n/utils/CommonMessageDescriptors';
import type {Account} from '@app/features/platform/state/AuthSession';
import type {MessageDescriptor} from '@lingui/core';
import {msg} from '@lingui/core/macro';

export const SAVED_ACCOUNTS_DESCRIPTOR = msg({
	message: 'Saved accounts',
	comment: 'Accessible label for the saved account list.',
});
const SAVED_ACCOUNT_DESCRIPTOR = msg({
	message: 'Saved account',
	comment: 'Short status label for a saved account that is not currently active.',
});
export const SESSION_EXPIRED_DESCRIPTOR = msg({
	message: 'Session expired',
	comment: 'Short status label for a saved account whose session token has expired.',
});
export const ACCOUNT_OPTIONS_DESCRIPTOR = msg({
	message: 'Account options for {displayName}',
	comment: 'Accessible label for the menu of actions available for a saved account.',
});
export const CONFIRM_SIGN_OUT_DESCRIPTOR = msg({
	message: 'Sign out of {displayName}?',
	comment: 'Confirmation shown before signing one saved account out of this device.',
});
export const SIGN_IN_AGAIN_DESCRIPTOR = msg({
	message: 'Sign in again',
	comment: 'Action shown for a saved account whose session has expired.',
});
export const USE_ANOTHER_ACCOUNT_DESCRIPTOR = msg({
	message: 'Use another account',
	comment: 'Button under the saved account list that opens a sign-in form for an account that is not in the list.',
});
export const SIGN_OUT_EXPIRED_ACCOUNTS_DESCRIPTOR = msg({
	message: 'Sign out expired accounts',
	comment: 'Action that removes every saved account whose session has expired.',
});

export interface AccountPickerContext {
	readonly accountKey: string;
	readonly isCurrent: boolean;
	readonly isExpired: boolean;
}

export type AccountPickerDisabledPredicate = (account: Account, context: AccountPickerContext) => boolean;

export function getAccountPickerContext(account: Account, currentAccountKey: string | null): AccountPickerContext {
	const accountKey = getAccountKey(account);
	return {
		accountKey,
		isCurrent: accountKey === currentAccountKey,
		isExpired: account.isValid === false,
	};
}

export function resolveAccountPickerDisabled(
	value: boolean | AccountPickerDisabledPredicate,
	account: Account,
	context: AccountPickerContext,
): boolean {
	if (typeof value === 'function') {
		return value(account, context);
	}
	return value;
}

export function getAccountPickerStatusDescriptor(context: AccountPickerContext): MessageDescriptor {
	if (context.isExpired) {
		return SESSION_EXPIRED_DESCRIPTOR;
	}
	if (context.isCurrent) {
		return ACTIVE_ACCOUNT_DESCRIPTOR;
	}
	return SAVED_ACCOUNT_DESCRIPTOR;
}
