import type { Section, TreeNode } from '../shared/types';
import { SECTIONS } from '../shared/types';
import { contains, docsIn, find, isRoot, move, remove, walk } from '../shared/tree';
import { $, add, ask, h, icon, menu, toast, type Item } from './dom';
import { defaultPage, hasDefaults, isDefault, newNode, node, on, rename, root, S, section, set, setDefault, starter, touchTree, wordsIn, wordsOf } from './state';

const ICON: Record<Section, string> = { manuscript: 'book', characters: 'person', locations: 'place', lore: 'lore', research: 'folder', trash: 'trash' };
let drag: string | null = null; let filter = ''; let go: (id: string) => void = () => {};
export function initBinder(open: (id: string) => void) { go = open; on('tree', draw); on('project', () => { filter = ''; ($('#filter') as HTMLInputElement).value = ''; draw(); }); on('view', draw); let t: any; on('doc', () => { clearTimeout(t); t = setTimeout(counts, 500); }); $('#filter').addEventListener('input', (e) => { filter = (e.target as HTMLInputElement).value.trim().toLowerCase(); draw(); }); }
const counts = () => document.querySelectorAll<HTMLElement>('#tree [data-id]').forEach((r) => { const n = node(r.dataset.id!); const c = r.querySelector('.wc'); if (n && c) c.textContent = count(n); });
const count = (n: TreeNode) => { const s = section(n.id); const w = n.type === 'doc' ? wordsOf(n.id) : s === 'manuscript' ? wordsIn(n) : 0; return w ? w.toLocaleString() : ''; };
function matches(n: TreeNode): boolean { return n.title.toLowerCase().includes(filter) || (n.type === 'doc' && (S.docs.get(n.id) ?? '').toLowerCase().includes(filter)) || (n.children ?? []).some(matches); }

export function draw() {
  const el = $('#tree'); if (!el) return; el.replaceChildren(); if (!S.project) return; const focused = document.activeElement?.closest?.('#tree') ? true : false;
  const rows = (ns: TreeNode[], depth: number): HTMLElement[] => ns.flatMap((n) => { if (filter && !matches(n)) return []; const r = [row(n, depth)]; if (n.children && (filter || !n.collapsed)) r.push(...rows(n.children, depth + 1)); return r; });
  const out = rows(S.project.root, 0); add(el, out); if (filter && !out.length) add(el, [h('p', { class: 'none' }, 'Nothing matches that.')]); if (focused) el.querySelector<HTMLElement>('.on')?.focus();
}
function row(n: TreeNode, depth: number): HTMLElement {
  const top = isRoot(S.project!, n.id); const sec = section(n.id)!; const kids = n.children?.length;
  const r = h('div', { class: `row${top ? ' top' : ''}${S.current === n.id ? ' on' : ''}${n.status ? ` s-${n.status.replace(/\W/g, '').toLowerCase()}` : ''}`, role: 'treeitem', tabIndex: 0, 'data-id': n.id, 'aria-level': depth + 1, 'aria-selected': S.current === n.id, 'aria-expanded': n.children ? String(!n.collapsed) : null, style: { paddingLeft: `${8 + depth * 14}px` }, draggable: !top, title: n.synopsis || null },
    h('button', { type: 'button', class: `tw${kids ? '' : ' no'}`, tabIndex: -1, 'aria-label': n.collapsed ? 'Expand' : 'Collapse', onclick: (e: Event) => { e.stopPropagation(); n.collapsed = !n.collapsed; touchTree(); } }, icon('chevron', 11)),
    icon(top ? ICON[sec] : n.type === 'folder' ? 'folder' : sec === 'manuscript' || sec === 'trash' ? 'doc' : ICON[sec] === 'folder' ? 'doc' : ICON[sec], 14), h('span', { class: 'tt' }, n.title), isDefault(n.id) && h('span', { class: 'dflt', role: 'img', 'aria-label': 'Default page', title: `New ${singular(sec)} pages start as a copy of this one` }, icon('pin', 12)), h('span', { class: 'wc' }, count(n)),
    sec !== 'trash' && h('button', { type: 'button', class: 'plus', tabIndex: -1, title: 'Add', 'aria-label': `Add to ${n.title}`, onclick: (e: MouseEvent) => { e.stopPropagation(); addMenu(e.currentTarget as HTMLElement, n); } }, icon('plus', 13)));
  if (!n.collapsed && n.children) r.classList.add('open');
  r.onclick = () => { if (top && sec !== 'manuscript') { if (n.collapsed) { n.collapsed = false; touchTree(); } } go(n.id); };
  r.ondblclick = () => { if (!top) edit(n.id); }; r.oncontextmenu = (e) => { e.preventDefault(); ctx({ x: e.clientX, y: e.clientY }, n); };
  r.onkeydown = (e) => {
    if (e.target !== r) return; const all = [...document.querySelectorAll<HTMLElement>('#tree .row')]; const i = all.indexOf(r);
    const act: Record<string, () => void> = { Enter: () => go(n.id), ArrowDown: () => all[i + 1]?.focus(), ArrowUp: () => all[i - 1]?.focus(), F2: () => edit(n.id), Delete: () => trash(n.id), ArrowRight: () => { if (n.collapsed) { n.collapsed = false; touchTree(true); draw(); focusRow(n.id); } else all[i + 1]?.focus(); }, ArrowLeft: () => { if (n.children && !n.collapsed) { n.collapsed = true; touchTree(true); draw(); focusRow(n.id); } } };
    if (act[e.key]) { e.preventDefault(); act[e.key](); }
  };
  r.ondragstart = (e) => { drag = n.id; e.dataTransfer!.setData('text/plain', n.title); e.dataTransfer!.effectAllowed = 'move'; }; r.ondragend = () => { drag = null; clear(); };
  const where = (e: DragEvent) => { const b = r.getBoundingClientRect(); const y = (e.clientY - b.top) / b.height; if (top) return 'inside'; if (n.type === 'folder') return y < 0.25 ? 'before' : y > 0.75 && (n.collapsed || !kids) ? 'after' : 'inside'; return y < 0.5 ? 'before' : 'after'; };
  r.ondragover = (e) => { if (!drag || drag === n.id || contains(node(drag)!, n.id)) return; e.preventDefault(); clear(); r.classList.add(`d-${where(e)}`); }; r.ondragleave = () => clear();
  r.ondrop = (e) => { e.preventDefault(); clear(); if (drag && move(S.project!, drag, n.id, where(e))) { if (n.type === 'folder') n.collapsed = false; touchTree(); } drag = null; };
  return r;
}
const clear = () => document.querySelectorAll('#tree .row').forEach((x) => x.classList.remove('d-before', 'd-after', 'd-inside'));
const focusRow = (id: string) => document.querySelector<HTMLElement>(`#tree [data-id="${id}"]`)?.focus();

