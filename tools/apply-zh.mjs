// 生成汉化产物：把 package/ 里的目标 .js 文件按词典做字面量替换。
// - 源文件从 orig/（快照）读取，保证可重复执行
// - 词典：dict/*.json（全局）、scoped/*.json（按文件）、fragments.json（原文片段替换）
// - 安全检查：同时参与 ===/!==/case 比较的文案，禁止全局替换
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from "node:fs";
import { join, relative, dirname, sep } from "node:path";
import { scanLiterals } from "./lib/scanner.mjs";

const PKG = "package";
const ORIG = "orig";

const ROOTS = [
	"dist/modes/interactive",
	"dist/cli",
	"dist/main.js",
	"dist/config.js",
	"dist/package-manager-cli.js",
	"dist/extensions/mcp/cli.js",
	"dist/core/slash-commands.js",
	"dist/core/keybindings.js",
	"node_modules/@earendil-works/pi-tui/dist/components",
	"node_modules/@earendil-works/pi-tui/dist/keybindings.js",
	"node_modules/@earendil-works/pi-tui/dist/alt-screen-search.js",
	"node_modules/@earendil-works/pi-tui/dist/tui-alt-screen.js",
	"node_modules/@earendil-works/pi-tui/dist/autocomplete.js",
];

// 不汉化：含逻辑标签的报 bug 流程、主题/调色板文档、LaTeX 命令表、调试输出
const EXCLUDES = [
	"dist/modes/interactive/bug-report.js",
	"dist/modes/interactive/theme/theme-tokens.js",
	"dist/modes/interactive/theme/theme-schema.js",
	"dist/modes/interactive/components/armin.js",
	"dist/modes/interactive/components/easter-egg-3d.js",
	"dist/modes/interactive/components/easter-egg-radius.js",
	"node_modules/@earendil-works/pi-tui/dist/latex.js",
	"node_modules/@earendil-works/pi-tui/dist/terminal-image.js",
	"node_modules/@earendil-works/pi-tui/dist/tui-main-screen.js",
	"node_modules/@earendil-works/pi-tui/dist/components/editor.js",
];

const norm = p => p.split(sep).join("/");

function walk(dir, files = []) {
	if (!existsSync(dir)) return files;
	const st = statSync(dir);
	if (st.isFile()) {
		if (dir.endsWith(".js") && !dir.endsWith(".map")) files.push(norm(dir));
		return files;
	}
	for (const entry of readdirSync(dir)) walk(join(dir, entry), files);
	return files;
}

const targets = ROOTS.flatMap(r => walk(join(PKG, r)))
	.map(f => norm(relative(PKG, f)))
	.filter(f => !EXCLUDES.includes(f));

// ---- 词典 ----
const dict = new Map();
const conflicts = [];
for (const file of readdirSync("dict").filter(f => f.endsWith(".json")).sort()) {
	for (const [en, zh] of Object.entries(JSON.parse(readFileSync(join("dict", file), "utf8")))) {
		if (dict.has(en) && dict.get(en) !== zh) conflicts.push({ en, a: dict.get(en), b: zh, file });
		dict.set(en, zh);
	}
}
if (conflicts.length) {
	console.error("DICT CONFLICTS", JSON.stringify(conflicts, null, 1));
	process.exit(1);
}

const scoped = new Map(); // file -> Map(en -> zh)
if (existsSync("scoped")) {
	for (const file of readdirSync("scoped").filter(f => f.endsWith(".json"))) {
		const data = JSON.parse(readFileSync(join("scoped", file), "utf8"));
		for (const [path, entries] of Object.entries(data)) {
			const m = scoped.get(norm(path)) ?? new Map();
			for (const [en, zh] of Object.entries(entries)) m.set(en, zh);
			scoped.set(norm(path), m);
		}
	}
}

const fragments = [];
for (const f of ["fragments.json", "fragments-help.json"]) {
	if (existsSync(f)) fragments.push(...JSON.parse(readFileSync(f, "utf8")));
}

// ---- 读原始文件 ----
const sources = new Map();
for (const rel of targets) {
	const fromOrig = join(ORIG, rel);
	if (!existsSync(fromOrig)) {
		console.error(`MISSING SNAPSHOT: ${rel}（先跑 node tools/snapshot.mjs）`);
		process.exit(1);
	}
	sources.set(rel, readFileSync(fromOrig, "utf8"));
}

// ---- 风险值：出现在 ===/!==/case 比较里的文案 ----
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const risky = new Map(); // value -> files[]
for (const [rel, code] of sources) {
	for (const lit of scanLiterals(code)) {
		if (lit.interpolated) continue;
		const q = esc(JSON.stringify(lit.value));
		const pats = [`===\\s*${q}`, `!==\\s*${q}`, `case\\s+${q}`];
		if (pats.some(p => new RegExp(p).test(code))) {
			const arr = risky.get(lit.value) ?? [];
			arr.push(rel);
			risky.set(lit.value, arr);
		}
	}
}

