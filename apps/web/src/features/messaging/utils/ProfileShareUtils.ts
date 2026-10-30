// SPDX-License-Identifier: AGPL-3.0-or-later

import {Routes} from '@app/app/Routes';
import type {Profile} from '@app/features/user/models/Profile';
import type {User} from '@app/features/user/models/User';
import type {UserPartial, UserProfile} from '@sidra/schema/src/domains/user/UserResponseSchemas';

const PROFILE_PATH_PATTERN = /^\/users\/(\d+)$/;
const PROFILE_SNAPSHOT_HASH_PATTERN = /^#sidra-profile=([A-Za-z0-9_-]+)$/;
const MAX_PROFILE_SNAPSHOT_LENGTH = 8192;

type ProfileShareUser = Pick<
	UserPartial,
	'id' | 'username' | 'discriminator' | 'global_name' | 'avatar' | 'avatar_color' | 'bot' | 'system' | 'flags'
>;

export interface ProfileShareSnapshot {
	readonly user: ProfileShareUser;
	readonly profile: UserProfile;
	readonly premiumType: number | null;
	readonly premiumSince: string | null;
	readonly premiumLifetimeSequence: number | null;
	readonly mutualFriendCount: number;
	readonly mutualCommunityCount: number;
	readonly profileEffect: string | null;
	readonly profileFrame: string | null;
	readonly sidraBadgeIds: ReadonlyArray<string>;
}

export interface ParsedProfileShare {
	readonly userId: string;
	readonly message: string;
	readonly snapshot: ProfileShareSnapshot | null;
}

function toBase64Url(value: string): string {
	const bytes = new TextEncoder().encode(value);
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
}

function parseNullableString(value: unknown, maxLength: number): string | null | undefined {
	if (value == null) return null;
	return typeof value === 'string' && value.length <= maxLength ? value : undefined;
}

function parseNullableInteger(value: unknown): number | null | undefined {
	if (value == null) return null;
	return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined;
}

function parseProfileShareSnapshot(encoded: string, userId: string): ProfileShareSnapshot | null {
	if (encoded.length === 0 || encoded.length > MAX_PROFILE_SNAPSHOT_LENGTH) return null;
	try {
		const base64 = encoded.replace(/-/gu, '+').replace(/_/gu, '/');
		const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
		const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
		const value = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes)) as Record<string, unknown>;
		const user = value.u as Record<string, unknown> | null;
		const profile = value.p as Record<string, unknown> | null;
		if (value.v !== 1 || !user || !profile || user.i !== userId) return null;

		const username = parseNullableString(user.n, 128);
		const discriminator = parseNullableString(user.d, 16);
		const globalName = parseNullableString(user.g, 128);
		const avatar = parseNullableString(user.a, 256);
		const avatarColor = parseNullableInteger(user.c);
		const flags = parseNullableInteger(user.f);
		const bio = parseNullableString(profile.b, 1024);
		const pronouns = parseNullableString(profile.p, 128);
		const banner = parseNullableString(profile.n, 256);
		const bannerColor = parseNullableInteger(profile.c);
		const accentColor = parseNullableInteger(profile.a);
		const premiumType = parseNullableInteger(value.pt);
		const premiumSince = parseNullableString(value.ps, 64);
		const premiumLifetimeSequence = parseNullableInteger(value.pl);
		const mutualFriendCount = parseNullableInteger(value.mf);
		const mutualCommunityCount = parseNullableInteger(value.mc);
		const profileEffect = parseNullableString(value.e, 64);
		const profileFrame = parseNullableString(value.r, 64);
		const sidraBadgeIds = value.b;

		if (
			typeof username !== 'string' ||
			typeof discriminator !== 'string' ||
			globalName === undefined ||
			avatar === undefined ||
			avatarColor === undefined ||
			typeof flags !== 'number' ||
			typeof user.b !== 'boolean' ||
			typeof user.s !== 'boolean' ||
			bio === undefined ||
			pronouns === undefined ||
			banner === undefined ||
			bannerColor === undefined ||
			accentColor === undefined ||
			premiumType === undefined ||
			premiumSince === undefined ||
			premiumLifetimeSequence === undefined ||
			typeof mutualFriendCount !== 'number' ||
			mutualFriendCount < 0 ||
			mutualFriendCount > 10000 ||
			typeof mutualCommunityCount !== 'number' ||
			mutualCommunityCount < 0 ||
			mutualCommunityCount > 10000 ||
			profileEffect === undefined ||
			(profileEffect !== null && !/^[a-z0-9]+(?:_[a-z0-9]+)*$/iu.test(profileEffect)) ||
			profileFrame === undefined ||
			(profileFrame !== null && !/^[a-z0-9]+(?:_[a-z0-9]+)*$/iu.test(profileFrame)) ||
			!Array.isArray(sidraBadgeIds) ||
			sidraBadgeIds.length > 100 ||
			!sidraBadgeIds.every((id) => typeof id === 'string' && /^[a-z0-9_-]{1,64}$/iu.test(id))
		) {
			return null;
		}
		if (premiumSince !== null && Number.isNaN(Date.parse(premiumSince))) return null;

		return {
			user: {
				id: userId,
				username,
				discriminator,
				global_name: globalName,
				avatar,
				avatar_color: avatarColor,
				bot: user.b,
				system: user.s,
				flags,
			},
			profile: {
				bio,
				pronouns,
				banner,
				banner_color: bannerColor,
				accent_color: accentColor,
			},
			premiumType,
			premiumSince,
			premiumLifetimeSequence,
			mutualFriendCount,
			mutualCommunityCount,
			profileEffect,
			profileFrame,
			sidraBadgeIds,
		};
	} catch {
		return null;
	}
}

