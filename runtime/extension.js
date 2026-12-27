import { registerZh, TRANSLATION_FAILURE } from './zh-panel.mjs';

// Injected by pi-zh.cmd (cli.mjs passes -e runtime/extension.js). The same /zh
// implementation is used by the native extension (ext/index.js) so both modes
// answer with identical text and share one dictionary.
export default function zh(pi) {
	const state = globalThis[Symbol.for('pi-zh.runtime')];
	if (!state) throw Error('请通过 pi-zh 运行时启动');
	registerZh(pi, { mode: 'runtime', state, source: state.root });
	let started = false;
	pi.on('session_start', (_, ctx) => {
		// Translation only after an explicit /zh auto on, and only from a real TUI.
		if (started || ctx.mode !== 'tui' || !ctx.hasUI || !state.settings.enabled || !state.settings.auto) return;
		started = true;
		if (!state.pending().length) return;
		// Never block PI startup on network latency.
		state.translate(ctx).then(
			text => ctx.ui.notify(text),
			() => ctx.ui.notify(TRANSLATION_FAILURE, 'warning'),
		).catch(() => {});
	});
}
