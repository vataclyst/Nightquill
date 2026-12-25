import winkNLP from 'wink-nlp';
import model from 'wink-eng-lite-web-model';
import type { Pos } from '../../shared/types';
let nlp: any;
export type Tag = 'adj' | 'verb' | 'noun' | 'adv' | 'conj' | 'aux' | '';
export interface Tok { from: number; to: number; tag: Tag; text: string }
const MAP: Record<string, Tag> = { ADJ: 'adj', VERB: 'verb', NOUN: 'noun', PROPN: 'noun', ADV: 'adv', CCONJ: 'conj', SCONJ: 'conj', AUX: 'aux' };
const cache = new Map<string, Tok[]>();
/** Tags one paragraph, offline. `s` is masked text, so offsets match the editor. Results are cached per paragraph. */
export function tag(s: string): Tok[] {
  const c = cache.get(s); if (c) return c;
  if (!s.trim()) return [];
  nlp ??= winkNLP(model as any, ['sbd', 'pos']);
  const its = nlp.its; const d = nlp.readDoc(s.replace(/[\u2018\u2019]/g, "'")).tokens(); const words: string[] = d.out(); const pos: string[] = d.out(its.pos); const out: Tok[] = [];
  const low = s.replace(/[\u2018\u2019]/g, "'"); let at = 0;
  words.forEach((w, i) => { const f = low.indexOf(w, at); if (f < 0) return; at = f + w.length; if (/[\p{L}]/u.test(w)) out.push({ from: f, to: at, tag: MAP[pos[i]] ?? '', text: w }); });
  if (cache.size > 6000) cache.clear();
  cache.set(s, out); return out;
}
const HAVE = /^(have|has|had|having|'ve|'d|be|am|is|are|was|were|been|being|'s|'re)$/i;
/** What the sentence says about the word at `at`, to put the right dictionary entry first. */
export function hintAt(s: string, at: number): { pos: Pos | null; participle: boolean } {
  const t = tag(s); const i = t.findIndex((x) => at >= x.from && at <= x.to); if (i < 0) return { pos: null, participle: false };
  const g = t[i].tag; let j = i - 1; while (j >= 0 && (t[j].tag === 'adv' || /^(n't|not)$/i.test(t[j].text))) j--;
  return { pos: g === 'aux' ? 'verb' : g === 'conj' || !g ? null : g, participle: j >= 0 && HAVE.test(t[j].text) };
}
