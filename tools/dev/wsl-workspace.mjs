import {spawn, spawnSync} from 'node:child_process';
import {existsSync, statSync, watch} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname, join, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const {shouldQueuePath} = createRequire(import.meta.url)('./wsl-sync.cjs');

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const distro = 'Debian';
const linuxWorkspace = process.env.SIDRA_WSL_WORKSPACE ?? resolveWslWorkspace();
const sourceHeadFile = `${linuxWorkspace}/.sidra/dev/windows-source-head`;
const excludedPathParts = new Set([
	'.git',
	'.sidra',
	'.cache',
	'.next',
	'.astro',
	'.pnpm-store',
	'.parcel-cache',
	'.swc',
	'.turbo',
	'.venv',
	'.vite',
	'coverage',
	'dist',
	'node_modules',
	'target',
	'_build',
]);
const commands = new Set([
	'setup',
	'frontend',
	'admin',
	'backend',
	'full',
	'status',
	'stop',
	'infra-start',
	'infra-status',
	'infra-stop',
	'infra-restart',
]);
const requestedCommand = process.argv[2];

if (!commands.has(requestedCommand)) {
	console.error(`Usage: pnpm dev:${requestedCommand ?? 'setup|frontend|admin|backend|full|status|stop'}`);
	process.exitCode = 2;
} else if (process.platform === 'win32') {
	if (requestedCommand === 'setup') {
		if (wslWorkspaceExists()) {
			if (wslNodeAvailable()) syncWorkspaceChanges();
		} else {
			copyWorkspaceToWsl();
		}
		process.exitCode = runWslSetup();
	} else if (!wslWorkspaceExists()) {
		console.error('The WSL workspace is not set up. Run `pnpm dev:setup` once from the Windows checkout.');
		process.exitCode = 1;
	} else {
		if (['frontend', 'admin', 'backend', 'full'].includes(requestedCommand)) {
			syncWorkspaceChanges();
			runWslCommand(requestedCommand);
		} else {
			process.exitCode = runWslCommand(requestedCommand);
		}
	}
} else {
	if (existsSync('/.dockerenv')) {
		runDevcontainerCommand(requestedCommand);
	} else {
		const nativeScript = join(workspaceRoot, 'tools/dev/native-dev.sh');
		const result = spawnSync('bash', [nativeScript, requestedCommand], {
			cwd: workspaceRoot,
			stdio: 'inherit',
			windowsHide: true,
		});
		process.exitCode = result.status ?? 1;
	}
}

function runDevcontainerCommand(command) {
	const sidraDev = join(workspaceRoot, 'target/debug/sidra-dev');
	const profiles = {
		frontend: ['services', 'sidra-service', 'media', 'push', 'api', 'gateway-single', 'worker', 'proxy', 'app-proxy', 'app'],
		admin: ['services', 'sidra-service', 'media', 'push', 'api', 'gateway-single', 'worker', 'proxy', 'admin', 'admin-ui'],
		backend: ['services', 'sidra-service', 'media', 'push', 'api', 'gateway-single', 'worker', 'proxy'],
		full: ['services', 'sidra-service', 'media', 'push', 'api', 'gateway-single', 'worker', 'proxy', 'app-proxy', 'app', 'admin', 'admin-ui'],
	};
	const args = profiles[command]
		? ['dev', ...profiles[command]]
		: command === 'setup'
			? ['bootstrap', '--skip-install']
			: command.startsWith('infra-')
				? ['infra', command === 'infra-start' ? 'start' : command === 'infra-status' ? 'status' : 'stop']
				: null;
	if (!args) {
		console.error(`pnpm dev:${command} is not supported inside a devcontainer.`);
		process.exitCode = 2;
		return;
	}
	const result = spawnSync(sidraDev, args, {cwd: workspaceRoot, stdio: 'inherit', windowsHide: true});
	process.exitCode = result.status ?? 1;
}

