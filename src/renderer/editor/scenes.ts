import { EditorSelection, EditorState, RangeSetBuilder, StateField, type ChangeSpec, type Extension, type Text } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { SEP } from '../../shared/markdown';
/**
 * "Whole book" editing. Scenes are joined into one document with a protected marker line
 * before each. The markers can't be typed into or deleted, so every edit maps back to one file.
 */
export interface Sep { id: string; from: number; to: number }
export const labels = { title: (_id: string) => '', crumbs: (_id: string) => '', open: (_id: string) => {} };
export const join = (parts: { id: string; text: string }[]) => parts.map((p) => `${SEP}${p.id}\n${p.text}`).join('\n');
const scan = (doc: Text): Sep[] => { const out: Sep[] = []; let pos = 0; for (const it = doc.iterLines(); !it.next().done; ) { if (it.value.startsWith(SEP)) out.push({ id: it.value.slice(SEP.length), from: pos, to: pos + it.value.length }); pos += it.value.length + 1; } return out; };

class SepWidget extends WidgetType {
  constructor(readonly id: string, readonly title: string, readonly crumbs: string, readonly first: boolean) { super(); }
  eq(o: SepWidget) { return o.id === this.id && o.title === this.title && o.crumbs === this.crumbs && o.first === this.first; }
  toDOM() {
    const d = document.createElement('div'); d.className = `nq-sep${this.first ? ' first' : ''}`; d.contentEditable = 'false';
    const b = document.createElement('button'); b.type = 'button'; b.title = 'Open this scene on its own'; b.textContent = this.title; b.onclick = () => labels.open(this.id);
    if (this.crumbs) { const c = document.createElement('span'); c.textContent = this.crumbs; d.append(c); }
    d.append(b); return d;
  }
  ignoreEvent() { return true; }
}
const deco = (seps: Sep[]) => { const b = new RangeSetBuilder<Decoration>(); seps.forEach((s, i) => b.add(s.from, s.to, Decoration.replace({ widget: new SepWidget(s.id, labels.title(s.id), labels.crumbs(s.id), i === 0), block: true }))); return b.finish(); };
export const sepField = StateField.define<{ seps: Sep[]; deco: DecorationSet }>({
  create: (st) => { const seps = scan(st.doc); return { seps, deco: deco(seps) }; },
  update(v, tr) { if (!tr.docChanged || !v.seps.length) return v; const seps = v.seps.map((s) => ({ id: s.id, from: tr.changes.mapPos(s.from, 1), to: tr.changes.mapPos(s.to, -1) })); return { seps, deco: v.deco.map(tr.changes) }; },
  provide: (f) => [EditorView.decorations.from(f, (v) => v.deco), EditorView.atomicRanges.of((view) => view.state.field(f).deco)],
});
const guarded = (st: EditorState) => st.field(sepField).seps.map((s, i) => [i ? s.from - 1 : -1, s.to + 1] as const);
const guard = EditorState.transactionFilter.of((tr) => {
  const st = tr.startState; if (!tr.docChanged || !st.field(sepField, false)?.seps.length) return tr;
  const prot = guarded(st); let bad = false; const fixed: ChangeSpec[] = [];
  tr.changes.iterChanges((f, t, _a, _b, ins) => {
    let text = ins.toString(); if (text.includes(SEP)) { bad = true; text = text.split('\n').filter((l) => !l.startsWith(SEP)).join('\n'); }
    const hits = prot.filter(([a, b]) => (f === t ? f > a && f < b : f < b && t > a));
    if (!hits.length) { fixed.push({ from: f, to: t, insert: text }); return; }
    bad = true; let at = f; let placed = false;
    const seg = (x: number, y: number) => { if (y > x || (!placed && text && y === x)) { fixed.push({ from: x, to: y, insert: placed ? '' : text }); placed = true; } };
    for (const [a, b] of hits) { if (a >= at) seg(at, a); at = Math.max(at, b); }
    if (at <= Math.max(t, at)) seg(at, Math.max(at, t));
  });
  if (!bad) return tr;
  const cs = st.changes(fixed); let head = -1; cs.iterChanges((_f, _t, _a, b) => { if (head < 0) head = b; });
  return { changes: cs, selection: head >= 0 ? EditorSelection.cursor(Math.min(head, cs.newLength)) : undefined, scrollIntoView: true, userEvent: 'input' };
});
export const scenes: Extension = [
  sepField, guard,
  EditorView.clipboardOutputFilter.of((t) => t.split('\n').filter((l) => !l.startsWith(SEP)).join('\n')),
  EditorView.clipboardInputFilter.of((t) => t.replace(/\u2063/g, '')),
];
/** The text of each scene inside a joined document. */
export function split(st: EditorState): { id: string; from: number; to: number }[] {
  const s = st.field(sepField).seps; return s.map((x, i) => ({ id: x.id, from: Math.min(x.to + 1, st.doc.length), to: i + 1 < s.length ? s[i + 1].from - 1 : st.doc.length }));
}
