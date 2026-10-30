// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-or-later

import {findInvite, getVanityInviteUrl} from '@app/features/invite/utils/InviteUtils';
import {describe, expect, it, vi} from 'vitest';

const runtimeConfig = vi.hoisted(() => ({
	inviteEndpoint: 'https://invite.example.test',
	inviteUrlBase: 'invite.example.test',
	isSelfHosted: true,
}));

vi.mock('@app/features/app/state/RuntimeConfig', () => ({
	default: {
		inviteEndpoint: runtimeConfig.inviteEndpoint,
		inviteUrlBase: runtimeConfig.inviteUrlBase,
		isSelfHosted: () => runtimeConfig.isSelfHosted,
		getSnapshotOrNull: () => null,
	},
}));

vi.mock('@lingui/core/macro', () => ({msg: (descriptor: unknown) => descriptor}));
vi.mock('@lingui/react/macro', () => ({
	Trans: () => null,
	useLingui: () => ({i18n: {_: (value: unknown) => value}}),
}));
vi.mock('@app/features/channel/state/Channels', () => ({default: {}}));
vi.mock('@app/features/channel/utils/ChannelUtils', () => ({}));
vi.mock('@app/features/guild/state/Guilds', () => ({default: {}}));
vi.mock('@app/features/navigation/state/SelectedChannel', () => ({default: {}}));
vi.mock('@app/features/permissions/state/Permission', () => ({default: {}}));
vi.mock('@app/features/threads/utils/SyncedPreferenceGuard', () => ({isSyncExcludedChannelId: () => false}));

describe('invite URLs', () => {
	it.each([
		['https://invite.example.test/AbC123', 'AbC123'],
		['https://invite.example.test/invite/Old123', 'Old123'],
	])('recognizes the invite URL %s', (url, code) => {
		expect(findInvite(url)).toBe(code);
	});

	it('builds vanity invite URLs directly from the configured host', () => {
		expect(getVanityInviteUrl('custom-community')).toBe('https://invite.example.test/custom-community');
	});

	it('always builds vanity invite URLs from the root of the invite host', () => {
		expect(getVanityInviteUrl('login')).toBe('https://invite.example.test/login');
	});
});