function copyWorkspaceToWsl() {
	if (wslWorkspaceExists()) {
		return;
	}

	const sourceRoot = wslPathForWindowsWorkspace();
	const copyScript = String.raw`
set -euo pipefail
source_root="$1"
target_root="$2"
if [[ -e "$target_root" ]]; then
	printf 'Refusing to overwrite existing WSL path: %s\n' "$target_root" >&2
	exit 1
fi
mkdir -p "$(dirname "$target_root")"
temp_root="$(mktemp -d "$(dirname "$target_root")/.sidra-workspace.XXXXXX")"
tar --exclude=./target --exclude='*/target' --exclude='**/target' \
	--exclude='*/_build' --exclude='**/_build' --exclude='*/dist' --exclude='**/dist' \
	--exclude=./node_modules --exclude='*/node_modules' --exclude='**/node_modules' \
	--exclude='*/.cache' --exclude='**/.cache' --exclude='*/.next' --exclude='**/.next' \
	--exclude='*/.astro' --exclude='**/.astro' --exclude='*/.pnpm-store' --exclude='**/.pnpm-store' \
	--exclude='*/.parcel-cache' --exclude='**/.parcel-cache' --exclude='*/.swc' --exclude='**/.swc' \
	--exclude='*/.turbo' --exclude='**/.turbo' --exclude='*/.venv' --exclude='**/.venv' \
	--exclude='*/.vite' --exclude='**/.vite' --exclude='*/coverage' --exclude='**/coverage' \
	--exclude=./apps/web/dist --exclude=./apps/web/.devserver-cache.json \
	--exclude=./.sidra/windows-desktop-worktree --exclude=./.sidra/dev/cache \
	--exclude=./.sidra/dev/pnpm-virtual-store --exclude=./.sidra/pnpm-store \
	-C "$source_root" -cf - . | tar -C "$temp_root" -xf -
mv "$temp_root" "$target_root"
test -f "$target_root/package.json"
test -f "$target_root/.git/index"
printf 'Created Linux-native SIDRA workspace at %s\n' "$target_root"
`;
	const result = spawnSync(
		'wsl.exe',
		['-d', distro, '--exec', 'bash', '-lc', copyScript, 'sidra-copy', sourceRoot, linuxWorkspace],
		{stdio: 'inherit', windowsHide: true},
	);
	if (result.status !== 0) {
		process.exit(result.status ?? 1);
	}
}

function wslWorkspaceExists() {
	const result = spawnSync('wsl.exe', ['-d', distro, '--exec', 'test', '-f', `${linuxWorkspace}/package.json`], {
		stdio: 'ignore',
		windowsHide: true,
	});
	return result.status === 0;
}

function wslNodeAvailable() {
	const result = spawnSync('wsl.exe', ['-d', distro, '--exec', 'node', '--version'], {
		stdio: 'ignore',
		windowsHide: true,
	});
	return result.status === 0;
}

function wslPathForWindowsWorkspace() {
	const result = spawnSync('wsl.exe', ['-d', distro, '--exec', 'wslpath', '-a', workspaceRoot], {
		encoding: 'utf8',
		windowsHide: true,
	});
	if (result.status !== 0 || !result.stdout) {
		console.error(result.stderr || 'Could not resolve the Windows checkout inside WSL.');
		process.exit(1);
	}
	return result.stdout.trim();
}

function resolveWslWorkspace() {
	if (process.platform !== 'win32') return workspaceRoot;
	const result = spawnSync('wsl.exe', ['-d', distro, '--exec', 'bash', '-lc', 'printf %s "$HOME"'], {
		encoding: 'utf8',
		windowsHide: true,
	});
	const home = result.status === 0 ? result.stdout.trim().replace(/\/$/, '') : '';
	if (!home.startsWith('/')) {
		console.error(result.stderr || 'Could not resolve the effective WSL user home. Set SIDRA_WSL_WORKSPACE to choose the mirror path.');
		process.exit(1);
	}
	return `${home}/projects/sidra`;
}

function shellQuote(value) {
	return `'${value.replaceAll("'", "'\\''")}'`;
}

function runWslCommand(command) {
	const shellCommand = `cd ${shellQuote(linuxWorkspace)} && exec node tools/dev/wsl-workspace.mjs ${shellQuote(command)}`;
	if (!['frontend', 'admin', 'backend', 'full'].includes(command)) {
		const result = spawnSync('wsl.exe', ['-d', distro, '--exec', 'bash', '-lc', shellCommand], {
			stdio: 'inherit',
			windowsHide: true,
		});
		return result.status ?? 1;
	}

	const stopWatching = watchWindowsWorkspace();
	const child = spawn('wsl.exe', ['-d', distro, '--exec', 'bash', '-lc', shellCommand], {
		stdio: 'inherit',
		windowsHide: true,
	});
	child.once('error', (error) => {
		console.error(`Could not start WSL development command: ${error.message}`);
		stopWatching();
		process.exitCode = 1;
	});
	child.once('exit', (code) => {
		stopWatching();
		process.exitCode = code ?? 1;
	});
	return undefined;
}

function syncWorkspaceChanges() {
	const currentHead = readGitOutput(['rev-parse', 'HEAD']);
	if (!currentHead) {
		console.error('Could not read the Windows checkout Git revision; source sync was skipped.');
		process.exit(1);
	}
	const baseHead = readWslSourceHead();
	const changedPaths = new Set();
	if (baseHead && baseHead !== currentHead) {
		for (const file of readGitPaths(['diff', '--name-only', '--no-renames', '-z', `${baseHead}..${currentHead}`])) changedPaths.add(file);
	}
	for (const file of readGitPaths(['diff', '--name-only', '--no-renames', '-z', 'HEAD'])) changedPaths.add(file);
	for (const file of readGitPaths(['ls-files', '--others', '--exclude-standard', '-z'])) changedPaths.add(file);
	const sourceRoot = wslPathForWindowsWorkspace();
	const copiedPaths = copyPathsToWsl(sourceRoot, [...changedPaths], true);
	if (copiedPaths < 0) {
		console.error('Source sync to the WSL workspace failed; development was not started.');
		process.exit(1);
	}
	writeWslSourceHead(currentHead);
	if (copiedPaths > 0) console.log(`[sync] Synced ${copiedPaths} changed source item(s) to WSL.`);
}

