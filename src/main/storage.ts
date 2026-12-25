import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { SECTIONS, type OpenedProject, type Project, type SnapshotInfo, type TreeNode } from '../shared/types';
import { newProject, sectionOf, uid, walk } from '../shared/tree';

const hash = (s: string) => createHash('sha1').update(s).digest('hex');
const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const RETRY = new Set(['EPERM', 'EBUSY', 'EACCES']);

/** Antivirus and sync clients briefly lock files on Windows; retry before giving up. */
function retry<T>(fn: () => T): T {
  for (let i = 0; ; i++) {
    try { return fn(); } catch (e: any) { if (!RETRY.has(e.code) || i >= 6) throw e; pause(15 * 2 ** i); }
  }
}
/** Write to a temp file, flush to disk, then swap it in. A crash leaves the old file or the new one, never half. */
export function atomicWrite(file: string, data: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeFileSync(fd, data, 'utf8'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try { retry(() => fs.renameSync(tmp, file)); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
}
export function safeName(title: string): string {
  let s = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[. ]+$/, '');
  if (!s) s = 'Untitled';
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)) s = `_${s}`;
  return s;
}
const read = (f: string) => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
const PROJECT = 'project.json';

export class ProjectStore {
  project!: Project;
  private known = new Map<string, string>(); // doc id -> hash of what we last read or wrote
  private lastSnap = '';
  constructor(readonly dir: string) {}

  static isProject(dir: string) { return fs.existsSync(path.join(dir, PROJECT)) || fs.existsSync(path.join(dir, `${PROJECT}.bak`)); }

  static create(parent: string, title: string, author = ''): ProjectStore {
    const base = path.join(parent, safeName(title)); let dir = base;
    for (let i = 2; fs.existsSync(dir) && fs.readdirSync(dir).length; i++) dir = `${base} ${i}`;
    const s = new ProjectStore(dir);
    s.project = newProject(title, author);
    for (const x of SECTIONS) fs.mkdirSync(path.join(dir, x.dir), { recursive: true });
    s.writeProject();
    return s;
  }

  private abs(rel: string) {
    const p = path.resolve(this.dir, rel);
    if (!p.startsWith(path.resolve(this.dir) + path.sep)) throw new Error(`Path escapes the project: ${rel}`);
    return p;
  }

  open(): OpenedProject {
    const warnings: string[] = [];
    let project: Project | null = null;
    for (const f of [PROJECT, `${PROJECT}.bak`]) {
      try {
        const p = JSON.parse(read(path.join(this.dir, f)));
        if (!Array.isArray(p.root)) throw new Error('no tree');
        project = p;
        if (f !== PROJECT) warnings.push('project.json could not be read, so its backup copy was used.');
        break;
      } catch { /* try the next one */ }
    }
    if (!project) { project = newProject(path.basename(this.dir)); warnings.push('project.json was missing or damaged. The binder was rebuilt from the files on disk.'); }
    const blank = newProject('');
    this.project = project = { ...blank, ...project, goals: { ...blank.goals, ...project.goals } };
    for (const s of SECTIONS) if (!project.root.some((r) => r.id === s.id)) project.root.push({ id: s.id, type: 'folder', title: s.title, children: [] });

    const docs: Record<string, string> = {}; const seen = new Set<string>();
    for (const { node } of walk(project.root)) {
      if (node.type !== 'doc') continue;
      try {
        docs[node.id] = read(this.abs(node.file!));
        seen.add(path.normalize(node.file!).toLowerCase());
      } catch {
        const old = this.findInBackups(node.id);
        docs[node.id] = old ?? '';
        warnings.push(old != null ? `\u201c${node.title}\u201d was missing on disk and was restored from a backup.` : `\u201c${node.title}\u201d is missing on disk.`);
        if (old != null && node.file) atomicWrite(this.abs(node.file), old);
      }
      this.known.set(node.id, hash(docs[node.id]));
    }
    // Files dropped into the folders by hand join the binder.
    for (const s of SECTIONS) {
      const d = path.join(this.dir, s.dir);
      if (!fs.existsSync(d)) continue;
      for (const f of fs.readdirSync(d).sort()) {
        const rel = `${s.dir}/${f}`;
        if (!/\.(md|txt)$/i.test(f) || seen.has(path.normalize(rel).toLowerCase())) continue;
        const n: TreeNode = { id: uid(), type: 'doc', title: f.replace(/\.\w+$/, ''), file: rel };
        docs[n.id] = read(path.join(d, f)); this.known.set(n.id, hash(docs[n.id]));
        project.root.find((r) => r.id === s.id)!.children!.push(n);
      }
    }
    return { dir: this.dir, project, docs, warnings };
  }

