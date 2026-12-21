export default function zh(pi) {
	const state = globalThis[Symbol.for('pi-zh.runtime')];
	if (!state) throw Error('请通过 pi-zh 运行时启动');
	let busy = false, started = false;
	async function translate(ctx) {
		if (busy) return ctx.ui.notify('翻译进行中');
		busy = true;
		try { ctx.ui.notify(await state.translate(ctx)); }
		catch { ctx.ui.notify('翻译失败，继续使用本地词典和缓存', 'warning'); }
		finally { busy = false; }
	}
	pi.on('session_start', async (_, ctx) => {
		if (started || ctx.mode !== 'tui' || !ctx.hasUI || !state.settings.enabled || !state.settings.auto) return;
		started = true;
		// Never block PI initialization on network latency.
		if (state.pending().length) void translate(ctx).catch(() => {});
	});
	pi.registerCommand('zh', {
		description: '中文运行时管理 · status / scan / translate / on / off / auto on|off / model [current|provider/id]',
		async handler(args, ctx) {
			const command = args.trim();
			try {
				if (command === 'translate') return translate(ctx);
				if (command === 'scan') state.scan(true);
				else if (['on', 'off'].includes(command)) state.configure({ enabled: command === 'on' });
				else if (['auto on', 'auto off'].includes(command)) state.configure({ auto: command === 'auto on' });
				else if (command === 'model' || command.startsWith('model ')) {
					const models = ctx.modelRegistry.getAvailable().map(m => `${m.provider}/${m.id}`);
					const choice = command.slice(6).trim() || await ctx.ui.select('选择翻译模型', ['current', ...models]);
					if (!choice) return;
					if (choice !== 'current' && !models.includes(choice)) return ctx.ui.notify('翻译模型不可用', 'warning');
					state.configure({ model: choice === 'current' ? '' : choice });
				} else if (command && command !== 'status') return ctx.ui.notify('/zh status | scan | translate | on | off | auto on|off | model [current|provider/id]');
				ctx.ui.notify(state.status() + (command === 'auto on' ? '。下次启动可能计费，立即翻译用 /zh translate' : ['on', 'off'].includes(command) ? '，重启完全生效' : ''));
			} catch { ctx.ui.notify('操作失败，请检查缓存目录和模型配置', 'warning'); }
		},
	});
}
