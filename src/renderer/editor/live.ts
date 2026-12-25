import { EditorSelection, EditorState, StateEffect, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { maskLine, parseInline, parseLine, type Inline, type Line } from '../../shared/markdown';
import { mentionFinder, type Mention, type Named } from '../../shared/mentions';
import { docsIn } from '../../shared/tree';
import { checkLine, checkRepeats, type Hit } from '../../shared/style';
import { sentences } from '../../shared/text';
import { S, resolveLink, root } from '../state';
import { tag } from './nlp';

/** Dispatch after a setting changes to redraw decorations. */
export const refresh = StateEffect.define<null>();
const stale = (u: ViewUpdate) => u.docChanged || u.viewportChanged || u.transactions.some((t) => t.effects.some((e) => e.is(refresh)));
function eachLine(view: EditorView, f: (text: string, from: number, to: number) => void) {
  for (const r of view.visibleRanges) for (let p = r.from; p <= r.to; ) { const l = view.state.doc.lineAt(p); f(l.text, l.from, l.to); p = l.to + 1; }
}
const parsed = new Map<string, { line: Line; inl: Inline[] }>();
export function parse(t: string) { let p = parsed.get(t); if (!p) { const line = parseLine(t); p = { line, inl: ['blank', 'hr', 'sep'].includes(line.kind) ? [] : parseInline(t, line.a, line.b) }; if (parsed.size > 8000) parsed.clear(); parsed.set(t, p); } return p; }

class TextW extends WidgetType { constructor(readonly t: string, readonly c: string) { super(); } eq(o: TextW) { return o.t === this.t && o.c === this.c; } toDOM() { const s = document.createElement('span'); s.className = this.c; s.textContent = this.t; return s; } }
class CheckW extends WidgetType {
  constructor(readonly on: boolean) { super(); } eq(o: CheckW) { return o.on === this.on; }
  toDOM(view: EditorView) {
    const i = document.createElement('input'); i.type = 'checkbox'; i.checked = this.on; i.className = 'nq-check'; i.setAttribute('aria-label', 'Task done');
    i.onmousedown = (e) => e.preventDefault();
    i.onclick = (e) => { e.preventDefault(); const l = view.state.doc.lineAt(view.posAtDOM(i)); const k = l.text.search(/\[[ xX]\]/); if (k >= 0) view.dispatch({ changes: { from: l.from + k + 1, to: l.from + k + 2, insert: this.on ? ' ' : 'x' }, userEvent: 'input.task' }); };
    return i;
  }
  ignoreEvent() { return true; }
}
const HIDE = Decoration.replace({}); const mark = (c: string, attributes?: Record<string, string>) => Decoration.mark({ class: c, attributes }); const SYN = mark('nq-syn');
const lineD = (c: string, style = '') => Decoration.line({ attributes: style ? { class: c, style } : { class: c } });

/** Draws Markdown as formatting and hides the marks, except around the cursor. */
const live = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(v: EditorView) { this.decorations = this.build(v); }
  update(u: ViewUpdate) { if (stale(u) || u.selectionSet || u.focusChanged) this.decorations = this.build(u.view); }
  build(view: EditorView): DecorationSet {
    const out: Range<Decoration>[] = []; const sel = view.state.selection.ranges; const always = S.settings.markdownMarks === 'always';
    const near = (a: number, b: number) => always || sel.some((r) => r.from <= b && r.to >= a);
    eachLine(view, (t, at, end) => {
      const { line: l, inl } = parse(t); if (l.kind === 'sep') return;
      const cls = ['nq-l', `nq-${l.kind}`]; let style = l.align ? `text-align:${l.align};` : '';
      if (l.kind === 'h') cls.push(`nq-h${l.level}`); if (l.kind === 'task' && l.checked) cls.push('nq-done');
      if (l.kind === 'ul' || l.kind === 'ol' || l.kind === 'task') style += `--d:${l.level};`;
      out.push(lineD(cls.join(' '), style).range(at));
      const syn = (a: number, b: number, show: boolean) => { if (b > a) out.push((show ? SYN : HIDE).range(at + a, at + b)); };
      if (l.kind === 'hr') { if (!near(at, end)) out.push(Decoration.replace({ widget: new TextW('*  *  *', 'nq-brk') }).range(at, end)); return; }
      if (l.a > 0) {
        const inPrefix = always || sel.some((r) => r.from < at + l.a && r.to >= at && !(r.empty && r.from === at + l.a));
        if (l.kind === 'h') syn(0, l.a, near(at, end));
        else if (l.kind === 'quote' || l.kind === 'fndef') { if (l.kind === 'fndef') out.push(mark('nq-fnmark').range(at, at + l.a)); else syn(0, l.a, inPrefix); }
        else if (inPrefix) syn(0, l.a, true);
        else if (l.kind === 'task') out.push(Decoration.replace({ widget: new CheckW(!!l.checked) }).range(at, at + l.a));
        else out.push(Decoration.replace({ widget: new TextW(l.kind === 'ul' ? '\u2022' : `${l.num}.`, 'nq-bul') }).range(at, at + l.a));
      }
      const walk = (ns: Inline[]) => { for (const n of ns) {
        if (n.t === 'text') continue;
        const a = at + n.from, b = at + n.to; const show = near(a, b);
        const style2 = n.t === 'span' ? { style: `${n.value ? `font-family:'${n.value.replace(/['";\\]/g, '')}';` : ''}${n.size ? `font-size:${(+n.size / 12).toFixed(3)}em` : ''}` } : undefined;
        let c = `nq-${n.t}`; if (n.t === 'hl') c += ` hl-${n.value}`; if (n.t === 'wikilink' && !resolveLink(n.value!)) c += ' missing';
        if (n.t === 'comment' || n.t === 'tag' || n.t === 'fnref') { out.push(mark(c).range(a, b)); continue; }
        if (n.b > n.a) out.push(mark(c, style2).range(at + n.a, at + n.b));
        syn(n.from, n.a, show); syn(n.b, n.to, show);
        if (n.children) walk(n.children);
      } };
      walk(inl);
      if (l.align) syn(l.b, l.end, always);
    });
    return Decoration.set(out, true);
  }
}, { decorations: (v) => v.decorations, provide: (p) => EditorView.atomicRanges.of((v) => { const d = v.plugin(p)?.decorations ?? Decoration.none; return d.update({ filter: (_f, _t, x) => !!x.spec.widget || x === HIDE }); }) });

