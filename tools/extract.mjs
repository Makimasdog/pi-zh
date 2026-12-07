// 扫描 pi 包的 unbundled dist，导出待汉化的英文字符串清单。
// 用法：node tools/extract.mjs [--pkg <package 目录>] [--out <输出文件>]
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { scanLiterals } from "./lib/scanner.mjs";

const args = process.argv.slice(2);
const argOf = (name, fallback) => {
	const i = args.indexOf(name);
	return i >= 0 ? args[i + 1] : fallback;
};
const PKG = argOf("--pkg", "package");
const OUT = argOf("--out", "ui-strings.json");

// 只扫交互界面 + CLI 帮助/向导；core 里的业务错误信息按需后续另扫
const ROOTS = [
	"dist/modes/interactive",
	"dist/cli",
	"dist/main.js",
	"dist/config.js",
	"dist/core/slash-commands.js",
	"dist/core/keybindings.js",
	"node_modules/@earendil-works/pi-tui/dist/components",
	"node_modules/@earendil-works/pi-tui/dist/keybindings.js",
	"node_modules/@earendil-works/pi-tui/dist/alt-screen-search.js",
	"node_modules/@earendil-works/pi-tui/dist/tui-alt-screen.js",
	"node_modules/@earendil-works/pi-tui/dist/autocomplete.js",
];

const PATHLIKE = /^(\.{0,2}\/|\/|[A-Za-z]:\\|\w+:\/\/)/;
const IDENTISH = /^[A-Za-z0-9_$@./\\-]+$/;
const ANSI = /\x1b|\\u001b|\[[0-9;]*m/;

function walk(dir, files = []) {
	if (!existsSync(dir)) return files;
	const st0 = statSync(dir);
	if (st0.isFile()) {
		if (dir.endsWith(".js") && !dir.endsWith(".map")) files.push(dir);
		return files;
	}
	for (const entry of readdirSync(dir)) {
		const p = join(dir, entry);
		const st = statSync(p);
		if (st.isDirectory()) walk(p, files);
		else if (p.endsWith(".js") && !p.endsWith(".map")) files.push(p);
	}
	return files;
}

function looksLikeUiText(value) {
	if (value.length < 2 || value.length > 300) return false;
	if (!/[A-Za-z]{2}/.test(value)) return false;
	if (/\$\{\.\.\.\}/.test(value)) return false; // 带插值的模板先不进清单
	if (PATHLIKE.test(value.trim())) return false;
	if (ANSI.test(value)) return false;
	if (/^[a-z0-9-]+(\/[a-z0-9-]+)+$/.test(value)) return false; // 枚举值 a/b
	const hasSpace = /\s/.test(value.trim());
	const sentencePunct = /[.?!:]$/.test(value.trim());
	const capitalized = /^[A-Z][A-Za-z' -]+$/.test(value.trim());
	return hasSpace || sentencePunct || capitalized;
}

const files = ROOTS.flatMap(root => walk(join(PKG, root)));
const map = new Map();
let totalLiterals = 0;

for (const file of files) {
	const code = readFileSync(file, "utf8");
	const rel = relative(PKG, file).split(sep).join("/");
	for (const lit of scanLiterals(code)) {
		totalLiterals++;
		if (lit.interpolated) continue;
		if (lit.quote === '"' && lit.next === ":") continue; // 作为键的字符串
		if (lit.prev === "." || lit.prev === ":" && lit.next === "(") continue;
		if (!looksLikeUiText(lit.value)) continue;
		const key = lit.value;
		const rec = map.get(key) ?? { value: key, count: 0, files: {} };
		rec.count++;
		rec.files[rel] = (rec.files[rel] ?? 0) + 1;
		map.set(key, rec);
	}
}

const all = [...map.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
// 方便人工筛选：按文件聚合一份
const byFile = {};
for (const rec of all) {
	for (const [file, count] of Object.entries(rec.files)) {
		(byFile[file] ??= []).push({ value: rec.value, count });
	}
}

writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), totalLiterals, candidates: all.length, strings: all }, null, 1));

console.log(JSON.stringify({
	scannedFiles: files.length,
	totalLiterals,
	candidates: all.length,
	topFiles: Object.entries(byFile).map(([f, list]) => [f, list.length]).sort((a, b) => b[1] - a[1]).slice(0, 15),
}, null, 1));
