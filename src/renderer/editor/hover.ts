import type { EditorView } from '@codemirror/view';
import type { DictEntry, Pos } from '../../shared/types';
import { SECTIONS } from '../../shared/types';
import { maskLine, parseDoc, toHtml, type Inline } from '../../shared/markdown';
import { matchCase } from '../../shared/text';
import { api, bridge, defaultPage, newNode, resolveLink, S, section, starter } from '../state';
import { h, icon } from '../dom';
import { hintAt } from './nlp';
import { namesIn, parse } from './live';

const POS: Record<Pos, string> = { noun: 'noun', verb: 'verb', adj: 'adjective', adv: 'adverb' };
let card: HTMLElement | null = null; let range: { from: number; to: number } | null = null; let timer: any; let hide: any; let seq = 0; let typedAt = 0;
let pinned = false; // a card asked for on purpose stays until dismissed; one from hovering goes when the pointer leaves
let openDoc: (id: string) => void = () => {};
export function closeCard() { clearTimeout(timer); clearTimeout(hide); seq++; card?.remove(); card = null; range = null; pinned = false; }
export const cardOpen = () => !!card;

export function wordRange(v: EditorView, pos: number): { from: number; to: number; word: string } | null {
  const l = v.state.doc.lineAt(pos); const m = maskLine(l.text); const i = pos - l.from; const isW = (c?: string) => !!c && /[\p{L}\p{M}'\u2019-]/u.test(c); let a = i, b = i;
  while (a > 0 && isW(m[a - 1])) a--; while (b < m.length && isW(m[b])) b++;
  while (a < b && /['\u2019-]/.test(m[a])) a++; while (b > a && /['\u2019-]/.test(m[b - 1])) b--;
  return b > a && /\p{L}/u.test(m.slice(a, b)) ? { from: l.from + a, to: l.from + b, word: m.slice(a, b) } : null;
}
function linkAt(v: EditorView, pos: number) { const l = v.state.doc.lineAt(pos); let r: { from: number; to: number; target: string } | null = null; const walk = (ns: Inline[]) => ns.forEach((n) => { if (n.t === 'wikilink' && pos >= l.from + n.from && pos <= l.from + n.to) r = { from: l.from + n.from, to: l.from + n.to, target: n.value! }; if (n.children) walk(n.children); }); walk(parse(l.text).inl); return r as { from: number; to: number; target: string } | null; }
function nameAt(v: EditorView, pos: number) { const l = v.state.doc.lineAt(pos); const m = namesIn(l.text).find((x) => pos >= l.from + x.from && pos <= l.from + x.to); return m ? { from: l.from + m.from, to: l.from + m.to, pages: m.pages } : null; }
function hrefAt(v: EditorView, pos: number) { const l = v.state.doc.lineAt(pos); return parse(l.text).inl.find((n) => n.t === 'link' && pos >= l.from + n.from && pos <= l.from + n.to)?.value ?? null; }

function show(v: EditorView, r: { from: number; to: number }, body: HTMLElement, cls: string, pin = false) {
  clearTimeout(hide); clearTimeout(timer); pinned = pin; card?.remove(); range = r; card = h('div', { class: `card ${cls}`, role: 'dialog', 'aria-label': cls === 'dict' ? 'Dictionary' : 'Preview', onmouseenter: () => clearTimeout(hide), onmouseleave: () => leave() }, body);
  document.body.appendChild(card); const a = v.coordsAtPos(r.from, 1), b = v.coordsAtPos(r.to, -1); if (!a || !b) return closeCard();
  const W = card.offsetWidth, H = card.offsetHeight; const x = Math.max(8, Math.min(a.left - 12, innerWidth - W - 8)); const below = b.bottom + 6 + H < innerHeight - 8 || a.top < innerHeight / 2;
  card.style.left = `${x}px`; if (below) { card.style.top = `${b.bottom + 6}px`; card.style.maxHeight = `${Math.min(420, innerHeight - b.bottom - 16)}px`; } else { card.style.bottom = `${innerHeight - a.top + 6}px`; card.style.maxHeight = `${Math.min(420, a.top - 16)}px`; }
}
const leave = () => { clearTimeout(hide); if (pinned) return; if (S.settings.dictTrigger !== 'click') hide = setTimeout(() => { card?.remove(); card = null; range = null; }, 280); }; // a lookup already on its way still arrives

export async function lookup(v: EditorView, pos: number, force = false) {
  const w = wordRange(v, pos); if (!w) { if (force) closeCard(); return; }
  if (range && range.from === w.from && card) { pinned ||= force; return; }
  const my = ++seq; const l = v.state.doc.lineAt(w.from); const at = w.from - l.from; const word = w.word;
  let entries: DictEntry[] = [];
  try { entries = await api.invoke('dict:lookup', word, hintAt(maskLine(l.text), at)); } catch { return; }
  if (my !== seq || v.state.sliceDoc(w.from, w.to) !== word) return;
  const more = await bridge.synonyms(word.toLowerCase().replace(/\u2019/g, "'"), [...new Set(entries.map((e) => e.lemma))]);
  if (my !== seq || v.state.sliceDoc(w.from, w.to) !== word) return;
  if (!entries.length && !more.length && !force) return;
  const swap = (s: string) => {
    if (!range || v.state.sliceDoc(range.from, range.to) !== word) return closeCard();
    const r = range; const ins = matchCase(word, s) + (/['\u2019]s$/.test(word) ? word.slice(-2) : ''); closeCard();
    v.dispatch({ changes: { from: r.from, to: r.to, insert: ins }, selection: { anchor: r.from + ins.length }, userEvent: 'input.replace' }); v.focus();
  };
  const chips = (label: string, words: string[], cls: string) => words.length ? h('div', { class: `chips ${cls}` }, h('span', { class: 'cl' }, label), words.map((s) => h('button', { type: 'button', title: `Replace with \u201c${matchCase(word, s)}\u201d`, onmousedown: (e: Event) => e.preventDefault(), onclick: () => swap(s) }, s))) : null;
  show(v, w, h('div', null, more.map((m) => h('section', { class: 'extra' }, h('header', null, h('i', null, `From ${m.from}`)), chips('Synonyms', m.words, 'syn'))), entries.length ? entries.map((e) => h('section', null, h('header', null, h('b', null, e.lemma), h('i', { class: `t-${e.pos}` }, POS[e.pos])),
    h('ol', null, e.senses.map((s) => h('li', null, h('p', null, s.gloss), s.examples[0] && h('p', { class: 'ex' }, `\u201c${s.examples[0]}\u201d`), chips('Synonyms', s.synonyms, 'syn'), chips('Related', s.related, 'rel'), chips('Opposite', s.antonyms, 'ant')))))) : !more.length && h('p', { class: 'none' }, `No entry for \u201c${word}\u201d.`)), 'dict', force);
}
/** Looks up the word at the cursor, or the nearest one before it. Returns false if there isn't one. */
export function lookupHere(v: EditorView): boolean {
  const m = v.state.selection.main; const l = v.state.doc.lineAt(m.from); let p = m.from;
  if (!m.empty) while (p < Math.min(m.to, l.to) && !/\p{L}/u.test(v.state.sliceDoc(p, p + 1))) p++;
  while (p > l.from && !wordRange(v, p)) p--;
  if (!wordRange(v, p)) return false;
  if (!v.coordsAtPos(p)) v.dispatch({ scrollIntoView: true });
  lookup(v, p, true); return true;
}
/** Looks up whatever word is under a point on screen (from the right-click menu). */
export function lookupAt(v: EditorView, x: number, y: number): boolean { const p = v.posAtCoords({ x, y }); if (p == null || !wordRange(v, p)) return false; lookup(v, p, true); return true; }
function preview(v: EditorView, r: { from: number; to: number; target: string }) {
  if (range && range.from === r.from && card) return; seq++; const n = resolveLink(r.target);
  if (!n) { show(v, r, h('div', { class: 'lk' }, h('p', null, `There\u2019s no page called \u201c${r.target}\u201d yet.`), h('div', { class: 'mk' }, (['characters', 'locations', 'lore'] as const).map((s) => h('button', { type: 'button', onclick: () => { newNode('doc', r.target, s, undefined, defaultPage(s) ? starter(s) : ''); closeCard(); } }, icon({ characters: 'person', locations: 'place', lore: 'lore' }[s], 14), `Add ${SECTIONS.find((x) => x.id === s)!.singular.toLowerCase()}`)))), 'link'); return; }
  const body = h('div', { class: 'prose' }); const text = (S.docs.get(n.id) ?? '').split('\n').slice(0, 14).join('\n'); body.innerHTML = toHtml(parseDoc(text)); // toHtml escapes all source text
  show(v, r, h('div', { class: 'lk' }, h('header', null, h('b', null, n.title), h('i', null, SECTIONS.find((s) => s.id === section(n.id))!.singular)), n.synopsis && h('p', { class: 'syn' }, n.synopsis), text.trim() ? body : h('p', { class: 'none' }, 'Nothing written here yet.'), h('footer', null, h('button', { type: 'button', onclick: () => { closeCard(); openDoc(n.id); } }, 'Open page'))), 'link');
}

/** The small dropdown under a name that was clicked. */
function nameMenu(v: EditorView, m: NonNullable<ReturnType<typeof nameAt>>) {
  seq++; show(v, m, h('div', { role: 'menu' }, m.pages.map((p) => h('button', { type: 'button', role: 'button', onmousedown: (e: Event) => e.preventDefault(), onclick: () => { closeCard(); openDoc(p.id); } }, icon({ characters: 'person', locations: 'place', lore: 'lore' }[p.section as 'lore'], 14), h('span', null, `Go to ${p.title}`), h('small', null, SECTIONS.find((s) => s.id === p.section)!.singular)))), 'names', true);
}
export function attachHover(v: EditorView, open: (id: string) => void) {
  openDoc = open; const dom = v.contentDOM;
  const at = (e: MouseEvent) => { const p = v.posAtCoords({ x: e.clientX, y: e.clientY }); if (p == null) return null; const c = v.coordsAtPos(p); if (!c || e.clientY < c.top - 2 || e.clientY > c.bottom + 2 || Math.abs(e.clientX - c.left) > 40) return null; return p; };
  let last: { x: number; y: number } | null = null;
  dom.addEventListener('mousemove', (e) => {
    if (last && Math.abs(last.x - e.clientX) + Math.abs(last.y - e.clientY) < 3) return; last = { x: e.clientX, y: e.clientY }; if (card && pinned) return;
    clearTimeout(timer); if (e.buttons || Date.now() - typedAt < 300) return;
    const p = at(e); if (range && p != null && p >= range.from && p <= range.to) { clearTimeout(hide); return; } if (card) leave(); if (p == null) return;
    const lk = linkAt(v, p); const t = S.settings.dictTrigger;
    if (lk) { timer = setTimeout(() => preview(v, lk), 300); return; }
    if (t === 'hover' && nameAt(v, p)) return; // names have their own dropdown
    if (t === 'hover' || (t === 'alt' && e.altKey)) timer = setTimeout(() => { if (v.state.selection.main.empty) lookup(v, p); }, t === 'alt' ? 80 : S.settings.dictDelay);
  });
  dom.addEventListener('mouseleave', () => { clearTimeout(timer); if (card) leave(); });
  dom.addEventListener('mousedown', (e) => {
    closeCard(); const p = at(e); if (p == null || !(e.ctrlKey || e.metaKey)) return;
    const lk = linkAt(v, p); if (lk) { e.preventDefault(); e.stopPropagation(); const n = resolveLink(lk.target); if (n) open(n.id); else preview(v, lk); return; }
    const nm = nameAt(v, p); if (nm?.pages.length === 1) { e.preventDefault(); e.stopPropagation(); open(nm.pages[0].id); return; }
    const u = hrefAt(v, p); if (u) { e.preventDefault(); e.stopPropagation(); api.invoke('app:link', u); }
  }, true);
  dom.addEventListener('click', (e) => {
    if (!e.ctrlKey && !e.metaKey && v.state.selection.main.empty) { const p = at(e); const m = p != null && !linkAt(v, p) && nameAt(v, p); if (m) return nameMenu(v, m); }
    if (S.settings.dictTrigger === 'click' && !e.ctrlKey && v.state.selection.main.empty) { const p = at(e); if (p != null && !linkAt(v, p)) lookup(v, p); }
  });
  dom.addEventListener('keydown', (e) => { if (e.key === 'Alt') return; typedAt = Date.now(); clearTimeout(timer); if (card) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); } closeCard(); } }, true);
  v.scrollDOM.addEventListener('scroll', () => { if (card) closeCard(); });
  document.addEventListener('mousedown', (e) => { if (card && !card.contains(e.target as Node) && !dom.contains(e.target as Node)) closeCard(); });
}
