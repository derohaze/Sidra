import type { IconSvgElement } from "@hugeicons/react";
import {
  Award01Icon,
	Archive01Icon,
	AudioWaveformIcon,
	BalanceScaleIcon,
	BotIcon,
	Compass01Icon,
	DashboardSquare01Icon,
	Database01Icon,
	FingerPrintIcon,
	Flag01Icon,
	GavelIcon,
	Globe02Icon,
	Grid2x2Icon,
	Image01Icon,
	Key01Icon,
	LinkOffIcon,
	Location01Icon,
  MagicWand01Icon,
	MailBlock01Icon,
	MessageSquareTextIcon,
	RouterIcon,
	ScrollTextIcon,
	ServerStack01Icon,
	Settings01Icon,
	SlidersHorizontalIcon,
  SparklesIcon,
	Task01Icon,
	TextStrikethroughIcon,
	Ticket01Icon,
	UserAdd01Icon,
	UserGroupIcon,
	UserSearch01Icon,
	WorkflowCircle01Icon,
} from "@hugeicons/core-free-icons";

import { runtimeConfig } from "@/runtime";

export type NavPath =
	| "/"
	| "/users"
	| "/guilds"
	| "/messages"
	| "/system-dms"
	| "/archives"
	| "/decisions"
	| "/pending-registrations"
	| "/bulk-actions"
	| "/moderation/blocklists"
	| "/ip-bans"
	| "/email-bans"
	| "/phrase-bans"
	| "/url-bans"
	| "/url-domain-bans"
	| "/file-sha-bans"
	| "/avatar-hash-bans"
	| "/profile-substring-bans"
	| "/gateway"
	| "/search-index"
	| "/reports"
	| "/moderation/bans"
	| "/audit"
	| "/jobs"
	| "/discovery"
	| "/applications"
	| "/codes"
	| "/voice"
	| "/badges"
	| "/avatar-frames"
	| "/profile-effects"
	| "/api-keys"
	| "/settings"
	| "/limit-config";

export type NavItem = {
	label: string;
	to: NavPath;
	icon: IconSvgElement;
	badge?: number;
	hint: string;
};

export type NavGroup = {
	label: string;
	items: NavItem[];
};

export const navGroups: NavGroup[] = [
	{
		label: "Workspace",
		items: [
			{ label: "Overview", to: "/", icon: DashboardSquare01Icon, hint: "Instance overview and health" },
		],
	},
	{
		label: "Community",
		items: [
			{ label: "Users", to: "/users", icon: UserGroupIcon, hint: "Search accounts, bans and reports" },
			{ label: "Guilds", to: "/guilds", icon: ServerStack01Icon, hint: "Browse and audit guilds" },
		],
	},
	{
		label: "Trust & safety",
		items: [
			{ label: "Reports", to: "/reports", icon: Flag01Icon, hint: "Review flagged content" },
			{
				label: "Decisions",
				to: "/decisions",
				icon: BalanceScaleIcon,
				hint: "Review enforcement decisions and appeals",
			},
			{
				label: "Pending registrations",
				to: "/pending-registrations",
				icon: UserAdd01Icon,
				hint: "Approve or reject new accounts",
			},
			{ label: "Enforcement history", to: "/moderation/bans", icon: GavelIcon, hint: "Issued account and guild restrictions" },
			{
				label: "Bulk actions",
				to: "/bulk-actions",
				icon: WorkflowCircle01Icon,
				hint: "Queue reviewed operations across accounts or guilds",
			},
		],
	},
	{
		label: "User bans",
		items: [
			{ label: "IP bans", to: "/ip-bans", icon: Location01Icon, hint: "Check and manage IP blocks" },
			{ label: "Email bans", to: "/email-bans", icon: MailBlock01Icon, hint: "Check and manage email blocks" },
			{ label: "Phrase bans", to: "/phrase-bans", icon: TextStrikethroughIcon, hint: "Check and manage phrase blocks" },
		],
	},
	{
		label: "Content blocklists",
		items: [
			{ label: "URL blocklist", to: "/url-bans", icon: LinkOffIcon, hint: "Manage blocked URLs" },
			{ label: "URL domain blocklist", to: "/url-domain-bans", icon: Globe02Icon, hint: "Manage blocked domains" },
			{ label: "File SHA blocklist", to: "/file-sha-bans", icon: FingerPrintIcon, hint: "Manage blocked file hashes" },
			{ label: "Avatar hash blocklist", to: "/avatar-hash-bans", icon: Image01Icon, hint: "Manage blocked avatar hashes" },
			{ label: "Profile substring blocklist", to: "/profile-substring-bans", icon: UserSearch01Icon, hint: "Manage scoped profile text blocks" },
		],
	},
	{
		label: "Content tools",
		items: [
			{
				label: "Messages",
				to: "/messages",
				icon: MessageSquareTextIcon,
				hint: "Look up, browse and moderate messages",
			},
			{
				label: "System DMs",
				to: "/system-dms",
				icon: BotIcon,
				hint: "Message users from the system account",
			},
			{
				label: "Archives",
				to: "/archives",
				icon: Archive01Icon,
				hint: "Create and download user or guild archives",
			},
		],
	},
	{
		label: "Observability",
		items: [
			{
				label: "Gateway",
				to: "/gateway",
				icon: RouterIcon,
				hint: "Gateway cluster status and operations",
			},
			{ label: "Jobs", to: "/jobs", icon: Task01Icon, hint: "Background queues and workers" },
			{ label: "Audit log", to: "/audit", icon: ScrollTextIcon, hint: "Every admin action" },
		],
	},
	{
		label: "Platform",
		items: [
			{ label: "Discovery", to: "/discovery", icon: Compass01Icon, hint: "Featured guild submissions" },
			{
				label: "Search index",
				to: "/search-index",
				icon: Database01Icon,
				hint: "Rebuild and inspect global search indexes",
			},
			{ label: "Applications", to: "/applications", icon: Grid2x2Icon, hint: "OAuth apps and scopes" },
			{ label: "Gift codes", to: "/codes", icon: Ticket01Icon, hint: "Redemption batches" },
			{ label: "Voice", to: "/voice", icon: AudioWaveformIcon, hint: "Regions, nodes and load" },
			{ label: "API keys", to: "/api-keys", icon: Key01Icon, hint: "Machine credentials" },
		],
	},
	{
		label: "Cosmetics",
		items: [
      { label: "Badges", to: "/badges", icon: Award01Icon, hint: "Manage user and guild badge definitions" },
      { label: "Avatar frames", to: "/avatar-frames", icon: SparklesIcon, hint: "Manage static and animated profile frames" },
      { label: "Profile effects", to: "/profile-effects", icon: MagicWand01Icon, hint: "Manage profile effect catalog and assets" },
		],
	},
	{
		label: "System",
		items: [
			{ label: "Instance config", to: "/settings", icon: Settings01Icon, hint: "Instance configuration" },
			{ label: "Limit config", to: "/limit-config", icon: SlidersHorizontalIcon, hint: "Capacity and rate limits" },
		],
	},
];

