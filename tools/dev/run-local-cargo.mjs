import {execFileSync, spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {
	copyFileSync,
	cpSync,
	existsSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	readlinkSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from 'node:fs';
import {dirname, join, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
	describeDesktopShellArtifacts,
	isDesktopInstallCurrent,
	isExcludedDesktopCopyPath,
	isWindowsDesktopAppCommand,
	rebuildDesktopRenderer,
	windowsDesktopBuildArgs,
} from './run-local-cargo-utils.mjs';

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const cargoHome = resolve(workspaceRoot, '.sidra/cargo-home');
const command = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
const cargoArgs = process.argv.slice(2);
const composeArgs = ['compose', '-f', '.devcontainer/docker-compose.yml'];
const startupTimeouts = [
	['SIDRA_DEV_RUST_SERVICE_READY_TIMEOUT', '900'],
	['SIDRA_DEV_GATEWAY_READY_TIMEOUT', '900'],
	['SIDRA_DEV_API_READY_TIMEOUT', '900'],
].map(([name, fallback]) => [name, process.env[name] ?? fallback]);

function run(program, args, env = process.env, waitingMessage, cwd = workspaceRoot) {
	return new Promise((resolveExit) => {
		const child = spawn(program, args, {
			cwd,
			env,
			stdio: 'inherit',
			windowsHide: process.platform === 'win32',
			shell: process.platform === 'win32' && program === 'pnpm',
		});
		if (waitingMessage) {
			console.log(waitingMessage);
		}

		child.on('error', (error) => {
			console.error(`Could not start ${program}: ${error.message}`);
			resolveExit(1);
		});

		child.on('exit', (code, signal) => {
			resolveExit(signal ? 1 : (code ?? 1));
		});
	});
}

function dockerIsReady() {
	return new Promise((resolveReady) => {
		const child = spawn('docker', ['info', '--format', '{{.ServerVersion}}'], {
			stdio: 'ignore',
			windowsHide: true,
		});
		const timer = setTimeout(() => child.kill(), 15000);
		child.once('error', () => { clearTimeout(timer); resolveReady(false); });
		child.once('exit', (code) => { clearTimeout(timer); resolveReady(code === 0); });
	});
}

async function ensureWindowsDocker() {
	if (await dockerIsReady()) return true;
	const desktop = join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Docker', 'Docker', 'Docker Desktop.exe');
	if (!existsSync(desktop)) {
		console.error('Docker Desktop is not available. Install it and start it before running Sidra.');
		return false;
	}
	console.log('Starting Docker Desktop; waiting for the Docker engine...');
	const child = spawn(desktop, [], {detached: true, stdio: 'ignore', windowsHide: true});
	let launchError;
	child.once('error', (error) => { launchError = error; });
	child.unref();
	const deadline = Date.now() + 120_000;
	while (Date.now() < deadline && !launchError) {
		await new Promise((resolveWait) => setTimeout(resolveWait, 2000));
		if (await dockerIsReady()) return true;
	}
	console.error(launchError ? `Could not start Docker Desktop: ${launchError.message}` : 'Docker Desktop did not become ready within 120 seconds. Check Docker Desktop and try again.');
	return false;
}

function syncWindowsDesktopSources(shellRoot) {
	const trackedPaths = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
		cwd: workspaceRoot,
		encoding: 'buffer',
	});
	for (const entry of trackedPaths.toString('utf8').split('\0')) {
		if (entry === '' || isExcludedDesktopCopyPath(entry)) continue;
		const sourcePath = resolve(workspaceRoot, entry);
		const targetPath = resolve(shellRoot, entry);
		if (!targetPath.startsWith(`${shellRoot}${sep}`) || !existsSync(sourcePath)) continue;
		const sourceStat = lstatSync(sourcePath);
		mkdirSync(dirname(targetPath), {recursive: true});
		if (sourceStat.isSymbolicLink()) {
			if (existsSync(targetPath)) continue;
			symlinkSync(readlinkSync(sourcePath), targetPath, 'file');
			continue;
		}
		if (!sourceStat.isFile()) continue;
		try {
			const targetStat = lstatSync(targetPath);
			if (targetStat.isFile() && targetStat.size === sourceStat.size && targetStat.mtimeMs === sourceStat.mtimeMs) {
				continue;
			}
		} catch {
			// The file has not been copied to the Windows shell yet.
		}
		copyFileSync(sourcePath, targetPath);
		utimesSync(targetPath, sourceStat.atime, sourceStat.mtime);
	}
}

