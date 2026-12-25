import JSZip from 'jszip';
import {
  AlignmentType, Document, ExternalHyperlink, FootnoteReferenceRun, HeadingLevel, LevelFormat, Packer, PageBreak, Paragraph,
  ShadingType, TextRun, UnderlineType, type IRunOptions, type ParagraphChild,
} from 'docx';
import type { ExportItem, ExportOptions } from '../shared/types';
import { esc, HL, NoteCounter, parseDoc, parseInline, parseLine, plainInline, toHtml, type Doc, type Inline } from '../shared/markdown';
import { uid } from '../shared/tree';

export interface Chapter { title: string | null; level: number; scenes: Doc[]; raw: string[] }
/** Scenes that carry no heading of their own flow into the chapter above, separated by a scene break. */
export function chapters(items: ExportItem[], strip: boolean): Chapter[] {
  const out: Chapter[] = [];
  for (const it of items) {
    let text = it.text;
    if (it.heading) {
      const lines = text.split('\n'); const i = lines.findIndex((l) => l.trim()); const l = i >= 0 ? parseLine(lines[i]) : null;
      if (l?.kind === 'h' && plainInline(lines[i], parseInline(lines[i], l.a, l.b)).trim().toLowerCase() === it.title.trim().toLowerCase()) { lines.splice(i, 1); text = lines.join('\n'); }
      out.push({ title: it.title, level: Math.min(6, Math.max(1, it.level)), scenes: [], raw: [] });
    } else if (!out.length) out.push({ title: null, level: 1, scenes: [], raw: [] });
    const d = parseDoc(text, strip);
    if (d.blocks.length) { out[out.length - 1].scenes.push(d); out[out.length - 1].raw.push(text.trim()); }
  }
  return out;
}

const CSS = (font: string) => `@page{margin:1in}body{font-family:'${font.replace(/['\\]/g, '')}',Georgia,serif;font-size:12pt;line-height:1.6;color:#111}
h1,h2,h3,h4,h5,h6{font-weight:600;line-height:1.25;text-align:center;margin:2em 0 1.4em;break-after:avoid}h1{font-size:1.8em}h2{font-size:1.45em}h3{font-size:1.2em}
p{margin:0;text-indent:1.5em}h1+p,h2+p,h3+p,.break+p,p[style],blockquote p,p:first-child{text-indent:0}.break{text-align:center;text-indent:0!important;margin:1.4em 0}
blockquote{margin:1em 2em;font-style:italic}ul,ol{margin:.8em 0 .8em 1.5em;padding:0}code{font-family:Consolas,monospace;font-size:.92em}
.title{text-align:center;padding-top:35vh;break-after:page}.title h1{font-size:2.4em;margin:0}.title p{text-indent:0;margin-top:1.5em}
.chapter{break-before:page}.chapter.first{break-before:auto}.notes{margin-top:3em;border-top:1px solid #999;padding-top:1em;font-size:.88em}.notes p{text-indent:0}`;
const notesHtml = (c: NoteCounter) => (c.list.length ? `<div class="notes">${c.list.map((n) => `<p id="fn${n.id}"><a href="#ref${n.id}">${n.id}.</a> ${n.html}</p>`).join('')}</div>` : '');
const BREAK = '<p class="break">* * *</p>\n';

