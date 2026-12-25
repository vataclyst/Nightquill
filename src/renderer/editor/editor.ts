import { EditorState, Prec, Transaction, type StateEffect } from '@codemirror/state';
import { drawSelection, EditorView, keymap, placeholder } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, redo, undo } from '@codemirror/commands';
import { autocompletion, completionKeymap, type CompletionContext } from '@codemirror/autocomplete';
import { openSearchPanel, search, searchKeymap } from '@codemirror/search';
import { SECTIONS } from '../../shared/types';
import { tags } from '../../shared/markdown';
import { docsIn } from '../../shared/tree';
import { allDocs, bridge, emit, isDefault, node, on, S, section, setDoc, touchTree } from '../state';
import { aiField, authorship, setAi } from './authorship';
import { enter, indent, wrap } from './commands';
import { attachHover, closeCard } from './hover';
import { livePreview, refresh } from './live';
import { join, labels, scenes, split } from './scenes';

export let view: EditorView;
/** Which documents are in the editor, and whether they are joined into one page. */
export let shown: string[] = []; let joined = false; let quiet = false; let shownHeads = '';
const heads = (ids: string[]) => ids.map((i) => `${labels.crumbs(i)}/${labels.title(i)}`).join('\n');
const cache = new Map<string, { state: EditorState; scroll: StateEffect<any> }>();

