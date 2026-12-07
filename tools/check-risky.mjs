// 安全检查：找出「同时参与 ===/case 比较」的候选文案，这些字符串落到词典里可能改坏逻辑。
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = "package";
const data = JSON.parse(readFileSync("ui-strings.json", "utf8"));

const files = [];
(function walk(dir) {
	for (const entry of readdirSync(dir)) {
		const p = join(dir, entry);
		const st = statSync(p);
		if (st.isDirectory()) {
			if (entry === "bundle" || entry === "docs" || entry === "examples" || entry === "schemas") continue;
			walk(p);
		} else if (p.endsWith(".js")) {
			files.push([relative(ROOT, p), readFileSync(p, "utf8")]);
		}
	}
})(ROOT);

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const risky = [];
for (const rec of data.strings) {
	const v = rec.value;
	const lit = JSON.stringify(v);
	const q = esc(lit);
	const pats = [new RegExp(`===\\s*${q}`), new RegExp(`!==\\s*${q}`), new RegExp(`case\\s+${q}`)];
	const where = [];
	for (const [file, code] of files) {
		if (pats.some(p => p.test(code))) where.push(file);
	}
	if (where.length) risky.push({ value: v, files: where.slice(0, 4) });
}
risky.sort((a, b) => a.value.localeCompare(b.value));
console.log(risky.map(r => `${JSON.stringify(r.value)}  <-  ${r.files.join(", ")}`).join("\n"));
console.log(`\nrisky: ${risky.length} / ${data.strings.length}`);
