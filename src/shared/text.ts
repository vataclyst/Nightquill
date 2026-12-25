import { plainText } from './markdown';

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;
const WORD = /[\p{L}\p{N}\p{M}]+(?:(?:['\u2019\-\u2010\u2011]|(?<=\p{N})[.,:/](?=\p{N}))[\p{L}\p{N}\p{M}]+)*/gu;

/** Counts words in text that has no markup. Hyphenated and apostrophised words are one; an em dash splits. */
export function countWordsPlain(p: string): number {
  const cjk = p.match(CJK);
  if (!cjk) return p.match(WORD)?.length ?? 0;
  return cjk.length + (p.replace(CJK, ' ').match(WORD)?.length ?? 0);
}
export const countWords = (md: string) => countWordsPlain(plainText(md));

const ABBR = /(?:^|[\s("'\u201c\u2018])(?:mr|mrs|ms|dr|prof|st|sr|jr|vs|etc|e\.g|i\.e|no|vol|capt|col|gen|lt|sgt|rev|hon|mt|[a-z])\.$/i;
/** Sentence ranges inside one paragraph. Trailing spaces belong to the sentence before them. */
export function sentences(p: string): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  const re = /[.!?\u2026]+["'\u201d\u2019)\]*_]*(\s+|$)/g;
  let start = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(p))) {
    const end = m.index + m[0].length;
    if (end < p.length) {
      const next = p.slice(end).replace(/^["'\u201c\u2018(\[*_]+/, '')[0] ?? '';
      if (/\p{Ll}/u.test(next)) continue;
      if (p[m.index] === '.' && ABBR.test(p.slice(Math.max(0, m.index - 8), m.index + 1)) && !/\bI\.$/.test(p.slice(0, m.index + 1))) continue;
    }
    if (/[\p{L}\p{N}]/u.test(p.slice(start, end))) { out.push({ from: start, to: end }); start = end; }
  }
  if (/[\p{L}\p{N}]/u.test(p.slice(start))) out.push({ from: start, to: p.length });
  else if (out.length) out[out.length - 1].to = p.length;
  return out;
}
export interface Stats { words: number; chars: number; charsNoSpaces: number; sentences: number; paragraphs: number; minutes: number }
export const WPM = 238;
export function stats(md: string): Stats {
  const lines = plainText(md).split('\n');
  let words = 0, chars = 0, ns = 0, sent = 0, par = 0;
  for (const l of lines) {
    if (!l.trim()) continue;
    par++; words += countWordsPlain(l); chars += [...l].length; ns += [...l.replace(/\s/g, '')].length; sent += sentences(l).length;
  }
  return { words, chars, charsNoSpaces: ns, sentences: sent, paragraphs: par, minutes: words / WPM };
}
export function readingTime(min: number): string {
  if (min === 0) return '0 min';
  if (min < 1) return '< 1 min';
  const m = Math.round(min);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}
/** Give `to` the capitalisation pattern of `from`. */
export function matchCase(from: string, to: string): string {
  if (from.length > 1 && from === from.toUpperCase() && from !== from.toLowerCase()) return to.toUpperCase();
  if (from[0] !== from[0]?.toLowerCase()) return to[0].toUpperCase() + to.slice(1);
  return to;
}
export interface FoundTask { line: number; text: string; done: boolean; depth: number }
const TASK = /^(\s*)([-*+][ \t]+\[)([ xX])(\](?:[ \t]+|$))(.*)$/;
export function findTasks(md: string): FoundTask[] {
  const out: FoundTask[] = [];
  md.split('\n').forEach((l, line) => {
    const m = TASK.exec(l);
    if (m) out.push({ line, text: m[5].trim(), done: m[3] !== ' ', depth: Math.floor(m[1].replace(/\t/g, '    ').length / 2) });
  });
  return out;
}
/** The one-character edit that ticks or unticks a task. The text guards against a stale line number. */
export function taskEdit(md: string, line: number, text: string, done: boolean): { from: number; to: number; insert: string } | null {
  const lines = md.split('\n');
  const ok = (i: number) => { const m = TASK.exec(lines[i] ?? ''); return m && m[5].trim() === text ? m : null; };
  let m = ok(line);
  if (!m) { line = lines.findIndex((_, i) => !!ok(i)); if (line < 0) return null; m = ok(line)!; }
  let at = 0; for (let i = 0; i < line; i++) at += lines[i].length + 1;
  at += m[1].length + m[2].length;
  return { from: at, to: at + 1, insert: done ? 'x' : ' ' };
}
