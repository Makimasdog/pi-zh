#!/usr/bin/env node
import { registerHooks } from 'node:module';
import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runtime } from './state.mjs';

const pkg = '@earendil-works/pi-coding-agent';
const prefix = dirname(process.execPath);
const location = process.env.PI_ZH_PACKAGE || [
	process.env.APPDATA && join(process.env.APPDATA, 'npm/node_modules', pkg),
	join(prefix, 'node_modules', pkg), join(prefix, '../lib/node_modules', pkg),
].find(path => path && existsSync(join(path, 'dist/cli.js')));
if (!location) throw Error('找不到官方 PI，请用 PI_ZH_PACKAGE 指定 npm 包目录');
const root = realpathSync(location);
const dir = resolve(process.env.PI_ZH_HOME || join(homedir(), '.pi-zh'));
const state = runtime(root, dir);
registerHooks({ load: state.load });
globalThis[Symbol.for('pi-zh.runtime')] = state;
const cli = join(root, 'dist/cli.js');
process.argv[1] = cli;
const args = process.argv.slice(2);
if (args.includes('--offline')) process.env.PI_OFFLINE = '1';
if (!['auth', 'install', 'remove', 'uninstall', 'update', 'list', 'config', 'mcp'].includes(args[0]) &&
	!args.some(a => ['--help', '-h', '--version', '-v'].includes(a))) {
	process.argv.splice(2, 0, '-e', fileURLToPath(new URL('./extension.js', import.meta.url)));
}
await import(pathToFileURL(cli).href);
