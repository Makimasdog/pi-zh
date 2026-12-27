import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { refresh as refreshDeploy } from './deploy.mjs';
import { BATCH } from './state.mjs';

export const TRANSLATION_FAILURE = '翻译失败，继续使用本地词典和缓存';

const HELP = [
	'/zh 中文运行时管理',
	'  status   面板与诊断（默认）',
	'  on|off   开关汉化，pi-zh.cmd 下次启动生效',
	'  scan     强制重扫上游源码，纯本地',
	'  translate 显式授权后翻译一批，最多 ' + BATCH + ' 条',
	'  reload   重读设置、词典与缓存，不重启进程',
	'  settings 交互设置面板',
	'  missing  列出缺失译文并写入 missing.txt',
	'  update   本地刷新部署清单并按需同步入口',
	'  auto on|off  授权或关闭自动翻译（可能计费）',
	'  model [current|provider/id]  选择翻译模型',
].join('\n');

export function registerZh(pi, { mode, state, source, extension = {} }) {
	const native = mode === 'native';
	const modeLine = native
		? '中文模式｜原生扩展（pi 自动加载）：本会话不重写官方模块'
		: '中文模式｜pi-zh 运行时：已在内存中重写官方模块';
	const notify = (ctx, text, type) => ctx.ui?.notify?.(text, type);

	function lines(ctx) {
		const info = state.info();
		const cache = `词典修订 ${info.dictRevision ? String(info.dictRevision).slice(0, 8) : '未知'}`;
		const scan = info.files ? `扫描 ${info.scanned}/${info.files} 文件，失败 ${info.failed}，缓存 ${info.cache}，待译 ${info.pending}` : `缓存 ${info.cache}，待译 ${info.pending}`;
		const out = [
			modeLine,
			`PI ${info.previous && info.previous !== info.version ? info.previous + ' → ' : ''}${info.version}｜${cache}${info.writable === false ? '｜索引只读' : ''}`,
			`汉化${state.settings.enabled ? '开' : '关'}｜自动翻译${state.settings.auto ? '开' : '关'}｜${state.settings.model || '跟随当前会话模型'}｜${scan}`,
			`数据目录 ${info.dir}`,
		];
		const dict = source ?? info.root;
		if (dict) out.push(`词典源 ${dict}`);
		if (state.degraded) out.push(`受限：${state.degraded}`);
		return out;
	}

	function status(ctx) {
		notify(ctx, lines(ctx).join('\n'));
	}

	async function translate(ctx) {
		if (!state.settings.auto) {
			return notify(ctx, '翻译需要显式授权：先执行 /zh auto on（使用模型可能计费），再用 /zh translate', 'warning');
		}
		if (state.degraded) return notify(ctx, state.degraded, 'warning');
		if (ctx.hasUI && typeof ctx.ui?.confirm === 'function') {
			const ok = await ctx.ui.confirm('调用模型翻译界面文案？', `将使用 ${state.settings.model || '当前会话模型'} 翻译最多 ${BATCH} 条静态 UI 英文，可能产生费用。只发送待译文案，不发送代码、会话或工具数据。`, { blockedKind: 'permission' });
			if (!ok) return notify(ctx, '已取消，未调用模型');
		}
		let text;
		try { text = await state.translate(ctx); } catch { text = TRANSLATION_FAILURE; }
		const suffix = native ? '；重启 pi-zh.cmd 后生效' : '';
		notify(ctx, /失败/.test(text) ? text : text + suffix, /失败/.test(text) ? 'warning' : 'info');
	}

	async function settingsPanel(ctx) {
		const chooses = () => {
			const info = state.info();
			const options = [
				`汉化：${state.settings.enabled ? '开' : '关'}（切换）`,
				`自动翻译授权：${state.settings.auto ? '开' : '关'}（切换，可能计费）`,
				`翻译模型：${state.settings.model || '跟随当前会话模型'}（选择）`,
				`词典源：${source ?? info.root ?? '未知'}`,
				`数据目录：${info.dir}`,
				`字典项 ${info.cache}｜待译 ${info.pending}｜词典修订 ${info.dictRevision ? String(info.dictRevision).slice(0, 8) : '未知'}`,
			];
			if (!state.degraded) options.push('重建扫描索引');
			options.push('重新读取设置与缓存', '完成');
			return options;
		};
		if (!ctx.hasUI) return notify(ctx, lines(ctx).join('\n'));
		for (;;) {
			const choice = await ctx.ui.select('汉化设置', chooses());
			if (!choice || choice === '完成') return;
			if (choice.startsWith('汉化：')) {
				state.configure({ enabled: !state.settings.enabled });
				notify(ctx, `汉化已${state.settings.enabled ? '开启' : '关闭'}${native ? '，pi-zh.cmd 下次启动生效（原生模式不重写模块）' : '，重启完全生效'}`, 'info');
			} else if (choice.startsWith('自动翻译授权：')) {
				state.configure({ auto: !state.settings.auto });
				notify(ctx, state.settings.auto ? '已授权自动翻译：下次启动可能计费；立即翻译用 /zh translate' : '已关闭自动翻译，后续不再请求模型', 'info');
			} else if (choice.startsWith('翻译模型：')) await pickModel(ctx);
			else if (choice === '重建扫描索引' && !state.degraded) notify(ctx, scanText(state.scan(true)));
			else if (choice === '重新读取设置与缓存') {
				const result = state.reload();
				notify(ctx, `已重新读取：汉化${state.settings.enabled ? '开' : '关'}，自动翻译${state.settings.auto ? '开' : '关'}，缓存 ${result.cache}，待译 ${result.pending}`);
			}
		}
	}

	async function pickModel(ctx) {
		const models = (ctx.modelRegistry?.getAvailable?.() ?? []).map(m => `${m.provider}/${m.id}`);
		const choice = await ctx.ui.select('选择翻译模型', ['current', ...models]);
		if (!choice) return;
		if (choice !== 'current' && !models.includes(choice)) return notify(ctx, '翻译模型不可用', 'warning');
		state.configure({ model: choice === 'current' ? '' : choice });
		notify(ctx, `翻译模型：${choice === 'current' ? '跟随当前会话模型' : choice}`);
	}

	function scanText(result) {
		return `重扫完成：扫描 ${result.scanned}/${result.files} 文件，失败 ${result.failed}，缓存 ${result.cache}，待译 ${result.pending}`;
	}

	function missing(ctx) {
		const groups = state.missing();
		const files = Object.keys(groups);
		const total = files.reduce((n, file) => n + groups[file].length, 0);
		if (!total) return notify(ctx, '未发现缺失译文');
		const report = files.map(file => `# ${file}\n${groups[file].map(text => `- ${text}`).join('\n')}`).join('\n\n');
		const file = join(state.info().dir, 'missing.txt');
		let saved = file;
		try {
			mkdirSync(state.info().dir, { recursive: true });
			writeFileSync(file, report, 'utf8');
		} catch { saved = '（写入失败）'; }
		const preview = groups[files[0]].slice(0, 2).map(text => `  · ${text}`).join('\n');
		notify(ctx, `${total} 条待译，分布在 ${files.length} 个文件\n${files[0]}：\n${preview}\n完整清单：${saved}`);
	}

	// /zh update 至少执行本地刷新：同步扩展入口、把词典修订与上游版本写回部署清单。
	// 不联网、不改官方文件、不碰别人部署的文件。
	function update(ctx) {
		const info = state.info();
		const out = [modeLine];
		let refreshed;
		if (native) {
			if (source && extension.dir) refreshed = refreshDeploy({ source, dir: extension.dir });
			if (refreshed?.ok) out.push(refreshed.changes.length ? `已本地刷新：\n- ${refreshed.changes.join('\n- ')}` : '无需刷新：入口与部署清单均为最新');
			else out.push(`未刷新：${refreshed?.reason === 'untracked' ? '扩展目录不是本工具部署的' : '词典源或扩展目录不可用'}`);
			out.push(`扩展目录 ${extension.dir ?? '未知'}｜部署时 PI ${extension.piVersion ?? '未知'}｜词典修订 ${info.dictRevision ? String(info.dictRevision).slice(0, 8) : '未知'}`);
			out.push('整包更新：在 pi-zh 仓库运行 node tools/deploy-extension.mjs（--check 校验 / --uninstall 卸载）');
		} else {
			const before = info.pending;
			const scan = state.scan(true);
			out.push(`已重扫索引：扫描 ${scan.scanned}/${scan.files} 文件，失败 ${scan.failed}，待译 ${scan.pending}（原 ${before}）`);
			out.push(`词典源 ${source ?? info.root}｜词典修订 ${info.dictRevision ? String(info.dictRevision).slice(0, 8) : '未知'}｜上游 PI ${info.version}`);
			out.push('整包更新：git pull 后重启 pi-zh；本命令不改动官方文件');
		}
		notify(ctx, out.join('\n'));
	}

	pi.registerCommand('zh', {
		description: '中文面板：status / on / off / scan / translate / reload / settings / missing / update',
		async handler(args, ctx) {
			const command = (args ?? '').trim();
			try {
				if (command === 'status' || command === '') return status(ctx);
				if (command === 'on' || command === 'off') {
					state.configure({ enabled: command === 'on' });
					return notify(ctx, `汉化已${command === 'on' ? '开启' : '关闭'}${native ? '，pi-zh.cmd 下次启动生效（原生模式不重写模块）' : '，重启完全生效'}`);
				}
				if (command === 'scan') return notify(ctx, scanText(state.scan(true)));
				if (command === 'translate') return translate(ctx);
				if (command === 'reload') {
					const result = state.reload();
					const changed = [result.settings && '设置已更新', result.cacheAdded ? `新增缓存 ${result.cacheAdded} 条` : '无新增缓存'].filter(Boolean).join('，');
					return notify(ctx, `${changed}；缓存 ${result.cache}，待译 ${result.pending}${native ? '' : '。已注入模块需重启生效'}`);
				}
				if (command === 'settings') return settingsPanel(ctx);
				if (command === 'missing') return missing(ctx);
				if (command === 'update') return update(ctx);
				if (command === 'auto on' || command === 'auto off') {
					state.configure({ auto: command === 'auto on' });
					return notify(ctx, command === 'auto on'
						? '已授权自动翻译：下次启动可能计费；立即翻译用 /zh translate'
						: '已关闭自动翻译，后续不再请求模型');
				}
				if (command === 'model' || command.startsWith('model ')) {
					if (!ctx.hasUI) return notify(ctx, '无界面模式无法选择模型，请用 /zh model provider/id', 'warning');
					const target = command.slice(6).trim();
					if (!target) return pickModel(ctx);
					const models = ctx.modelRegistry.getAvailable().map(m => `${m.provider}/${m.id}`);
					if (target !== 'current' && !models.includes(target)) return notify(ctx, '翻译模型不可用', 'warning');
					state.configure({ model: target === 'current' ? '' : target });
					return notify(ctx, `翻译模型：${target === 'current' ? '跟随当前会话模型' : target}`);
				}
				if (['help', '-h', '--help', '?'].includes(command)) return notify(ctx, HELP);
				return notify(ctx, `未知子命令。“${command}”\n${HELP}`);
			} catch (error) {
				notify(ctx, `操作失败：${error instanceof Error ? error.message : String(error)}`, 'warning');
			}
		},
	});
}
