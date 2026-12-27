#!/usr/bin/env node
// 把 /zh 原生扩展部署到 <agent-dir>/extensions/pi-zh/。
// 只写 extensions/pi-zh 下由本工具负责的三个文件：用户已有扩展、官方包、settings.json 一律不动。
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentDir, extensionDir, locatePi } from '../runtime/locate.mjs';
import { deploy, inspect, refresh, uninstall } from '../runtime/deploy.mjs';

const source = resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2);
const flag = name => args.includes(name);
const value = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const dir = extensionDir(value('--agent-dir') ? resolve(value('--agent-dir')) : agentDir());
const pi = locatePi();
const hint = () => console.log(`agent-dir: ${dir}\n词典源: ${source}${pi ? `\n官方 PI: ${pi.path}` : ''}`);

if (!existsSync(join(source, 'ext/index.js'))) {
	console.error(`仓库不完整：缺少 ${join(source, 'ext/index.js')}`);
	process.exit(1);
}

if (flag('--uninstall')) {
	const result = uninstall({ source, dir });
	if (!result.ok) {
		console.error(`${dir} 不是本工具部署的目录（缺 install.json 或 installer≠pi-zh），拒绝删除任何文件`);
		process.exit(1);
	}
	console.log(`已移除：${result.removed.join('、') || '无'}`);
	if (result.kept.length) console.log(`保留（已被修改或非本工具写入）：${result.kept.join('、')}`);
	if (!result.dirRemoved) console.log(`目录仍在：${result.dir}${existsSync(join(dir, 'index.js')) ? '（含未托管文件）' : ''}`);
	else console.log(`目录已删除：${result.dir}`);
	process.exit(0);
}

if (flag('--check')) {
	const state = inspect(source, dir);
	if (state.problems.length) {
		console.log(`需要刷新/重新部署：\n- ${state.problems.join('\n- ')}`);
		hint();
		process.exit(1);
	}
	console.log(`已是最新：${state.entry}（词典修订 ${state.dictRevision.slice(0, 8)}，PI ${state.manifest.piVersion}）`);
	process.exit(0);
}

if (flag('--refresh')) {
	const result = refresh({ source, dir });
	if (!result.ok) {
		console.error(`${dir} 不是本工具部署的目录，未改动任何文件；如需接管请显式运行部署命令`);
		process.exit(1);
	}
	console.log(result.changes.length ? `已本地刷新：\n- ${result.changes.join('\n- ')}` : `无需刷新（词典修订 ${result.dictRevision.slice(0, 8)}）`);
	process.exit(0);
}

const siblings = existsSync(join(dir, '..')) ? readdirSync(join(dir, '..')).filter(name => name !== 'pi-zh') : [];
const result = deploy({ source, dir, takeOver: flag('--take-over'), dryRun: flag('--print') });
if (!result.ok) {
	console.error(`目标目录已存在且不是本工具部署的：${dir}`);
	console.error(`其中已有：${result.present.join('、') || '（空）'}`);
	console.error('为避免覆盖用户文件已中止。确认交由本工具管理后再加 --take-over。');
	process.exit(1);
}
console.log(`目录内其他扩展（未改动）：${siblings.length ? siblings.join('、') : '无'}`);
if (result.dryRun) {
	console.log(JSON.stringify(result.info, null, 2));
	process.exit(0);
}
console.log(`已写入 ${result.written.map(item => item.file).join(' + ')} + install.json（词典修订 ${result.info.dictRevision.slice(0, 8)}，PI ${result.info.piVersion}）`);
hint();
console.log('原生 pi 启动后：/zh status、/zh settings；更新：node tools/deploy-extension.mjs；校验：--check；卸载：--uninstall');
