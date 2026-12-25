import { EditorSelection, type ChangeSpec, type StateCommand } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { parseLine, SEP, type Align, type Inline, type InlineType } from '../../shared/markdown';
import { parse } from './live';
import { sepField, split } from './scenes';

const wordAt = (v: EditorView, p: number) => { const w = v.state.wordAt(p); return w ? { from: w.from, to: w.to } : null; };
function enclosing(v: EditorView, from: number, to: number, t: InlineType): (Inline & { at: number }) | null {
  const l = v.state.doc.lineAt(from); if (to > l.to) return null; let best: any = null;
  const walk = (ns: Inline[]) => { for (const n of ns) { if (n.t === t && l.from + n.from <= from && l.from + n.to >= to) best = { ...n, at: l.from }; if (n.children) walk(n.children); } };
  walk(parse(l.text).inl); return best;
}
/** The selected stretch of each line's content, leaving list bullets and heading marks alone. */
function pieces(v: EditorView): { from: number; to: number }[] {
  let { from, to } = v.state.selection.main;
  if (from === to) { const w = wordAt(v, from); return w ? [w] : [{ from, to }]; }
  const out = []; for (let p = from; p <= to; ) { const l = v.state.doc.lineAt(p); const { line } = parse(l.text); let a = Math.max(from, l.from + line.a), b = Math.min(to, l.from + line.b); const s = v.state.sliceDoc(a, Math.max(a, b)); a += s.length - s.trimStart().length; b -= s.length - s.trimEnd().length; if (b > a && line.kind !== 'sep') out.push({ from: a, to: b }); p = l.to + 1; }
  return out;
}
export function wrap(v: EditorView, t: InlineType, open: string, close: string, replace = false) {
  const ps = pieces(v); if (!ps.length) return; const s = v.state.selection.main; const on = ps.map((p) => enclosing(v, p.from, p.to, t)); const ch: ChangeSpec[] = [];
  if (on.every(Boolean)) {
    for (const n of on as (Inline & { at: number })[]) { ch.push({ from: n.at + n.from, to: n.at + n.a, insert: replace ? open : '' }, { from: n.at + n.b, to: n.at + n.to, insert: replace ? close : '' }); }
    v.dispatch({ changes: ch, userEvent: 'input.format' });
  } else {
    ps.forEach((p, i) => { if (!on[i]) ch.push({ from: p.from, insert: open }, { from: p.to, insert: close }); }); const cs = v.state.changes(ch);
    const sel = ps.length === 1 && s.empty && ps[0].from === ps[0].to ? EditorSelection.cursor(ps[0].from + open.length) : EditorSelection.range(cs.mapPos(s.empty ? s.head : ps[0].from, 1), cs.mapPos(s.empty ? s.head : ps.at(-1)!.to, -1));
    v.dispatch({ changes: cs, selection: sel, userEvent: 'input.format' });
  }
  v.focus();
}
export const highlight = (v: EditorView, color: string | null) => (color ? wrap(v, 'hl', '==', color === 'yellow' ? '==' : `=={.${color}}`, true) : clear(v, 'hl'));
export const fontSpan = (v: EditorView, font: string | null) => (font ? wrap(v, 'span', '[', `]{font="${font}"}`, true) : clear(v, 'span'));
function clear(v: EditorView, t: InlineType) { const ch: ChangeSpec[] = []; for (const p of pieces(v)) { const n = enclosing(v, p.from, p.to, t); if (n) ch.push({ from: n.at + n.from, to: n.at + n.a }, { from: n.at + n.b, to: n.at + n.to }); } if (ch.length) v.dispatch({ changes: ch, userEvent: 'input.format' }); v.focus(); }

