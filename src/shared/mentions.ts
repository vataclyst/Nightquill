import type { Section } from './types';

export interface Named { id: string; title: string; section: Section }
export interface Mention { from: number; to: number; pages: Named[] }

/** Parts of a character's name that are too general to stand for them on their own. */
const COMMON = new Set('the and of von van der den del della las los sir lady lord king queen prince princess duke duchess count countess baron baroness captain commander general major colonel sergeant lieutenant doctor professor father mother brother sister saint aunt uncle miss mister mrs old young little big great elder master mistress untitled character'.split(' '));
const norm = (s: string) => s.toLowerCase().replace(/\u2019/g, "'").replace(/\s+/g, ' ').trim();
const source = (s: string) => norm(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "['\u2019]").replace(/ /g, '[ \\u00a0]+');

/**
 * Finds page titles in a line of text. Characters are also found by one part of their name ("Vico" for "Vico Rio").
 * A single capitalised word must be capitalised in the text too, so a character called Will doesn't light up every "will".
 */
export function mentionFinder(pages: Named[]): (text: string) => Mention[] {
  const by = new Map<string, { pages: Named[]; strict: boolean }>();
  const put = (name: string, p: Named) => { const k = norm(name); if (k.length < 2) return; const e = by.get(k) ?? { pages: [], strict: true }; if (!e.pages.includes(p)) e.pages.push(p); if (k.includes(' ') || !/^\p{Lu}/u.test(name.trim())) e.strict = false; by.set(k, e); };
  for (const p of pages) put(p.title, p);
  const whole = new Set(by.keys());
  // A full title always wins over part of someone else's name.
  for (const p of pages) if (p.section === 'characters') { const parts = p.title.trim().split(/\s+/); if (parts.length > 1) for (const w of parts.map((x) => x.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''))) if (w.length > 2 && /^\p{Lu}/u.test(w) && !COMMON.has(norm(w)) && !whole.has(norm(w))) put(w, p); }
  if (!by.size) return () => [];
  const re = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${[...by.keys()].sort((a, b) => b.length - a.length).map(source).join('|')})(?![\\p{L}\\p{M}\\p{N}])`, 'giu');
  return (text) => [...text.matchAll(re)].flatMap((m) => { const e = by.get(norm(m[0].replace(/\u00a0/g, ' '))); return e && (!e.strict || /^\p{Lu}/u.test(m[0])) ? [{ from: m.index, to: m.index + m[0].length, pages: e.pages }] : []; });
}
