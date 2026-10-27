import {spawn} from 'node:child_process';
import {cpSync, existsSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const workspaceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const cargoHome = resolve(workspaceRoot, '.sidra/cargo-home');
const command = process.platform === 'win32' ? 'cargo.exe' : 'cargo';
const cargoArgs = process.argv.slice(2);
const startupTimeouts = [
	['SIDRA_DEV_RUST_SERVICE_READY_TIMEOUT', '900'],
	['SIDRA_DEV_GATEWAY_READY_TIMEOUT', '900'],
	['SIDRA_DEV_API_READY_TIMEOUT', '900'],
].map(([name, fallback]) => [name, process.env[name] ?? fallback]);

function run(program, args, env = process.env, waitingMessage) {
	return new Promise((resolveExit) => {
		const child = spawn(program, args, {
			cwd: workspaceRoot,
			env,
			stdio: 'inherit',
			windowsHide: process.platform === 'win32',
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

function isFullStackDevCommand(args) {
	const separator = args.indexOf('--');
	return separator >= 0 && args[separator + 1] === 'dev' && args.length === separator + 2;
}

async function waitForLocalServices(child) {
	const services = [
		['API', 'http://127.0.0.1:8080/_health'],
		['Gateway', 'http://127.0.0.1:8771/_health'],
	];
	const platformServices = [
		['Platform API proxy', 'http://127.0.0.1:8088/api/_health'],
		['Platform dev server', 'http://127.0.0.1:3000/assets/main.js'],
	];
	const appServices = [
		['App proxy', 'http://127.0.0.1:8773/'],
		['Platform', 'http://127.0.0.1:8088/'],
	];
	const timeoutMs = Number(process.env.SIDRA_DEV_DESKTOP_READY_TIMEOUT_MS ?? 900_000);
	const deadline = Date.now() + timeoutMs;
	let lastReady = [...services, ...platformServices, ...appServices].map(() => false);
	console.log('Waiting for Sidra services to become ready before opening the desktop app...');
	while (Date.now() < deadline) {
		if (child.exitCode !== null || child.signalCode !== null) return false;
		const coreReady = await Promise.all(
			services.map(async ([, url]) => {
				try {
					const response = await fetch(url, {signal: AbortSignal.timeout(2500)});
					return response.ok;
				} catch {
					return false;
				}
			}),
		);
		const platformReady = coreReady.every(Boolean)
			? await Promise.all(
				platformServices.map(async ([, url]) => {
					try {
						const response = await fetch(url, {signal: AbortSignal.timeout(2500)});
						return response.ok;
					} catch {
						return false;
					}
				}),
			)
			: platformServices.map(() => false);
		const appReady = [...coreReady, ...platformReady].every(Boolean)
			? await Promise.all(
				appServices.map(async ([, url]) => {
					try {
						const response = await fetch(url, {signal: AbortSignal.timeout(2500)});
						return response.ok;
					} catch {
						return false;
					}
				}),
			)
			: appServices.map(() => false);
		lastReady = [...coreReady, ...platformReady, ...appReady];
		if (lastReady.every(Boolean)) {
			console.log('\nSidra Desktop dependencies are ready:');
			console.log('  Platform:       http://localhost:8088');
			console.log('  Public API:      http://localhost:8080');
			console.log('  Gateway:         http://localhost:8771');
			console.log('  App proxy:       http://localhost:8773');
			console.log('  Platform dev UI: http://localhost:3000');
			return true;
		}
		await new Promise((resolveWait) => setTimeout(resolveWait, 2000));
	}
	const notReady = [...services, ...platformServices, ...appServices]
		.filter((_, index) => !lastReady[index])
		.map(([name]) => name);
	console.error(`Timed out waiting for Sidra Desktop dependencies${notReady.length ? `: ${notReady.join(', ')}` : ''}; the Windows desktop app was not opened.`);
	return false;
}

async function openWindowsDesktop() {
	const desktopDir = join(workspaceRoot, '.sidra/windows-desktop-worktree/apps/desktop');
	const electron = join(desktopDir, 'node_modules/electron/dist/electron.exe');
	const renderer = join(workspaceRoot, 'apps/web/dist');
	const desktopMain = join(desktopDir, 'dist/main/index.js');
	if (!existsSync(electron) || !existsSync(desktopMain)) {
		throw new Error('The Windows Electron development shell is missing. Build its Windows dependencies once, then run pnpm dev again.');
	}
	if (!existsSync(join(renderer, 'index.html')) || !existsSync(join(renderer, 'assets'))) {
		const exitCode = await run(
			'docker',
			['compose', '-f', '.devcontainer/docker-compose.yml', 'exec', '-T', 'workspace', 'pnpm', '--filter', 'sidra_app', 'build:renderer'],
			process.env,
			'Building the Sidra desktop renderer for the first launch...',
		);
		if (exitCode !== 0 || !existsSync(join(renderer, 'index.html')) || !existsSync(join(renderer, 'assets'))) {
			throw new Error('Could not build the desktop renderer. Check the Rspack output above.');
		}
	}
	cpSync(renderer, join(desktopDir, 'dist/renderer'), {recursive: true, force: true});
	const userData = join(workspaceRoot, '.sidra/dev/desktop-user-data');
	console.log('Opening the Sidra Windows desktop app...');
	const child = spawn(electron, ['.', '--sidra-log-renderer-console', `--user-data-dir=${userData}`], {
		cwd: desktopDir,
		stdio: 'inherit',
		windowsHide: false,
	});
	child.once('error', (error) => console.error(`Could not start Sidra Desktop: ${error.message}`));
	child.once('exit', (code) => {
		if (code !== 0 && code !== null) console.error(`Sidra Desktop exited with status ${code}.`);
	});
	return child;
}

async function runFullStackDevWithDesktop(program, args, env) {
	const dev = spawn(program, args, {
		cwd: workspaceRoot,
		env,
		stdio: 'inherit',
		windowsHide: true,
	});
	const devExit = new Promise((resolveExit) => {
		dev.once('error', (error) => {
			console.error(`Could not start ${program}: ${error.message}`);
			resolveExit(1);
		});
		dev.once('exit', (code, signal) => resolveExit(signal ? 1 : (code ?? 1)));
	});
	let desktop;
	const desktopStartup = waitForLocalServices(dev)
		.then(async (ready) => {
			if (ready) desktop = await openWindowsDesktop();
		})
		.catch((error) => console.error(`Could not open Sidra Desktop: ${error.message}`));
	const exitCode = await devExit;
	if (desktop && desktop.exitCode === null && desktop.signalCode === null) desktop.kill();
	await desktopStartup;
	return exitCode;
}

if (process.platform === 'win32') {
	const composeArgs = ['compose', '-f', '.devcontainer/docker-compose.yml'];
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
			if (isFullStackDevCommand(cargoArgs)) {
				process.exitCode = await runFullStackDevWithDesktop('docker', devArgs, process.env);
			} else {
				process.exitCode = await run('docker', devArgs, process.env, 'Containers are running. Starting the development tools and services; waiting for readiness checks...');
			}
		}
	}
} else {
	process.exitCode = await run(command, cargoArgs, {
		...process.env,
		CARGO_HOME: cargoHome,
		...Object.fromEntries(startupTimeouts),
	});
}
