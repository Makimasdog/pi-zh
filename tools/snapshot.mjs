// 把 package/ 里需要打补丁的 .js 原文件快照到 orig/，供 apply-zh.mjs 反复还原基线。
// 只在首次拉包后跑一次；上游换版本时重跑即可。
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync, mkdirSync } from "node:fs";
import { join, relative, dirname, sep } from "node:path";

const PKG = "package";
const ORIG = "orig";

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
const EXCLUDES = [
	"dist/modes/interactive/bug-report.js",
	"dist/modes/interactive/theme/theme-tokens.js",
	"dist/modes/interactive/theme/theme-schema.js",
	"dist/modes/interactive/components/armin.js",
	"dist/modes/interactive/components/easter-egg-3d.js",
	"node_modules/@earendil-works/pi-tui/dist/latex.js",
	"node_modules/@earendil-works/pi-tui/dist/terminal-image.js",
	"node_modules/@earendil-works/pi-tui/dist/tui-main-screen.js",
	"node_modules/@earendil-works/pi-tui/dist/components/editor.js",
];

const norm = p => p.split(sep).join("/");

function walk(dir, files = []) {
	if (!existsSync(dir)) return files;
	if (statSync(dir).isFile()) {
		if (dir.endsWith(".js") && !dir.endsWith(".map")) files.push(dir);
		return files;
	}
	for (const entry of readdirSync(dir)) walk(join(dir, entry), files);
	return files;
}

let count = 0;
for (const root of ROOTS) {
	for (const file of walk(join(PKG, root))) {
		const rel = norm(relative(PKG, file));
		if (EXCLUDES.includes(rel)) continue;
		const dst = join(ORIG, rel);
		mkdirSync(dirname(dst), { recursive: true });
		writeFileSync(dst, readFileSync(file));
		count++;
	}
}
console.log(`snapshot: ${count} files -> ${ORIG}/`);
