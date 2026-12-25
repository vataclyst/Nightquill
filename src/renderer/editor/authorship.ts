import { StateEffect, StateField, type ChangeDesc } from '@codemirror/state';
import { invertedEffects } from '@codemirror/commands';
import { Decoration, EditorView } from '@codemirror/view';
export interface R { from: number; to: number }
/** Moves AI ranges along with edits. Anything a person types inside one is cut out of it. */
export function mapRanges(rs: readonly R[], ch: ChangeDesc): R[] {
  let out = rs.map((r) => ({ from: ch.mapPos(r.from, 1), to: ch.mapPos(r.to, -1) })).filter((r) => r.to > r.from);
  ch.iterChangedRanges((_a, _b, f, t) => { if (t > f) out = out.flatMap((r) => (t <= r.from || f >= r.to ? [r] : [{ from: r.from, to: f }, { from: t, to: r.to }].filter((x) => x.to > x.from))); });
  return out;
}
export const setAi = StateEffect.define<R[]>({ map: (r, ch) => mapRanges(r, ch) });
export const aiField = StateField.define<R[]>({
  create: () => [],
  update(v, tr) { if (tr.docChanged && v.length) v = mapRanges(v, tr.changes); for (const e of tr.effects) if (e.is(setAi)) v = [...e.value].sort((a, b) => a.from - b.from); return v; },
  provide: (f) => EditorView.decorations.from(f, (v) => Decoration.set(v.map((r) => Decoration.mark({ class: 'nq-ai', attributes: { title: 'Written by AI' } }).range(r.from, r.to)))),
});
const same = (a: R[], b: R[]) => a.length === b.length && a.every((x, i) => x.from === b[i].from && x.to === b[i].to);
export const authorship = [aiField, invertedEffects.of((tr) => { const a = tr.startState.field(aiField), b = tr.state.field(aiField); return (a.length || b.length) && !same(a, b) ? [setAi.of(a)] : []; })];