  private writeProject() {
    const f = path.join(this.dir, PROJECT); const data = JSON.stringify(this.project, null, 2);
    if (fs.existsSync(f)) {
      const old = fs.readFileSync(f, 'utf8');
      if (old === data) return;
      try { JSON.parse(old); atomicWrite(`${f}.bak`, old); } catch { /* never replace a good backup with a bad file */ }
    }
    atomicWrite(f, data);
  }

  /** Saves the binder. File names follow titles and sections; returns the id -> file map. */
  saveProject(project: Project): Record<string, string> {
    const prev = new Map([...walk(this.project.root)].filter((x) => x.node.type === 'doc').map((x) => [x.node.id, x.node.file]));
    const files: Record<string, string> = {}; const used = new Set<string>();
    const nodes = [...walk(project.root)].filter((x) => x.node.type === 'doc').map((x) => x.node);
    for (const n of nodes) { n.file = prev.get(n.id) ?? n.file; if (n.file) used.add(n.file.toLowerCase()); }
    for (const n of nodes) {
      const dir = SECTIONS.find((s) => s.id === sectionOf(project, n.id))!.dir; const base = safeName(n.title);
      const cur = n.file && path.posix.parse(n.file);
      const fits = cur && cur.dir === dir && (cur.name === base || (cur.name.startsWith(`${base} `) && /^\d+$/.test(cur.name.slice(base.length + 1))));
      if (!fits) {
        if (n.file) used.delete(n.file.toLowerCase());
        let rel = `${dir}/${base}.md`;
        for (let i = 2; used.has(rel.toLowerCase()) || (fs.existsSync(this.abs(rel)) && rel.toLowerCase() !== n.file?.toLowerCase()); i++) rel = `${dir}/${base} ${i}.md`;
        if (n.file && fs.existsSync(this.abs(n.file))) { fs.mkdirSync(path.dirname(this.abs(rel)), { recursive: true }); const from = this.abs(n.file); retry(() => fs.renameSync(from, this.abs(rel))); }
        else if (!fs.existsSync(this.abs(rel))) { atomicWrite(this.abs(rel), ''); this.known.set(n.id, hash('')); }
        n.file = rel; used.add(rel.toLowerCase());
      }
      files[n.id] = n.file!;
    }
    // Permanently deleted documents still go to a holding folder rather than vanishing.
    for (const [id, file] of prev) if (!files[id] && file && fs.existsSync(this.abs(file))) {
      const to = path.join(this.dir, '.backups', 'deleted', `${Date.now()}-${path.basename(file)}`);
      fs.mkdirSync(path.dirname(to), { recursive: true }); retry(() => fs.renameSync(this.abs(file), to)); this.known.delete(id);
    }
    this.project = project;
    this.writeProject();
    return files;
  }

  private fileOf(id: string) { for (const x of walk(this.project.root)) if (x.node.id === id) return x.node.file ?? null; return null; }

