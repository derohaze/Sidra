#!/usr/bin/env node

import {createHash} from 'node:crypto';
import {copyFile, mkdir, readFile, readdir, rename, stat, writeFile} from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import {pathToFileURL} from 'node:url';

const usage = `Usage:
  node tools/branding/migrate-identifiers.mjs --root <directory> --mapping <json> [--apply] [--backup-root <directory>] [--report <json>]
  node tools/branding/migrate-identifiers.mjs --rollback-manifest <json>

Dry-run is the default. --apply writes backups and a manifest before changing files.`;

function parseArgs(argv) {
	const result = {apply: false};
	for (let index = 0; index < argv.length; index += 1) {
		const value = argv[index];
		if (value === '--apply') result.apply = true;
		else if (value === '--root' || value === '--mapping' || value === '--backup-root' || value === '--rollback-manifest' || value === '--report') {
			const next = argv[index + 1];
			if (!next) throw new Error(`Missing value for ${value}`);
			result[value.slice(2).replace(/-([a-z])/gu, (_, letter) => letter.toUpperCase())] = next;
			index += 1;
		} else if (value === '--help' || value === '-h') result.help = true;
		else throw new Error(`Unknown argument: ${value}`);
	}
	return result;
}

function validateMapping(mapping) {
	if (mapping?.formatVersion !== 1) throw new Error('Mapping formatVersion must be 1');
	for (const key of ['contentReplacements', 'pathReplacements']) {
		if (!Array.isArray(mapping[key])) throw new Error(`Mapping ${key} must be an array`);
		for (const rule of mapping[key]) {
			if (typeof rule?.from !== 'string' || rule.from.length === 0 || typeof rule?.to !== 'string') {
				throw new Error(`Invalid replacement rule in ${key}`);
			}
		}
	}
	for (const key of ['ignoreDirectories', 'ignoreFiles']) {
		if (mapping[key] !== undefined && (!Array.isArray(mapping[key]) || mapping[key].some((item) => typeof item !== 'string'))) {
			throw new Error(`Mapping ${key} must be an array of strings`);
		}
	}
	if (mapping.rootMoves !== undefined) {
		if (!Array.isArray(mapping.rootMoves)) throw new Error('Mapping rootMoves must be an array');
		for (const move of mapping.rootMoves) {
			if (typeof move?.from !== 'string' || !move.from || typeof move?.to !== 'string' || !move.to) {
				throw new Error('Invalid root move');
			}
			for (const value of [move.from, move.to]) {
				if (path.isAbsolute(value) || value.split(/[\\/]/u).includes('..')) throw new Error(`Root move paths must stay inside the project: ${value}`);
			}
		}
	}
}

function applyRules(value, rules) {
	let result = value;
	for (const {from, to, wholeToken = false} of [...rules].sort((left, right) => right.from.length - left.from.length)) {
		if (!wholeToken) {
			result = result.split(from).join(to);
			continue;
		}
		let offset = 0;
		let next = '';
		while (offset < result.length) {
			const found = result.indexOf(from, offset);
			if (found < 0) {
				next += result.slice(offset);
				break;
			}
			const before = result[found - 1] ?? '';
			const after = result[found + from.length] ?? '';
			const first = from[0] ?? '';
			const last = from.at(-1) ?? '';
			const isAlphanumeric = (character) => /[A-Za-z0-9]/u.test(character);
			const startsToken = !isAlphanumeric(before) || (/[a-z]/u.test(before) && /[A-Z]/u.test(first));
			const endsToken = !isAlphanumeric(after) || (/[A-Z]/u.test(after) && /[a-z]/u.test(last));
			next += result.slice(offset, found);
			if (startsToken && endsToken) {
				next += to;
				offset = found + from.length;
			} else {
				next += from;
				offset = found + from.length;
			}
		}
		result = next;
	}
	return result;
}

function applyTextRules(text, mapping) {
	const protectedLines = mapping.preserveLinesContaining ?? [];
	return text.split(/(?<=\n)/u).map((line) =>
		protectedLines.some((term) => line.toLocaleLowerCase('en-US').includes(term.toLocaleLowerCase('en-US')))
			? line
			: applyRules(line, mapping.contentReplacements),
	).join('');
}

