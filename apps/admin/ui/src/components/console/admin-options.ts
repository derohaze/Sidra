import {
	PremiumFlags,
	PremiumFlagsDescriptions,
	UserFlags,
	UserFlagsDescriptions,
} from "@sidra/constants/src/UserConstants.ts";

export const GUILD_FEATURE_OPTIONS = [
	"ANIMATED_ICON", "ANIMATED_BANNER", "AUDIO_BITRATE_128_KBPS", "AUDIO_BITRATE_256_KBPS", "AUDIO_BITRATE_384_KBPS",
	"BANNER", "CLONE_EMOJI_DISABLED", "CLONE_EMOJI_ENABLED", "CLONE_STICKER_DISABLED", "CLONE_STICKER_ENABLED",
	"DETACHED_BANNER", "INVITE_SPLASH", "INVITES_DISABLED", "RAID_DETECTED", "TEXT_CHANNEL_FLEXIBLE_NAMES",
	"HIDE_OWNER_CROWN", "MORE_EMOJI", "MORE_STICKERS", "UNLIMITED_EMOJI", "UNLIMITED_STICKERS",
	"EXPRESSION_PURGE_ALLOWED", "VANITY_URL", "DISCOVERABLE", "PARTNERED", "VERIFIED", "VIP_VOICE", "VOICE_E2EE",
	"UNAVAILABLE_FOR_EVERYONE", "UNAVAILABLE_FOR_EVERYONE_BUT_STAFF", "UNAVAILABLE_HIDDEN", "VISIONARY",
	"LARGE_GUILD_OVERRIDE", "VERY_LARGE_GUILD", "ANNOUNCEMENT_CHANNELS_DISABLED",
];

export const USER_FLAG_VALUES = [
	"1", "4", "8", "8589934592", "16", "32", "64", "128", "17179869184", "68719476736",
	"274877906944", "549755813888", "140737488355328", "281474976710656", "562949953421312",
	"1125899906842624", "2251799813685248", "9007199254740992", "144115188075855872",
	"1152921504606846976", "4611686018427387904",
];

export const USER_FLAG_LABELS: Record<string, string> = {
	"1": "Staff", "4": "Partner", "8": "Bug hunter", "8589934592": "Elevated rate limits",
	"16": "Friendly bot", "32": "Friendly bot with approval", "64": "Spammer", "128": "Hidden profile",
	"17179869184": "Deleted account", "68719476736": "Self deleted", "274877906944": "Disabled account",
	"549755813888": "Session started", "140737488355328": "Rate limit bypass",
	"281474976710656": "Reporting banned", "562949953421312": "Age verified",
	"1125899906842624": "Account limited", "2251799813685248": "Premium onboarding dismissed",
	"9007199254740992": "App store reviewer", "144115188075855872": "Hidden staff status",
	"1152921504606846976": "Adult age verified", "4611686018427387904": "Limit exempt",
};

export const USER_FLAG_DESCRIPTIONS: Record<string, string> = Object.fromEntries(
	Object.entries(UserFlags).map(([name, value]) => [
		String(value),
		UserFlagsDescriptions[name as keyof typeof UserFlagsDescriptions],
	]),
);

export const USER_FLAGS_ADDABLE = USER_FLAG_VALUES.filter(
	(value) => !["64", "17179869184", "274877906944", "281474976710656"].includes(value),
);
export const USER_FLAGS_BULK_REMOVABLE = USER_FLAG_VALUES.filter(
	(value) => !["64", "17179869184", "274877906944", "281474976710656"].includes(value),
);

export const PREMIUM_FLAG_OPTIONS = [
	["1", "Premium discriminator"],
	["2", "Hide premium badge"],
	["4", "Mask premium badge"],
	["8", "Hide badge timestamp"],
	["16", "Hide badge sequence"],
	["32", "Sanitize premium perks"],
	["64", "Disable premium purchases"],
	["128", "Enable premium override"],
	["256", "Disable premium perks"],
] as const;

export const PREMIUM_FLAG_DESCRIPTIONS: Record<string, string> = Object.fromEntries(
	Object.entries(PremiumFlags).map(([name, value]) => [
		String(value),
		PremiumFlagsDescriptions[name as keyof typeof PremiumFlagsDescriptions],
	]),
);