  /** Returns a warning if the file had been changed by another program (that version is kept aside). */
  saveDoc(id: string, text: string): string | null {
    const rel = this.fileOf(id);
    if (!rel) throw new Error(`Unknown document ${id}`);
    const f = this.abs(rel); let warn: string | null = null;
    if (fs.existsSync(f)) {
      const disk = read(f); const h = hash(disk);
      if (disk === text) { this.known.set(id, h); return null; }
      if (this.known.has(id) && this.known.get(id) !== h) {
        const keep = path.join(this.dir, '.backups', 'conflicts', `${stamp()}-${path.basename(rel)}`);
        atomicWrite(keep, disk);
        warn = `\u201c${path.basename(rel)}\u201d was changed by another program. That version was kept in ${path.relative(this.dir, keep)}.`;
      }
    }
    atomicWrite(f, text); this.known.set(id, hash(text));
    return warn;
  }

  /** Documents changed on disk since we last touched them. */
  externalChanges(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const { node } of walk(this.project.root)) if (node.type === 'doc' && node.file) {
      try { const t = read(this.abs(node.file)); const h = hash(t); if (this.known.get(node.id) !== h) { out[node.id] = t; this.known.set(node.id, h); } } catch { /* gone; next save recreates it */ }
    }
    return out;
  }

  // ---------- snapshots ----------
  private get snapDir() { return path.join(this.dir, '.backups', 'snapshots'); }
  snapshot(reason: string, force = false): SnapshotInfo | null {
    const docs: Record<string, string> = {};
    for (const { node } of walk(this.project.root)) if (node.type === 'doc' && node.file) { try { docs[node.id] = read(this.abs(node.file)); } catch { /* missing */ } }
    const h = hash(JSON.stringify([docs, this.project.root, this.project.tasks]));
    if (!this.lastSnap) { const l = this.snapshots()[0]; if (l) try { this.lastSnap = JSON.parse(read(path.join(this.snapDir, l.id, 'snapshot.json'))).hash; } catch { /* fine */ } }
    if (!force && h === this.lastSnap) return null;
    let id = stamp(); while (fs.existsSync(path.join(this.snapDir, id))) id += '_';
    const d = path.join(this.snapDir, id); const time = new Date().toISOString();
    for (const { node } of walk(this.project.root)) if (docs[node.id] != null) { const f = path.join(d, node.file!); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, docs[node.id]); }
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, PROJECT), JSON.stringify(this.project, null, 2));
    const info: SnapshotInfo = { id, time, reason, docs: Object.keys(docs).length };
    atomicWrite(path.join(d, 'snapshot.json'), JSON.stringify({ ...info, hash: h })); // written last: marks it complete
    this.lastSnap = h; this.prune();
    return info;
  }
  snapshots(): SnapshotInfo[] {
    if (!fs.existsSync(this.snapDir)) return [];
    return fs.readdirSync(this.snapDir).flatMap((id) => { try { const { hash: _h, ...i } = JSON.parse(read(path.join(this.snapDir, id, 'snapshot.json'))); return [i]; } catch { return []; } })
      .sort((a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : a.id < b.id ? 1 : -1));
  }
  readSnapshot(id: string): { project: Project; docs: Record<string, string> } {
    if (path.basename(id) !== id) throw new Error('Bad snapshot id');
    const d = path.join(this.snapDir, id); const project: Project = JSON.parse(read(path.join(d, PROJECT))); const docs: Record<string, string> = {};
    for (const { node } of walk(project.root)) if (node.type === 'doc' && node.file) { try { docs[node.id] = read(path.join(d, node.file)); } catch { /* skip */ } }
    return { project, docs };
  }
  private findInBackups(id: string): string | null {
    for (const s of this.snapshots()) { try { const t = this.readSnapshot(s.id).docs[id]; if (t != null) return t; } catch { /* next */ } }
    return null;
  }
  /** Everything from the last day, one a day for 60 days, one a month after that. Manual ones stay. */
  private prune() {
    const now = Date.now(); const kept = new Set<string>();
    for (const s of this.snapshots()) {
      const age = (now - Date.parse(s.time)) / 864e5;
      if (age < 1 || s.reason === 'manual') continue;
      const key = age < 60 ? s.time.slice(0, 10) : s.time.slice(0, 7);
      if (kept.has(key)) fs.rmSync(path.join(this.snapDir, s.id), { recursive: true, force: true }); else kept.add(key);
    }
  }
}
export const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