function isIgnored(relativePath, mapping) {
	const normalized = relativePath.split(path.sep).join('/');
	const components = normalized.split('/');
	return (mapping.ignoreDirectories ?? []).some((item) => components.includes(item)) ||
		(mapping.ignoreFiles ?? []).some((item) => normalized === item || normalized.startsWith(`${item}/`)) ||
		(mapping.ignoreFilePrefixes ?? []).some((prefix) => path.basename(normalized).toLocaleLowerCase('en-US').startsWith(prefix.toLocaleLowerCase('en-US')));
}

async function walk(root, mapping, relativePath = '') {
	const result = [];
	const entries = await readdir(path.join(root, relativePath), {withFileTypes: true});
	for (const entry of entries) {
		const childRelative = relativePath ? path.join(relativePath, entry.name) : entry.name;
		if (isIgnored(childRelative, mapping)) continue;
		const fullPath = path.join(root, childRelative);
		if (entry.isSymbolicLink()) continue;
		if (entry.isDirectory()) {
			result.push({relativePath: childRelative, kind: 'directory'});
			result.push(...(await walk(root, mapping, childRelative)));
		} else if (entry.isFile()) {
			result.push({relativePath: childRelative, kind: 'file'});
		}
	}
	return result;
}

function transformedRelative(relativePath, rules) {
	return relativePath.split(path.sep).map((part) => applyRules(part, rules)).join(path.sep);
}

function normalizedCollisionKey(value) {
	return path.resolve(value).toLocaleLowerCase('en-US');
}

async function readUtf8File(filePath) {
	const bytes = await readFile(filePath);
	if (bytes.includes(0)) return null;
	const text = bytes.toString('utf8');
	if (!Buffer.from(text, 'utf8').equals(bytes)) return null;
	return {bytes, text};
}

export async function createPlan(rootInput, mapping) {
	validateMapping(mapping);
	const root = path.resolve(rootInput);
	const nodes = await walk(root, mapping);
	const moved = nodes.map((node) => ({
		...node,
		targetRelativePath: transformedRelative(node.relativePath, mapping.pathReplacements),
	})).filter((node) => node.targetRelativePath !== node.relativePath);
	const rootMoves = [];
	for (const move of mapping.rootMoves ?? []) {
		const source = path.resolve(root, move.from);
		const destination = path.resolve(root, move.to);
		if (!source.startsWith(`${root}${path.sep}`) || !destination.startsWith(`${root}${path.sep}`)) {
			throw new Error(`Root move paths must stay inside the project: ${move.from} -> ${move.to}`);
		}
		try {
			const sourceInfo = await stat(source);
			try {
				await stat(destination);
				throw new Error(`Path already exists: ${move.to}`);
			} catch (error) {
				if (error.code !== 'ENOENT') throw error;
			}
			rootMoves.push({relativePath: move.from, targetRelativePath: move.to, kind: sourceInfo.isDirectory() ? 'directory' : 'file', rootMove: true});
		} catch (error) {
			if (error.code !== 'ENOENT') throw error;
		}
	}
	moved.push(...rootMoves);

	const targetOwners = new Map();
	for (const node of nodes) {
		const target = transformedRelative(node.relativePath, mapping.pathReplacements);
		const key = normalizedCollisionKey(path.join(root, target));
		const previous = targetOwners.get(key);
		if (previous && previous !== node.relativePath) throw new Error(`Path collision: ${previous} and ${node.relativePath} both map to ${target}`);
		targetOwners.set(key, node.relativePath);
	}
	const movingSources = new Set(moved.map((node) => normalizedCollisionKey(path.join(root, node.relativePath))));
	for (const node of moved) {
		const destination = path.join(root, node.targetRelativePath);
		try {
			await stat(destination);
			if (!movingSources.has(normalizedCollisionKey(destination))) throw new Error(`Path already exists: ${node.targetRelativePath}`);
		} catch (error) {
			if (error.code !== 'ENOENT') throw error;
		}
	}

	const changedFiles = [];
	for (const node of nodes.filter((item) => item.kind === 'file')) {
		const current = await readUtf8File(path.join(root, node.relativePath));
		if (!current) continue;
		const next = applyTextRules(current.text, mapping);
		if (next !== current.text) changedFiles.push({relativePath: node.relativePath, originalSha256: createHash('sha256').update(current.bytes).digest('hex')});
	}
	return {root, mapping, changedFiles, moved};
}

