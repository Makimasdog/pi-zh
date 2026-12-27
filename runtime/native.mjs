import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir, locatePi } from './locate.mjs';
import { runtime } from './state.mjs';

const readJson = (file, fallback) => {
	try { return JSON.parse(readFileSync(file, 'utf8')) ?? fallback; } catch { return fallback; }
};

const normalize = prefs => ({
	enabled: prefs.enabled !== false,
	auto: prefs.auto === true,
	model: typeof prefs.model === 'string' ? prefs.model : '',
});

// Native mode (plain `pi` with the auto-discovered extension) cannot rewrite
// upstream modules. It still shares settings, scan index and the translation
// cache with pi-zh.cmd, so both modes see one dictionary and one toggle.
export function createNativeState({ source } = {}) {
	const dir = dataDir();
	const found = locatePi();
	if (!found) return degraded(dir, source, '未找到官方 npm 包，无法扫描上游源码');
	try {
		const state = runtime(found.path, dir, { label: 'extension' });
		return Object.assign(state, { mode: 'native', source, patching: false });
	} catch (error) {
		return degraded(dir, source, `读取上游失败：${error instanceof Error ? error.message : String(error)}`);
	}
}

// Minimal, honest fallback: the dictionary source is gone, so scanning and
// translating are unavailable. Toggle and cache count still work.
function degraded(dir, source, reason) {
	const settingsFile = join(dir, 'settings.json');
	const settings = normalize(readJson(settingsFile, {}));
	const cacheCount = () => Object.keys(readJson(join(dir, 'translations.json'), {})).length;
	return {
		mode: 'native', patching: false, degraded: reason, dir, source, settings,
		info: () => ({ label: 'extension', dir, root: source, version: '未知', dictRevision: undefined, files: 0, scanned: 0, failed: 0, cache: cacheCount(), pending: 0, writable: false }),
		status: () => `中文扩展（受限）｜词典源不可用：${reason}｜汉化${settings.enabled ? '开' : '关'}｜缓存 ${cacheCount()}｜修复：在本仓库运行 node tools/deploy-extension.mjs`,
		pending: () => [], missing: () => ({}),
		scan: () => ({ scanned: 0, failed: 0, files: 0, cache: cacheCount(), pending: 0 }),
		reload() {
			const before = JSON.stringify(settings);
			const cache = cacheCount();
			Object.assign(settings, normalize(readJson(settingsFile, {})));
			return { settings: before !== JSON.stringify(settings), cacheAdded: 0, cache, pending: 0 };
		},
		configure(change) {
			// Merge, never rebuild: only the requested fields move, the rest of the
			// on-disk prefs (and everything else in ~/.pi-zh) stay untouched.
			Object.assign(settings, change);
			try {
				mkdirSync(dir, { recursive: true });
				const tmp = join(dir, `settings.json.${process.pid}.tmp`);
				writeFileSync(tmp, JSON.stringify({ ...readJson(settingsFile, {}), ...settings }, null, 2), { mode: 0o600 });
				renameSync(tmp, settingsFile);
			} catch { /* read-only data dir: keep the in-memory value */ }
		},
		async translate() { return '词典源不可用，无法扫描待译文案'; },
	};
}