async function ensureWindowsDesktopWorkspace() {
	const shellRoot = join(workspaceRoot, '.sidra/windows-desktop-worktree');
	syncWindowsDesktopSources(shellRoot);
	const desktopDir = join(shellRoot, 'apps/desktop');
	const electron = join(desktopDir, 'node_modules/electron/dist/electron.exe');
	const desktopMain = join(desktopDir, 'dist/main/index.js');
	const lockHash = createHash('sha256').update(readFileSync(join(shellRoot, 'pnpm-lock.yaml'))).digest('hex');
	const stateDirectory = join(shellRoot, '.sidra/dev');
	const installMarker = join(stateDirectory, 'windows-desktop-install.json');
	if (!isDesktopInstallCurrent(electron, installMarker, lockHash)) {
		const exitCode = await run(
			'pnpm',
			['install', '--frozen-lockfile'],
			process.env,
			'Installing Windows desktop dependencies in the local shell...',
			shellRoot,
		);
		if (exitCode !== 0 || !existsSync(electron)) {
			throw new Error('Windows Electron dependencies are unavailable. Run `pnpm dev:desktop:deps` from this checkout and retry.');
		}
		mkdirSync(stateDirectory, {recursive: true});
		writeFileSync(installMarker, JSON.stringify({lockHash}));
	}
	return {shellRoot, desktopDir, electron, desktopMain};
}

async function openWindowsDesktop() {
	const {shellRoot, desktopDir, electron, desktopMain} = await ensureWindowsDesktopWorkspace();
	const rendererBuildExit = await rebuildDesktopRenderer(run, composeArgs, process.env);
	if (rendererBuildExit !== 0) {
		throw new Error('Could not build a fresh desktop renderer. Check the Rspack output above.');
	}
	const renderer = join(workspaceRoot, 'apps/web/dist');
	if (!existsSync(join(renderer, 'index.html')) || !existsSync(join(renderer, 'assets'))) {
		throw new Error('The fresh desktop renderer build did not produce apps/web/dist/index.html and apps/web/dist/assets.');
	}
	const shellRenderer = join(shellRoot, 'apps/web/dist');
	cpSync(renderer, shellRenderer, {recursive: true, force: true});
	const desktopBuildExit = await run(
		'pnpm',
		windowsDesktopBuildArgs(),
		{...process.env, NODE_ENV: 'development'},
		'Building the Windows desktop main process from the current source...',
		shellRoot,
	);
	if (desktopBuildExit !== 0) {
		throw new Error('Could not build the Windows desktop main process. Check the build output above.');
	}
	const missing = describeDesktopShellArtifacts(electron, desktopMain);
	if (missing.length > 0) {
		throw new Error(`The Windows desktop shell is missing ${missing.join(' and ')} after setup. Run pnpm dev:desktop:deps and retry.`);
	}
	const userData = join(workspaceRoot, '.sidra/dev/desktop-user-data');
	console.log('Opening the Sidra Windows desktop app...');
	const child = spawn(electron, ['.', '--sidra-log-renderer-console', `--user-data-dir=${userData}`], {
		cwd: desktopDir,
		stdio: 'inherit',
		windowsHide: false,
	});
	return new Promise((resolveExit) => {
		child.once('error', (error) => {
			console.error(`Could not start Sidra Desktop: ${error.message}`);
			resolveExit(1);
		});
		child.once('exit', (code, signal) => {
			if (code !== 0 && code !== null) console.error(`Sidra Desktop exited with status ${code}.`);
			resolveExit(signal ? 1 : (code ?? 1));
		});
	});
}

if (process.platform === 'win32') {
	const infraIndex = cargoArgs.indexOf('infra');
	const infraAction = infraIndex >= 0 ? cargoArgs[infraIndex + 1] : undefined;
	const infraServices = ['postgres', 'valkey', 'nats', 'livekit', 'meilisearch', 'mailpit'];
	if (!['stop', 'status'].includes(infraAction) && !(await ensureWindowsDocker())) {
		process.exitCode = 1;
	} else if (['start', 'stop', 'status'].includes(infraAction)) {
		const actionArgs = infraAction === 'start' ? ['up', '-d'] : infraAction === 'status' ? ['ps', '--all'] : ['stop'];
		process.exitCode = await run('docker', [...composeArgs, ...actionArgs, ...infraServices]);
	} else {
		const startupExitCode = await run('docker', [...composeArgs, 'up', '-d']);
		if (startupExitCode !== 0) {
			process.exitCode = startupExitCode;
		} else if (isWindowsDesktopAppCommand(cargoArgs)) {
			try {
				process.exitCode = await openWindowsDesktop();
			} catch (error) {
				console.error(`Could not start Sidra Desktop: ${error.message}`);
				process.exitCode = 1;
			}
		} else {
			const startupEnvArgs = startupTimeouts.flatMap(([name, value]) => ['-e', `${name}=${value}`]);
			const devArgs = [
				...composeArgs,
				'exec',
				'-T',
				...startupEnvArgs,
				'workspace',
				'node',
				'tools/dev/run-local-cargo.mjs',
				...cargoArgs,
			];
			process.exitCode = await run('docker', devArgs, process.env, 'Containers are running. Starting the development tools and services; waiting for readiness checks...');
		}
	}
} else {
	process.exitCode = await run(command, cargoArgs, {
		...process.env,
		CARGO_HOME: cargoHome,
		...Object.fromEntries(startupTimeouts),
	});
}