const requiredAclsByPath: Partial<Record<NavPath, string[]>> = {
	"/users": ["user:lookup"],
	"/guilds": ["guild:lookup"],
	"/reports": ["report:view"],
	"/decisions": ["enforcement:view"],
	"/pending-registrations": ["registration:review"],
	"/moderation/bans": ["enforcement:view"],
	"/bulk-actions": ["bulk:update:user_flags", "bulk:update:guild_features", "bulk:add:guild_members", "bulk:delete:users", "bulk:delete:user_messages"],
	"/ip-bans": ["ban:ip:check", "ban:ip:add", "ban:ip:remove"],
	"/email-bans": ["ban:email:check", "ban:email:add", "ban:email:remove"],
	"/phrase-bans": ["ban:phrase:check", "ban:phrase:add", "ban:phrase:remove"],
	"/url-bans": ["ban:url:check", "ban:url:add", "ban:url:remove"],
	"/url-domain-bans": ["ban:url_domain:check", "ban:url_domain:add", "ban:url_domain:remove"],
	"/file-sha-bans": ["ban:file_sha:check", "ban:file_sha:add", "ban:file_sha:remove"],
	"/avatar-hash-bans": ["ban:avatar_hash:check", "ban:avatar_hash:add", "ban:avatar_hash:remove"],
	"/profile-substring-bans": ["ban:profile_substring:check", "ban:profile_substring:add", "ban:profile_substring:remove"],
	"/messages": ["message:lookup", "message:delete", "message:shred", "message:delete_all"],
	"/system-dms": ["system_dm:send"],
	"/archives": ["archive:view_all", "archive:trigger:user", "archive:trigger:guild"],
	"/gateway": ["gateway:memory_stats", "gateway:reload_all"],
	"/jobs": ["jobs:view"],
	"/audit": ["audit_log:view"],
	"/discovery": ["discovery:review"],
	"/search-index": ["guild:lookup"],
	"/applications": ["application:lookup", "application:list:by_owner"],
	"/codes": ["gift_codes:generate"],
	"/voice": ["voice:region:list", "voice:server:list"],
	"/badges": ["cosmetic_catalog:view", "cosmetic_catalog:manage"],
	"/avatar-frames": ["cosmetic_catalog:view", "cosmetic_catalog:manage"],
	"/profile-effects": ["cosmetic_catalog:view", "cosmetic_catalog:manage"],
	"/api-keys": ["admin_api_key:manage"],
	"/settings": ["instance:config:view", "instance:config:update"],
	"/limit-config": ["instance:limit_config:view", "instance:limit_config:update"],
};

export function canAccessNavPath(path: NavPath) {
	const required = requiredAclsByPath[path];
	if (!required?.length) return true;
	return required.some(hasAvailableAcl);
}

export function hasAvailableAcl(permission: string) {
	const normalized = permission.toUpperCase();
	const alias = normalized.replaceAll(":", "_");
	const granted = runtimeConfig.availableAcls.map((acl) => acl.toUpperCase());
	return (
		granted.includes("*") ||
		granted.includes("WILDCARD") ||
		granted.includes(normalized) ||
		granted.includes(alias)
	);
}

export const visibleNavGroups = navGroups
	.map((group) => ({ ...group, items: group.items.filter((item) => canAccessNavPath(item.to)) }))
	.filter((group) => group.items.length > 0);

export const flatNav = visibleNavGroups.flatMap((group) =>
	group.items.map((item) => ({ ...item, group: group.label })),
);

export function findNav(pathname: string) {
	const clean = pathname.replace(/\/+$/, "") || "/";
	const sorted = [...flatNav].sort((a, b) => b.to.length - a.to.length);
	return sorted.find((item) => (item.to === "/" ? clean === "/" : clean.startsWith(item.to)));
}

export const quickActions = [
	{ label: "Review the reports queue", to: "/reports" as NavPath },
	{ label: "Send a system DM", to: "/system-dms" as NavPath },
	{ label: "Review enforcement decisions", to: "/decisions" as NavPath },
	{ label: "Look up a user", to: "/users" as NavPath },
	{ label: "Inspect a guild", to: "/guilds" as NavPath },
	{ label: "Check background jobs", to: "/jobs" as NavPath },
	{ label: "Open audit log", to: "/audit" as NavPath },
	{ label: "Issue a gift code batch", to: "/codes" as NavPath },
].filter((action) => canAccessNavPath(action.to));
