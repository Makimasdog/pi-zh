// 列出「含插值的模板字面量」里的英文片段 —— 词典替换覆盖不到的部分，需要片段补丁。
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { scanLiterals } from "./lib/scanner.mjs";

const PKG = "package";
const ROOTS = [
	"dist/modes/interactive",
	"dist/cli",
	"dist/main.js",
	"dist/core/slash-commands.js",
	"dist/core/keybindings.js",
	"node_modules/@earendil-works/pi-tui/dist/components",
	"node_modules/@earendil-works/pi-tui/dist/keybindings.js",
	"node_modules/@earendil-works/pi-tui/dist/alt-screen-search.js",
	"node_modules/@earendil-works/pi-tui/dist/tui-alt-screen.js",
];

const norm = p => p.split(sep).join("/");
function walk(dir, files = []) {
	if (!existsSync(dir)) return files;
	if (statSync(dir).isFile()) {
		if (dir.endsWith(".js") && !dir.endsWith(".map")) files.push(dir);
		return files;
	}
	for (const e of readdirSync(dir)) walk(join(dir, e), files);
	return files;
}

const seen = new Map();
for (const root of ROOTS) {
	for (const file of walk(join(PKG, root))) {
		const rel = norm(relative(PKG, file));
		const code = readFileSync(file, "utf8");
		for (const lit of scanLiterals(code)) {
			if (!lit.interpolated) continue;
			// 把 ${...} 拆掉，只看静态文本
			const parts = lit.raw.split("${...}").filter(p => /[A-Za-z]{3}/.test(p) && /\s/.test(p));
			for (const part of parts) {
				const text = part.replace(/\\n/g, "\\n").trim();
				if (text.length < 3 || text.length > 160) continue;
				const key = `${text}`;
				const rec = seen.get(key) ?? { text, files: new Set() };
				rec.files.add(rel);
				seen.set(key, rec);
			}
		}
	}
}

const list = [...seen.values()].sort((a, b) => b.files.size - a.files.size);
console.log(list.map(r => `- ${JSON.stringify(r.text)}  <- ${[...r.files].slice(0, 3).join(", ")}`).join("\n"));
console.log(`\ntotal: ${list.length}`);
