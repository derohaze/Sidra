#!/usr/bin/env node
/**
 * Repairs package-manager executable shims (`node_modules/.bin/*`) whose relative
 * path to the virtual store has the wrong number of `..` segments.
 *
 * The shims must reach `<repo>/node_modules/.pnpm` from their own `.bin` directory.
 * When the depth is wrong the shim silently targets e.g. `D:\node_modules\.pnpm`
 * and every script fails with MODULE_NOT_FOUND even though the links are intact.
 *
 * Dry run by default:
 *   node tools/dev/repair-bin-shims.mjs
 * Apply:
 *   node tools/dev/repair-bin-shims.mjs --apply
 */
import fs from 'node:fs';
import path from 'node:path';

const APPLY = process.argv.includes('--apply');
const ROOT = process.cwd();
const STORE_REFERENCE = /((?:\.\.[\\/])+)(node_modules[\\/]\.pnpm)/g;

const findBinDirectories = () => {
	const found = [];
	const walk = (dir, depth) => {
		if (depth > 4) return;
		let entries;
		try {
			entries = fs.readdirSync(dir, { withFileTypes: true });
		} catch {
			return;
		}
		for (const entry of entries) {
			if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
			if (entry.name.startsWith('.') && entry.name !== '.bin') continue;
			const full = path.join(dir, entry.name);
			if (entry.name === '.bin') {
				found.push(full);
				continue;
			}
			if (dir === ROOT && entry.name === '.sidra/pnpm-store') continue;
			walk(full, depth + 1);
		}
	};
	walk(ROOT, 0);
	return found;
};

const planned = [];

for (const binDir of findBinDirectories()) {
	const expectedSegments = path.relative(ROOT, binDir).split(path.sep).length;
	for (const name of fs.readdirSync(binDir)) {
		const file = path.join(binDir, name);
		const stats = fs.lstatSync(file);
		if (!stats.isFile()) continue;
		const source = fs.readFileSync(file, 'utf8');
		let changed = false;
		const next = source.replace(STORE_REFERENCE, (match, ups, tail) => {
			const separator = ups.includes('\\') ? '\\' : '/';
			const correct = `${`..${separator}`.repeat(expectedSegments)}${tail}`;
			if (correct === match) return match;
			changed = true;
			return correct;
		});
		if (changed) planned.push({ file, binDir, expectedSegments, next });
	}
}

console.log(APPLY ? 'mode: APPLY' : 'mode: DRY RUN (pass --apply to rewrite shims)');
console.log(`shims needing depth repair: ${planned.length}`);
for (const item of planned.slice(0, 15)) {
	console.log(`  ${path.relative(ROOT, item.file)}  (needs ${item.expectedSegments} levels up)`);
}
if (planned.length > 15) console.log(`  ... and ${planned.length - 15} more`);

if (!APPLY) process.exit(planned.length === 0 ? 0 : 1);

for (const item of planned) fs.writeFileSync(item.file, item.next);
console.log(`rewrote ${planned.length} shims`);
process.exit(0);
