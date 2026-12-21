import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const cli = fileURLToPath(new URL('../runtime/cli.mjs', import.meta.url));
export const cwd = mkdtempSync(fileURLToPath(new URL('../.verify-', import.meta.url)));
export const env = { ...process.env, PI_OFFLINE: '1', PI_ZH_HOME: join(cwd, 'zh'), PI_CODING_AGENT_DIR: join(cwd, 'agent'), NO_COLOR: '1' };
process.on('exit', () => rmSync(cwd, { recursive: true, force: true, maxRetries: 3 }));
