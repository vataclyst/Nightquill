import * as fs from 'node:fs';
import * as path from 'node:path';
import nlp from 'compromise';
import type { DictEntry, Pos, Sense } from '../shared/types';

const FILE: Record<Pos, string> = { noun: 'noun', verb: 'verb', adj: 'adj', adv: 'adv' };
const LETTER: Record<string, Pos> = { n: 'noun', v: 'verb', a: 'adj', s: 'adj', r: 'adv' };
const SUFFIX: Record<Pos, [string, string][]> = {
  noun: [['ses', 's'], ['ves', 'f'], ['ves', 'fe'], ['xes', 'x'], ['zes', 'z'], ['ches', 'ch'], ['shes', 'sh'], ['men', 'man'], ['ies', 'y'], ['s', '']],
  verb: [['ies', 'y'], ['es', 'e'], ['es', ''], ['s', ''], ['ied', 'y'], ['ed', 'e'], ['ed', ''], ['ing', 'e'], ['ing', '']],
  adj: [['ier', 'y'], ['iest', 'y'], ['er', ''], ['est', ''], ['er', 'e'], ['est', 'e']],
  adv: [],
};
interface Synset { type: string; words: string[]; ptrs: { sym: string; off: number; pos: Pos; src: number; dst: number }[]; gloss: string }
const T = () => (nlp as any).methods().two.transform;
const M = () => (nlp as any).model();
const clean = (w: string) => w.replace(/\((?:a|p|ip)\)$/, '').replace(/_/g, ' ');
const uniq = (a: string[]) => [...new Set(a)];

/** Inflect a base form ("stride" -> "strode"); multi-word verbs inflect their first word. */
export function inflect(word: string, form: string | null): string {
  if (!form) return word;
  try {
    if (form === 'Plural') { const parts = word.split(' '); parts.push(T().noun.toPlural(parts.pop()!, M())); return parts.join(' '); }
    if (form === 'Comparative' || form === 'Superlative') {
      const syll = word.match(/[aeiouy]+/g)?.length ?? 1;
      if (word.includes(' ') || syll > 2 || (syll === 2 && !/y$/.test(word))) return `${form === 'Comparative' ? 'more' : 'most'} ${word}`;
      return T().adjective[form === 'Comparative' ? 'toComparative' : 'toSuperlative'](word, M());
    }
    const [v, ...rest] = word.split(' '); const c = T().verb.conjugate(v, M());
    return [(form === 'Participle' ? c.Participle || c.PastTense : c[form]) || v, ...rest].join(' ');
  } catch { return word; }
}

export class WordNet {
  private index = {} as Record<Pos, Map<string, string>>;
  private data = {} as Record<Pos, Buffer>;
  private ready = false;
  constructor(private dir: string) {}

  load() {
    if (this.ready) return;
    for (const p of Object.keys(FILE) as Pos[]) {
      const m = new Map<string, string>();
      for (const l of fs.readFileSync(path.join(this.dir, `index.${FILE[p]}`), 'latin1').split('\n')) { if (l && l[0] !== ' ') m.set(l.slice(0, l.indexOf(' ')), l); }
      this.index[p] = m; this.data[p] = fs.readFileSync(path.join(this.dir, `data.${FILE[p]}`));
    }
    this.ready = true;
  }
  private synset(pos: Pos, off: number): Synset {
    const b = this.data[pos]; const l = b.toString('utf8', off, b.indexOf(10, off)); const bar = l.indexOf(' | ');
    const f = l.slice(0, bar).split(' '); const n = parseInt(f[3], 16); let i = 4; const words: string[] = [];
    for (let k = 0; k < n; k++, i += 2) words.push(clean(f[i]));
    const pc = +f[i++]; const ptrs: Synset['ptrs'] = [];
    for (let k = 0; k < pc; k++, i += 4) ptrs.push({ sym: f[i], off: +f[i + 1], pos: LETTER[f[i + 2]], src: parseInt(f[i + 3].slice(0, 2), 16), dst: parseInt(f[i + 3].slice(2), 16) });
    return { type: f[2], words, ptrs, gloss: l.slice(bar + 3).trim().replace(/`([^'`]*)'/g, '\u2018$1\u2019') };
  }
  private lemmas(w: string, pos: Pos): { lemma: string; form: string | null }[] {
    const has = (x: string) => this.index[pos].has(x.replace(/ /g, '_')); const out: { lemma: string; form: string | null }[] = [];
    const add = (lemma: string) => { if (lemma && lemma !== w && has(lemma) && !out.some((o) => o.lemma === lemma)) { const form = this.formOf(w, lemma, pos); if (form) out.push({ lemma, form }); } };
    try {
      if (pos === 'verb') for (const t of ['PastTense', 'Participle', 'PresentTense', 'Gerund']) add(T().verb.toInfinitive(w, M(), t));
      if (pos === 'noun') add(T().noun.toSingular(w, M()));
      if (pos === 'adj') { add(T().adjective.fromComparative(w, M())); add(T().adjective.fromSuperlative(w, M())); }
    } catch { /* rules below still apply */ }
    for (const [s, r] of SUFFIX[pos]) if (w.endsWith(s) && w.length > s.length + 1) {
      const base = w.slice(0, -s.length) + r; add(base);
      if (r === '' && /([b-df-hj-np-tv-z])\1$/.test(base)) add(base.slice(0, -1));
    }
    if (has(w)) { if (out.length && (pos === 'verb' || (pos === 'adj' && inflect(out[0].lemma, out[0].form) === w))) out.push({ lemma: w, form: null }); else out.unshift({ lemma: w, form: null }); }
    return out;
  }
  private formOf(w: string, lemma: string, pos: Pos): string | null {
    if (pos === 'noun') return 'Plural';
    if (pos === 'adj') return /(?:st|worst|most)$/.test(w) ? 'Superlative' : 'Comparative';
    const c = T().verb.conjugate(lemma, M());
    if (/ing$/.test(w)) return 'Gerund';
    if (w === c.PastTense) return 'PastTense';
    if (w === c.Participle) return 'Participle';
    if (w === c.PresentTense || /s$/.test(w)) return 'PresentTense';
    return /(ed|en|t|n)$/.test(w) ? 'PastTense' : null;
  }

