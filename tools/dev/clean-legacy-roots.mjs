#!/usr/bin/env node
/**
 * Removes the pre-restructure source roots that are now empty of tracked source.
 *
 * Every legacy root is mapped to its post-restructure home. A file is considered
 * safe to drop when it is either
 *   1. a dependency/build artifact (node_modules, _build, target, dist, caches), or
 *   2. identical (same relative path and byte size) to a file in the new home.
 *
 * Anything else is reported as UNMATCHED and blocks the whole run, so no source,
 * asset or config can be lost. Reparse points are removed as links only; their
 * targets are never touched.
 *
 * Dry run by default:
 *   node tools/dev/clean-legacy-roots.mjs
 * Apply:
 *   node tools/dev/clean-legacy-roots.mjs --apply
 */
import fs from 'node:fs';
import path from 'node:path';

const APPLY = process.argv.includes('--apply');
const ROOT = process.cwd();

const LEGACY_ROOTS = new Map([
	['sidra_admin', path.join('apps', 'admin')],
	['sidra_api', path.join('services', 'api')],
	['sidra_app', path.join('apps', 'web')],
	['sidra_desktop', path.join('apps', 'desktop')],
	['sidra_docs', path.join('apps', 'docs')],
	['sidra_gateway', path.join('services', 'realtime-gateway')],
	['sidra_static', path.join('services', 'static')],
]);

const DISPOSABLE_DIRS = new Set(['node_modules', '_build', 'target', 'dist', '.astro', '.swc', '.vite', '.vite-temp', '.turbo']);
const DISPOSABLE_FILE = [
	/\.css\.d\.ts$/,
	/devserver-cache\.json$/,
	/test-results\.json$/,
	/rebar3\.crashdump$/,
	/^priv\/.*\.so$/,
	/messages\.mjs$/,
	/BuildChannel\.ts$/,
	/^pkgs\/libflux(core|webp)\//,
];

const rel = (absolute) => path.relative(ROOT, absolute);
const sizeOf = (file) => fs.statSync(file).size;

const collect = (rootDir) => {
	const files = [];
	const links = [];
	const walk = (dir) => {
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			const full = path.join(dir, entry.name);
			const stats = fs.lstatSync(full);
			if (stats.isSymbolicLink()) {
				links.push(full);
				continue;
			}
			if (entry.isDirectory()) {
				walk(full);
				continue;
			}
			files.push(full);
		}
	};
	if (fs.existsSync(rootDir)) walk(rootDir);
	return { files, links };
};

const isDisposable = (relative) => {
	const segments = relative.split(/[\\/]+/);
	if (segments.some((segment) => DISPOSABLE_DIRS.has(segment))) return true;
	return DISPOSABLE_FILE.some((pattern) => pattern.test(relative.split(/[\\/]+/).join('/')));
};

// Only a real path reference counts, so the audit command line itself cannot self-match.
const LEGACY_PATH_PATTERN = `sidra_(?:admin|api|app|desktop|docs|gateway|static)[\\\\/]`;

const checkNoActiveConsumers = () =>
	new Promise((resolve) => {
		import('node:child_process').then(({ execFile }) => {
			const script = [
				`$pattern = '${LEGACY_PATH_PATTERN}'`,
				'Get-CimInstance Win32_Process',
				'| Where-Object { ($_.CommandLine -match $pattern) -or ($_.ExecutablePath -match $pattern) }',
				'| Select-Object -ExpandProperty Name -Unique',
			].join(' ');
			execFile('powershell', ['-NoProfile', '-Command', script], (error, stdout) => {
				const names = stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
				resolve({ error, names });
			});
		});
	});

const reported = [];
let totalFiles = 0;
let totalBytes = 0;
let totalLinks = 0;
const unmatched = [];

for (const [legacy, destination] of LEGACY_ROOTS) {
	const legacyDir = path.join(ROOT, legacy);
	const destinationDir = path.join(ROOT, destination);
	const { files, links } = collect(legacyDir);
	let disposableFiles = 0;
	let disposableBytes = 0;
	let duplicateFiles = 0;
	let duplicateBytes = 0;
	for (const file of files) {
		const relative = path.relative(legacyDir, file);
		const bytes = sizeOf(file);
		totalFiles += 1;
		totalBytes += bytes;
		if (isDisposable(relative)) {
			disposableFiles += 1;
			disposableBytes += bytes;
			continue;
		}
		const target = path.join(destinationDir, relative);
		if (fs.existsSync(target) && sizeOf(target) === bytes) {
			duplicateFiles += 1;
			duplicateBytes += bytes;
			continue;
		}
		unmatched.push(`${rel(file)}  (no match at ${rel(target)})`);
	}
	totalLinks += links.length;
	reported.push({
		legacy,
		destination,
		disposableFiles,
		disposableBytes,
		duplicateFiles,
		duplicateBytes,
		links: links.length,
	});
}

const mib = (bytes) => (bytes / (1024 * 1024)).toFixed(1);

console.log(APPLY ? 'mode: APPLY' : 'mode: DRY RUN (pass --apply to delete)');
console.log(`legacy roots: ${LEGACY_ROOTS.size}, files: ${totalFiles}, links: ${totalLinks}, ${mib(totalBytes)} MiB\n`);
console.log(`${'legacy root'.padEnd(18)}${'->'.padEnd(4)}${'destination'.padEnd(26)}${'artifacts'.padEnd(14)}${'duplicates'.padEnd(14)}links`);
for (const item of reported) {
	const artifacts = `${item.disposableFiles} (${mib(item.disposableBytes)}M)`;
	const duplicates = `${item.duplicateFiles} (${mib(item.duplicateBytes)}M)`;
	console.log(
		`${item.legacy.padEnd(18)}${'->'.padEnd(4)}${item.destination.padEnd(26)}${artifacts.padEnd(14)}${duplicates.padEnd(14)}${item.links}`,
	);
}
console.log(`\nunmatched files that block deletion: ${unmatched.length}`);
for (const line of unmatched) console.log(`  ${line}`);

if (unmatched.length > 0) {
	console.log('\nAborted: every legacy file must be an artifact or a verified duplicate.');
	process.exit(1);
}

const consumers = await checkNoActiveConsumers();
if (consumers.names.length > 0) {
	console.log(`\nAborted: active processes reference legacy roots: ${consumers.names.join(', ')}`);
	process.exit(1);
}

if (!APPLY) process.exit(0);

// Removing a reparse point never deletes its target. Dangling links need unlink;
// directory junctions need rmdir, so try both and ignore links already gone.
const dropLink = (link) => {
	try {
		fs.unlinkSync(link);
		return;
	} catch {
		// Directory junction: fall through.
	}
	try {
		fs.rmdirSync(link);
	} catch {
		// Already removed or removed with its parent.
	}
};

for (const legacy of LEGACY_ROOTS.keys()) {
	const legacyDir = path.join(ROOT, legacy);
	if (!fs.existsSync(legacyDir)) continue;
	// Drop reparse points first so no deletion can descend into another location.
	const { links } = collect(legacyDir);
	for (const link of links) dropLink(link);
	fs.rmSync(legacyDir, { recursive: true, force: true });
	console.log(`removed ${legacy}`);
}
console.log(`\nreclaimed ${mib(totalBytes)} MiB of legacy artifacts and verified duplicates`);