/** The hidden {.center} at the end of a line never traps the cursor. */
const alignGuard = EditorState.transactionFilter.of((tr) => {
  if (!tr.selection || S.settings.markdownMarks === 'always') return tr;
  const m = tr.newSelection.main; if (!m.empty) return tr;
  const doc = tr.newDoc; const line = doc.lineAt(m.head); const l = parse(line.text).line; if (!l.align || m.head <= line.from + l.b) return tr;
  const back = line.from + l.b; const was = tr.startState.selection.main.head;
  const to = !tr.docChanged && was === back && line.to < doc.length ? line.to + 1 : back;
  return [tr, { selection: EditorSelection.cursor(to), sequential: true }];
});

/** Parts of speech and style checks, tagged offline for the lines on screen. */
export let lastHits: Hit[] = [];
const language = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(v: EditorView) { this.decorations = this.build(v); }
  update(u: ViewUpdate) { if (stale(u)) this.decorations = this.build(u.view); }
  build(view: EditorView): DecorationSet {
    const { pos, style } = S.settings; const anyPos = Object.values(pos).some(Boolean); const anyStyle = style.passive || style.filler || style.cliche; lastHits = [];
    if (!anyPos && !anyStyle && !style.repeat) return Decoration.none;
    const out: Range<Decoration>[] = [];
    const hit = (h: Hit, at: number) => { const x = { ...h, from: h.from + at, to: h.to + at }; lastHits.push(x); out.push(mark(`st-${h.kind}`, { title: h.note }).range(x.from, x.to)); };
    eachLine(view, (t, at) => {
      const m = maskLine(t); if (!m.trim()) return;
      if (anyPos) for (const k of tag(m)) { const g = k.tag === 'aux' ? 'verb' : k.tag; if (g && pos[g as keyof typeof pos]) out.push(mark(`pos-${g}`).range(at + k.from, at + k.to)); }
      if (anyStyle) checkLine(m, style).forEach((x) => hit(x, at));
    });
    if (style.repeat && view.visibleRanges.length) {
      const doc = view.state.doc; const a = Math.max(1, doc.lineAt(view.visibleRanges[0].from).number - 4); const b = Math.min(doc.lines, doc.lineAt(view.visibleRanges.at(-1)!.to).number + 4); const ls = [];
      for (let i = a; i <= b; i++) { const l = doc.line(i); ls.push({ from: l.from, text: maskLine(l.text) }); }
      checkRepeats(ls).forEach((x) => hit(x, 0));
    }
    return Decoration.set(out, true);
  }
}, { decorations: (v) => v.decorations });