async function ensureDirectory(directory) {
	await mkdir(directory, {recursive: true});
}

async function applyDirectoryMoves(root, mapping, relativeParent = '', moves = [], onMove = async () => {}) {
	const currentParent = path.join(root, relativeParent);
	const entries = await readdir(currentParent, {withFileTypes: true});
	const renames = entries
		.filter((entry) => (entry.isDirectory() || entry.isFile()) && !entry.isSymbolicLink())
		.filter((entry) => !isIgnored(relativeParent ? path.join(relativeParent, entry.name) : entry.name, mapping))
		.map((entry) => ({entry, targetName: applyRules(entry.name, mapping.pathReplacements)}))
		.filter((item) => item.targetName !== item.entry.name);

	// Move changed siblings through unique temporary names so swaps and case-only renames work on Windows too.
	const staged = [];
	for (const [index, item] of renames.entries()) {
		const temporaryName = `.sidra-migration-${process.pid}-${index}-${Date.now()}`;
		const oldPath = path.join(relativeParent, item.entry.name);
		const temporaryPath = path.join(relativeParent, temporaryName);
		await rename(path.join(root, oldPath), path.join(root, temporaryPath));
		moves.push({from: oldPath.split(path.sep).join('/'), to: temporaryPath.split(path.sep).join('/'), kind: item.entry.isDirectory() ? 'directory' : 'file'});
		await onMove(moves);
		staged.push({...item, temporaryName, oldPath});
	}
	for (const item of staged) {
		const targetPath = path.join(relativeParent, item.targetName);
		await rename(path.join(root, relativeParent, item.temporaryName), path.join(root, targetPath));
		moves.push({from: path.join(relativeParent, item.temporaryName).split(path.sep).join('/'), to: targetPath.split(path.sep).join('/'), kind: item.entry.isDirectory() ? 'directory' : 'file'});
		await onMove(moves);
	}

	const remainingDirectories = await readdir(currentParent, {withFileTypes: true});
	for (const entry of remainingDirectories.filter((item) =>
		item.isDirectory() && !item.isSymbolicLink() &&
		!isIgnored(relativeParent ? path.join(relativeParent, item.name) : item.name, mapping),
	)) {
		await applyDirectoryMoves(root, mapping, path.join(relativeParent, entry.name), moves, onMove);
	}
	return moves;
}

async function applyRootMoves(root, rootMoves, moves, onMove) {
	for (const move of rootMoves) {
		const source = path.join(root, move.relativePath);
		const destination = path.join(root, move.targetRelativePath);
		await ensureDirectory(path.dirname(destination));
		await rename(source, destination);
		moves.push({from: move.relativePath.split(path.sep).join('/'), to: move.targetRelativePath.split(path.sep).join('/'), kind: move.kind});
		await onMove(moves);
	}
	return moves;
}

