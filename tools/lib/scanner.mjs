// 极简 JS 词法扫描器：只做一件事 —— 找出源码里所有字符串字面量的精确位置和值。
// 不依赖外部 parser，避免给汉化流程引入额外依赖。
// 返回：[{ start, end, quote, raw, value, interpolated, prev, next }]
//   start/end 覆盖包括引号在内的整段字符区间
//   prev/next 是字面量前后最近的非空白字符（判断是否处于「键位置」「import 位置」）

const REGEX_PRECEDING = new Set([..."(,=:[!&|?{};+-*%~^<>"]);

function decode(raw) {
	let out = "";
	for (let i = 0; i < raw.length; i++) {
		const c = raw[i];
		if (c !== "\\") {
			out += c;
			continue;
		}
		const e = raw[++i];
		switch (e) {
			case "n": out += "\n"; break;
			case "t": out += "\t"; break;
			case "r": out += "\r"; break;
			case "b": out += "\b"; break;
			case "f": out += "\f"; break;
			case "v": out += "\v"; break;
			case "0": out += "\0"; break;
			case "x": out += String.fromCharCode(parseInt(raw.substr(i + 1, 2), 16)); i += 2; break;
			case "u":
				if (raw[i + 1] === "{") {
					const close = raw.indexOf("}", i);
					out += String.fromCodePoint(parseInt(raw.slice(i + 2, close), 16));
					i = close;
				} else {
					out += String.fromCharCode(parseInt(raw.substr(i + 1, 4), 16));
					i += 4;
				}
				break;
			case "\n": break;
			case "\r": if (raw[i + 1] === "\n") i++; break;
			case undefined: break;
			default: out += e;
		}
	}
	return out;
}

export function scanLiterals(code, { templates = true } = {}) {
	const out = [];
	const n = code.length;
	let i = 0;
	let prevSig = "";

	const nextSignificant = from => {
		for (let j = from; j < n; j++) {
			if (!/\s/.test(code[j])) return code[j];
		}
		return "";
	};

	while (i < n) {
		const ch = code[i];
		const ch2 = code[i + 1];

		if (ch === "/" && ch2 === "/") {
			while (i < n && code[i] !== "\n") i++;
			continue;
		}
		if (ch === "/" && ch2 === "*") {
			i += 2;
			while (i < n && !(code[i] === "*" && code[i + 1] === "/")) i++;
			i += 2;
			continue;
		}

		if (ch === '"' || ch === "'") {
			const start = i;
			i++;
			let raw = "";
			while (i < n) {
				if (code[i] === "\\") { raw += code[i] + code[i + 1]; i += 2; continue; }
				if (code[i] === ch) break;
				raw += code[i++];
			}
			const end = i + 1;
			i = end;
			out.push({
				start, end, quote: ch, raw,
				value: decode(raw),
				interpolated: false,
				prev: prevSig,
				next: nextSignificant(end),
			});
			prevSig = ch;
			continue;
		}

		if (ch === "`" && templates) {
			const start = i;
			i++;
			let raw = "";
			let interpolated = false;
			while (i < n) {
				if (code[i] === "\\") { raw += code[i] + code[i + 1]; i += 2; continue; }
				if (code[i] === "`") break;
				if (code[i] === "$" && code[i + 1] === "{") {
					interpolated = true;
					// 跳过 ${...}，允许内部嵌套对象/字符串
					let depth = 0;
					i++;
					while (i < n) {
						const c = code[i];
						if (c === "{") depth++;
						else if (c === "}") { depth--; if (depth === 0) { i++; break; } }
						else if (c === "`") {
							i++;
							while (i < n && !(code[i] === "`" && code[i - 1] !== "\\")) i++;
							i++;
							continue;
						} else if (c === '"' || c === "'") {
							const q = c; i++;
							while (i < n && code[i] !== q) { if (code[i] === "\\") i++; i++; }
							i++;
							continue;
						}
						i++;
					}
					raw += "${...}";
					continue;
				}
				raw += code[i++];
			}
			const end = Math.min(i + 1, n);
			i = end;
			out.push({
				start, end, quote: "`", raw,
				value: decode(raw),
				interpolated,
				prev: prevSig,
				next: nextSignificant(end),
			});
			prevSig = "`";
			continue;
		}

		// 正则字面量：只做跳过，避免把 /'/ 里的引号当字符串开头
		if (ch === "/" && (prevSig === "" || REGEX_PRECEDING.has(prevSig))) {
			let j = i + 1;
			let inClass = false;
			while (j < n) {
				const c = code[j];
				if (c === "\\") { j += 2; continue; }
				if (c === "[") inClass = true;
				else if (c === "]") inClass = false;
				else if (c === "/" && !inClass) break;
				else if (c === "\n") break;
				j++;
			}
			i = j + 1;
			prevSig = "/";
			continue;
		}

		if (!/\s/.test(ch)) prevSig = ch;
		i++;
	}
	return out;
}
