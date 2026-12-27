// 部署 / 刷新 / 卸载 /zh 原生扩展的公共逻辑。
// 纪律：只动 extensions/pi-zh 里由本工具写入的文件；未托管的同名目录一律不碰；
// 卸载逐文件比对哈希，被用户改过的文件保留并报告。
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { revision } from './catalog.mjs';

export const PACKAGE_JSON = `${JSON.stringify({ name: 'pi-zh-extension', private: true, type: 'module' }, null, 2)}\n`;
const MANAGED = ['index.js', 'package.json', 'install.json'];

const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const readJson = (file, fallback) => { try { return JSON.parse(readFileSync(file, 'utf8')) ?? fallback; } catch { return fallback; } };
import { locatePi } from './locate.mjs';
const piVersion = () => {
	const host = locatePi();
	return host ? readJson(join(host.path, 'package.json'), {})?.version ?? 'unknown' : 'unknown';
};
function modified(dir, manifest) {
	return MANAGED.slice(0, 2).some(name => {
		const file = join(dir, name);
		const expected = (name === 'index.js' && manifest.entrySha256) || manifest.written?.find(item => item.file === name)?.sha256;
		return existsSync(file) && (!expected || sha(file) !== expected);
	});
}

export function inspect(source, dir) {
	const manifest = readJson(join(dir, 'install.json'), null);
	const managed = manifest?.installer === 'pi-zh';
	const entry = join(dir, 'index.js');
	const problems = [];
	if (!existsSync(entry)) problems.push('扩展入口不存在');
	if (!managed) problems.push('目录不是由本工具部署（install.json 缺失或不属于 pi-zh）');
	else {
		if (manifest.source !== source) problems.push(`词典源记录为 ${manifest.source}，当前 ${source}`);
		if (manifest.dictRevision !== revision) problems.push('词典修订与部署时不一致');
		if (manifest.piVersion !== piVersion(source)) problems.push(`部署时 PI ${manifest.piVersion}，当前 ${piVersion(source)}`);
		if (existsSync(entry) && manifest.entrySha256 && sha(entry) !== manifest.entrySha256) problems.push('扩展入口与部署时不一致');
	}
	return { manifest, managed, problems, entry, dir, source, dictRevision: revision };
}

/** 部署：写入/覆盖本工具自己的三个文件。未托管目录默认拒绝。 */
export function deploy({ source, dir, takeOver = false, dryRun = false }) {
	const exists = existsSync(dir);
	const present = exists ? readdirSync(dir) : [];
	const manifest = readJson(join(dir, 'install.json'), null);
	const managed = manifest?.installer === 'pi-zh';
	if (exists && present.length && (!managed || modified(dir, manifest)) && !takeOver) {
		return { ok: false, reason: 'untracked', dir, present };
	}
	const info = {
		installer: 'pi-zh',
		source,
		dictRevision: revision,
		piVersion: piVersion(source),
		entry: 'index.js',
		deployedAt: new Date().toISOString(),
	};
	if (dryRun) return { ok: true, dir, info, dryRun: true };
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, 'index.js'), readFileSync(join(source, 'ext/index.js')));
	writeFileSync(join(dir, 'package.json'), PACKAGE_JSON);
	const written = MANAGED.filter(name => name !== 'install.json').map(name => ({ file: name, sha256: sha(join(dir, name)) }));
	writeFileSync(join(dir, 'install.json'), JSON.stringify({ ...info, entrySha256: written[0].sha256, written }, null, 2) + '\n');
	return { ok: true, dir, info, written };
}

/** 本地刷新：已部署时只更新元数据与过期入口，不重扫、不联网、不动别的文件。 */
export function refresh({ source, dir }) {
	const state = inspect(source, dir);
	if (!state.managed || modified(dir, state.manifest)) return { ok: false, reason: 'untracked', dir };
	const changes = [];
	const target = readFileSync(join(source, 'ext/index.js'));
	if (!existsSync(state.entry) || readFileSync(state.entry).compare(target) !== 0) {
		writeFileSync(state.entry, target);
		changes.push('已同步扩展入口');
	}
	if (state.manifest.dictRevision !== revision) changes.push(`词典修订 ${String(state.manifest.dictRevision).slice(0, 8)} → ${revision.slice(0, 8)}`);
	if (state.manifest.piVersion !== piVersion(source)) changes.push(`上游 PI ${state.manifest.piVersion} → ${piVersion(source)}`);
	if (state.manifest.source !== source) changes.push(`词典源 ${state.manifest.source} → ${source}`);
	writeFileSync(join(dir, 'install.json'), JSON.stringify({
		...state.manifest, source, dictRevision: revision, piVersion: piVersion(source),
		entrySha256: sha(state.entry), refreshedAt: new Date().toISOString(),
	}, null, 2) + '\n');
	return { ok: true, dir, changes, dictRevision: revision, piVersion: piVersion(source) };
}

/** 卸载：逐文件比对哈希，只删本工具写入且未被改动的文件，目录不递归删除。 */
export function uninstall({ source, dir }) {
	const state = inspect(source, dir);
	if (!state.managed) return { ok: false, reason: 'untracked', dir };
	const expected = new Map((state.manifest.written ?? []).map(item => [item.file, item.sha256]));
	expected.set('install.json', null);
	expected.set('index.js', state.manifest.entrySha256 ?? expected.get('index.js'));
	const removed = [], kept = [];
	for (const name of MANAGED) {
		const file = join(dir, name);
		if (!existsSync(file)) continue;
		if (name === 'install.json' || (expected.has(name) && expected.get(name) && sha(file) === expected.get(name))) {
			unlinkSync(file);
			removed.push(name);
		} else kept.push(name);
	}
	let dirRemoved = false;
	try {
		if (!readdirSync(dir).length) { rmdirSync(dir); dirRemoved = true; }
	} catch { /* 目录已空或不可删 */ }
	return { ok: true, dir, removed, kept, dirRemoved };
}
