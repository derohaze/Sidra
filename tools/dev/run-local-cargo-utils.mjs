import {existsSync, readFileSync} from 'node:fs';

const EXCLUDED_COPY_SEGMENTS = new Set(['.git', '.sidra', 'node_modules', 'target', 'dist', 'coverage']);

export function isWindowsDesktopAppCommand(args) {
	const separator = args.indexOf('--');
	return separator >= 0
		&& args[separator + 1] === 'desktop'
		&& args[separator + 2] === 'app'
		&& args.length === separator + 3;
}

export function isExcludedDesktopCopyPath(relativePath) {
	return relativePath.split(/[\\/]/u).some((segment) => EXCLUDED_COPY_SEGMENTS.has(segment));
}

export function isDesktopInstallCurrent(electronPath, markerPath, lockHash) {
	if (!existsSync(electronPath) || !existsSync(markerPath)) return false;
	try {
		return JSON.parse(readFileSync(markerPath, 'utf8')).lockHash === lockHash;
	} catch {
		return false;
	}
}

export function windowsDesktopRendererBuildArgs(composeArgs) {
	return [
		...composeArgs,
		'exec',
		'-T',
		'workspace',
		'pnpm',
		'--filter',
		'sidra_app',
		'build:renderer',
	];
}

export function windowsDesktopBuildArgs() {
	return ['--filter', 'sidra_desktop', 'build', '--', '--use-shared-renderer'];
}

export async function rebuildDesktopRenderer(run, composeArgs, env) {
	return await run(
		'docker',
		windowsDesktopRendererBuildArgs(composeArgs),
		env,
		'Building a fresh Sidra desktop renderer...',
	);
}

export function describeDesktopShellArtifacts(electronPath, mainPath) {
	const missing = [];
	if (!existsSync(electronPath)) missing.push('Electron executable');
	if (!existsSync(mainPath)) missing.push('desktop main bundle');
	return missing;
}
