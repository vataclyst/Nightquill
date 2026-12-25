import * as fs from 'node:fs';
import * as path from 'node:path';
import type { PluginInfo } from '../shared/types';
/**
 * Reads manifests and source. Nothing runs here: plugin code only ever executes in a
 * sandboxed Web Worker in the renderer, and only once the writer has switched it on.
 */
export function scanPlugins(dirs: string[]): PluginInfo[] {
  const out = new Map<string, PluginInfo>();
  for (const root of dirs) {
    if (!fs.existsSync(root)) continue;
    for (const e of fs.readdirSync(root, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const dir = path.join(root, e.name); const p: PluginInfo = { id: e.name, name: e.name, version: '', description: '', author: '', dir, themes: [] };
      try {
        const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8').replace(/^\uFEFF/, ''));
        if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(m.id ?? '')) throw new Error('manifest.json needs an "id" of lowercase letters, digits and dashes');
        if (typeof m.name !== 'string' || !m.name) throw new Error('manifest.json needs a "name"');
        Object.assign(p, { id: m.id, name: m.name, version: String(m.version ?? ''), description: String(m.description ?? ''), author: String(m.author ?? '') });
        const file = (rel: unknown) => {
          const f = path.resolve(dir, String(rel)); if (!f.startsWith(path.resolve(dir) + path.sep)) throw new Error(`"${rel}" is outside the plugin folder`);
          if (fs.statSync(f).size > 2e6) throw new Error(`"${rel}" is larger than 2 MB`);
          return fs.readFileSync(f, 'utf8');
        };
        if (m.main) { p.main = m.main; p.code = file(m.main); }
        if (m.styles) p.css = file(m.styles);
        for (const t of Array.isArray(m.themes) ? m.themes : []) {
          const vars = Object.fromEntries(Object.entries(t.vars ?? {}).filter(([k, v]) => /^--[\w-]+$/.test(k) && typeof v === 'string' && !/[;{}]|url\(/i.test(v))) as Record<string, string>;
          p.themes.push({ id: `${p.id}:${String(t.id)}`, name: String(t.name ?? t.id), vars });
        }
      } catch (err: any) { p.error = err.code === 'ENOENT' ? `Missing file: ${path.basename(err.path ?? 'manifest.json')}` : err.message; }
      out.set(p.id, p);
    }
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}
