import * as fs from 'node:fs';
import * as path from 'node:path';
import mammoth from 'mammoth';
import TurndownService from 'turndown';

export interface Imported { title: string; parts: { title: string; text: string }[] }

export function decode(b: Buffer): string {
  if (b[0] === 0xff && b[1] === 0xfe) return b.toString('utf16le').slice(1);
  const u = b.toString('utf8');
  return (u.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(b) : u).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}
/** The editor treats each line as a paragraph, so files wrapped at ~72 columns are joined back up. */
export function unwrap(t: string): string {
  const L = t.split('\n').filter((l) => l.trim()); const plain = L.filter((l) => !/^\s*([#>\-*+]|\d+[.)])/.test(l));
  const mid = plain.filter((l) => l.length > 45 && l.length <= 90).length;
  if (plain.length < 8 || mid / plain.length < 0.6 || plain.some((l) => l.length > 100)) return t;
  return t.replace(/([^\n])\n(?!\s*\n|\s*[#>\-*+]|\s*\d+[.)] )/g, '$1 ');
}
export function split(md: string, fallback: string): { title: string; text: string }[] {
  const lines = md.split('\n'); const heads = lines.flatMap((l, i) => { const m = /^(#{1,3})\s+(.+)/.exec(l); return m ? [{ i, lvl: m[1].length, t: m[2].replace(/[*_=`]/g, '').trim() }] : []; });
  for (const lvl of [1, 2, 3]) {
    const h = heads.filter((x) => x.lvl === lvl);
    if (h.length < 2) continue;
    const out = h.map((x, k) => ({ title: x.t, text: lines.slice(x.i + 1, h[k + 1]?.i ?? lines.length).join('\n').trim() + '\n' }));
    const pre = lines.slice(0, h[0].i).join('\n').trim();
    if (pre) out.unshift({ title: 'Opening', text: pre + '\n' });
    return out;
  }
  return [{ title: fallback, text: md.trim() + '\n' }];
}
export async function importFile(file: string): Promise<Imported> {
  const title = path.basename(file).replace(/\.\w+$/, ''); let md: string;
  if (/\.docx$/i.test(file)) {
    const { value } = await mammoth.convertToHtml({ path: file }, { styleMap: ['u => u', 'strike => s', "p[style-name='Title'] => h1:fresh"] });
    const td = new TurndownService({ headingStyle: 'atx', emDelimiter: '*', bulletListMarker: '-', hr: '***' });
    td.addRule('u', { filter: 'u', replacement: (c) => (c.trim() ? `<u>${c}</u>` : c) });
    td.addRule('s', { filter: ['s', 'del'] as any, replacement: (c) => (c.trim() ? `~~${c}~~` : c) });
    td.addRule('img', { filter: 'img', replacement: () => '' });
    td.addRule('li', { filter: 'li', replacement: (c, n: any, o) => { const ol = n.parentNode?.nodeName === 'OL'; const i = ol ? Array.prototype.indexOf.call(n.parentNode.children, n) + 1 : 0; return `${ol ? `${i}.` : o.bulletListMarker} ${c.trim().replace(/\n+/g, '\n  ')}\n`; } });
    td.escape = (s) => s.replace(/([\\*_`\[\]])/g, '\\$1').replace(/^(\s*)(#{1,6}\s|>|[-+]\s|\d+[.)]\s)/, '$1\\$2');
    md = td.turndown(value).replace(/\\\* ?\\\* ?\\\*/g, '***');
  } else { md = decode(fs.readFileSync(file)); if (/\.txt$/i.test(file)) md = md.replace(/^(?:chapter|part)\s+(?:\d+|[ivxlc]+|one|two|three|four|five|six|seven|eight|nine|ten)\b.{0,60}$/gim, '# $&'); md = unwrap(md); }
  return { title, parts: split(md, title) };
}
