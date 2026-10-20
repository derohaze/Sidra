#!/usr/bin/env node
/**
 * Read-only workspace link audit.
 *
 * Reports, for every workspace package's `node_modules`:
 *   - symbolic links / junctions whose target does not exist (broken resolution)
 *   - links whose target still lives in a legacy pre-restructure root
 *
 * Usage: node tools/dev/audit-workspace-links.mjs
 * Exit code 1 when any broken link is found, so it can gate cleanup.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const LEGACY_ROOTS = [
	'sidra_admin',
	'sidra_api',
	'sidra_app',
	'sidra_desktop',
	'sidra_docs',
	'sidra_gateway',
	'sidra_static',
];

const isLegacyTarget = (target) => {
	const segments = target.split(/[\\/]+/);
	return LEGACY_ROOTS.some((root) => segments.includes(root));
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
			if (dir === ROOT && LEGACY_ROOTS.includes(entry.name)) continue;
			walk(path.join(dir, entry.name), depth + 1);
		}
	};
	walk(ROOT, 0);
	return roots;
};

const inspected = findPackageRoots();
let linkCount = 0;
const broken = [];
const legacy = [];

for (const packageRoot of inspected) {
	const modulesDir = path.join(packageRoot, 'node_modules');
	if (!fs.existsSync(modulesDir)) continue;

	const topLevel = fs.readdirSync(modulesDir, { withFileTypes: true });
	for (const entry of topLevel) {
		const entryPath = path.join(modulesDir, entry.name);
		const candidates =
			entry.name.startsWith('@') && entry.isDirectory() && !entry.isSymbolicLink()
				? fs
						.readdirSync(entryPath, { withFileTypes: true })
						.map((child) => path.join(entryPath, child.name))
				: [entryPath];

		for (const candidate of candidates) {
			let stats;
			try {
				stats = fs.lstatSync(candidate);
			} catch {
				continue;
			}
			if (!stats.isSymbolicLink()) continue;
			linkCount += 1;
			const target = fs.readlinkSync(candidate);
			const relative = path.relative(ROOT, candidate);
			if (!fs.existsSync(path.resolve(path.dirname(candidate), target))) broken.push(`${relative}  ->  ${target}`);
			if (isLegacyTarget(target)) legacy.push(`${relative}  ->  ${target}`);
		}
	}
}

console.log(`workspace packages inspected: ${inspected.length}`);
console.log(`dependency links inspected: ${linkCount}`);
console.log(`broken links: ${broken.length}`);
for (const line of broken) console.log(`  BROKEN ${line}`);
console.log(`links targeting legacy roots: ${legacy.length}`);
for (const line of legacy) console.log(`  LEGACY ${line}`);

process.exitCode = broken.length > 0 ? 1 : 0;
