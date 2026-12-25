import type { OpenedProject, Settings, Task, TaskView } from '../shared/types';
import { docsIn, uid } from '../shared/tree';
import { findTasks, readingTime, stats, taskEdit, type Stats } from '../shared/text';
import { $, add, ask, closeMenus, h, icon, iconBtn, menu, popover, toast, type Item } from './dom';
import { allDocs, api, emit, flush, flushSettings, hasUnsaved, isDefault, loadProject, node, on, replaceText, root, S, section, set, settingsPending, totalWords, touchTree } from './state';
import { applyTheme, FONTS } from './themes';
import * as B from './binder';
import * as V from './views';
import * as D from './dialogs';
import * as P from './plugins';
import * as E from './editor/editor';
import * as C from './editor/commands';
import { closeCard, lookupAt, lookupHere } from './editor/hover';
import { drawFiles, initFiles } from './files';
import { drawPlugins, initPlugPane } from './plugpane';
import { drawAi, drawInspector } from './panels';
import { click } from './sounds';

const flip = (k: 'typewriter' | 'sounds' | 'binderOpen' | 'inspectorOpen') => set({ [k]: !S.settings[k] } as Partial<Settings>);
const synonyms = () => { if (S.view !== 'editor') setView('editor'); if (!E.shown.length || !lookupHere(E.view)) toast('Click on a word in your page first, then try again.'); };
// ---------- sidebar ----------
const SIDE: [Settings['sideTab'], string][] = [['binder', 'Binder'], ['files', 'Files'], ['plugins', 'Plugins']]; let sideWas = '';
function side() {
  const t = S.settings.sideTab; for (const [k] of SIDE) $(`#sp-${k}`).hidden = k !== t; document.querySelectorAll<HTMLElement>('#sidetabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.side === t)));
  const now = `${t}${S.settings.binderOpen}${!!S.project}`; if (now !== sideWas) { sideWas = now; drawFiles(); drawPlugins(); }
}
// ---------- navigation ----------
function open(id: string) { if (!node(id)) return; S.current = id; S.project!.lastOpen = id; touchTree(true); if (S.view === 'graph' || (S.view === 'board' && node(id)!.type === 'doc')) S.view = 'editor'; E.show(id); emit('view'); if (S.view === 'editor' && E.shown.length) E.view.focus(); }
function setView(v: typeof S.view) { S.view = v; emit('view'); }
function drawView() {
  const has = !!S.project; document.body.dataset.view = S.view; document.body.classList.toggle('home', !has); $('#welcome').hidden = has; if (!has) $('#welcome').replaceChildren(D.welcome());
  $('#page').hidden = !has || S.view !== 'editor'; $('#board').hidden = !has || S.view !== 'board'; $('#graph').hidden = !has || S.view !== 'graph'; document.querySelectorAll<HTMLElement>('#views button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === S.view)));
  const n = node(S.current); const empty = has && !E.shown.length; $('#editor').hidden = empty; const e = $('#empty'); e.hidden = !empty; e.replaceChildren();
  if (empty) add(e, [h('p', null, n ? `\u201c${n.title}\u201d is empty.` : 'Pick a page in the binder.'), n && section(n.id) !== 'trash' && h('button', { type: 'button', class: 'primary', onclick: (x: MouseEvent) => B.addMenu(x.currentTarget as HTMLElement, n) }, 'Add something')]);
  $('#title').textContent = has ? [S.project!.title, n && n.id !== 'manuscript' ? n.title : ''].filter(Boolean).join(' \u2014 ') : 'Nightquill';
  if (S.view === 'board') V.drawBoard(open); if (S.view === 'graph') V.drawGraph(open); else V.stopGraph(); drawInspector(open); drawAi(); status(); handles();
}

// ---------- look ----------
function look() {
  const s = S.settings; applyTheme(s); const r = document.documentElement.style; const set1 = (k: string, v: string) => r.setProperty(k, v);
  set1('--font', `"${s.font.replace(/["\\]/g, '')}"`); set1('--size', `${s.fontSize}px`); set1('--lh', String(s.lineHeight)); set1('--gap', `${s.paraSpacing}em`); set1('--pw', `${s.pageWidth}px`); set1('--ml', `${s.marginLeft}px`); set1('--mr', `${s.marginRight}px`); set1('--bw', `${s.binderWidth}px`);
  const b = document.body; b.dataset.align = s.pageAlign; b.classList.toggle('typewriter', s.typewriter); b.classList.toggle('hide-ai', !s.showAuthorship); b.classList.toggle('fade-binder', s.hideBinder); b.classList.toggle('focusing', s.focus !== 'off'); if (!s.autoHide) b.classList.remove('typing');
  $('#binder').hidden = !s.binderOpen || !S.project; side(); toolbarState(); drawInspector(open); drawAi(); requestAnimationFrame(handles);
}
/** Lines at each side of the page that can be dragged to change the margins. */
function handles() {
  const box = $('#page').getBoundingClientRect(); const c = E.view.contentDOM.getBoundingClientRect(); const l = $('#hl'), r = $('#hr'); const pad = parseFloat(getComputedStyle(E.view.contentDOM).paddingLeft) || 0;
  l.style.left = `${c.left - box.left + pad - 20}px`; r.style.left = `${c.right - box.left - pad + 5}px`; l.hidden = r.hidden = $('#editor').hidden;
}
function dragHandle(el: HTMLElement, side: 'l' | 'r') {
  el.onpointerdown = (e) => {
    e.preventDefault(); el.setPointerCapture(e.pointerId); const s = { ...S.settings }; const x0 = e.clientX; document.body.classList.add('dragging'); const w0 = E.view.contentDOM.getBoundingClientRect().width; const cl = (n: number, a: number, b: number) => Math.round(Math.min(b, Math.max(a, n)));
    el.onpointermove = (m) => { const dx = m.clientX - x0; const max = E.view.scrollDOM.clientWidth;
      if (s.pageAlign === 'center') set({ pageWidth: cl(Math.min(s.pageWidth, w0) + dx * (side === 'r' ? 2 : -2), 320, Math.max(320, max)) });
      else if (side === 'l') { const d = cl(s.marginLeft + dx, 16, 900); set({ marginLeft: d }); } else if (s.pageAlign === 'full') set({ marginRight: cl(s.marginRight - dx, 16, 900) }); else set({ pageWidth: cl(s.pageWidth + dx, 320, max) }); };
    el.onpointerup = () => { el.onpointermove = el.onpointerup = null; document.body.classList.remove('dragging'); };
  };
  el.onkeydown = (e) => { const d = e.key === 'ArrowLeft' ? -20 : e.key === 'ArrowRight' ? 20 : 0; if (!d) return; e.preventDefault(); if (side === 'l' && S.settings.pageAlign !== 'center') set({ marginLeft: Math.max(16, S.settings.marginLeft + d) }); else if (S.settings.pageAlign === 'full') set({ marginRight: Math.max(16, S.settings.marginRight - d) }); else set({ pageWidth: Math.max(320, S.settings.pageWidth + (side === 'r' ? d : -d)) }); };
}

// ---------- toolbar ----------
const HLS = ['yellow', 'green', 'blue', 'pink', 'orange', 'purple']; const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const posItems = (): Item[] => ([['adj', 'Adjectives'], ['verb', 'Verbs'], ['noun', 'Nouns'], ['adv', 'Adverbs'], ['conj', 'Conjunctions']] as const).map(([k, label]) => ({ label, swatch: `var(--${k})`, checked: S.settings.pos[k], keep: true, run: () => set({ pos: { ...S.settings.pos, [k]: !S.settings.pos[k] } }) }));
const styleItems = (): Item[] => ([['passive', 'Passive voice'], ['filler', 'Filler words'], ['cliche', 'Clich\u00e9s'], ['repeat', 'Repeated words']] as const).map(([k, label]) => ({ label, checked: S.settings.style[k], keep: true, run: () => set({ style: { ...S.settings.style, [k]: !S.settings.style[k] } }) }));
function toolbar() {
  const v = () => E.view; const drop = (label: string, id: string, title: string, f: (e: HTMLElement) => void) => h('button', { type: 'button', id, class: 'dd', title, 'aria-haspopup': 'true', onclick: (e: MouseEvent) => f(e.currentTarget as HTMLElement) }, h('span', null, label), icon('chevron', 10)); const hold = { onmousedown: (e: Event) => e.preventDefault() };
  const txt = (t: string, title: string, id: string, f: () => void) => h('button', { type: 'button', class: `ib tx ${id}`, title, 'aria-label': title.replace(/ \(.*\)$/, ''), ...hold, onclick: f }, t);
  const blocks: [C.BlockName, string][] = [['p', 'Body'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3'], ['quote', 'Quote']];
  add($('#toolbar'), [
    iconBtn('undo', 'Undo (Ctrl+Z)', E.doUndo, hold), iconBtn('redo', 'Redo (Ctrl+Y)', E.doRedo, hold), h('hr'),
    drop('Body', 'blk', 'Paragraph style', (a) => menu(a, blocks.map(([k, label], i) => ({ label, checked: C.blockAt(v()) === k, hint: i < 4 ? `Ctrl+${i}` : undefined, run: () => C.setBlock(v(), k) })))),
    drop('Font', 'fnt', 'Font for the selection, or for the whole page when nothing is selected', (a) => { const sel = !v().state.selection.main.empty; const items: (Item | '-' | { head: string })[] = [{ head: sel ? 'Font for the selection' : 'Font for the page' }, ...FONTS.map((f) => ({ label: f.name, style: { fontFamily: `"${f.name}"` }, checked: !sel && f.name === S.settings.font, run: () => (sel ? C.fontSpan(v(), f.name) : set({ font: f.name })) }))]; if (sel) items.push('-', { label: 'Remove font', run: () => C.fontSpan(v(), null) }); else items.push('-', { label: 'More fonts\u2026', run: () => D.settingsDialog('look') }); menu(a, items); }),
    drop('Spacing', 'spc', 'Line and paragraph spacing', (a) => menu(a, [{ head: 'Lines' }, ...[1.2, 1.5, 1.7, 2, 2.4].map((n) => ({ label: n.toFixed(1), checked: S.settings.lineHeight === n, run: () => set({ lineHeight: n }) })), { head: 'Between paragraphs' }, ...([['None', 0], ['Small', 0.4], ['Medium', 0.8], ['Large', 1.4]] as const).map(([label, n]) => ({ label, checked: S.settings.paraSpacing === n, run: () => set({ paraSpacing: n }) }))])), h('hr'),
    txt('B', 'Bold (Ctrl+B)', 'b', () => C.wrap(v(), 'strong', '**', '**')), txt('I', 'Italic (Ctrl+I)', 'i', () => C.wrap(v(), 'em', '*', '*')), txt('U', 'Underline (Ctrl+U)', 'u', () => C.wrap(v(), 'u', '<u>', '</u>')), txt('S', 'Strikethrough', 's', () => C.wrap(v(), 'strike', '~~', '~~')),
    h('button', { type: 'button', class: 'ib tx hlb', title: 'Highlight', 'aria-label': 'Highlight', ...hold, onclick: (e: MouseEvent) => menu(e.currentTarget as HTMLElement, [...HLS.map((c) => ({ label: cap(c), swatch: `var(--hl-${c})`, run: () => C.highlight(v(), c) })), '-', { label: 'Remove highlight', run: () => C.highlight(v(), null) }]) }, h('span', null, 'A')), h('hr'),
    (['left', 'center', 'right', 'justify'] as const).map((a) => iconBtn(a, a === 'justify' ? 'Justify' : a === 'center' ? 'Centre' : `Align ${a}`, () => C.setAlign(v(), a), { ...hold, 'data-al': a })), h('hr'),
    iconBtn('ul', 'Bulleted list', () => C.setBlock(v(), 'ul'), hold), iconBtn('ol', 'Numbered list', () => C.setBlock(v(), 'ol'), hold), iconBtn('task', 'To-do', () => C.setBlock(v(), 'task'), hold), h('hr'),
    iconBtn('break', 'Scene break', () => C.sceneBreak(v()), hold), iconBtn('note', 'Footnote', () => C.footnote(v()), hold), iconBtn('link', 'Web link (Ctrl+K)', addLink, hold), h('span', { class: 'grow' }),
    h('button', { type: 'button', id: 'syn', class: 'dd', title: 'Synonyms and definition for the word at the cursor (Ctrl+Shift+D)', ...hold, onclick: synonyms }, 'Synonyms'),
    drop('Grammar', 'gram', 'Colour parts of speech and flag style problems', (a) => menu(a, [{ head: 'Colour' }, ...posItems(), { head: 'Underline' }, ...styleItems()])),
    drop('Focus', 'foc', 'Focus and typewriter modes', (a) => menu(a, [...(['off', 'sentence', 'paragraph'] as const).map((f) => ({ label: f === 'off' ? 'No focus' : `${cap(f)} focus`, checked: S.settings.focus === f, run: () => set({ focus: f }) })), '-', { label: 'Typewriter scrolling', checked: S.settings.typewriter, run: () => flip('typewriter') }, { label: 'Typewriter sounds', checked: S.settings.sounds, run: () => flip('sounds') }])),
  ]);
}
function toolbarState() { if (!S.project) return; const b = C.blockAt(E.view); $('#blk span').textContent = ({ p: 'Body', h1: 'Heading 1', h2: 'Heading 2', h3: 'Heading 3', quote: 'Quote', ul: 'Bullets', ol: 'Numbers', task: 'To-do' } as const)[b]; const a = C.alignAt(E.view); document.querySelectorAll<HTMLElement>('[data-al]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.al === a))); $('#gram').classList.toggle('lit', Object.values(S.settings.pos).some(Boolean) || Object.values(S.settings.style).some(Boolean)); $('#foc').classList.toggle('lit', S.settings.focus !== 'off' || S.settings.typewriter); }
async function addLink() { const u = await ask('Web link', { label: 'Address', value: 'https://', ok: 'Add link' }); if (u) C.link(E.view, /^(https?:|mailto:)/i.test(u) ? u : `https://${u}`); }

// ---------- status bar and goals ----------
const sc = new Map<string, { t: string; s: Stats }>(); const statOf = (id: string) => { const t = S.docs.get(id) ?? ''; const c = sc.get(id); if (c?.t === t) return c.s; const s = stats(t); sc.set(id, { t, s }); return s; };
let stT: any; const statusSoon = () => { clearTimeout(stT); stT = setTimeout(status, 90); };
function status() {
  if (!S.project) return; const t = E.shown.map(statOf).reduce((a, s) => ({ words: a.words + s.words, chars: a.chars + s.chars, sentences: a.sentences + s.sentences, minutes: a.minutes + s.minutes }), { words: 0, chars: 0, sentences: 0, minutes: 0 }); const m = E.view.state.selection.main; const n = (x: number) => x.toLocaleString(); const u = (x: number, w: string) => `${n(x)} ${w}${x === 1 ? '' : 's'}`;
  const sel = m.empty ? null : stats(E.view.state.sliceDoc(m.from, m.to)); $('#stats').replaceChildren(h('span', { id: 'words' }, sel ? `${n(sel.words)} of ${u(t.words, 'word')}` : u(t.words, 'word')), h('span', { id: 'chars' }, u(sel ? sel.chars : t.chars, 'character')), h('span', { id: 'sents' }, u(sel ? sel.sentences : t.sentences, 'sentence')), h('span', { id: 'rtime' }, `${readingTime(sel ? sel.minutes : t.minutes)} read`));
  const g = S.project.goals; const total = totalWords(); const ses = Math.max(0, total - S.sessionBase); const bar = (id: string, label: string, v: number, goal: number) => goal ? h('span', { class: `goal${v >= goal ? ' met' : ''}`, id }, `${label} ${n(v)} / ${n(goal)}`, h('span', { class: 'bar', role: 'progressbar', 'aria-label': `${label} goal`, 'aria-valuenow': Math.min(v, goal), 'aria-valuemax': goal }, h('i', { style: { width: `${Math.min(100, (v / goal) * 100)}%` } }))) : null;
  const gs = $('#goals'); gs.replaceChildren(); const bs = [bar('gses', 'Session', ses, g.session), bar('gprj', 'Project', total, g.project)]; add(gs, bs.some(Boolean) ? bs : ['Set a goal']);
}
function goals() {
  const g = S.project!.goals; const f = (label: string, k: 'session' | 'project') => h('label', { class: 'fld' }, h('span', null, label), h('input', { type: 'number', min: 0, step: k === 'session' ? 50 : 1000, value: String(g[k]), oninput: (e: Event) => { g[k] = Math.max(0, Math.round(+(e.target as HTMLInputElement).value || 0)); touchTree(true); status(); } }));
  popover($('#goals'), h('div', null, h('h3', null, 'Word goals'), f('This session', 'session'), f('Whole project', 'project'), h('p', { class: 'none' }, 'Set one to 0 to hide it. For a single page, use the word target in Details.'), h('button', { type: 'button', onclick: () => { S.sessionBase = totalWords(); status(); } }, 'Restart session count')), 'goalpop');
}
function saveState() { const e = $('#save'); e.className = S.saveState; e.textContent = !S.project ? '' : S.saveState === 'saved' ? 'Saved' : S.saveState === 'saving' ? 'Saving\u2026' : 'Not saved \u2014 retrying'; e.title = S.saveError || S.dir; }

// ---------- tasks shared with the floating window ----------
let tkT: any; const pushTasks = () => { clearTimeout(tkT); tkT = setTimeout(() => api.invoke('tasks:push', taskView()), 60); };
const taskView = (): TaskView => { if (!S.project) return { project: null, docs: [], current: null, tasks: [], manuscript: [] }; const ds = allDocs(); return { project: S.project.title, current: E.currentDoc(), tasks: S.project.tasks, docs: docsIn(root('manuscript')).map((d) => ({ id: d.id, title: d.title })), manuscript: ds.filter((d) => !isDefault(d.id)).map((d) => ({ docId: d.id, title: d.title, items: findTasks(S.docs.get(d.id) ?? '') })).filter((x) => x.items.length) }; };
const under = (ts: Task[], i: number) => { let j = i + 1; while (j < ts.length && ts[j].depth > ts[i].depth && ts[j].docId === ts[i].docId) j++; return j; };
function taskAction(a: any) {
  if (!S.project) return; const ts = S.project.tasks; const i = ts.findIndex((t) => t.id === a.id);
  if (a.type === 'add') { const t: Task = { id: uid(), text: a.text, done: false, depth: 0, docId: a.docId ?? null }; if (a.parent) { const p = ts.findIndex((x) => x.id === a.parent); if (p < 0) return; t.depth = ts[p].depth + 1; t.docId = ts[p].docId; ts[p].done = false; ts.splice(under(ts, p), 0, t); } else ts.push(t); }
  else if (a.type === 'manuscript') { const t = S.docs.get(a.docId); const e = t !== undefined && taskEdit(t, a.line, a.text, a.done); if (e) replaceText(a.docId, t!.slice(0, e.from) + e.insert + t!.slice(e.to)); return pushTasks(); }
  else if (a.type === 'open') { open(a.docId); if (a.line != null) E.reveal(a.docId, a.line); return; }
  else if (a.type === 'clear') S.project.tasks = ts.filter((t) => !t.done);
  else if (i < 0) return; else if (a.type === 'toggle') { for (let k = i; k < under(ts, i); k++) ts[k].done = a.done; } else if (a.type === 'edit') ts[i].text = a.text; else if (a.type === 'remove') ts.splice(i, under(ts, i) - i);
  else if (a.type === 'indent') { const max = i > 0 && ts[i - 1].docId === ts[i].docId ? ts[i - 1].depth + 1 : 0; const e = under(ts, i); const d = Math.max(0, Math.min(max, ts[i].depth + a.by)) - ts[i].depth; for (let k = i; k < e; k++) ts[k].depth += d; }
  touchTree(true); pushTasks();
}

// ---------- commands ----------
interface Cmd { id: string; name: string; key?: string; run: () => void; home?: boolean }
const near = () => node(E.currentDoc() ?? S.current) ?? root('manuscript'); const msNear = () => { const n = near(); return section(n.id) === 'manuscript' ? n : root('manuscript'); };
const cmds: Cmd[] = [
  { id: 'palette', name: 'Find a command or page', key: 'Ctrl+P', run: palette }, { id: 'scene', name: 'New scene', key: 'Ctrl+N', run: () => { set({ binderOpen: true }); B.create('doc', 'Untitled scene', msNear()); } }, { id: 'chapter', name: 'New chapter', key: 'Ctrl+Shift+N', run: () => { set({ binderOpen: true }); B.create('folder', 'Untitled chapter', root('manuscript')); } },
  { id: 'save', name: 'Save now', key: 'Ctrl+S', run: async () => { await flush(); if (S.saveState === 'saved') toast('Saved. Nightquill also does this every time you pause.'); } }, { id: 'export', name: 'Export\u2026', key: 'Ctrl+E', run: () => D.exportDialog() }, { id: 'export-this', name: 'Export this page or chapter\u2026', run: () => D.exportDialog(S.current ?? undefined) },
  { id: 'import', name: 'Import Word, Markdown or text\u2026', run: async () => { const f = await D.importFiles(); if (f) open(f); } }, { id: 'new', name: 'New project\u2026', run: D.newProjectDialog, home: true }, { id: 'open', name: 'Open project\u2026', key: 'Ctrl+O', run: () => D.openProject(() => api.invoke('project:pick')), home: true }, { id: 'close', name: 'Close project', run: async () => { await flush(); if (hasUnsaved()) return toast('Still saving. Try again in a moment.', 'error'); S.project = null; S.current = null; E.show(null); emit('project'); } },
  { id: 'find', name: 'Find and replace', key: 'Ctrl+F', run: () => { setView('editor'); E.find(); } }, { id: 'define', name: 'Synonyms and definition for the word at the cursor', key: 'Ctrl+Shift+D', run: synonyms },
  { id: 'v-edit', name: 'Go to: page', key: 'Alt+1', run: () => setView('editor') }, { id: 'v-board', name: 'Go to: corkboard', key: 'Alt+2', run: () => setView('board') }, { id: 'v-graph', name: 'Go to: relationship graph', key: 'Alt+3', run: () => setView('graph') }, { id: 'whole', name: 'Read the whole manuscript as one page', key: 'Ctrl+Shift+M', run: () => { S.view = 'editor'; open('manuscript'); } },
  { id: 'binder', name: 'Show or hide the sidebar', key: 'Ctrl+\\', run: () => flip('binderOpen') }, { id: 'files', name: 'Files around this project', key: 'Ctrl+Shift+E', run: () => set({ binderOpen: true, sideTab: 'files' }) }, { id: 'details', name: 'Show or hide details', key: 'Ctrl+Shift+I', run: () => flip('inspectorOpen') }, { id: 'tasks', name: 'Show or hide the task window', key: 'Ctrl+Shift+K', run: () => api.invoke('win:tasks') }, { id: 'yt', name: 'Show or hide the YouTube player', key: 'Ctrl+Shift+Y', run: () => api.invoke('win:yt') },
  { id: 'focus', name: 'Next focus mode', key: 'Ctrl+Shift+F', run: () => { const o = ['off', 'sentence', 'paragraph'] as const; const f = o[(o.indexOf(S.settings.focus) + 1) % 3]; set({ focus: f }); toast(f === 'off' ? 'Focus off' : `${cap(f)} focus`); } }, { id: 'typewriter', name: 'Typewriter scrolling', key: 'Ctrl+Shift+T', run: () => { flip('typewriter'); toast(S.settings.typewriter ? 'Typewriter scrolling on' : 'Typewriter scrolling off'); } }, { id: 'sounds', name: 'Typewriter sounds', run: () => flip('sounds') },
  { id: 'grammar', name: 'Colour all parts of speech on or off', key: 'Ctrl+Shift+G', run: () => { const on1 = !Object.values(S.settings.pos).some(Boolean); set({ pos: { adj: on1, verb: on1, noun: on1, adv: on1, conj: on1 } }); } }, { id: 'full', name: 'Full screen', key: 'F11', run: () => api.invoke('win:full'), home: true }, { id: 'settings', name: 'Settings', key: 'Ctrl+,', run: () => D.settingsDialog(), home: true }, { id: 'backups', name: 'Backups', run: () => D.settingsDialog('backup') }, { id: 'plugins', name: 'Plugins', run: () => set({ binderOpen: true, sideTab: 'plugins' }) }, { id: 'folder', name: 'Open the project folder', run: () => api.invoke('project:reveal') }, { id: 'link', name: 'Add a web link', key: 'Ctrl+K', run: addLink }, { id: 'break', name: 'Insert a scene break', run: () => C.sceneBreak(E.view) }, { id: 'note', name: 'Insert a footnote', run: () => C.footnote(E.view) },
  ...(['p', 'h1', 'h2', 'h3'] as const).map((b, i) => ({ id: b, name: i ? `Heading ${i}` : 'Body text', key: `Ctrl+${i}`, run: () => C.setBlock(E.view, b) })),
];
const run = (id: string) => cmds.find((c) => c.id === id)!.run();
function palette() {
  const inp = h('input', { type: 'text', placeholder: 'Type a command or a page name', 'aria-label': 'Search commands and pages' }); const list = h('div', { class: 'plist', role: 'listbox' }); let items: { name: string; hint: string; run: () => void }[] = []; let at = 0;
  const all = () => [...cmds.filter((c) => c.id !== 'palette' && (S.project || c.home)).map((c) => ({ name: c.name, hint: c.key ?? '', run: c.run })), ...[...P.commands.values()].map((c) => ({ name: c.name, hint: 'Plugin', run: c.run })), ...(S.project ? allDocs().map((d) => ({ name: d.title, hint: 'Page', run: () => open(d.id) })) : [])]; const src = all();
  const score = (n: string, q: string) => { n = n.toLowerCase(); if (!q) return 1; const i = n.indexOf(q); if (i >= 0) return 100 - i; let k = 0; for (const c of n) if (c === q[k]) k++; return k === q.length ? 10 : 0; };
  const draw = () => { const q = inp.value.trim().toLowerCase(); items = src.map((i) => ({ i, s: score(i.name, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 60).map((x) => x.i); at = Math.min(at, Math.max(0, items.length - 1)); list.replaceChildren(...(items.length ? items.map((i, k) => h('button', { type: 'button', role: 'option', tabIndex: -1, 'aria-selected': String(k === at), onclick: () => pick(i) }, h('span', null, i.name), i.hint && h('kbd', null, i.hint))) : [h('p', { class: 'none' }, 'No matches.')])); list.children[at]?.scrollIntoView({ block: 'nearest' }); };
  inp.oninput = () => { at = 0; draw(); }; inp.onkeydown = (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % (items.length || 1); draw(); } if (e.key === 'Enter' && items[at]) { e.preventDefault(); pick(items[at]); } }; const pick = (i: { run: () => void }) => { close(); if (S.project && S.view === 'editor' && E.shown.length) E.view.focus(); i.run(); };
  const close = popover({ x: innerWidth / 2 - 270, y: 70 }, h('div', null, inp, list), 'palette'); draw(); inp.focus();
}
function keys(e: KeyboardEvent) {
  if (document.querySelector('dialog[open]')) return; const k = [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', e.code.startsWith('Digit') ? e.code.slice(5) : e.code === 'Backslash' ? '\\' : e.key.length === 1 ? e.key.toUpperCase() : e.key].filter(Boolean).join('+');
  const c = cmds.find((x) => x.key === k); if (!c || (!S.project && !c.home)) return; e.preventDefault(); e.stopPropagation(); closeCard(); if (k !== 'Ctrl+P') closeMenus(); c.run();
}
function appMenu(a: HTMLElement) { const c = (id: string): Item => { const x = cmds.find((y) => y.id === id)!; return { label: x.name, hint: x.key, disabled: !S.project && !x.home, run: x.run }; }; menu(a, [c('new'), c('open'), c('close'), '-', c('import'), c('export'), c('export-this'), c('folder'), '-', c('whole'), c('find'), c('details'), c('full'), '-', c('backups'), c('plugins'), c('settings')]); }

// ---------- start ----------
async function start() {
  const { settings } = await api.invoke<{ settings: Settings }>('settings:get'); S.settings = settings;
  add($('#tl'), [iconBtn('menu', 'Menu', (e) => appMenu(e.currentTarget as HTMLElement)), iconBtn('page', 'Sidebar (Ctrl+\\)', () => flip('binderOpen'), { id: 'bindbtn' })]);
  add($('#views'), ([['editor', 'page', 'Page (Alt+1)'], ['board', 'board', 'Corkboard (Alt+2)'], ['graph', 'graph', 'Relationship graph (Alt+3)']] as const).map(([v, i, t]) => iconBtn(i, t, () => setView(v), { 'data-v': v })));
  add($('#tr'), [iconBtn('spark', 'Assistant', () => { $('#ai').hidden = !$('#ai').hidden; }, { id: 'aibtn', hidden: true }), iconBtn('task', 'Task window (Ctrl+Shift+K)', () => run('tasks'), { id: 'tkbtn' }), iconBtn('play', 'YouTube player (Ctrl+Shift+Y)', () => run('yt'), { id: 'ytbtn' }), iconBtn('info', 'Details (Ctrl+Shift+I)', () => flip('inspectorOpen')), iconBtn('gear', 'Settings (Ctrl+,)', () => D.settingsDialog()), h('span', { class: 'wc3' }, iconBtn('min', 'Minimise', () => api.invoke('win:min')), iconBtn('max', 'Maximise', () => api.invoke('win:max')), iconBtn('close', 'Close', () => api.invoke('win:close'), { id: 'quit' }))]);
  E.mount($('#editor'), open); toolbar(); B.initBinder(open); initFiles(open); initPlugPane(synonyms); add($('#sidetabs'), SIDE.map(([k, label]) => h('button', { type: 'button', role: 'tab', 'data-side': k, onclick: () => set({ sideTab: k }) }, label))); dragHandle($('#hl'), 'l'); dragHandle($('#hr'), 'r'); $('#goals').onclick = goals;
  E.keyListeners.add((k) => { click(k); if (S.settings.autoHide) document.body.classList.add('typing'); });
  document.addEventListener('mousemove', (e) => { if (document.body.classList.contains('typing') && (e.clientY < 90 || e.clientY > innerHeight - 50 || e.clientX < 60 || e.clientX > innerWidth - 50)) document.body.classList.remove('typing'); }); document.addEventListener('focusin', (e) => { if (!(e.target as HTMLElement).closest?.('#editor')) document.body.classList.remove('typing'); });
  document.addEventListener('keydown', keys, true); document.addEventListener('go', (e) => open((e as CustomEvent).detail)); new ResizeObserver(() => handles()).observe($('#page')); new ResizeObserver(() => handles()).observe(E.view.contentDOM);
  const bs = $('#bsize'); bs.onpointerdown = (e) => { bs.setPointerCapture(e.pointerId); bs.onpointermove = (m) => set({ binderWidth: Math.max(180, Math.min(520, m.clientX)) }); bs.onpointerup = () => { bs.onpointermove = null; }; };
  let dT: any; on('settings', look); on('save', saveState); on('doc', () => { statusSoon(); pushTasks(); clearTimeout(dT); dT = setTimeout(() => drawInspector(open), 700); }); on('view', drawView); let last: string | null = null;
  on('selection', () => { toolbarState(); if (S.project) statusSoon(); const d = E.currentDoc(); if (d !== last) { last = d; drawInspector(open); pushTasks(); } }); on('tree', () => { if (S.current && !node(S.current)) S.current = 'manuscript'; E.resync(); drawView(); pushTasks(); });
  on('project', () => { if (S.project) { const p = S.project; const f = p.lastOpen && node(p.lastOpen) ? p.lastOpen : docsIn(root('manuscript'))[0]?.id ?? 'manuscript'; S.current = f; E.show(f); } look(); emit('view'); saveState(); pushTasks(); if (S.project) E.view.focus(); });
  api.on('settings:changed', (s: Settings) => { if (!settingsPending() && JSON.stringify(s) !== JSON.stringify(S.settings)) { S.settings = s; emit('settings'); } }); api.on('tasks:action', taskAction); api.on('dict:at', (x: number, y: number) => { if (!lookupAt(E.view, x, y)) toast('Right-click directly on a word to see its synonyms.'); }); api.on('app:warn', (m: string) => toast(m, 'error')); api.on('project:check', async () => {
    // Our own edits go to disk first; if the file also changed elsewhere, that version is kept aside.
    await flush(); if (!S.project || hasUnsaved()) return; const c = await api.invoke<Record<string, string>>('project:external'); let n = 0; for (const id in c) { if (S.docs.get(id) !== c[id]) { replaceText(id, c[id]); n++; } } if (n) toast(`${n === 1 ? 'A page was' : `${n} pages were`} changed by another program, and reloaded.`); });
  const aux = (k: string, v: boolean) => $(k === 'tasks' ? '#tkbtn' : '#ytbtn').setAttribute('aria-pressed', String(v)); api.on('win:aux', aux); api.invoke('win:aux-state').then((s) => { aux('tasks', s.tasks); aux('yt', s.yt); });
  api.on('app:flush', async () => { try { await flushSettings(); } catch { /* settings only */ } await flush(); if (S.project && hasUnsaved()) api.invoke('app:flush-failed', S.saveError || 'Unknown error'); else api.invoke('app:flushed'); });
  look(); drawView(); await P.initPlugins(); await document.fonts.ready;
  if (settings.recent[0]) try { loadProject(await api.invoke<OpenedProject>('project:open', settings.recent[0])); } catch (e: any) { toast(e.message, 'error'); S.settings.recent = S.settings.recent.slice(1); drawView(); }
  document.body.dataset.ready = '1';
}
start().catch((e) => { console.error(e); toast(`Nightquill couldn\u2019t start properly: ${e.message}`, 'error'); });
