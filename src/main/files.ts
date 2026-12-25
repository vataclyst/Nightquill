import * as fs from 'node:fs';
import * as path from 'node:path';
import type { FileEntry } from '../shared/types';
import { ProjectStore } from './storage';

/** True if `p` is `root` or somewhere below it, after following links. */
export function inside(root: string, p: string): boolean {
  try {
    const r = fs.realpathSync.native(root).toLowerCase(), x = fs.realpathSync.native(p).toLowerCase();
    return x === r || x.startsWith(r.endsWith(path.sep) ? r : r + path.sep);
  } catch { return false; }
}
/** One level of a folder: folders first, then the documents Nightquill can read. Hidden items and links are left out. */
export function listDir(dir: string): FileEntry[] {
  const out: FileEntry[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (/^[.$~]/.test(e.name) || e.name === 'node_modules') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push({ name: e.name, path: p, kind: ProjectStore.isProject(p) ? 'project' : 'folder' });
    else if (e.isFile() && /\.(md|markdown|txt|docx)$/i.test(e.name)) out.push({ name: e.name, path: p, kind: 'doc' });
  }
  const rank = (x: FileEntry) => (x.kind === 'doc' ? 1 : 0);
  return out.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}
