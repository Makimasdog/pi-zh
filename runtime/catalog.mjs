import { parse } from 'acorn';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url);
const json = path => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const tables = dir => readdirSync(new URL(dir, root)).filter(f => f.endsWith('.json')).sort().map(f => json(`${dir}/${f}`));
const dict = new Map(tables('dict').flatMap(Object.entries));
const scoped = tables('scoped');
const fragments = [...json('fragments.json'), ...json('fragments-help.json')];
export const hash = text => createHash('sha256').update(text).digest('hex');
export const revision = hash(JSON.stringify([[...dict], scoped, fragments, readFileSync(new URL(import.meta.url), 'utf8')]));
const syntax = { ecmaVersion: 'latest', sourceType: 'module' };

// Only numbered expression slots cross the model boundary. No JS text or runtime values.
export function candidate(text) {
	return typeof text === 'string' && text.length <= 180 && /^[A-Z][a-zA-Z]+ /.test(text)
		&& /^[a-zA-Z0-9 .,!?():…-]+$/.test(text.replace(/\{\d+\}/g, 'X'));
}

const slots = s => (s.match(/\{\d+\}|[{}]/g) ?? []).join(',');
export function validKnown(text, zh, { template = false } = {}) {
	return typeof zh === 'string' && zh.length <= 1200 && /\p{Script=Han}/u.test(zh)
		&& !/[\p{Cf}\p{Zl}\p{Zp}]/u.test(zh) && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(zh)
		&& (!template || !/[`$\\]/u.test(zh)) && slots(text) === slots(zh);
}

export function valid(text, zh) {
	return candidate(text) && validKnown(text, zh, { template: true }) && !/[\p{Cc}<>]/u.test(zh) && zh.length <= 300;
}

function display(node, parent) {
	if (parent.type === 'Property' && parent.value === node && !parent.computed)
		return ['label', 'description', 'placeholder', 'title', 'message', 'empty', 'details',
			'cancelTitle', 'initialMessage'].includes(parent.key.name);
	// `const cancelHint = `(${keyText("app.interrupt")} to cancel)`` — hints built into a
	// variable are still shown to the user, they just aren't passed to a call directly.
	if (parent.type === 'VariableDeclarator' && parent.init === node)
		return /(label|hint|text|caption|message|title|status|tip|prompt)$/i.test(parent.id.name);
	if (!['CallExpression', 'NewExpression'].includes(parent.type)) return false;
	const fn = parent.callee;
	const name = fn.type === 'Identifier' ? fn.name : !fn.computed ? fn.property?.name : '';
	const arg = ['Text', 'TruncatedText', 'webLink', 'notify', 'showStatus', 'showWarning', 'showError', 'select',
		'confirm', 'input', 'choose', 'error', 'log', 'dim', 'bold', 'write', 'question', 'questionTerminal'].includes(name) ? 0
		: ['frame', 'showLoader', 'fg', 'keyHint', 'setDeviceCodeStatus'].includes(name) ? 1 : -1;
	return arg >= 0 && parent.arguments[arg] === node;
}

function protectedValue(node, p) {
	if (p.type === 'Property' && p.value === node) {
		return !['label', 'description', 'placeholder', 'title', 'message', 'error', 'refreshStatus',
			'extensions', 'skills', 'prompts', 'themes', 'off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max',
			'ask', 'always', 'never', 'currentValue'].includes(p.key.name);
	}
	// A string assigned to a display-named variable is still user-facing copy
	// (`const cancelHint = ...`); anything else stays protected.
	if (p.type === 'VariableDeclarator' && display(node, p)) return false;
	if (p.type === 'VariableDeclarator') return !/(label|hintText|_WARNING|_QUESTION|^HELP|^hotkeys|^keysHint$)$/i.test(p.id.name);
	return /^(Import|Export|Switch|Binary|Directive|ExpressionStatement|Member)/.test(p.type) || p.key === node || p.property === node
		|| (p.type === 'CallExpression' && ['includes', 'indexOf', 'startsWith', 'endsWith', 'get', 'set', 'has', 'registerCommand', 'registerFlag', 'on', 'emit', 'require'].includes(p.callee.property?.name ?? p.callee.name));
}

export function inspect(file, source, translations = {}) {
	const local = new Map(scoped.flatMap(t => Object.entries(t[file] ?? {})));
	const rules = fragments.filter(f => f.file.replace(/^package\//, '') === file);
	const strings = [], risky = new Set(), pending = new Set();
	function visit(n, parent) {
		if (!n?.type) return;
		if ((n.type === 'Literal' && typeof n.value === 'string') || n.type === 'TemplateLiteral') {
			if (protectedValue(n, parent)) risky.add(n.value);
			else if (parent.type !== 'TaggedTemplateExpression') strings.push([n, parent]);
		}
		for (const v of Object.values(n)) {
			if (Array.isArray(v)) for (const child of v) visit(child, n);
			else if (v?.type) visit(v, n);
		}
	}
	visit(parse(source, syntax));
	const edits = [];
	let coveredUntil = 0;
	for (const [n, parent] of strings) {
		if (n.start < coveredUntil) continue;
		const raw = source.slice(n.start, n.end);
		const value = n.quasis ? n.quasis.map((q, i) => (i ? `{${i-1}}` : '') + q.value.cooked).join('') : n.value;
		if (risky.has(value) && !display(n, parent)) continue;
		let replacement = raw;
		// Reviewed, file-scoped patches only. Never apply model output as a fragment.
		for (const { find, replace } of rules) replacement = replacement.replaceAll(find, () => replace);
		const known = local.get(value) ?? dict.get(value);
		if (replacement === raw && known && !n.expressions?.length && validKnown(value, known)) replacement = JSON.stringify(known);
		if (replacement === raw && display(n, parent) && (known || candidate(value)) && !n.quasis?.some(q => /[{}]/.test(q.value.cooked))) {
			const zh = known ?? translations[value];
			if (!(known ? validKnown(value, zh, { template: !!n.expressions?.length }) : valid(value, zh))) pending.add(value);
			else if (!n.expressions?.length) replacement = JSON.stringify(zh);
			else replacement = '`' + zh.replace(/\{(\d+)\}/g, (_, i) => '${' + source.slice(n.quasis[i].end + 2, n.quasis[+i + 1].start - 1) + '}') + '`';
		}
		if (replacement !== raw) {
			edits.push([n.start, n.end, replacement]);
			coveredUntil = n.end;
		}
	}
	let code = source;
	for (const [start, end, text] of edits.reverse()) code = code.slice(0, start) + text + code.slice(end);
	if (edits.length) parse(code, syntax);
	return { code, pending: [...pending] };
}