export function exportHtml(o: ExportOptions): string {
  const c = new NoteCounter(); const ch = chapters(o.items, o.stripNotes);
  const body = ch.map((x, i) => `<section class="chapter${i === 0 || (i > 0 && !ch[i - 1].scenes.length) ? ' first' : ''}">${x.title ? `<h${x.level}>${esc(x.title)}</h${x.level}>` : ''}${x.scenes.map((d) => toHtml(d, c)).join(BREAK)}</section>`).join('\n');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(o.title)}</title><style>${CSS(o.font)}</style></head><body>${o.titlePage ? `<div class="title"><h1>${esc(o.title)}</h1>${o.author ? `<p>${esc(o.author)}</p>` : ''}</div>` : ''}${body}${notesHtml(c)}</body></html>`;
}

export function exportTxt(o: ExportOptions): string {
  const parts: string[] = []; if (o.titlePage) parts.push([o.title.toUpperCase(), o.author].filter(Boolean).join('\n'));
  let n = 0; const notes: string[] = [];
  const inl = (s: string, ns: Inline[], d: Doc): string => ns.map((x) => {
    if (x.t === 'comment') return '';
    if (x.t === 'fnref') { const f = d.notes.get(x.value!); if (!f) return ''; const id = ++n; notes.push(`[${id}] ${plainInline(f.src, f.inl)}`); return `[${id}]`; }
    if (x.t === 'fninline') { const id = ++n; notes.push(`[${id}] ${plainInline(s, x.children!)}`); return `[${id}]`; }
    if (x.t === 'tag') return s.slice(x.from, x.to);
    return x.children ? inl(s, x.children, d) : s.slice(x.a, x.b);
  }).join('');
  const scene = (d: Doc) => {
    let out = ''; let prevList = false;
    for (const { line: l, src, inl: ns } of d.blocks) {
      const list = l.kind === 'ul' || l.kind === 'ol' || l.kind === 'task'; const t = inl(src, ns, d); const pad = '  '.repeat(l.level);
      const s = l.kind === 'hr' ? '* * *' : l.kind === 'ul' ? `${pad}\u2022 ${t}` : l.kind === 'ol' ? `${pad}${l.num}. ${t}` : l.kind === 'task' ? `${pad}[${l.checked ? 'x' : ' '}] ${t}` : l.kind === 'quote' ? `    ${t}` : t;
      out += (out ? (list && prevList ? '\n' : '\n\n') : '') + s; prevList = list;
    }
    return out;
  };
  for (const c of chapters(o.items, o.stripNotes)) { if (c.title) parts.push(c.title); if (c.scenes.length) parts.push(c.scenes.map(scene).join('\n\n* * *\n\n')); }
  if (notes.length) parts.push(notes.join('\n'));
  return parts.join('\n\n').trim() + '\n';
}

export function exportMd(o: ExportOptions): string {
  const parts: string[] = []; if (o.titlePage) parts.push(`# ${o.title}${o.author ? `\n\n*${o.author}*` : ''}`);
  for (const c of chapters(o.items, o.stripNotes)) {
    if (c.title) parts.push(`${'#'.repeat(c.level)} ${c.title}`);
    if (c.raw.length) parts.push(c.raw.join('\n\n* * *\n\n'));
  }
  return parts.join('\n\n').trim() + '\n';
}

const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED };
const HEAD = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];
export async function exportDocx(o: ExportOptions): Promise<Buffer> {
  const footnotes: Record<string, { children: Paragraph[] }> = {}; let fn = 0; let olRun = 0;
  type R = { -readonly [K in keyof IRunOptions]: IRunOptions[K] };
  const runs = (s: string, ns: Inline[], d: Doc, st: R = {}): ParagraphChild[] => ns.flatMap((n): ParagraphChild[] => {
    const kids = (x: R) => (n.children ? runs(s, n.children, d, { ...st, ...x }) : [new TextRun({ ...st, ...x, text: s.slice(n.a, n.b) })]);
    const note = (c: ParagraphChild[]) => { const id = ++fn; footnotes[id] = { children: [new Paragraph({ children: c })] }; return [new FootnoteReferenceRun(id)]; };
    switch (n.t) {
      case 'strong': return kids({ bold: true });
      case 'em': return kids({ italics: true });
      case 'strike': return kids({ strike: true });
      case 'u': return kids({ underline: { type: UnderlineType.SINGLE } });
      case 'code': return kids({ font: 'Consolas' });
      case 'hl': return kids({ shading: { type: ShadingType.CLEAR, color: 'auto', fill: (HL[n.value!] || HL.yellow).slice(1) } });
      case 'span': return kids({ ...(n.value ? { font: n.value } : {}), ...(n.size ? { size: Math.round(+n.size * 2) } : {}) });
      case 'link': return /^(https?:|mailto:)/i.test(n.value!) ? [new ExternalHyperlink({ link: n.value!, children: kids({ style: 'Hyperlink' }) })] : kids({});
      case 'comment': return [];
      case 'fnref': { const f = d.notes.get(n.value!); return f ? note(runs(f.src, f.inl, d)) : []; }
      case 'fninline': return note(runs(s, n.children!, d));
      case 'tag': return [new TextRun({ ...st, text: s.slice(n.from, n.to) })];
      default: return kids({});
    }
  });
  const brk = () => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 240, after: 240 }, children: [new TextRun('* * *')] });
  const out: Paragraph[] = [];
  if (o.titlePage) {
    out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 4800 }, children: [new TextRun({ text: o.title, bold: true, size: 52 })] }));
    if (o.author) out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 300 }, children: [new TextRun({ text: o.author, size: 28 })] }));
    out.push(new Paragraph({ children: [new PageBreak()] }));
  }
  const ch = chapters(o.items, o.stripNotes);
  ch.forEach((c, ci) => {
    if (c.title) out.push(new Paragraph({ heading: HEAD[c.level - 1], pageBreakBefore: ci > 0 && !!ch[ci - 1].scenes.length, alignment: AlignmentType.CENTER, children: [new TextRun(c.title)] }));
    c.scenes.forEach((d, si) => {
      if (si) out.push(brk());
      let first = true; let prev = '';
      for (const { line: l, src, inl } of d.blocks) {
        const children = runs(src, inl, d); const alignment = l.align ? ALIGN[l.align] : undefined; const lvl = Math.min(l.level, 4);
        if (l.kind === 'hr') { out.push(brk()); first = true; prev = 'hr'; continue; }
        if (l.kind === 'h') { out.push(new Paragraph({ heading: HEAD[l.level - 1], alignment, children })); first = true; prev = 'h'; continue; }
        if (l.kind === 'ul') out.push(new Paragraph({ bullet: { level: lvl }, alignment, children }));
        else if (l.kind === 'ol') { if (prev !== 'ol' && !(lvl > 0 && prev === 'ul')) olRun++; out.push(new Paragraph({ numbering: { reference: 'ol', level: lvl, instance: olRun }, alignment, children })); }
        else if (l.kind === 'task') out.push(new Paragraph({ indent: { left: 360 * (lvl + 1), hanging: 360 }, children: [new TextRun(l.checked ? '\u2611 ' : '\u2610 '), ...children] }));
        else if (l.kind === 'quote') out.push(new Paragraph({ indent: { left: 720, right: 720 }, alignment, children }));
        else out.push(new Paragraph({ alignment, indent: first || (l.align && l.align !== 'justify') ? undefined : { firstLine: 432 }, children }));
        first = false; prev = l.kind;
      }
    });
  });
  const doc = new Document({
    title: o.title, creator: o.author || 'Nightquill', footnotes,
    styles: { default: { document: { run: { font: o.font, size: 24 }, paragraph: { spacing: { line: 360 } } }, ...Object.fromEntries([36, 30, 26, 24, 24, 24].map((size, i) => [`heading${i + 1}`, { run: { font: o.font, size, bold: true, color: '000000' }, paragraph: { spacing: { before: 360, after: 240 } } }])) } },
    numbering: { config: [{ reference: 'ol', levels: [0, 1, 2, 3, 4].map((level) => ({ level, format: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][level % 3], text: `%${level + 1}.`, alignment: AlignmentType.START, style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } } })) }] },
    sections: [{ properties: { page: { margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } }, children: out.length ? out : [new Paragraph('')] }],
  });
  return Packer.toBuffer(doc);
}