function lines(v: EditorView) { const { from, to } = v.state.selection.main; const out = []; for (let p = from; p <= to; ) { const l = v.state.doc.lineAt(p); if (!l.text.startsWith(SEP)) out.push(l); p = l.to + 1; } return out; }
export type BlockName = 'p' | 'h1' | 'h2' | 'h3' | 'quote' | 'ul' | 'ol' | 'task';
export const blockAt = (v: EditorView): BlockName => { const l = parse(v.state.doc.lineAt(v.state.selection.main.head).text).line; return (l.kind === 'h' ? (`h${Math.min(3, l.level)}` as BlockName) : ['quote', 'ul', 'ol', 'task'].includes(l.kind) ? (l.kind as BlockName) : 'p'); };
export function setBlock(v: EditorView, b: BlockName) {
  const ls = lines(v); const full = ls.filter((l) => l.text.trim()); const use = full.length ? full : ls;
  const name = (t: string) => { const l = parseLine(t); return l.kind === 'h' ? `h${l.level}` : l.kind; }; const off = use.every((l) => name(l.text) === b) && b !== 'p';
  const pre = (i: number) => (off || b === 'p' ? '' : b[0] === 'h' ? `${'#'.repeat(+b[1])} ` : b === 'quote' ? '> ' : b === 'ul' ? '- ' : b === 'ol' ? `${i + 1}. ` : '- [ ] ');
  const cs = v.state.changes(use.map((l, i) => { const p = parseLine(l.text); return { from: l.from, to: l.from + (p.kind === 'blank' || p.kind === 'hr' ? 0 : p.a), insert: pre(i) }; }));
  v.dispatch({ changes: cs, selection: v.state.selection.map(cs, 1), userEvent: 'input.format' }); v.focus();
}
export const alignAt = (v: EditorView): Align => parse(v.state.doc.lineAt(v.state.selection.main.head).text).line.align ?? 'left';
export function setAlign(v: EditorView, a: Align) {
  const ch = lines(v).filter((l) => l.text.trim()).map((l) => ({ from: l.from + parseLine(l.text).b, to: l.to, insert: a === 'left' ? '' : ` {.${a}}` }));
  const cs = v.state.changes(ch); v.dispatch({ changes: cs, selection: v.state.selection.map(cs, -1), userEvent: 'input.format' }); v.focus();
}
export function sceneBreak(v: EditorView) { const l = v.state.doc.lineAt(v.state.selection.main.head); const s = `${l.text.trim() ? '\n' : ''}\n* * *\n\n`; const at = l.to; v.dispatch({ changes: { from: at, insert: s }, selection: { anchor: at + s.length }, scrollIntoView: true, userEvent: 'input' }); v.focus(); }
export function footnote(v: EditorView) {
  const p = v.state.selection.main.to; const sc = split(v.state).find((s) => p >= s.from && p <= s.to) ?? { from: 0, to: v.state.doc.length }; const text = v.state.sliceDoc(sc.from, sc.to);
  let n = 1; while (text.includes(`[^${n}]`)) n++; const ref = `[^${n}]`; const def = `${text.endsWith('\n\n') || !text ? '' : text.endsWith('\n') ? '\n' : '\n\n'}[^${n}]: `;
  const cs = v.state.changes([{ from: p, insert: ref }, { from: sc.to, insert: def }]); v.dispatch({ changes: cs, selection: { anchor: sc.to + ref.length + def.length }, scrollIntoView: true, userEvent: 'input' }); v.focus();
}
export function link(v: EditorView, url: string) { const [p] = pieces(v); const t = v.state.sliceDoc(p.from, p.to) || url; v.dispatch({ changes: { from: p.from, to: p.to, insert: `[${t}](${url.replace(/[\s()]/g, encodeURIComponent)})` }, userEvent: 'input' }); v.focus(); }

/** Enter continues lists, quotes and alignment; on an empty item it ends them. */
export const enter: StateCommand = ({ state, dispatch }) => {
  const m = state.selection.main; const l = state.doc.lineAt(m.from); const p = parseLine(l.text);
  if (m.to > l.to || (!['ul', 'ol', 'task', 'quote'].includes(p.kind) && !p.align) || m.from < l.from + p.a) return false;
  if (p.a > 0 && p.kind !== 'h' && !l.text.slice(p.a, p.b).trim()) { dispatch(state.update({ changes: { from: l.from, to: l.to }, userEvent: 'input' })); return true; }
  const pre = l.text.slice(0, p.a); const next = p.kind === 'h' ? '' : p.kind === 'ol' ? pre.replace(/\d+/, String(p.num! + 1)) : p.kind === 'task' ? pre.replace(/\[[xX]\]/, '[ ]') : pre;
  const tail = p.align && m.from <= l.from + p.b ? ` {.${p.align}}` : ''; const ins = `${tail}\n${next}`;
  dispatch(state.update({ changes: { from: m.from, to: m.to, insert: ins }, selection: { anchor: m.from + ins.length }, scrollIntoView: true, userEvent: 'input' })); return true;
};
export const indent = (d: 1 | -1): StateCommand => ({ state, dispatch }) => {
  const { from, to } = state.selection.main; const ch: ChangeSpec[] = []; let list = false;
  for (let p = from; p <= to; ) { const l = state.doc.lineAt(p); if (['ul', 'ol', 'task'].includes(parseLine(l.text).kind)) { list = true; if (d > 0) ch.push({ from: l.from, insert: '  ' }); else { const n = /^ {0,2}|^\t/.exec(l.text)![0].length; if (n) ch.push({ from: l.from, to: l.from + n }); } } p = l.to + 1; }
  if (list) { dispatch(state.update({ changes: ch, userEvent: 'input.indent' })); return true; }
  if (d > 0) { dispatch(state.update(state.replaceSelection('\t'), { userEvent: 'input' })); return true; } return true;
};
export const hasScenes = (v: EditorView) => v.state.field(sepField).seps.length > 0;
