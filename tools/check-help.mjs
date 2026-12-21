// 校验各命令 --help 已汉化：中文必须出现，关键英文不得残留。
import { execFileSync } from "node:child_process";

import { cli as CLI, cwd, env } from "./runtime-fixture.mjs";
const CASES = [
	{ name: "main", args: ["--help"], must: ["用法：", "命令：", "选项：", "内置工具名：", "环境变量："], mustNot: ["Usage:", "Commands:", "Options:", "Environment Variables:"] },
	{ name: "auth", args: ["auth", "--help"], must: ["用法：", "命令：", "其他选项："], mustNot: ["Usage:", "Other options:"] },
	{ name: "mcp", args: ["mcp", "--help"], must: ["用法：", "命令：", "其他选项："], mustNot: ["Usage:", "Other options:"] },
	{ name: "install", args: ["install", "--help"], must: ["用法：", "选项：", "示例："], mustNot: ["Usage:", "Examples:"] },
	{ name: "remove", args: ["remove", "--help"], must: ["用法：", "别名："], mustNot: ["Usage:", "Alias:"] },
	{ name: "config", args: ["config", "--help"], must: ["用法：", "选项："], mustNot: ["Usage:", "Options:"] },
	{ name: "update", args: ["update", "--help"], must: ["用法：", "选项：", "简写："], mustNot: ["Usage:", "Short forms:"] },
	{ name: "list", args: ["list", "--help"], must: ["用法：", "选项："], mustNot: ["Usage:", "Options:"] },
];

let failed = 0;
for (const c of CASES) {
	let out = "";
	try {
		out = execFileSync(process.execPath, [CLI, ...c.args], { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
	} catch (e) {
		failed++;
		out = String(e.stdout ?? "") + String(e.stderr ?? "");
	}
	const missing = c.must.filter(w => !out.includes(w));
	const leftover = c.mustNot.filter(w => out.includes(w));
	if (missing.length || leftover.length) failed++;
	console.log(
		`${missing.length === 0 && leftover.length === 0 ? "PASS" : "FAIL"}  ${c.name}` +
		(missing.length ? `  缺:${missing.join(",")}` : "") +
		(leftover.length ? `  残留:${leftover.join(",")}` : ""),
	);
}
console.log(failed === 0 ? "\nALL PASS" : `\n${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