export function edit(id: string) {
  const n = node(id); const r = document.querySelector<HTMLElement>(`#tree [data-id="${id}"]`); if (!n || !r || isRoot(S.project!, id)) return; const tt = r.querySelector('.tt')!; r.draggable = false; let done = false;
  const end = (ok: boolean) => { if (done) return; done = true; if (ok) rename(id, i.value); draw(); focusRow(id); };
  const i = h('input', { type: 'text', value: n.title, class: 'ren', 'aria-label': 'Name', onkeydown: (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); }, onblur: () => end(true), onclick: (e: Event) => e.stopPropagation(), ondblclick: (e: Event) => e.stopPropagation() }); tt.replaceWith(i); i.focus(); i.select();
}
const singular = (s: Section) => SECTIONS.find((x) => x.id === s)!.singular.toLowerCase();
/** Makes this section's default page, ready to edit. It sits first in the section. */
function makeDefault(sec: Section) {
  const n = newNode('doc', `Default ${singular(sec)}`, sec, undefined, starter(sec)); const kids = root(sec).children!; kids.unshift(kids.pop()!); setDefault(sec, n.id); go(n.id);
  toast(`Edit this page however you like. Every new ${singular(sec)} will start as a copy of it.`);
}
export function create(type: 'doc' | 'folder', title: string, near: TreeNode, text = '') {
  if (S.settings.sideTab !== 'binder') set({ sideTab: 'binder' });
  const inFolder = near.type === 'folder'; const parent = inFolder ? near : find(S.project!, near.id)!.parent!; const n = newNode(type, title, parent.id, inFolder ? undefined : near.id, text);
  if (type === 'doc') go(n.id); edit(n.id); return n;
}
export function addMenu(a: HTMLElement | { x: number; y: number }, n: TreeNode) {
  const sec = section(n.id)!; const one = singular(sec); const page = defaultPage(sec);
  menu(a, sec === 'manuscript' ? [{ label: 'New scene', icon: 'doc', run: () => create('doc', 'Untitled scene', n) }, { label: 'New chapter', icon: 'folder', run: () => create('folder', 'Untitled chapter', n) }, { label: 'New act', icon: 'folder', run: () => create('folder', 'Untitled act', root('manuscript')) }]
    : [{ label: `New ${one}`, icon: ICON[sec], run: () => create('doc', `Untitled ${one}`, n, starter(sec)) }, { label: 'New folder', icon: 'folder', run: () => create('folder', 'Untitled folder', n) }, '-', page ? { label: `Edit the default ${one}`, icon: 'pin', run: () => go(page.id) } : { label: `Set up a default ${one}`, icon: 'pin', run: () => makeDefault(sec) }]);
}
export function trash(id: string) {
  const x = find(S.project!, id); if (!x || isRoot(S.project!, id) || section(id) === 'trash') return; const i = x.parent!.children!.indexOf(x.node); const parent = x.parent!.id; const wasOpen = S.current && contains(x.node, S.current);
  move(S.project!, id, 'trash', 'inside'); touchTree(); if (wasOpen) go(parent);
  toast(`Moved \u201c${x.node.title}\u201d to Trash.`, 'info', { label: 'Undo', run: () => { const y = remove(S.project!, id); const p = node(parent); if (y && p) { p.children!.splice(i, 0, y); touchTree(); if (wasOpen) go(id); } } });
}
async function purge(ids: string[], what: string) {
  if ((await ask('Delete for good?', { text: `${what} will leave the project. A copy stays in the project\u2019s .backups folder.`, ok: 'Delete', danger: true })) === null) return;
  for (const id of ids) { const n = remove(S.project!, id); if (!n) continue; const gone = docsIn(n).map((d) => d.id); if (S.current && contains(n, S.current)) go('manuscript'); for (const d of gone) { S.docs.delete(d); delete S.project!.authorship[d]; } S.project!.tasks = S.project!.tasks.filter((t) => !t.docId || !gone.includes(t.docId)); } touchTree();
}
function ctx(at: { x: number; y: number }, n: TreeNode) {
  const top = isRoot(S.project!, n.id); const sec = section(n.id)!; const items: (Item | '-')[] = [];
  if (sec === 'trash') { if (top) items.push({ label: 'Empty trash', icon: 'trash', disabled: !n.children!.length, run: () => purge(n.children!.map((c) => c.id), 'Everything in the trash') }); else items.push({ label: 'Put back in manuscript', icon: 'back', run: () => { move(S.project!, n.id, 'manuscript', 'inside'); touchTree(); } }, { label: 'Delete for good', icon: 'trash', run: () => purge([n.id], `\u201c${n.title}\u201d`) }); return menu(at, items); }
  items.push({ label: n.type === 'folder' ? 'Open as one page' : 'Open', icon: 'page', run: () => go(n.id) }, { label: 'Add\u2026', icon: 'plus', run: () => setTimeout(() => addMenu(at, n)) });
  if (n.type === 'doc' && hasDefaults(sec)) items.push(isDefault(n.id) ? { label: `Stop using as the default ${singular(sec)}`, icon: 'pin', run: () => setDefault(sec, null) } : { label: `Use as the default ${singular(sec)}`, icon: 'pin', run: () => { setDefault(sec, n.id); toast(`Every new ${singular(sec)} will start as a copy of \u201c${n.title}\u201d.`); } });
  if (!top) items.push('-', { label: 'Rename', hint: 'F2', run: () => edit(n.id) }, ...(n.type === 'doc' ? [{ label: 'Duplicate', run: () => { const p = find(S.project!, n.id)!.parent!; const c = newNode('doc', `${n.title} copy`, p.id, n.id, S.docs.get(n.id) ?? ''); c.synopsis = n.synopsis; touchTree(); } }] : []),
    { label: 'Move to', icon: 'folder', run: () => setTimeout(() => menu(at, [...walk(S.project!.root)].filter((x) => x.node.type === 'folder' && !contains(n, x.node.id) && x.node.id !== 'trash').map((x) => ({ label: `${'\u2003'.repeat(x.depth)}${x.node.title}`, run: () => { move(S.project!, n.id, x.node.id, 'inside'); touchTree(); } })))) }, '-', { label: 'Move to trash', icon: 'trash', hint: 'Del', run: () => trash(n.id) });
  menu(at, items);
}
