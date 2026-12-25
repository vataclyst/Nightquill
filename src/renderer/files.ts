import type { FileEntry } from '../shared/types';
import { parseDoc, toHtml } from '../shared/markdown';
import { $, dialog, h, icon, iconBtn, menu, toast } from './dom';
import { allDocs, api, node, on, S } from './state';
import { addImported, openProject } from './dialogs';

/** The Files tab: the real folder the project sits in, with everything readable around it. */
const expanded = new Set<string>(); let root = ''; let picked = false; let seq = 0; let revealed = ''; let sig = ''; let go: (id: string) => void = () => {};
const key = (p: string) => p.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
const base = (p: string) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;
const pathOf = (id: string | null) => { const f = node(id)?.file; return f ? `${S.dir}\\${f.replace(/\//g, '\\')}` : ''; };
const nodeAt = (p: string) => (key(p).startsWith(`${key(S.dir)}\\`) ? allDocs(true).find((d) => key(pathOf(d.id)) === key(p)) ?? null : null);
const visible = () => !!S.project && S.settings.binderOpen && S.settings.sideTab === 'files';

/** Opens the folders leading to a file, once each time a different file becomes current. */
function reveal(p: string) {
  if (!p || p === revealed) return; revealed = p; const r = key(root); let d = key(p);
  while ((d = d.slice(0, d.lastIndexOf('\\'))).length > r.length) if (d.startsWith(r)) expanded.add(d); else return;
}
export async function drawFiles() {
  if (!visible()) return; const my = ++seq; const box = $('#sp-files'); const cur = pathOf(S.current); const out: HTMLElement[] = [];
  try { const r = await api.invoke<{ root: string; picked: boolean }>('files:root'); if (key(r.root) !== key(root)) revealed = ''; root = r.root; picked = r.picked; } catch (e: any) { return toast(e.message, 'error'); }
  if (key(S.dir).startsWith(key(root))) reveal(cur || `${S.dir}\\x`);
  const walk = async (dir: string, depth: number, project: string | null) => {
    let list: FileEntry[]; try { list = await api.invoke('files:list', dir); } catch { out.push(note('This folder can\u2019t be read.', depth)); return; }
    if (!list.length) out.push(note('Nothing here yet.', depth));
    for (const e of list) { const p = e.kind === 'project' ? e.path : project; out.push(row(e, depth, p, cur)); if (e.kind !== 'doc' && expanded.has(key(e.path))) await walk(e.path, depth + 1, p); }
  };
  await walk(root, 0, null); if (my !== seq) return;
  const old = box.querySelector('.ftree'); const top = old?.scrollTop ?? 0; const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('#sp-files .row')?.dataset.path;
  const tree = h('div', { class: 'ftree', role: 'tree', 'aria-label': 'Files' }, out);
  box.replaceChildren(h('div', { class: 'froot', title: root }, icon('folder', 14), h('b', null, base(root)), picked && iconBtn('back', 'Back to this project\u2019s folder', async () => { await api.invoke('files:reset'); drawFiles(); }), h('button', { type: 'button', class: 'fchg', title: 'Show a different folder', onclick: async () => { if (await api.invoke('files:pick')) drawFiles(); } }, 'Change')), tree);
  tree.scrollTop = top; if (focused) [...tree.querySelectorAll<HTMLElement>('.row')].find((r) => r.dataset.path === focused)?.focus();
}
const note = (t: string, depth: number) => h('p', { class: 'none fnote', style: { paddingLeft: `${28 + depth * 14}px` } }, t);
function row(e: FileEntry, depth: number, project: string | null, cur: string): HTMLElement {
  const dir = e.kind !== 'doc'; const isOpen = dir && expanded.has(key(e.path)); const here = e.kind === 'project' && key(e.path) === key(S.dir); const ext = /\.(\w+)$/.exec(e.name)?.[1].toLowerCase();
  const act = () => { if (!dir) return openFile(e, project); if (isOpen) expanded.delete(key(e.path)); else expanded.add(key(e.path)); drawFiles(); };
  const r = h('div', { class: `row${isOpen ? ' open' : ''}${!dir && key(e.path) === key(cur) ? ' on' : ''}`, role: 'treeitem', tabIndex: 0, 'data-path': e.path, 'aria-level': depth + 1, 'aria-expanded': dir ? String(isOpen) : null, 'aria-selected': !dir && key(e.path) === key(cur), title: e.path, style: { paddingLeft: `${8 + depth * 14}px` } },
    h('span', { class: `tw${dir ? '' : ' no'}` }, icon('chevron', 11)), icon(e.kind === 'project' ? 'book' : dir ? 'folder' : 'doc', 14), h('span', { class: 'tt' }, dir ? e.name : e.name.replace(/\.\w+$/, '')), h('span', { class: 'fkind' }, here ? 'Open now' : e.kind === 'project' ? 'Project' : ext && ext !== 'md' ? ext : ''));
  r.onclick = act;
  r.onkeydown = (k) => {
    const all = [...document.querySelectorAll<HTMLElement>('#sp-files .row')]; const i = all.indexOf(r);
    const f: Record<string, () => void> = { Enter: act, ArrowDown: () => all[i + 1]?.focus(), ArrowUp: () => all[i - 1]?.focus(), ArrowRight: () => (dir && !isOpen ? act() : all[i + 1]?.focus()), ArrowLeft: () => { if (isOpen) act(); } };
    if (f[k.key]) { k.preventDefault(); f[k.key](); }
  };
  r.oncontextmenu = (m) => { m.preventDefault(); menu({ x: m.clientX, y: m.clientY }, [...(e.kind === 'project' && !here ? [{ label: 'Open this project', icon: 'book', run: () => { openProject(() => api.invoke('files:project', e.path)); } }] : !dir ? [{ label: 'Open', icon: 'page', run: act }] : []), { label: 'Show in File Explorer', icon: 'folder', run: () => { api.invoke('files:show', e.path).catch((x) => toast(x.message, 'error')); } }]); };
  return r;
}
async function openFile(e: FileEntry, project: string | null) {
  const n = nodeAt(e.path); if (n) return go(n.id);
  if (project && key(project) !== key(S.dir)) { if (await openProject(() => api.invoke('files:project', project))) { const x = nodeAt(e.path); if (x) go(x.id); } return; }
  // Not part of any project: show it, and offer to bring a copy in. The original is never changed.
  try {
    const f = await api.invoke<{ title: string; parts: { title: string; text: string }[] }>('files:read', e.path); const text = f.parts.map((p) => (f.parts.length > 1 ? `# ${p.title}\n${p.text}` : p.text)).join('\n');
    const body = h('div', { class: 'prose fprev' }); body.innerHTML = toHtml(parseDoc(text.slice(0, 30000))); // toHtml escapes all source text
    const d = dialog(f.title, [h('p', { class: 'lead' }, 'This file isn\u2019t part of your project, so it\u2019s shown here to read. Add a copy to edit it; the original stays as it is.'), body, h('div', { class: 'acts' }, h('button', { type: 'button', onclick: () => api.invoke('files:show', e.path) }, 'Show in File Explorer'), h('button', { type: 'button', class: 'primary', onclick: () => { d.close(); const id = addImported([f]); if (id) go(id); } }, 'Add a copy to this project'))], 'wide');
  } catch (x: any) { toast(`Couldn\u2019t open that: ${x.message}`, 'error'); }
}
export function initFiles(open: (id: string) => void) {
  go = open; on('view', drawFiles); on('project', () => { sig = ''; }); addEventListener('focus', () => { drawFiles(); });
  // File names only settle once saved, so redraw when a save has changed the set of files.
  on('save', () => { if (S.saveState !== 'saved' || !visible()) return; const s = allDocs(true).map((d) => d.file).join('|'); if (s !== sig) { sig = s; drawFiles(); } });
}
