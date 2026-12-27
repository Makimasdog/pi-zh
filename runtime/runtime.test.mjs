import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cwd, env } from '../tools/runtime-fixture.mjs';
import { inspect, valid } from './catalog.mjs';
import { runtime } from './state.mjs';
import extension from './extension.js';

test('翻译只作用于 UI，保留逻辑值、命令、比较和原始表达式', () => {
	const source = `import 'Auto-compact';
const a = {"Auto-compact": 1, id: "Auto-compact", value: "Auto-compact", label: "Auto-compact"};
if (a.id === "Auto-compact") pi.registerCommand("Auto-compact", {});
switch (a.id) { case "Auto-compact": break; }
ui.notify(\`New window \${fn({secret: 1})} of \${total}\`);`;
	const { code, pending } = inspect('dist/main.js', source, { 'New window {0} of {1}': '新窗口 {0} 共 {1}' });
	assert.equal(code, source.replace('label: "Auto-compact"', 'label: "自动压缩"').replace('New window ', '新窗口 ').replace(' of ', ' 共 '));
	assert.deepEqual(pending, []);
});

test('拒绝占位符丢失、重排、控制字符和模板注入', () => {
	for (const s of ['中文', '中文 {1}{0}', '中文 {0}{1}{1}', '中文 {0}{1}`', '中文 {0}{1}${run()}', '中文 {0}{1}\x1b[0m', '中文 {0}{1}\u202e', '中文 {0}{1}\\'])
		assert.equal(valid('New window {0} of {1}', s), false);
	assert.equal(inspect('dist/main.js', 'ui.notify("New window");', { 'New window': '中文"); run();//' }).code, 'ui.notify("中文\\"); run();//");');
});

test('模拟 PI 扩展、首次授权、模型切换、升级增量、缓存命中、离线和错误回退', async t => {
	const old = process.env.PI_OFFLINE;
	delete process.env.PI_OFFLINE;
	t.after(() => {
		if (old === undefined) delete process.env.PI_OFFLINE;
		else process.env.PI_OFFLINE = old;
		delete globalThis[Symbol.for('pi-zh.runtime')];
	});
	const dir = env.PI_ZH_HOME;
	const manifest = version => writeFileSync(join(cwd, 'package.json'), JSON.stringify({ name: '@earendil-works/pi-coding-agent', version }));
	manifest('1.10.0');
	mkdirSync(join(cwd, 'dist'));
	writeFileSync(join(cwd, 'dist/cli.js'), '');
	writeFileSync(join(cwd, 'dist/config.js'), 'const path = "Private project file";');
	const main = join(cwd, 'dist/main.js');
	writeFileSync(main, 'ui.notify(`New item ${secret}`);');
	const calls = [], notices = [];
	const chosen = { provider: 'mock', id: 'test/model' };
	const ctx = { mode: 'tui', hasUI: true, model: { id: 'current' }, sessionManager: { history: 'Private history' },
		ui: { notify: text => notices.push(text), select: async () => 'mock/test/model' },
		modelRegistry: { getAvailable: () => [chosen], find: (p, id) => p === 'mock' && id === chosen.id ? chosen : undefined,
			async complete(model, context) {
				calls.push({ model, context });
				return { content: [{ type: 'text', text: JSON.stringify([calls.length === 1 ? '新项目 {0}' : '新增按钮']) }] };
			} },
	};
	function start() {
		const state = runtime(cwd, dir);
		globalThis[Symbol.for('pi-zh.runtime')] = state;
		let cmd, event;
		extension({ registerCommand(name, c) { assert.equal(name, 'zh'); cmd = c.handler; }, on(name, fn) { assert.equal(name, 'session_start'); event = fn; } });
		return { state, command: arg => cmd(arg, ctx), startup: () => event({}, ctx),
			load: () => state.load(pathToFileURL(main).href, {}, () => ({ format: 'module', source: readFileSync(main, 'utf8') })).source };
	}
	let app = start();
	await app.startup();
	await app.command('translate');
	await app.command('auto on');
	assert.equal(calls.length, 0);
	await app.command('translate');
	assert.equal(calls[0].model, ctx.model);
	assert.deepEqual(Object.keys(calls[0].context), ['systemPrompt', 'messages']);
	assert.equal(calls[0].context.messages.length, 1);
	assert.equal(calls[0].context.messages[0].content, '["New item {0}"]');
	await app.command('model');
	app = start();
	await app.startup();
	assert.match(app.state.status(), /扫描 0\/2/);
	assert.equal(app.load(), 'ui.notify(`新项目 ${secret}`);');
	assert.equal(calls.length, 1);
	manifest('1.11.0');
	writeFileSync(main, 'ui.notify(`New item ${secret}`); ui.notify("New button");');
	app = start();
	assert.match(app.state.status(), /1.10.0 → 1.11.0.*扫描 1\/2/);
	process.env.PI_OFFLINE = '1';
	await app.startup();
	assert.equal(calls.length, 1);
	delete process.env.PI_OFFLINE;
	app = start();
	await app.startup();
	assert.equal(calls[1].model, chosen);
	assert.equal(calls[1].context.messages[0].content, '["New button"]');
	assert.match(start().load(), /新增按钮/);
	await app.command('off');
	assert.equal(start().load(), readFileSync(main, 'utf8'));
	await app.command('on');
	writeFileSync(join(dir, 'translations.json'), '{broken');
	ctx.modelRegistry.complete = async () => { throw Error('secret'); };
	app = start();
	const notified = Promise.withResolvers();
	ctx.ui.notify = text => { notices.push(text); notified.resolve(); };
	await app.startup();
	await notified.promise;
	assert.match(notices.at(-1), /翻译失败/);
	assert.doesNotMatch(notices.at(-1), /secret/);
	assert.equal(app.load(), readFileSync(main, 'utf8'));
	await app.command('auto off');
	assert.equal(start().state.settings.auto, false);
});
