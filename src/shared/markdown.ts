/**
 * One small Markdown dialect, parsed once and used everywhere: the editor's live
 * preview, the word counter and every exporter read the same tree, so what is on
 * screen is what gets exported. Every node carries source offsets.
 *
 * On top of standard Markdown: ==highlight=={.blue}, [text]{font="Lora"}, <u>underline</u>,
 * [[wikilinks|alias]], #tags, footnotes, <!-- notes -->, and a trailing {.center} on a line.
 * Each source line is one paragraph, as in a word processor.
 */
export type InlineType =
  | 'text' | 'strong' | 'em' | 'strike' | 'u' | 'code' | 'hl' | 'span' | 'link'
  | 'wikilink' | 'fnref' | 'fninline' | 'comment' | 'tag' | 'esc';
export interface Inline {
  t: InlineType; from: number; to: number;
  /** content range (without the marks) */
  a: number; b: number;
  children?: Inline[];
  value?: string; // href, wikilink target, footnote id, highlight colour, font
  size?: string;
}
export type BlockKind = 'p' | 'h' | 'quote' | 'ul' | 'ol' | 'task' | 'hr' | 'fndef' | 'blank' | 'sep';
export type Align = 'left' | 'center' | 'right' | 'justify';
export interface Line {
  kind: BlockKind; level: number; a: number; b: number; end: number;
  align?: Align; checked?: boolean; num?: number; id?: string;
}

export const SEP = '\u2063\u00a7';
export const sepLine = (id: string) => `${SEP}${id}`;

const ATTR = /[ \t]*\{\.(left|center|right|justify)\}[ \t]*$/;

