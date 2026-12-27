// pi-zh 原生扩展入口。tools/deploy-extension.mjs 会把本文件原样复制到
// <agent-dir>/extensions/pi-zh/index.js —— 原生 `pi` 自动加载即可，无需启动器。
// 词典源由同目录 install.json 记录；settings / 扫描索引 / 译文缓存共用 ~/.pi-zh，
// 所以本扩展与 pi-zh.cmd 运行时不会出现两套词典。
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const RUNTIME_KEY = Symbol.for('pi-zh.runtime');

const readJson = (file, fallback) => {
	try { return JSON.parse(readFileSync(file, 'utf8')) ?? fallback; } catch { return fallback; }
};
const dataDir = () => process.env.PI_ZH_HOME || join(homedir(), '.pi-zh');

export default async function piZh(pi) {
	// pi-zh.cmd 已注册过 /zh；重复注册会冲突，因此运行时会话里直接让路。
	if (globalThis[RUNTIME_KEY]) return;
	const install = readJson(join(here, 'install.json'), {});
	const source = process.env.PI_ZH_SOURCE || install.source;
	let problem = source ? '' : '未记录词典源（install.json 缺失），请在本仓库运行 node tools/deploy-extension.mjs';
	if (source) {
		try {
			const { createNativeState } = await import(pathToFileURL(join(source, 'runtime', 'native.mjs')).href);
			const { registerZh } = await import(pathToFileURL(join(source, 'runtime', 'zh-panel.mjs')).href);
			return registerZh(pi, { mode: 'native', state: createNativeState({ source }), source, extension: { ...install, dir: here } });
		} catch (error) {
			problem = `词典源不可用：${error instanceof Error ? error.message : String(error)}`;
		}
	}
	registerFallback(pi, { problem, source, install });
}

const HELP = [
	'/zh 中文扩展（受限）',
	'  status    状态与诊断（默认）',
	'  settings  交互设置面板：开关、自动翻译、目录、缓存统计',
	'  reload    重新读取 ~/.pi-zh 下的设置与缓存',
	'  on | off  开关汉化，pi-zh.cmd 下次启动生效',
	'  auto on|off  授权或关闭自动翻译（可能计费）',
	'  update    查看扩展目录与词典源记录',
].join('\n');

// 词典源丢失时的降级面板：全程本地读写 ~/.pi-zh，不扫描、不翻译、不改官方文件。
function registerFallback(pi, { problem, source, install }) {
	const dir = dataDir();
	const settingsFile = join(dir, 'settings.json');
	let settings = { enabled: true, auto: false, model: '', ...readJson(settingsFile, {}) };
	const cacheCount = () => Object.keys(readJson(join(dir, 'translations.json'), {})).length;

	function save(change) {
		Object.assign(settings, change);
		mkdirSync(dir, { recursive: true });
		const tmp = join(dir, `settings.json.${process.pid}.tmp`);
		writeFileSync(tmp, JSON.stringify({ ...readJson(settingsFile, {}), ...settings }, null, 2), { mode: 0o600 });
		renameSync(tmp, settingsFile);
	}
	const summary = () => [
		'中文模式｜原生扩展（受限）：词典源不可用，本会话不重写官方模块',
		`受限原因 ${problem}`,
		`汉化${settings.enabled ? '开' : '关'}｜自动翻译${settings.auto ? '开' : '关'}｜翻译模型${settings.model || '跟随当前会话模型'}｜缓存 ${cacheCount()} 条`,
		`数据目录 ${dir}`,
		`词典源 ${source || '未记录'}`,
		`修复：在 pi-zh 仓库运行 node tools/deploy-extension.mjs`,
	].join('\n');

	async function panel(ctx) {
		if (!ctx.hasUI) return ctx.ui.notify(summary());
		for (;;) {
			const choice = await ctx.ui.select('汉化设置（受限模式）', [
				`汉化：${settings.enabled ? '开' : '关'}（切换）`,
				`自动翻译授权：${settings.auto ? '开' : '关'}（切换，可能计费）`,
				`数据目录：${dir}`,
				`词典源：${source || '未记录'}`,
				`缓存：${cacheCount()} 条｜扩展目录：${here}`,
				'重新读取设置与缓存',
				'诊断信息',
				'完成',
			]);
			if (!choice || choice === '完成') return;
			if (choice.startsWith('汉化：')) {
				save({ enabled: !settings.enabled });
				ctx.ui.notify(`汉化已${settings.enabled ? '开启' : '关闭'}，pi-zh.cmd 下次启动生效`);
			} else if (choice.startsWith('自动翻译授权：')) {
				save({ auto: !settings.auto });
				ctx.ui.notify(settings.auto ? '已授权自动翻译：下次启动可能计费' : '已关闭自动翻译，后续不再请求模型');
			} else if (choice === '重新读取设置与缓存') {
				settings = { enabled: true, auto: false, model: '', ...readJson(settingsFile, {}) };
				ctx.ui.notify(`已重新读取：汉化${settings.enabled ? '开' : '关'}，自动翻译${settings.auto ? '开' : '关'}，缓存 ${cacheCount()} 条`);
			} else ctx.ui.notify(summary());
		}
	}

	pi.registerCommand('zh', {
		description: '中文面板：settings / reload / on / off / auto / update（受限模式）',
		async handler(args, ctx) {
			const command = (args ?? '').trim();
			try {
				if (command === 'settings') return panel(ctx);
				if (command === 'reload') {
					settings = { enabled: true, auto: false, model: '', ...readJson(settingsFile, {}) };
					return ctx.ui.notify(`已重新读取：汉化${settings.enabled ? '开' : '关'}，自动翻译${settings.auto ? '开' : '关'}，缓存 ${cacheCount()} 条`);
				}
				if (command === 'on' || command === 'off') {
					save({ enabled: command === 'on' });
					return ctx.ui.notify(`汉化已${command === 'on' ? '开启' : '关闭'}，pi-zh.cmd 下次启动生效`);
				}
				if (command === 'auto on' || command === 'auto off') {
					save({ auto: command === 'auto on' });
					return ctx.ui.notify(command === 'auto on' ? '已授权自动翻译：下次启动可能计费' : '已关闭自动翻译，后续不再请求模型');
				}
				if (command === 'update') {
					return ctx.ui.notify([
						`部署清单 ${install.installer === 'pi-zh' ? '由本扩展写入' : '缺失或非本扩展写入'}`,
						`部署时间 ${install.deployedAt ?? '未知'}｜部署时 PI ${install.piVersion ?? '未知'}`,
						`扩展目录 ${here}｜词典源 ${source || '未记录'}`,
						'更新方式：在 pi-zh 仓库运行 node tools/deploy-extension.mjs（--check 校验，--uninstall 卸载）',
					].join('\n'));
				}
				if (command === 'translate' || command === 'scan' || command === 'missing') {
					return ctx.ui.notify('受限模式没有词典源，无法扫描或翻译；请先修复部署（node tools/deploy-extension.mjs）', 'warning');
				}
				if (command && !['status', 'help', '?', '-h', '--help'].includes(command)) return ctx.ui.notify(`未知子命令“${command}”\n${HELP}`);
				ctx.ui.notify(summary());
			} catch (error) {
				ctx.ui.notify(`操作失败：${error instanceof Error ? error.message : String(error)}`, 'warning');
			}
		},
	});
}
