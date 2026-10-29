import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, test} from 'node:test';
import {
	describeDesktopShellArtifacts,
	isDesktopInstallCurrent,
	isExcludedDesktopCopyPath,
	isWindowsDesktopAppCommand,
	rebuildDesktopRenderer,
	windowsDesktopBuildArgs,
} from './run-local-cargo-utils.mjs';

const temporaryDirectories = [];

function temporaryDirectory() {
	const directory = mkdtempSync(join(tmpdir(), 'sidra-launcher-'));
	temporaryDirectories.push(directory);
	return directory;
}

afterEach(() => {
	for (const directory of temporaryDirectories.splice(0)) {
		rmSync(directory, {recursive: true, force: true});
	}
});

test('only the explicit desktop app command opens the Windows shell', () => {
	assert.equal(isWindowsDesktopAppCommand(['run', '-p', 'sidra-dev', '--', 'desktop', 'app']), true);
	assert.equal(isWindowsDesktopAppCommand(['run', '-p', 'sidra-dev', '--', 'dev']), false);
	assert.equal(isWindowsDesktopAppCommand(['run', '-p', 'sidra-dev', '--', 'desktop', 'app', '--no-install']), false);
});

test('installs on a clean checkout and reuses matching Windows Electron dependencies', () => {
	const root = temporaryDirectory();
	const electronPath = join(root, 'apps', 'desktop', 'node_modules', 'electron', 'dist', 'electron.exe');
	const markerPath = join(root, '.sidra', 'desktop-install.json');
	assert.equal(isDesktopInstallCurrent(electronPath, markerPath, 'lock-a'), false);
	mkdirSync(join(root, 'apps', 'desktop', 'node_modules', 'electron', 'dist'), {recursive: true});
	mkdirSync(join(root, '.sidra'), {recursive: true});
	writeFileSync(electronPath, 'electron');
	writeFileSync(markerPath, JSON.stringify({lockHash: 'lock-a'}));
	assert.equal(isDesktopInstallCurrent(electronPath, markerPath, 'lock-a'), true);
	assert.equal(isDesktopInstallCurrent(electronPath, markerPath, 'lock-b'), false);
});

test('detects a missing Electron executable and desktop bundle', () => {
	const root = temporaryDirectory();
	assert.deepEqual(
		describeDesktopShellArtifacts(join(root, 'electron.exe'), join(root, 'main.js')),
		['Electron executable', 'desktop main bundle'],
	);
});

test('rebuilds the renderer every time the desktop launcher requests it', async () => {
	const calls = [];
	const run = async (...args) => {
		calls.push(args);
		return 0;
	};
	const composeArgs = ['compose', '-f', '.devcontainer/docker-compose.yml'];
	assert.equal(await rebuildDesktopRenderer(run, composeArgs, {}), 0);
	assert.equal(await rebuildDesktopRenderer(run, composeArgs, {}), 0);
	assert.equal(calls.length, 2);
	assert.deepEqual(windowsDesktopBuildArgs(), ['--filter', 'sidra_desktop', 'build', '--', '--use-shared-renderer']);
});

test('keeps generated state and installed dependencies out of the source sync', () => {
	assert.equal(isExcludedDesktopCopyPath('.git/config'), true);
	assert.equal(isExcludedDesktopCopyPath('apps/desktop/node_modules/electron/package.json'), true);
	assert.equal(isExcludedDesktopCopyPath('apps/web/dist/index.html'), true);
	assert.equal(isExcludedDesktopCopyPath('apps/desktop/src/main/index.ts'), false);
});