export async function exportEpub(o: ExportOptions): Promise<Buffer> {
  const z = new JSZip(); const id = `urn:uuid:${uid()}-${uid()}`; const lang = 'en';
  z.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  z.file('META-INF/container.xml', '<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  const page = (title: string, body: string) => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${lang}" xml:lang="${lang}"><head><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>${body}</body></html>`;
  z.file('OEBPS/style.css', CSS(o.font).replace(/@page\{[^}]*\}/, '').replace('35vh', '30%'));
  const files: { name: string; title: string; toc: boolean }[] = [];
  if (o.titlePage) { files.push({ name: 'title.xhtml', title: 'Title page', toc: false }); z.file('OEBPS/title.xhtml', page(o.title, `<div class="title"><h1>${esc(o.title)}</h1>${o.author ? `<p>${esc(o.author)}</p>` : ''}</div>`)); }
  chapters(o.items, o.stripNotes).forEach((c, i) => {
    const name = `ch${String(i + 1).padStart(3, '0')}.xhtml`; const nc = new NoteCounter(); const title = c.title ?? o.title;
    z.file(`OEBPS/${name}`, page(title, `${c.title ? `<h${c.level}>${esc(c.title)}</h${c.level}>` : ''}${c.scenes.map((d) => toHtml(d, nc, true)).join(BREAK)}${notesHtml(nc)}` || '<p></p>'));
    files.push({ name, title, toc: true });
  });
  const toc = files.filter((f) => f.toc);
  z.file('OEBPS/nav.xhtml', page('Contents', `<nav epub:type="toc"><h1>Contents</h1><ol>${(toc.length ? toc : files).map((f) => `<li><a href="${f.name}">${esc(f.title)}</a></li>`).join('')}</ol></nav>`));
  z.file('OEBPS/toc.ncx', `<?xml version="1.0" encoding="UTF-8"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${id}"/></head><docTitle><text>${esc(o.title)}</text></docTitle><navMap>${toc.map((f, i) => `<navPoint id="n${i}" playOrder="${i + 1}"><navLabel><text>${esc(f.title)}</text></navLabel><content src="${f.name}"/></navPoint>`).join('')}</navMap></ncx>`);
  z.file('OEBPS/content.opf', `<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">${id}</dc:identifier><dc:title>${esc(o.title)}</dc:title><dc:language>${lang}</dc:language>${o.author ? `<dc:creator>${esc(o.author)}</dc:creator>` : ''}<meta property="dcterms:modified">${new Date().toISOString().slice(0, 19)}Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="style.css" media-type="text/css"/>${files.map((f, i) => `<item id="f${i}" href="${f.name}" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine toc="ncx">${files.map((_, i) => `<itemref idref="f${i}"/>`).join('')}</spine></package>`);
  return z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