  lookup(raw: string, hint?: { pos?: Pos | null; participle?: boolean }): DictEntry[] {
    this.load();
    const w = raw.toLowerCase().replace(/\u2019/g, "'").replace(/'s$/, '').trim(); const out: DictEntry[] = [];
    if (!w) return out;
    for (const pos of ['noun', 'verb', 'adj', 'adv'] as Pos[]) for (const { lemma, form: f0 } of this.lemmas(w, pos).slice(0, 2)) {
      const form = f0 === 'PastTense' && hint?.participle ? 'Participle' : f0;
      const line = this.index[pos].get(lemma.replace(/ /g, '_'))!.trim().split(/\s+/);
      const count = +line[2]; const offs = line.slice(-count).map(Number); const senses: Sense[] = [];
      for (const off of offs.slice(0, 7)) {
        const s = this.synset(pos, off); const self = lemma.toLowerCase();
        const near: string[] = []; const ant: string[] = []; const broad: string[] = [];
        const me = s.words.findIndex((x) => x.toLowerCase() === self) + 1;
        for (const p of s.ptrs) {
          if (p.sym === '!' && (p.src === 0 || p.src === me)) { const t = this.synset(p.pos, p.off); ant.push(p.dst ? t.words[p.dst - 1] : t.words[0]); }
          else if (p.sym === '&') {
            const t = this.synset(p.pos, p.off); near.push(...t.words.slice(0, 2));
            if (s.type === 's') for (const q of t.ptrs) if (q.sym === '!') ant.push(this.synset(q.pos, q.off).words[(q.dst || 1) - 1]);
          } else if (p.sym === '@' || p.sym === '$' || p.sym === '^') broad.push(...this.synset(p.pos, p.off).words.slice(0, 3));
        }
        const q = s.gloss.search(/;\s*"/); const def = (q >= 0 ? s.gloss.slice(0, q) : s.gloss).trim();
        const inf = (a: string[]) => uniq(a.filter((x) => x.toLowerCase() !== self).map((x) => inflect(x, form)).filter((x) => x.toLowerCase() !== w));
        const synonyms = inf(s.words);
        const related = inf([...near, ...(synonyms.length + near.length < 4 ? broad : [])]).filter((x) => !synonyms.includes(x)).slice(0, 12);
        senses.push({ gloss: def, examples: q >= 0 ? [...s.gloss.slice(q).matchAll(/"([^"]+)"/g)].map((m) => m[1]).slice(0, 2) : [], synonyms, related, antonyms: inf(ant).slice(0, 8) });
      }
      out.push({ pos, lemma, form, senses });
    }
    const rank = (e: DictEntry) => (e.pos === hint?.pos ? 0 : 1);
    return out.sort((a, b) => rank(a) - rank(b));
  }
}