// ---------- names of characters, locations and lore ----------
let namesKey = ''; let finder: (t: string) => Mention[] = () => [];
/** Names in one line, leaving out links, code and the page being looked at. */
export function namesIn(text: string): Mention[] {
  if (!S.project || !S.settings.names || !text.trim()) return [];
  const pages: Named[] = (['characters', 'locations', 'lore'] as const).flatMap((s) => docsIn(root(s)).filter((d) => d.id !== S.current && d.id !== S.project!.defaults?.[s]).map((d) => ({ id: d.id, title: d.title, section: s })));
  const key = pages.map((p) => `${p.id}${p.section}${p.title}`).join('\n'); if (key !== namesKey) { namesKey = key; finder = mentionFinder(pages); }
  const found = finder(maskLine(text)); if (!found.length) return found;
  const skip: Inline[] = []; const walk = (ns: Inline[]) => { for (const n of ns) if (n.t === 'wikilink' || n.t === 'link' || n.t === 'code') skip.push(n); else if (n.children) walk(n.children); }; walk(parse(text).inl);
  return found.filter((m) => !skip.some((n) => m.from < n.to && m.to > n.from));
}
const names = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(v: EditorView) { this.decorations = this.build(v); }
  update(u: ViewUpdate) { if (stale(u)) this.decorations = this.build(u.view); }
  build(view: EditorView): DecorationSet {
    if (!S.settings.names) return Decoration.none; const out: Range<Decoration>[] = [];
    eachLine(view, (t, at) => { for (const m of namesIn(t)) out.push(mark(`nq-name g-${m.pages[0].section}`).range(at + m.from, at + m.to)); });
    return Decoration.set(out, true);
  }
}, { decorations: (v) => v.decorations });

const DIM = Decoration.line({ class: 'nq-dim' }); const DIMP = mark('nq-dimp');
const focus = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(v: EditorView) { this.decorations = this.build(v); }
  update(u: ViewUpdate) { if (stale(u) || u.selectionSet) this.decorations = this.build(u.view); }
  build(view: EditorView): DecorationSet {
    const f = S.settings.focus; if (f === 'off') return Decoration.none;
    const out: Range<Decoration>[] = []; const s = view.state.selection.main; const a = view.state.doc.lineAt(s.from).number, b = view.state.doc.lineAt(s.to).number;
    eachLine(view, (t, at, end) => {
      const n = view.state.doc.lineAt(at).number; if (n < a || n > b) { out.push(DIM.range(at)); return; }
      if (f !== 'sentence' || a !== b) return;
      const ss = sentences(t); const h = s.head - at; if (ss.length < 2) return;
      const cur = ss.find((x) => h >= x.from && h < x.to) ?? ss.at(-1)!;
      if (cur.from > 0) out.push(DIMP.range(at, at + cur.from)); if (at + cur.to < end) out.push(DIMP.range(at + cur.to, end));
    });
    return Decoration.set(out, true);
  }
}, { decorations: (v) => v.decorations });

/** Keeps the line being typed at the vertical middle of the window. */
const typewriter = EditorState.transactionExtender.of((tr) => (S.settings.typewriter && (tr.docChanged || tr.selection) && !tr.isUserEvent('select.pointer') ? { effects: EditorView.scrollIntoView(tr.newSelection.main.head, { y: 'center' }) } : null));

export const livePreview: Extension = [live, alignGuard, language, names, focus, typewriter];