function readWslSourceHead() {
	const marker = spawnSync('wsl.exe', ['-d', distro, '--exec', 'cat', sourceHeadFile], {encoding: 'utf8', windowsHide: true});
	if (marker.status === 0 && marker.stdout.trim()) return marker.stdout.trim();
	const workspaceHead = spawnSync('wsl.exe', ['-d', distro, '--exec', 'git', '-C', linuxWorkspace, 'rev-parse', 'HEAD'], {encoding: 'utf8', windowsHide: true});
	return workspaceHead.status === 0 ? workspaceHead.stdout.trim() : '';
}

function writeWslSourceHead(head) {
	const script = `mkdir -p "${linuxWorkspace}/.sidra/dev" && printf '%s\\n' "$1" > "${sourceHeadFile}"`;
	const result = spawnSync('wsl.exe', ['-d', distro, '--exec', 'bash', '-lc', script, 'sidra-source-head', head], {encoding: 'utf8', windowsHide: true});
	if (result.status !== 0) console.error(result.stderr || 'Could not save the WSL source revision marker.');
}

function copyPathsToWsl(sourceRoot, changedPaths, reconcile = false) {
	const normalizedPaths = changedPaths.map(normalizeSyncPath).filter(Boolean);
	if (normalizedPaths.length === 0 && !reconcile) return 0;

	const script = String.raw`
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {planSync} = require(path.join(process.argv[1], 'tools/dev/wsl-sync.cjs'));
const blocked = new Set(['.git', '.sidra', '.cache', '.next', '.astro', '.pnpm-store', '.parcel-cache', '.swc', '.turbo', '.venv', '.vite', 'coverage', 'dist', 'node_modules', 'target', '_build']);
const sourceRoot = process.argv[1];
const targetRoot = process.argv[2];
const reconcile = process.argv[3] === 'true';
const paths = JSON.parse(fs.readFileSync(0, 'utf8'));
const manifestPath = path.join(targetRoot, '.sidra/dev/windows-source-manifest.json');
let previous = {};
try {
	const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
	if (manifest.version !== 1 || !manifest.files || typeof manifest.files !== 'object') throw new Error('invalid source sync manifest');
	previous = manifest.files;
} catch (error) {
	if (error.code !== 'ENOENT') { console.error('[sync] Could not read the previous sync manifest:', error.message); process.exit(2); }
}
const requested = new Set(paths);
if (reconcile) for (const relativePath of Object.keys(previous)) requested.add(relativePath);
const rootPrefix = path.resolve(targetRoot) + path.sep;
const normalized = [...requested].filter((relativePath) => {
	const parts = relativePath.split('/');
	return relativePath && !relativePath.startsWith('/') && !parts.includes('..') &&
		!parts.some((part) => blocked.has(part)) && relativePath !== 'apps/web/.devserver-cache.json' &&
		path.resolve(targetRoot, ...parts).startsWith(rootPrefix);
});
function hashFile(file) {
	try {
		const stat = fs.lstatSync(file);
		if (stat.isSymbolicLink() || !stat.isFile()) return 'unsupported';
		return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
	} catch (error) {
		if (error.code === 'ENOENT') return null;
		throw error;
}
}
const decisions = [];
const conflicts = [];
for (const relativePath of normalized) {
	const source = path.join(sourceRoot, ...relativePath.split('/'));
	const target = path.join(targetRoot, ...relativePath.split('/'));
	const sourceHash = hashFile(source);
	const targetHash = hashFile(target);
	if (sourceHash === 'unsupported' || targetHash === 'unsupported') { conflicts.push(relativePath); continue; }
	const decision = planSync(sourceHash, targetHash, previous[relativePath]);
	if (decision.action === 'conflict') conflicts.push(relativePath);
	else decisions.push({relativePath, source, target, sourceHash, decision});
}
if (conflicts.length) {
	console.error('[sync] Both checkouts changed these files since the last sync; preserved both sides. Resolve conflicts in the Windows source checkout, then rerun:');
	for (const relativePath of conflicts) console.error('  ' + relativePath);
	process.exit(2);
}
let changed = 0;
const next = {...previous};
for (const {relativePath, source, target, sourceHash, decision} of decisions) {
	if (decision.action === 'copy') {
		fs.mkdirSync(path.dirname(target), {recursive: true});
		const temporary = target + '.sidra-sync-' + process.pid + '-' + crypto.randomUUID();
		fs.copyFileSync(source, temporary);
		fs.renameSync(temporary, target);
		changed++;
	} else if (decision.action === 'delete') {
		fs.unlinkSync(target);
		changed++;
	}
	if (sourceHash === null) delete next[relativePath];
	else next[relativePath] = sourceHash;
}
fs.mkdirSync(path.dirname(manifestPath), {recursive: true});
const temporaryManifest = manifestPath + '.tmp-' + process.pid;
fs.writeFileSync(temporaryManifest, JSON.stringify({version: 1, files: next}), {mode: 0o600});
fs.renameSync(temporaryManifest, manifestPath);
process.stdout.write(JSON.stringify({changed}));
`;
	const result = spawnSync('wsl.exe', ['-d', distro, '--exec', 'flock', '-x', `${linuxWorkspace}/.sidra/dev/source-sync.lock`, 'node', '-e', script, sourceRoot, linuxWorkspace, String(reconcile)], {
		input: JSON.stringify(normalizedPaths),
		encoding: 'utf8',
		windowsHide: true,
	});
	if (result.status !== 0) console.error(result.stderr || 'WSL rejected the source file sync.');
	if (result.status !== 0) return -1;
	try {
		return JSON.parse(result.stdout.trim()).changed;
	} catch {
		return -1;
	}
}