// ---- 应用 ----
const report = { files: 0, literals: 0, globalHits: 0, scopedHits: 0, fragments: 0, rejectedRisky: [], missingFragments: [], unusedDict: [], perFile: {} };

for (const [rel, source] of sources) {
	let code = source;
	const literals = scanLiterals(code);
	const edits = [];
	const localDict = scoped.get(rel) ?? new Map();

	const tryTranslate = (lit, table, kind) => {
		const zh = table.get(lit.value);
		if (zh === undefined) return false;
		// 全局条目：任何目标文件里参与比较就拒绝；文件内条目：仅当本文件参与比较才拒绝
		const comparedIn = risky.get(lit.value);
		if (comparedIn && (kind === "global" || comparedIn.includes(rel))) {
			report.rejectedRisky.push({ file: rel, value: lit.value, kind, comparedIn });
			return false;
		}
		edits.push({ start: lit.start, end: lit.end, text: JSON.stringify(zh) });
		if (kind === "global") report.globalHits++;
		else report.scopedHits++;
		return true;
	};

	for (const lit of literals) {
		if (lit.interpolated) continue;
		if (lit.quote === '"' && lit.next === ":") continue; // 键位置
		if (!tryTranslate(lit, localDict, "scoped")) tryTranslate(lit, dict, "global");
	}

	edits.sort((a, b) => b.start - a.start);
	for (const e of edits) code = code.slice(0, e.start) + e.text + code.slice(e.end);

	// 片段补丁（模板拼接、无插值的局部替换）
	for (const frag of fragments) {
		// 片段里的 file 可能带 package/ 前缀（help-lines 生成），统一按包内相对路径比较
		const fragFile = frag.file ? norm(frag.file).replace(/^package\//, "") : null;
		if (fragFile && fragFile !== rel) continue;
		if (!code.includes(frag.find)) {
			if (frag.optional) continue;
			report.missingFragments.push({ file: rel, find: frag.find });
			continue;
		}
		const parts = code.split(frag.find);
		code = parts.join(frag.replace);
		report.fragments += parts.length - 1;
	}

	if (edits.length || code !== source) {
		writeFileSync(join(PKG, rel), code);
		report.files++;
		report.literals += edits.length;
		report.perFile[rel] = edits.length;
	}
}

// ---- 语法校验：改完的文件必须仍能被 node 解析 ----
const { execFileSync } = await import("node:child_process");
const { mkdtempSync } = await import("node:fs");
const tmpDir = mkdtempSync(join("C:/Users/1/AppData/Local/Temp/opencode/pi-zh", "syntax-"));
const syntaxErrors = [];
for (const rel of Object.keys(report.perFile)) {
	const tmp = join(tmpDir, "check.mjs");
	writeFileSync(tmp, readFileSync(join(PKG, rel), "utf8"));
	try {
		execFileSync(process.execPath, ["--check", tmp], { stdio: "pipe" });
	} catch (error) {
		syntaxErrors.push({ file: rel, message: String(error.stderr ?? error).split("\n").slice(0, 6).join(" | ") });
	}
}
report.syntaxErrors = syntaxErrors;

// 统计未命中的词典条目
const allValues = new Set();
for (const source of sources.values()) {
	for (const lit of scanLiterals(source)) if (!lit.interpolated) allValues.add(lit.value);
}
for (const en of dict.keys()) if (!allValues.has(en)) report.unusedDict.push(en);

writeFileSync("patch-report.json", JSON.stringify(report, null, 1));
console.log(JSON.stringify({
	filesTouched: report.files,
	literalReplacements: report.literals,
	globalHits: report.globalHits,
	scopedHits: report.scopedHits,
	fragmentReplacements: report.fragments,
	rejectedRisky: report.rejectedRisky.length,
	missingFragments: report.missingFragments.length,
	unusedDict: report.unusedDict.length,
	syntaxErrors: report.syntaxErrors.length,
}, null, 1));
if (report.syntaxErrors.length) {
	console.error("SYNTAX ERRORS", JSON.stringify(report.syntaxErrors, null, 1));
	process.exit(1);
}
if (report.rejectedRisky.length) console.log("rejectedRisky:", JSON.stringify(report.rejectedRisky.slice(0, 10), null, 1));
if (report.missingFragments.length) console.log("missingFragments:", JSON.stringify(report.missingFragments.slice(0, 10), null, 1));
if (report.unusedDict.length) console.log("unusedDict sample:", JSON.stringify(report.unusedDict.slice(0, 20)));
