// 帮助文本工具：
//   node tools/help-lines.mjs dump   把各命令的 --help 源模板按行导出到 help/en/<name>.txt
//   node tools/help-lines.mjs build  用 help/zh/<name>.txt 逐行对照，生成 fragments-help.json
// 行数必须严格一致；zh 文件里写 @@KEEP@@ 表示保留原行不变。
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { scanLiterals } from "./lib/scanner.mjs";

const TARGETS = [
	{ file: "package/dist/cli/args.js", name: "main", marker: "[options] [--]" },
	{ file: "package/dist/cli/auth-command.js", name: "auth", marker: "pi auth login" },
	{ file: "package/dist/extensions/mcp/cli.js", name: "mcp", marker: "Configure and check MCP servers" },
	{ file: "package/dist/package-manager-cli.js", name: "install", marker: "Install a package and add it to settings." },
	{ file: "package/dist/package-manager-cli.js", name: "remove", marker: "Remove a package and its source from settings." },
	{ file: "package/dist/package-manager-cli.js", name: "config", marker: "Open the resource configuration TUI" },
	{ file: "package/dist/package-manager-cli.js", name: "update", marker: "Update pi, installed packages, or model catalogs." },
	{ file: "package/dist/package-manager-cli.js", name: "list", marker: "List installed packages from user and project settings." },
];

function findTemplate(file, marker) {
	const code = readFileSync(file.startsWith("package/") ? `orig/${file.slice(8)}` : file, "utf8");
	const hits = scanLiterals(code)
		.filter(l => l.quote === "`")
		.map(l => ({ ...l, text: code.slice(l.start + 1, l.end - 1) }))
		.filter(l => l.text.includes("Usage:") && l.text.includes(marker));
	if (hits.length !== 1) throw new Error(`${file} :: ${marker} 命中 ${hits.length} 段（应为 1）`);
	return { code, ...hits[0] };
}

const mode = process.argv[2] ?? "dump";

if (mode === "dump") {
	mkdirSync("help/en", { recursive: true });
	for (const t of TARGETS) {
		const { text } = findTemplate(t.file, t.marker);
		const lines = text.split("\n");
		writeFileSync(`help/en/${t.name}.txt`, lines.join("\n") + "\n");
		console.log(`${t.name}: ${lines.length} 行  <- ${t.file}`);
	}
} else if (mode === "build") {
	const fragments = [];
	const problems = [];
	for (const t of TARGETS) {
		const en = readFileSync(`help/en/${t.name}.txt`, "utf8").replace(/\n$/, "");
		const zhPath = `help/zh/${t.name}.txt`;
		if (!existsSync(zhPath)) {
			problems.push(`${t.name}: 缺少 ${zhPath}`);
			continue;
		}
		const zh = readFileSync(zhPath, "utf8").replace(/\n$/, "");
		const enLines = en.split("\n");
		const zhLines = zh.split("\n");
		if (enLines.length !== zhLines.length) {
			problems.push(`${t.name}: 行数不一致 en=${enLines.length} zh=${zhLines.length}`);
			continue;
		}
		// 未翻译的行（@@KEEP@@）保留原行，避免把英文固化进产物
		let untranslated = 0;
		const merged = zhLines.map((line, i) => {
			if (line.trim() === "@@KEEP@@") { untranslated++; return enLines[i]; }
			return line;
		});
		const { code } = findTemplate(t.file, t.marker);
		const find = code.slice(code.indexOf(en.split("\n")[0])); // 占位，下面用精确文本
		void find;
		const enText = en;
		const zhText = merged.join("\n");
		fragments.push({ file: t.file, find: enText, replace: zhText });
		console.log(`${t.name}: ${enLines.length} 行，保留原样 ${untranslated} 行`);
	}
	if (problems.length) {
		console.error("HELP BUILD FAILED\n" + problems.join("\n"));
		process.exit(1);
	}
	writeFileSync("fragments-help.json", JSON.stringify(fragments, null, 1) + "\n");
	console.log(`fragments-help.json: ${fragments.length} 段`);
} else {
	console.error("用法：node tools/help-lines.mjs [dump|build]");
	process.exit(1);
}
