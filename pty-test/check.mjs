// 在真实 ConPTY 里跑汉化后的 pi，逐个界面截图并断言中文出现、关键英文消失。
import { createRequire } from "node:module";
import { cli, cwd, env } from "../tools/runtime-fixture.mjs";
const pty = createRequire(import.meta.url)("@lydell/node-pty");

const chunks = [];
const child = pty.spawn(process.execPath, [cli, "--no-extensions", "--no-skills", "--no-session", "--offline"], {
	name: "xterm-256color",
	cols: 120,
	rows: 55,
	cwd,
	env: { ...env, TERM: "xterm-256color", OPENAI_API_KEY: "invalid-pty-test-only" },
});
child.onData(d => chunks.push(d));

const sleep = ms => new Promise(r => setTimeout(r, ms));
const strip = t =>
	t.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "")
		.replace(/\x1b\][^\x07]*\x07/g, "")
		.replace(/\x1b[()][0-9A-B]/g, "");
const mark = () => chunks.length;
const since = i => strip(chunks.slice(i).join(""));

const shots = {};
const clearEditor = async () => {
	child.write("\x1b");
	await sleep(900);
	child.write("\x03");
	await sleep(900);
};
const run = async (label, keys, wait = 6000) => {
	const m = mark();
	child.write(keys);
	await sleep(wait);
	shots[label] = since(m);
	await clearEditor();
};

await sleep(18000);
// Cold starts can take longer when other checks run concurrently.
for (let i = 0; i < 80 && !since(0).includes("Pi 能介绍自己的功能"); i++) await sleep(250);
shots.home = since(0);

await run("zh", "/zh status\r", 2000);
await run("settings", "/settings\r", 2500);
await run("hotkeys", "/hotkeys\r", 2000);
await run("model", "/model\r", 3000);
await run("name", "/name 测试会话\r", 2000);

// 斜杠命令自动补全放最后（会往输入框留字）
const m = mark();
child.write("/");
await sleep(4000);
shots.slash = since(m);

child.write("\x1b");
await sleep(800);
child.write("\x03\x03");
await sleep(2000);
child.kill();

if (process.env.PI_ZH_DEBUG) for (const [name, text] of Object.entries(shots)) console.log(name, text.slice(-1200));

const all = Object.values(shots).join("\n");
const checks = [
	["运行时扩展", "中文模式｜pi-zh 运行时", shots.zh],
	["首页提示", "查看完整启动帮助"],
	["首页 onboarding", "Pi 能介绍自己的功能"],
	["设置项标签", "自动压缩"],
	["设置项描述", "上下文过大时自动压缩"],
	["设置搜索提示", "输入搜索"],
	["斜杠命令描述", "打开设置菜单"],
	["快捷键表项", "循环切换模型", shots.hotkeys],
	["模型选择器", "模型名称："],
	["模型选择器提示", "设为默认"],
	["斜杠补全项", "浏览会话树"],
	["会话命名", "会话名称已设置"],
];
const leftovers = ["Auto-compact", "Type to search", "Open settings menu", "Send message", "Keyboard Shortcuts", "Cycle models"];
let fail = 0;
for (const [label, word, output = all] of checks) {
	const ok = output.includes(word);
	if (!ok) fail++;
	console.log(`${ok ? "PASS" : "FAIL"}  ${label}: ${word}`);
}
for (const word of leftovers) if (all.includes(word)) fail++;
for (const word of leftovers) console.log(`${all.includes(word) ? "STILL-EN" : "GONE    "}  ${word}`);
console.log(`\n${fail === 0 ? "ALL PASS" : `${fail} FAILED`}`);
process.exit(fail === 0 ? 0 : 1);
