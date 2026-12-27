#!/usr/bin/env node
import { registerHooks } from 'node:module';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dataDir, piRoot } from './locate.mjs';
import { runtime } from './state.mjs';

const root = realpathSync(piRoot());
const dir = dataDir();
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