export function createProfileShareSnapshot(
	user: User,
	profile: Profile | null,
	cosmetics: {
		profileEffect: string | null;
		profileFrame: string | null;
		sidraBadgeIds: ReadonlyArray<string>;
	},
): ProfileShareSnapshot {
	const effectiveProfile = profile?.getEffectiveProfile();
	const premiumSince = profile ? profile.premiumSince : user.premiumSince;
	return {
		user: {
			id: user.id,
			username: user.username,
			discriminator: user.discriminator,
			global_name: user.globalName,
			avatar: user.avatar,
			avatar_color: user.avatarColor ?? null,
			bot: user.bot,
			system: user.system,
			flags: user.flags,
		},
		profile: {
			bio: effectiveProfile?.bio ?? (profile ? null : (user.bio ?? null)),
			pronouns: effectiveProfile?.pronouns ?? (profile ? null : (user.pronouns ?? null)),
			banner: effectiveProfile?.banner ?? (profile ? null : (user.banner ?? null)),
			banner_color: effectiveProfile?.banner_color ?? (profile ? null : (user.bannerColor ?? null)),
			accent_color: effectiveProfile?.accent_color ?? (profile ? null : (user.accentColor ?? null)),
		},
		premiumType: profile ? profile.premiumType : (user.premiumType ?? null),
		premiumSince: premiumSince instanceof Date ? premiumSince.toISOString() : null,
		premiumLifetimeSequence: profile ? profile.premiumLifetimeSequence : (user.premiumLifetimeSequence ?? null),
		mutualFriendCount: profile?.mutualFriends?.length ?? 0,
		mutualCommunityCount: profile?.mutualGuilds?.length ?? 0,
		profileEffect: cosmetics.profileEffect,
		profileFrame: cosmetics.profileFrame,
		sidraBadgeIds: [...cosmetics.sidraBadgeIds],
	};
}

export function getProfileShareUserId(value: string): string | null {
	if (typeof window === 'undefined') return null;
	let shareUrl: URL;
	try {
		shareUrl = new URL(value);
	} catch {
		return null;
	}
	const isProfileShare =
		shareUrl.searchParams.get('share') === 'profile' || shareUrl.searchParams.get('shre') === 'profile';
	if (shareUrl.origin !== window.location.origin || !isProfileShare) return null;
	return PROFILE_PATH_PATTERN.exec(shareUrl.pathname)?.[1] ?? null;
}

export function buildProfileShareUrl(userId: string, snapshot: ProfileShareSnapshot): string {
	const url = new URL(Routes.userProfile(userId), window.location.origin);
	url.searchParams.set('share', 'profile');
	const serialized = JSON.stringify({
		v: 1,
		u: {
			i: snapshot.user.id,
			n: snapshot.user.username,
			d: snapshot.user.discriminator,
			g: snapshot.user.global_name,
			a: snapshot.user.avatar,
			c: snapshot.user.avatar_color,
			b: snapshot.user.bot ?? false,
			s: snapshot.user.system ?? false,
			f: snapshot.user.flags,
		},
		p: {
			b: snapshot.profile.bio,
			p: snapshot.profile.pronouns,
			n: snapshot.profile.banner,
			c: snapshot.profile.banner_color ?? null,
			a: snapshot.profile.accent_color,
		},
		pt: snapshot.premiumType,
		ps: snapshot.premiumSince,
		pl: snapshot.premiumLifetimeSequence,
		mf: snapshot.mutualFriendCount,
		mc: snapshot.mutualCommunityCount,
		e: snapshot.profileEffect,
		r: snapshot.profileFrame,
		b: snapshot.sidraBadgeIds,
	});
	url.hash = `sidra-profile=${toBase64Url(serialized)}`;
	return url.toString();
}

export function parseProfileShareContent(content: string): ParsedProfileShare | null {
	if (typeof window === 'undefined') return null;
	const lines = content.split(/\r?\n/u);
	let shareLineIndex = -1;
	for (let index = lines.length - 1; index >= 0; index--) {
		if (lines[index].trim() !== '') {
			shareLineIndex = index;
			break;
		}
	}
	if (shareLineIndex < 0) return null;

	const shareLine = lines[shareLineIndex].trim();
	const userId = getProfileShareUserId(shareLine);
	if (!userId) return null;
	const shareUrl = new URL(shareLine);
	const encodedSnapshot = PROFILE_SNAPSHOT_HASH_PATTERN.exec(shareUrl.hash)?.[1];
	const snapshot = encodedSnapshot ? parseProfileShareSnapshot(encodedSnapshot, userId) : null;
	return {
		userId,
		message: lines
			.filter((_line, index) => index !== shareLineIndex)
			.join('\n')
			.trim(),
		snapshot,
	};
}