export function parseLine(s: string): Line {
  const end = s.length;
  if (s.startsWith(SEP)) return { kind: 'sep', level: 0, a: end, b: end, end, id: s.slice(SEP.length) };
  if (!s.trim()) return { kind: 'blank', level: 0, a: 0, b: end, end };
  if (/^\s{0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(s)) return { kind: 'hr', level: 0, a: end, b: end, end };
  let b = end; let align: Align | undefined;
  const at = ATTR.exec(s);
  if (at) { b = at.index; align = at[1] as Align; }
  let m: RegExpExecArray | null;
  if ((m = /^(#{1,6})[ \t]+/.exec(s))) return { kind: 'h', level: m[1].length, a: Math.min(m[0].length, b), b, end, align };
  if ((m = /^((?:>[ \t]?)+)/.exec(s))) return { kind: 'quote', level: (m[1].match(/>/g) || []).length, a: Math.min(m[0].length, b), b, end, align };
  if ((m = /^\[\^([^\]\s]+)\]:[ \t]*/.exec(s))) return { kind: 'fndef', level: 0, a: Math.min(m[0].length, b), b, end, id: m[1] };
  const depth = (ws: string) => Math.floor(ws.replace(/\t/g, '    ').length / 2);
  if ((m = /^(\s*)[-*+][ \t]+\[([ xX])\](?:[ \t]+|$)/.exec(s))) return { kind: 'task', level: depth(m[1]), a: Math.min(m[0].length, b), b, end, align, checked: m[2] !== ' ' };
  if ((m = /^(\s*)[-*+][ \t]+/.exec(s))) return { kind: 'ul', level: depth(m[1]), a: Math.min(m[0].length, b), b, end, align };
  if ((m = /^(\s*)(\d{1,4})[.)][ \t]+/.exec(s))) return { kind: 'ol', level: depth(m[1]), a: Math.min(m[0].length, b), b, end, align, num: +m[2] };
  return { kind: 'p', level: 0, a: 0, b, end, align };
}

const isWord = (c: string | undefined) => !!c && /[\p{L}\p{N}_]/u.test(c);
const isSpace = (c: string | undefined) => !c || /\s/.test(c);

function closeBracket(s: string, i: number, to: number) {
  let d = 0;
  for (; i < to; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s[i] === '[') d++;
    else if (s[i] === ']' && --d === 0) return i;
  }
  return -1;
}
/** End marker for ** or __ opened just before `i`. */
function closeDouble(s: string, c: string, i: number, to: number) {
  let single = s[i] === c && s[i + 1] !== c; // an inner *em* is still open
  for (let j = i + 1; j < to - 1; j++) {
    if (s[j] === '\\') { j++; continue; }
    if (s[j] !== c) continue;
    if (s[j + 1] !== c) { if (s[j - 1] !== c && (single ? !isSpace(s[j - 1]) : !isSpace(s[j + 1]))) single = !single; continue; }
    if (isSpace(s[j - 1])) continue;
    if (single && s[j + 2] === c && j + 2 < to) return j + 1;
    return j;
  }
  return -1;
}
/** End marker for a single * or _, stepping over nested double markers. */
function closeSingle(s: string, c: string, i: number, to: number) {
  for (let j = i; j < to; j++) {
    if (s[j] === '\\') { j++; continue; }
    if (s[j] !== c) continue;
    if (s[j + 1] === c && j + 1 < to) {
      if (!isSpace(s[j + 2])) { const k = closeDouble(s, c, j + 2, to); if (k > 0) { j = k + 1; continue; } }
      if (s[j + 2] === c) return j + 2 < to ? j + 2 : -1;
      j++; continue;
    }
    if (j === i || isSpace(s[j - 1])) continue;
    if (c === '_' && isWord(s[j + 1])) continue;
    return j;
  }
  return -1;
}

export function parseInline(s: string, from = 0, to = s.length): Inline[] {
  const out: Inline[] = [];
  let start = from;
  const flush = (i: number) => { if (i > start) out.push({ t: 'text', from: start, to: i, a: start, b: i }); };
  const push = (n: Inline, nested = false) => {
    flush(n.from);
    if (nested) n.children = parseInline(s, n.a, n.b);
    out.push(n); start = n.to; return n.to;
  };
  let i = from;
  while (i < to) {
    const c = s[i]; const c2 = s[i + 1];
    let j: number;
    if (c === '\\' && i + 1 < to && /[\\`*_{}\[\]()#+\-.!~=<>^|]/.test(c2)) { i = push({ t: 'esc', from: i, to: i + 2, a: i + 1, b: i + 2 }); continue; }
    if (c === '`') { j = s.indexOf('`', i + 1); if (j > i + 1 && j < to) { i = push({ t: 'code', from: i, to: j + 1, a: i + 1, b: j }); continue; } }
    if (c === '<') {
      if (s.startsWith('<!--', i)) { j = s.indexOf('-->', i + 4); if (j >= 0 && j < to) { i = push({ t: 'comment', from: i, to: j + 3, a: i + 4, b: j }); continue; } }
      if (s.startsWith('<u>', i)) { j = s.indexOf('</u>', i + 3); if (j >= 0 && j < to) { i = push({ t: 'u', from: i, to: j + 4, a: i + 3, b: j }, true); continue; } }
    }
    if (c === '[') {
      if (c2 === '[') {
        j = s.indexOf(']]', i + 2);
        if (j > i + 2 && j < to) {
          const inner = s.slice(i + 2, j); const bar = inner.indexOf('|');
          i = push({ t: 'wikilink', from: i, to: j + 2, a: bar >= 0 ? i + 3 + bar : i + 2, b: j, value: (bar >= 0 ? inner.slice(0, bar) : inner).trim() });
          continue;
        }
      }
      if (c2 === '^') { const m = /^\[\^([^\]\s]+)\]/.exec(s.slice(i, to)); if (m) { i = push({ t: 'fnref', from: i, to: i + m[0].length, a: i + 2, b: i + m[0].length - 1, value: m[1] }); continue; } }
      j = closeBracket(s, i, to);
      if (j > 0) {
        const rest = s.slice(j + 1, to);
        let m = /^\(([^()\s]*(?:\([^()\s]*\)[^()\s]*)*)\)/.exec(rest);
        if (m) { i = push({ t: 'link', from: i, to: j + 1 + m[0].length, a: i + 1, b: j, value: m[1] }, true); continue; }
        m = /^\{([^{}]*)\}/.exec(rest);
        if (m && /font=|size=/.test(m[1])) {
          i = push({ t: 'span', from: i, to: j + 1 + m[0].length, a: i + 1, b: j, value: /font="([^"]*)"/.exec(m[1])?.[1], size: /size="?([\d.]+)"?/.exec(m[1])?.[1] }, true);
          continue;
        }
      }
    }
    if (c === '^' && c2 === '[') { j = closeBracket(s, i + 1, to); if (j > 0) { i = push({ t: 'fninline', from: i, to: j + 1, a: i + 2, b: j }, true); continue; } }
    if (c === '=' && c2 === '=' && !isSpace(s[i + 2])) {
      j = s.indexOf('==', i + 3);
      if (j > 0 && j + 2 <= to) { const m = /^\{\.(\w+)\}/.exec(s.slice(j + 2, to)); i = push({ t: 'hl', from: i, to: j + 2 + (m ? m[0].length : 0), a: i + 2, b: j, value: m?.[1] || 'yellow' }, true); continue; }
    }
    if (c === '~' && c2 === '~' && !isSpace(s[i + 2])) { j = s.indexOf('~~', i + 3); if (j > 0 && j + 2 <= to) { i = push({ t: 'strike', from: i, to: j + 2, a: i + 2, b: j }, true); continue; } }
    if ((c === '*' || c === '_') && (c === '*' || !isWord(s[i - 1]))) {
      if (c2 === c && !isSpace(s[i + 2])) { j = closeDouble(s, c, i + 2, to); if (j > 0) { i = push({ t: 'strong', from: i, to: j + 2, a: i + 2, b: j }, true); continue; } }
      if (c2 !== c && !isSpace(c2)) { j = closeSingle(s, c, i + 1, to); if (j > 0) { i = push({ t: 'em', from: i, to: j + 1, a: i + 1, b: j }, true); continue; } }
      if (c2 === c) { i += 2; continue; }
    }
    if (c === '#' && isSpace(s[i - 1])) { const m = /^#[\p{L}][\p{L}\p{N}_/-]*/u.exec(s.slice(i, to)); if (m) { i = push({ t: 'tag', from: i, to: i + m[0].length, a: i + 1, b: i + m[0].length, value: m[0].slice(1) }); continue; } }
    i++;
  }
  flush(to);
  return out;
}

const HIDDEN = new Set<InlineType>(['comment', 'fnref', 'tag']);
/** Same length as the source line, with every bit of markup blanked out — offsets stay valid. */
export function maskLine(s: string): string {
  const ln = parseLine(s);
  if (ln.kind === 'blank' || ln.kind === 'hr' || ln.kind === 'sep') return ' '.repeat(s.length);
  if (ln.a === 0 && ln.b === s.length && !/[*_`\[\]<>=~#^\\]/.test(s)) return s;
  let out = ''; let at = 0;
  const walk = (ns: Inline[]) => {
    for (const n of ns) {
      if (HIDDEN.has(n.t)) continue;
      if (n.children) { walk(n.children); continue; }
      out += ' '.repeat(n.a - at) + s.slice(n.a, n.b); at = n.b;
    }
  };
  walk(parseInline(s, ln.a, ln.b));
  return out + ' '.repeat(s.length - at);
}
/** Readable text of a line with the markup removed (marks join: un**believ**able → unbelievable). */
export function plainLine(s: string): string {
  const ln = parseLine(s);
  if (ln.kind === 'blank' || ln.kind === 'hr' || ln.kind === 'sep') return '';
  return plainInline(s, parseInline(s, ln.a, ln.b));
}
export function plainInline(s: string, ns: Inline[]): string {
  let o = '';
  for (const n of ns) {
    if (HIDDEN.has(n.t)) continue;
    if (n.t === 'fninline') { o += ' '; continue; }
    o += n.children ? plainInline(s, n.children) : s.slice(n.a, n.b);
  }
  return o;
}
export const plainText = (t: string) => t.split('\n').map(plainLine).join('\n');

export function wikilinks(text: string): string[] {
  return [...text.matchAll(/\[\[([^\]|\n]+)(?:\|[^\]\n]*)?\]\]/g)].map((m) => m[1].trim());
}
export function tags(text: string): string[] {
  const s = new Set<string>();
  for (const l of text.split('\n')) if (l.includes('#')) {
    const ln = parseLine(l);
    const walk = (ns: Inline[]) => ns.forEach((n) => { if (n.t === 'tag') s.add(n.value!.toLowerCase()); if (n.children) walk(n.children); });
    walk(parseInline(l, ln.a, ln.b));
  }
  return [...s];
}

// ---------- document tree for exporters ----------
export interface Block { line: Line; src: string; inl: Inline[] }
export interface Doc { blocks: Block[]; notes: Map<string, { src: string; inl: Inline[] }> }
export function parseDoc(text: string, stripNotes = false): Doc {
  const blocks: Block[] = []; const notes: Doc['notes'] = new Map();
  for (const src of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = parseLine(src);
    if (line.kind === 'blank' || line.kind === 'sep') continue;
    if (line.kind === 'fndef') { notes.set(line.id!, { src, inl: parseInline(src, line.a, line.b) }); continue; }
    if (stripNotes && line.kind === 'task') continue;
    const inl = parseInline(src, line.a, line.b);
    if (inl.length && inl.every((n) => n.t === 'comment' || (n.t === 'text' && !src.slice(n.a, n.b).trim()))) continue;
    if (stripNotes && inl.length && inl.every((n) => n.t === 'tag' || n.t === 'comment' || (n.t === 'text' && !src.slice(n.a, n.b).trim()))) continue;
    blocks.push({ line, src, inl });
  }
  return { blocks, notes };
}

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const HL: Record<string, string> = { yellow: '#fff2a8', green: '#cdeec4', blue: '#c7e0fb', pink: '#fbd0e0', orange: '#fddcb5', purple: '#e2d3f7' };

export class NoteCounter {
  n = 0; list: { id: number; html: string }[] = [];
}
export function inlineHtml(s: string, ns: Inline[], doc: Doc, c: NoteCounter, xhtml = false): string {
  let o = '';
  const kids = (n: Inline) => (n.children ? inlineHtml(s, n.children, doc, c, xhtml) : esc(s.slice(n.a, n.b)));
  const ref = (html: string) => {
    const id = ++c.n; c.list.push({ id, html });
    return `<sup><a ${xhtml ? 'epub:type="noteref" ' : ''}id="ref${id}" href="#fn${id}">${id}</a></sup>`;
  };
  for (const n of ns) {
    switch (n.t) {
      case 'strong': o += `<strong>${kids(n)}</strong>`; break;
      case 'em': o += `<em>${kids(n)}</em>`; break;
      case 'strike': o += `<s>${kids(n)}</s>`; break;
      case 'u': o += `<span style="text-decoration:underline">${kids(n)}</span>`; break;
      case 'code': o += `<code>${kids(n)}</code>`; break;
      case 'hl': o += `<span style="background-color:${HL[n.value!] || HL.yellow}">${kids(n)}</span>`; break;
      case 'span': o += `<span style="${n.value ? `font-family:'${esc(n.value.replace(/['\\;]/g, ''))}';` : ''}${n.size ? `font-size:${n.size}pt;` : ''}">${kids(n)}</span>`; break;
      case 'link': o += /^(https?:|mailto:)/i.test(n.value!) ? `<a href="${esc(n.value!)}">${kids(n)}</a>` : kids(n); break;
      case 'fninline': o += ref(kids(n)); break;
      case 'fnref': { const d = doc.notes.get(n.value!); o += d ? ref(inlineHtml(d.src, d.inl, doc, c, xhtml)) : ''; break; }
      case 'comment': break;
      case 'tag': o += esc(s.slice(n.from, n.to)); break;
      default: o += kids(n);
    }
  }
  return o;
}
/** Render a document body to HTML/XHTML. Lists nest by indentation. */
export function toHtml(doc: Doc, c = new NoteCounter(), xhtml = false): string {
  let o = ''; const stack: { tag: string; level: number }[] = [];
  const closeTo = (lvl: number) => { while (stack.length && stack[stack.length - 1].level > lvl) o += `</li></${stack.pop()!.tag}>`; };
  let quote = false;
  for (const { line: l, src, inl } of doc.blocks) {
    const body = inlineHtml(src, inl, doc, c, xhtml);
    const st = l.align && l.align !== 'left' ? ` style="text-align:${l.align}"` : '';
    if (l.kind === 'ul' || l.kind === 'ol' || l.kind === 'task') {
      if (quote) { o += '</blockquote>'; quote = false; }
      const tag = l.kind === 'ol' ? 'ol' : 'ul';
      closeTo(l.level);
      const top = stack[stack.length - 1];
      if (top && top.level === l.level && top.tag === tag) o += '</li>';
      else { if (top && top.level === l.level) o += `</li></${stack.pop()!.tag}>`; o += `<${tag}${tag === 'ol' && l.num! > 1 ? ` start="${l.num}"` : ''}>`; stack.push({ tag, level: l.level }); }
      o += `<li${st}>${l.kind === 'task' ? (l.checked ? '\u2611 ' : '\u2610 ') : ''}${body}`;
      continue;
    }
    closeTo(-1);
    if (l.kind === 'quote') { if (!quote) { o += '<blockquote>'; quote = true; } o += `<p${st}>${body}</p>`; continue; }
    if (quote) { o += '</blockquote>'; quote = false; }
    if (l.kind === 'h') o += `<h${l.level}${st}>${body}</h${l.level}>`;
    else if (l.kind === 'hr') o += '<p class="break">* * *</p>';
    else o += `<p${st}>${body}</p>`;
    o += '\n';
  }
  closeTo(-1); if (quote) o += '</blockquote>';
  return o;
}