function normalizeSyncPath(file) {
	const normalized = file.replaceAll('\\', '/').replace(/^\.\//, '');
	if (!normalized || normalized.split('/').some((part) => excludedPathParts.has(part))) return '';
	if (normalized === 'apps/web/.devserver-cache.json') return '';
	return normalized;
}

function readGitPaths(args) {
	const result = spawnSync('git', ['-C', workspaceRoot, ...args], {encoding: 'utf8', windowsHide: true});
	return result.status === 0 ? result.stdout.split('\0').filter(Boolean) : [];
}

function readGitOutput(args) {
	const result = spawnSync('git', ['-C', workspaceRoot, ...args], {encoding: 'utf8', windowsHide: true});
	return result.status === 0 ? result.stdout.trim() : '';
}

function watchWindowsWorkspace() {
	const sourceRoot = wslPathForWindowsWorkspace();
	const watchers = [];
	const pendingPaths = new Set();
	let syncTimer;
	const watchRoots = ['apps', 'services', 'packages', 'tools', 'config', '.devcontainer', 'crates', 'assets'];
	const watchFiles = ['package.json', 'pnpm-workspace.yaml', 'pnpm-lock.yaml', 'Cargo.toml', 'Cargo.lock', 'tsconfig.json'];
	const queuePath = (file) => {
		const normalized = normalizeSyncPath(file);
		if (!normalized) return;
		let isDirectory = false;
		try {
			isDirectory = statSync(join(workspaceRoot, normalized)).isDirectory();
		} catch (error) {
			if (error.code !== 'ENOENT') return;
		}
		if (!shouldQueuePath(normalized, isDirectory)) return;
		pendingPaths.add(normalized);
		clearTimeout(syncTimer);
		syncTimer = setTimeout(() => {
			const paths = [...pendingPaths];
			pendingPaths.clear();
			const copiedFiles = copyPathsToWsl(sourceRoot, paths);
			if (copiedFiles > 0) console.log(`[sync] Synced ${copiedFiles} changed source item(s) to WSL.`);
		}, 120);
	};
	for (const root of watchRoots) {
		const directory = join(workspaceRoot, root);
		if (!existsSync(directory)) continue;
		try {
			watchers.push(watch(directory, {recursive: true}, (_event, filename) => {
				if (filename) queuePath(relative(workspaceRoot, join(directory, filename.toString())));
			}));
		} catch (error) {
			console.error(`[sync] Could not watch ${root}: ${error.message}`);
		}
	}
	for (const file of watchFiles) {
		const absolute = join(workspaceRoot, file);
		if (!existsSync(absolute)) continue;
		try {
			watchers.push(watch(absolute, () => queuePath(file)));
		} catch (error) {
			console.error(`[sync] Could not watch ${file}: ${error.message}`);
		}
	}
	console.log('[sync] Watching Windows source files for live WSL updates.');
	return () => {
		clearTimeout(syncTimer);
		for (const watcher of watchers) watcher.close();
	};
}

function runWslSetup() {
	const shellCommand = `cd ${shellQuote(linuxWorkspace)} && exec bash tools/dev/setup-wsl.sh`;
	const result = spawnSync('wsl.exe', ['-d', distro, '--exec', 'bash', '-lc', shellCommand], {
		stdio: 'inherit',
		windowsHide: true,
	});
	return result.status ?? 1;
}