function complete(c: CompletionContext) {
  const m = c.matchBefore(/\[\[[^\]\n|]*/);
  if (m) return { from: m.from + 2, options: allDocs().filter((n) => !isDefault(n.id)).map((n) => { const s = section(n.id)!; return { label: n.title, detail: SECTIONS.find((x) => x.id === s)!.singular, boost: s === 'manuscript' ? -20 : 0, apply: (v: EditorView, _c: any, from: number, to: number) => { const after = v.state.sliceDoc(to, to + 2) === ']]'; const ins = n.title + (after ? '' : ']]'); v.dispatch({ changes: { from, to, insert: ins }, selection: { anchor: from + n.title.length + 2 }, userEvent: 'input.complete' }); } }; }), validFor: /^[^\]\n|]*$/ };
  const t = c.matchBefore(/(?:^|\s)#[\p{L}][\p{L}\p{N}_/-]*/u); if (!t) return null;
  const typed = t.text.trim().slice(1).toLowerCase(); const all = new Set<string>(); for (const d of allDocs()) for (const x of tags(S.docs.get(d.id) ?? '')) if (x !== typed) all.add(x);
  return all.size ? { from: t.to - typed.length, options: [...all].map((label) => ({ label })) } : null;
}
export const keyListeners = new Set<(k: 'key' | 'enter' | 'space' | 'back') => void>();
const extensions = [
  history({ newGroupDelay: 600 }), drawSelection({ cursorBlinkRate: 1100 }), EditorView.lineWrapping, scenes, livePreview, authorship, placeholder('Start writing\u2026'), search({ top: true }),
  autocompletion({ override: [complete], icons: false, activateOnTyping: true }),
  Prec.high(keymap.of([{ key: 'Enter', run: enter }, { key: 'Tab', run: indent(1), shift: indent(-1) }, { key: 'Mod-b', run: (v) => (wrap(v, 'strong', '**', '**'), true) }, { key: 'Mod-i', run: (v) => (wrap(v, 'em', '*', '*'), true) }, { key: 'Mod-u', run: (v) => (wrap(v, 'u', '<u>', '</u>'), true) }])),
  Prec.highest(keymap.of(completionKeymap)), keymap.of([...searchKeymap, ...historyKeymap, ...defaultKeymap.filter((k) => !['Mod-/', 'Alt-A', 'Shift-Alt-a', 'Mod-Enter'].includes(k.key ?? ''))]),
  EditorView.contentAttributes.of(() => ({ spellcheck: String(S.settings.spellcheck), autocorrect: 'off', 'aria-label': 'Manuscript text' })),
  EditorView.domEventHandlers({ keydown: (e) => { if (!e.ctrlKey && !e.altKey && !e.metaKey && (e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace')) keyListeners.forEach((f) => f(e.key === 'Enter' ? 'enter' : e.key === ' ' ? 'space' : e.key === 'Backspace' ? 'back' : 'key')); return false; } }),
  EditorView.updateListener.of((u) => { if (u.docChanged && !quiet) store(); else if (u.transactions.some((t) => t.effects.some((e) => e.is(setAi)))) saveRanges(); if (u.selectionSet || u.docChanged) emit('selection'); }),
];
/** Pushes the editor's text back into the project, one file per scene. */
function store() {
  if (!shown.length) return;
  if (!joined) setDoc(shown[0], view.state.doc.toString()); else for (const s of split(view.state)) setDoc(s.id, view.state.sliceDoc(s.from, s.to));
  saveRanges();
}
function saveRanges() {
  if (!S.project || !shown.length) return; const rs = view.state.field(aiField); let changed = false;
  for (const p of joined ? split(view.state) : [{ id: shown[0], from: 0, to: view.state.doc.length }]) {
    const mine = rs.filter((r) => r.from < p.to && r.to > p.from).map((r) => ({ from: Math.max(r.from, p.from) - p.from, to: Math.min(r.to, p.to) - p.from })).map((r) => ({ ...r, text: view.state.sliceDoc(p.from + r.from, p.from + r.to) }));
    if (JSON.stringify(S.project.authorship[p.id] ?? []) !== JSON.stringify(mine)) { if (mine.length) S.project.authorship[p.id] = mine; else delete S.project.authorship[p.id]; changed = true; }
  }
  if (changed) touchTree(true);
}
/** Saved ranges, re-found by their text if the file was edited outside the app. */
function ranges(id: string, text: string) { return (S.project!.authorship[id] ?? []).flatMap((r) => { if (text.slice(r.from, r.to) === r.text) return [{ from: r.from, to: r.to }]; const i = text.indexOf(r.text); return i >= 0 && r.text ? [{ from: i, to: i + r.text.length }] : []; }); }

export function mount(parent: HTMLElement, open: (id: string) => void) {
  view = new EditorView({ parent, state: EditorState.create({ extensions }) }); attachHover(view, open);
  labels.title = (id) => node(id)?.title ?? ''; labels.open = open;
  labels.crumbs = (id) => { const path: string[] = []; const walk = (ns: any[], p: string[]): boolean => ns.some((n) => (n.id === id ? (path.push(...p), true) : n.children ? walk(n.children, [...p, n.title]) : false)); for (const r of S.project!.root) if (walk(r.children ?? [], [])) break; return path.join(' \u203a '); };
  on('settings', () => { closeCard(); view.dispatch({ effects: refresh.of(null) }); requestAnimationFrame(() => view.requestMeasure()); });
  on('project', () => { cache.clear(); shown = []; });
  on('tree', () => { if (S.project && shown.length) view.dispatch({ effects: refresh.of(null) }); }); // pages may have been added, renamed or removed
}
function remember() { if (shown.length && !joined) cache.set(shown[0], { state: view.state, scroll: view.scrollSnapshot() }); }
export function show(id: string | null) {
  closeCard(); remember(); const n = node(id); const docs = n ? docsIn(n) : [];
  joined = n?.type === 'folder'; shown = docs.map((d) => d.id); shownHeads = heads(shown); quiet = true;
  const text = joined ? join(docs.map((d) => ({ id: d.id, text: S.docs.get(d.id) ?? '' }))) : (docs[0] && S.docs.get(docs[0].id)) ?? '';
  const c = !joined && docs[0] ? cache.get(docs[0].id) : undefined;
  if (c && c.state.doc.toString() === text) { view.setState(c.state); view.dispatch({ effects: [c.scroll, refresh.of(null)] }); }
  else {
    view.setState(EditorState.create({ doc: text, extensions })); let rs: { from: number; to: number }[] = [];
    if (joined) for (const s of split(view.state)) rs.push(...ranges(s.id, view.state.sliceDoc(s.from, s.to)).map((r) => ({ from: r.from + s.from, to: r.to + s.from }))); else if (docs[0]) rs = ranges(docs[0].id, text);
    view.dispatch({ effects: rs.length ? [setAi.of(rs)] : [], annotations: Transaction.addToHistory.of(false), selection: { anchor: joined && docs.length ? split(view.state)[0].from : 0 } }); view.scrollDOM.scrollTop = 0;
  }
  quiet = false; emit('selection');
}
/** Rebuild when scenes are added, removed, renamed or reordered under the open folder. */
export function resync() {
  const n = node(S.current); if (!n) { if (shown.length) show(null); return; }
  if (n.type === 'doc') { if (shown[0] !== n.id || joined) show(n.id); return; }
  const want = docsIn(n).map((d) => d.id); 
  if (!joined || want.join() !== shown.join() || heads(want) !== shownHeads) { const top = view.scrollDOM.scrollTop; show(n.id); view.scrollDOM.scrollTop = top; }
}
bridge.apply = (id, text) => {
  if (!shown.includes(id)) { cache.delete(id); return false; } const p = joined ? split(view.state).find((s) => s.id === id)! : { from: 0, to: view.state.doc.length }; const old = view.state.sliceDoc(p.from, p.to);
  let a = 0; while (a < old.length && a < text.length && old[a] === text[a]) a++; let b = 0; while (b < old.length - a && b < text.length - a && old[old.length - 1 - b] === text[text.length - 1 - b]) b++;
  view.dispatch({ changes: { from: p.from + a, to: p.to - b, insert: text.slice(a, text.length - b) }, userEvent: 'input.sync' }); return true;
};
export function insertAi(text: string, replace: boolean) {
  const m = view.state.selection.main; const from = replace ? m.from : m.to; const before = view.state.sliceDoc(Math.max(0, from - 1), from); const ins = !replace && before && !/\s/.test(before) && !/^[\s.,;:!?]/.test(text) ? ` ${text}` : text;
  const cs = view.state.changes({ from, to: m.to, insert: ins }); const start = from + ins.length - text.length;
  view.dispatch({ changes: cs, selection: { anchor: from + ins.length }, scrollIntoView: true, userEvent: 'input.ai' });
  view.dispatch({ effects: setAi.of([...view.state.field(aiField), { from: start, to: start + text.length }]), annotations: Transaction.addToHistory.of(false) }); view.focus();
}
/** The document the cursor is in. */
export function currentDoc(): string | null { if (!shown.length) return null; if (!joined) return shown[0]; const p = view.state.selection.main.head; return split(view.state).find((s) => p <= s.to)?.id ?? shown[0]; }
export function reveal(id: string, line: number) {
  const base = joined ? split(view.state).find((s) => s.id === id)?.from ?? 0 : 0; const l = view.state.doc.line(Math.min(view.state.doc.lines, view.state.doc.lineAt(base).number + line)); view.dispatch({ selection: { anchor: l.to }, effects: EditorView.scrollIntoView(l.from, { y: 'center' }) }); view.focus();
}
export const doUndo = () => { undo(view); view.focus(); }; export const doRedo = () => { redo(view); view.focus(); }; export const find = () => openSearchPanel(view);
