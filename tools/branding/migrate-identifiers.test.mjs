import assert from 'node:assert/strict';
import {mkdtemp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {applyPlan, createPlan, rollbackManifest} from './migrate-identifiers.mjs';

const mapping = {
	formatVersion: 1,
	contentReplacements: [
		{from: 'Willow', to: 'Cedar'},
		{from: 'willow', to: 'cedar'},
	],
	pathReplacements: [
		{from: 'Willow', to: 'Cedar'},
		{from: 'willow', to: 'cedar'},
	],
	ignoreDirectories: ['vendor-cache'],
};

async function withWorkspace(callback) {
	const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'identifier-migration-'));
	const projectRoot = path.join(temporaryRoot, 'project');
	const backupRoot = path.join(temporaryRoot, 'backup');
	await mkdir(projectRoot, {recursive: true});
	try {
		await callback({temporaryRoot, projectRoot, backupRoot});
	} finally {
		await rm(temporaryRoot, {recursive: true, force: true});
	}
}

test('dry-run builds a plan without changing file contents or names', async () => {
	await withWorkspace(async ({projectRoot}) => {
		await mkdir(path.join(projectRoot, 'WillowDocs'), {recursive: true});
		await writeFile(path.join(projectRoot, 'WillowDocs', 'readme.txt'), 'Willow and willow\n');
		const plan = await createPlan(projectRoot, mapping);
		assert.equal(plan.changedFiles.length, 1);
		assert.equal(plan.moved.length, 2);
		assert.equal(await readFile(path.join(projectRoot, 'WillowDocs', 'readme.txt'), 'utf8'), 'Willow and willow\n');
	});
});

test('apply backs up edits and path moves, and rollback restores the original tree', async () => {
	await withWorkspace(async ({projectRoot, backupRoot}) => {
		await mkdir(path.join(projectRoot, 'WillowDocs'), {recursive: true});
		await writeFile(path.join(projectRoot, 'WillowDocs', 'WillowGuide.md'), '# Willow\n');
		const plan = await createPlan(projectRoot, mapping);
		const applied = await applyPlan(plan, backupRoot);
		assert.equal(await readFile(path.join(projectRoot, 'CedarDocs', 'CedarGuide.md'), 'utf8'), '# Cedar\n');
		const result = await rollbackManifest(applied.manifestPath);
		assert.equal(result.restoredFiles, 1);
		assert.equal(await readFile(path.join(projectRoot, 'WillowDocs', 'WillowGuide.md'), 'utf8'), '# Willow\n');
	});
});

test('preflight rejects two paths that resolve to the same destination', async () => {
	await withWorkspace(async ({projectRoot}) => {
		await writeFile(path.join(projectRoot, 'Willow.txt'), 'one');
		await writeFile(path.join(projectRoot, 'Cedar.txt'), 'two');
		await assert.rejects(createPlan(projectRoot, mapping), /Path collision|Path already exists/u);
	});
});

test('ignored cache directories are not visited or changed', async () => {
	await withWorkspace(async ({projectRoot}) => {
		await mkdir(path.join(projectRoot, 'vendor-cache'), {recursive: true});
		await writeFile(path.join(projectRoot, 'vendor-cache', 'Willow.bin'), 'Willow');
		const plan = await createPlan(projectRoot, mapping);
		assert.equal(plan.changedFiles.length, 0);
		assert.equal(plan.moved.length, 0);
	});
});

test('declared root moves preserve ignored runtime data and roll back cleanly', async () => {
	await withWorkspace(async ({projectRoot, backupRoot}) => {
		await mkdir(path.join(projectRoot, 'vendor-cache'), {recursive: true});
		await writeFile(path.join(projectRoot, 'vendor-cache', 'Willow.bin'), 'Willow cache bytes');
		const rootMoveMapping = {
			...mapping,
			rootMoves: [{from: 'vendor-cache', to: '.cedar/cache'}],
			ignoreDirectories: [...mapping.ignoreDirectories, '.cedar'],
		};
		const plan = await createPlan(projectRoot, rootMoveMapping);
		assert.deepEqual(plan.moved.map(({relativePath, targetRelativePath}) => [relativePath, targetRelativePath]), [
			['vendor-cache', '.cedar/cache'],
		]);
		const applied = await applyPlan(plan, backupRoot);
		assert.equal(await readFile(path.join(projectRoot, '.cedar', 'cache', 'Willow.bin'), 'utf8'), 'Willow cache bytes');
		await rollbackManifest(applied.manifestPath);
		assert.equal(await readFile(path.join(projectRoot, 'vendor-cache', 'Willow.bin'), 'utf8'), 'Willow cache bytes');
	});
});

test('token replacements keep ordinary word suffixes and preserve legal notice lines', async () => {
	await withWorkspace(async ({projectRoot}) => {
		const tokenMapping = {
			formatVersion: 1,
			contentReplacements: [{from: 'Legacy', to: 'Cedar', wholeToken: true}],
			pathReplacements: [],
			preserveLinesContaining: ['Copyright'],
		};
		await writeFile(path.join(projectRoot, 'notes.md'), 'Legacyful details\nLegacy system\nCopyright (c) Legacy Authors\n');
		const plan = await createPlan(projectRoot, tokenMapping);
		await applyPlan(plan, path.join(path.dirname(projectRoot), 'backup'));
		assert.equal(
			await readFile(path.join(projectRoot, 'notes.md'), 'utf8'),
			'Legacyful details\nCedar system\nCopyright (c) Legacy Authors\n',
		);
	});
});
