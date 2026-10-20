#!/usr/bin/env node
/**
 * Repoints workspace dependency links that still target a legacy pre-restructure
 * root onto their post-restructure location.
 *
 * Dry run by default:
 *   node tools/dev/repair-workspace-links.mjs
 * Apply:
 *   node tools/dev/repair-workspace-links.mjs --apply
 *
 * Rules
 *  - A junction/symlink whose target contains a legacy root segment is mapped by
 *    replacing that segment with its new home (sidra_app -> apps/web, ...).
 *  - A link that does not resolve, or resolves outside the repository, but whose
 *    package name matches a workspace package, is recreated against that package
 *    directory. This repairs relative links emitted with the wrong depth.
 *  - Links with no mapped destination are reported and left untouched.
 *  - Leftover migration backup links (".bin-legacy-link", ".bin-old-link") whose
 *    real ".bin" already exists are removed. Removing a junction never deletes
 *    the target directory.
 */
import fs from 'node:fs';
import path from 'node:path';

const APPLY = process.argv.includes('--apply');
const ROOT = process.cwd();

/** Legacy root -> new location, relative to the repository root. */
const ROOT_MAP = new Map([
	['sidra_admin', path.join('apps', 'admin')],
	['sidra_api', path.join('services', 'api')],
	['sidra_app', path.join('apps', 'web')],
	['sidra_desktop', path.join('apps', 'desktop')],
	['sidra_docs', path.join('apps', 'docs')],
	['sidra_gateway', path.join('services', 'realtime-gateway')],
	['sidra_static', path.join('services', 'static')],
]);

const BACKUP_LINK_NAMES = new Set(['.bin-legacy-link', '.bin-old-link']);

/** package name -> package directory, for every workspace package on disk. */
const readWorkspacePackages = () => {
	const byName = new Map();
	const scan = (dir, depth) => {
		if (depth > 4) return;
		let entries;
		try {
			entries = fs.readdirSync(dir, { withFileTypes: true });
		} catch {
			return;
		}
		const manifest = entries.find((entry) => entry.name === 'package.json' && entry.isFile());
		if (manifest) {
			try {
				const { name } = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
				if (name && !byName.has(name)) byName.set(name, dir);
			} catch {
				// Ignore unreadable manifests; they are not workspace packages.
			}
		}
		for (const entry of entries) {
			if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
			if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
			if (dir === ROOT && ROOT_MAP.has(entry.name)) continue;
			scan(path.join(dir, entry.name), depth + 1);
		}
	};
	scan(ROOT, 0);
	return byName;
};

const findPackageRoots = () => {
	const roots = [];
	const walk = (dir, depth) => {
		if (depth > 3) return;
		let entries;
		try {
			entries = fs.readdirSync(dir, { withFileTypes: true });
		} catch {
			return;
		}
		if (entries.some((entry) => entry.name === 'package.json' && entry.isFile())) roots.push(dir);
		for (const entry of entries) {
			if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
			if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
			if (dir === ROOT && ROOT_MAP.has(entry.name)) continue;
			walk(path.join(dir, entry.name), depth + 1);
		}
	};
	walk(ROOT, 0);
	return roots;
};

const mapLegacyTarget = (target) => {
	const segments = target.split(/[\\/]+/);
	const index = segments.findIndex((segment) => ROOT_MAP.has(segment));
	if (index === -1) return null;
	const mapped = [...ROOT_MAP.get(segments[index]).split(/[\\/]+/), ...segments.slice(index + 1)];
	return path.join(ROOT, ...mapped);
};

const listLinks = (packageRoot) => {
	const modulesDir = path.join(packageRoot, 'node_modules');
	if (!fs.existsSync(modulesDir)) return [];
	const links = [];
	for (const entry of fs.readdirSync(modulesDir, { withFileTypes: true })) {
		const entryPath = path.join(modulesDir, entry.name);
		const candidates =
			entry.name.startsWith('@') && entry.isDirectory() && !entry.isSymbolicLink()
				? fs.readdirSync(entryPath, { withFileTypes: true }).map((child) => path.join(entryPath, child.name))
				: [entryPath];
		for (const candidate of candidates) {
			let stats;
			try {
				stats = fs.lstatSync(candidate);
			} catch {
				continue;
			}
			if (!stats.isSymbolicLink()) continue;
			const target = fs.readlinkSync(candidate);
			links.push({ link: candidate, target, backup: BACKUP_LINK_NAMES.has(path.basename(candidate)) });
		}
	}
	return links;
};

const replaceJunction = (link, destination) => {
	// Remove the reparse point itself; `rmdirSync` on a junction never deletes its target.
	fs.rmdirSync(link);
	fs.symlinkSync(destination, link, 'junction');
};

const workspacePackages = readWorkspacePackages();
const planned = [];
const removals = [];
const unresolved = [];

/** "node_modules/@scope/name" or "node_modules/name" -> package name. */
const packageNameFromLink = (link) => {
	const relative = path.relative(ROOT, link).split(path.sep);
	const index = relative.lastIndexOf('node_modules');
	if (index === -1) return null;
	const rest = relative.slice(index + 1);
	if (rest.length === 2 && rest[0].startsWith('@')) return `${rest[0]}/${rest[1]}`;
	if (rest.length === 1) return rest[0];
	return null;
};

for (const packageRoot of findPackageRoots()) {
	for (const { link, target, backup } of listLinks(packageRoot)) {
		const relative = path.relative(ROOT, link);
		if (backup) {
			const realBin = path.join(path.dirname(link), '.bin');
			if (fs.existsSync(realBin)) {
				removals.push({ link, relative, target });
				continue;
			}
		}
		const resolved = path.resolve(path.dirname(link), target);
		const workspaceTarget = workspacePackages.get(packageNameFromLink(link));
		if (!fs.existsSync(resolved) && workspaceTarget) {
			planned.push({ link, relative, target, mapped: workspaceTarget });
			continue;
		}
		const mapped = mapLegacyTarget(target);
		if (!mapped) continue;
		if (!fs.existsSync(mapped)) {
			unresolved.push({ relative, target, mapped });
			continue;
		}
		planned.push({ link, relative, target, mapped });
	}
}

console.log(APPLY ? 'mode: APPLY' : 'mode: DRY RUN (pass --apply to change links)');
console.log(`\nrepoint (${planned.length}):`);
for (const item of planned) console.log(`  ${item.relative}\n    ${item.target}\n -> ${item.mapped}`);
console.log(`\nremove stale backup links (${removals.length}):`);
for (const item of removals) console.log(`  ${item.relative}  ->  ${item.target}`);
console.log(`\nunresolved, left untouched (${unresolved.length}):`);
for (const item of unresolved) console.log(`  ${item.relative}\n    ${item.target}\n    no destination at ${item.mapped}`);

if (!APPLY) process.exit(0);

for (const item of removals) fs.rmdirSync(item.link);
for (const item of planned) replaceJunction(item.link, item.mapped);
console.log(`\napplied: ${planned.length} repointed, ${removals.length} removed`);
process.exitCode = unresolved.length > 0 ? 1 : 0;
