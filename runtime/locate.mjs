import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const PACKAGE = '@earendil-works/pi-coding-agent';

// The official npm package is the only supported source: the runtime rewrites its
// unbundled dist modules, so a single-file binary has nothing to patch.
export function locatePi() {
	const prefix = join(process.execPath, '..');
	const candidates = [
		process.env.PI_ZH_PACKAGE,
		process.env.APPDATA && join(process.env.APPDATA, 'npm/node_modules', PACKAGE),
		join(prefix, 'node_modules', PACKAGE),
		join(prefix, '../lib/node_modules', PACKAGE),
	];
	for (const path of candidates) if (path && existsSync(join(path, 'dist/cli.js'))) return { path, prefix };
	return null;
}

export function piRoot() {
	const found = locatePi();
	if (!found) throw Error('找不到官方 PI，请用 PI_ZH_PACKAGE 指定 npm 包目录');
	return found.path;
}

// One data directory for both modes: settings, scan index and the shared
// translation cache live here, so the native extension and pi-zh.cmd never
// disagree about toggles or translated strings.
export function dataDir() {
	return process.env.PI_ZH_HOME || join(homedir(), '.pi-zh');
}

export function agentDir() {
	return process.env.PI_CODING_AGENT_DIR || join(homedir(), '.pi/agent');
}

export function extensionDir(dir = agentDir()) {
	return join(dir, 'extensions', 'pi-zh');
}