export async function applyPlan(plan, backupRootInput) {
	const backupRoot = path.resolve(backupRootInput);
	if (backupRoot === plan.root || backupRoot.startsWith(`${plan.root}${path.sep}`)) throw new Error('Backup root must be outside the project root');
	await ensureDirectory(backupRoot);
	const manifest = {
		formatVersion: 1,
		root: plan.root,
		backupRoot,
		createdAt: new Date().toISOString(),
		files: [],
		moves: [],
	};

	for (const file of plan.changedFiles) {
		const sourcePath = path.join(plan.root, file.relativePath);
		const backupPath = path.join(backupRoot, 'files', file.relativePath);
		await ensureDirectory(path.dirname(backupPath));
		await copyFile(sourcePath, backupPath);
		manifest.files.push({relativePath: file.relativePath, backupPath, originalSha256: file.originalSha256});
	}
	const manifestPath = path.join(backupRoot, 'migration-manifest.json');
	await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

	for (const file of plan.changedFiles) {
		const targetPath = path.join(plan.root, file.relativePath);
		const current = await readUtf8File(targetPath);
		if (!current) throw new Error(`File became unreadable before applying: ${file.relativePath}`);
		const next = applyTextRules(current.text, plan.mapping);
		if (next !== current.text) await writeFile(targetPath, next, 'utf8');
	}
	manifest.moves = await applyDirectoryMoves(plan.root, plan.mapping, '', [], async (moves) => {
		manifest.moves = [...moves];
		await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
	});
	const rootMoves = plan.moved.filter((item) => item.rootMove);
	manifest.moves = await applyRootMoves(plan.root, rootMoves, manifest.moves, async (moves) => {
		manifest.moves = [...moves];
		await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
	});
	await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
	return {manifestPath, fileCount: manifest.files.length, moveCount: manifest.moves.length};
}

export async function rollbackManifest(manifestPathInput) {
	const manifestPath = path.resolve(manifestPathInput);
	const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
	if (manifest.formatVersion !== 1 || !Array.isArray(manifest.files) || !Array.isArray(manifest.moves)) throw new Error('Invalid rollback manifest');
	for (const move of [...manifest.moves].reverse()) {
		const from = path.join(manifest.root, move.to);
		const to = path.join(manifest.root, move.from);
		await ensureDirectory(path.dirname(to));
		await rename(from, to);
	}
	for (const file of manifest.files) {
		const destination = path.join(manifest.root, file.relativePath);
		await ensureDirectory(path.dirname(destination));
		await copyFile(file.backupPath, destination);
	}
	return {restoredFiles: manifest.files.length, reversedMoves: manifest.moves.length};
}

async function main() {
	const args = parseArgs(process.argv.slice(2));
	if (args.help) {
		process.stdout.write(`${usage}\n`);
		return;
	}
	if (args.rollbackManifest) {
		const result = await rollbackManifest(args.rollbackManifest);
		process.stdout.write(`Rollback complete: ${result.restoredFiles} files and ${result.reversedMoves} path moves restored.\n`);
		return;
	}
	if (!args.root || !args.mapping) throw new Error(usage);
	const mapping = JSON.parse(await readFile(path.resolve(args.mapping), 'utf8'));
	const plan = await createPlan(args.root, mapping);
	if (args.report) {
		const reportPath = path.resolve(args.report);
		await ensureDirectory(path.dirname(reportPath));
		await writeFile(reportPath, `${JSON.stringify({
			root: plan.root,
			textChanges: plan.changedFiles.map((item) => item.relativePath),
			pathMoves: plan.moved.map((item) => ({from: item.relativePath, to: item.targetRelativePath, kind: item.kind})),
		}, null, 2)}\n`, 'utf8');
		process.stdout.write(`Plan report: ${reportPath}\n`);
	}
	process.stdout.write(`Project: ${plan.root}\nText files: ${plan.changedFiles.length}\nPath moves: ${plan.moved.length}\nMode: ${args.apply ? 'apply' : 'dry-run'}\n`);
	for (const item of plan.changedFiles.slice(0, 100)) process.stdout.write(`  text ${item.relativePath}\n`);
	for (const item of plan.moved.slice(0, 100)) process.stdout.write(`  path ${item.relativePath} -> ${item.targetRelativePath}\n`);
	if (plan.changedFiles.length + plan.moved.length > 200) process.stdout.write('  ... report truncated; counts above are complete\n');
	if (args.apply) {
		const backupRoot = args.backupRoot ?? path.join(path.dirname(plan.root), 'sidra-migration-backups', new Date().toISOString().replaceAll(':', '-'));
		const result = await applyPlan(plan, backupRoot);
		process.stdout.write(`Applied. Backup and rollback manifest: ${result.manifestPath}\n`);
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
	main().catch((error) => {
		process.stderr.write(`${error.stack ?? error}\n`);
		process.exitCode = 1;
	});
}
