import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
import JSZip from 'jszip'; import mammoth from 'mammoth';
import { ProjectStore, safeName } from '../../src/main/storage';
import { inflect, WordNet } from '../../src/main/wordnet';
import { exportDocx, exportEpub, exportHtml, exportMd, exportTxt } from '../../src/main/exporters';
import { importFile, split, unwrap } from '../../src/main/importers';
import type { ExportOptions, TreeNode } from '../../src/shared/types';

let tmp: string;
beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nq-')); });
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));
const doc = (id: string, title: string): TreeNode => ({ id, type: 'doc', title });

describe('storage', () => {
  const make = () => { const s = ProjectStore.create(tmp, 'My: Novel?'); s.project.root[0].children!.push(doc('a', 'Opening'), doc('b', 'Opening')); s.saveProject(s.project); return s; };
  it('round-trips readable files with unique names', () => {
    const s = make(); s.saveDoc('a', 'Hello\nworld \u201cé\u201d'); s.saveDoc('b', 'Two');
    expect(fs.readFileSync(path.join(s.dir, 'Manuscript/Opening.md'), 'utf8')).toBe('Hello\nworld \u201cé\u201d');
    expect(fs.existsSync(path.join(s.dir, 'Manuscript/Opening 2.md'))).toBe(true);
    const o = new ProjectStore(s.dir).open(); expect(o.docs).toEqual({ a: 'Hello\nworld \u201cé\u201d', b: 'Two' }); expect(o.warnings).toEqual([]);
    expect(fs.readdirSync(path.join(s.dir, 'Manuscript')).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });
  it('renames and moves files without losing text', () => {
    const s = make(); s.saveDoc('a', 'keep me'); const p = structuredClone(s.project);
    const n = p.root[0].children!.shift()!; n.title = 'Mara / Vey'; p.root[1].children!.push(n);
    expect(s.saveProject(p).a).toBe('Characters/Mara Vey.md'); expect(new ProjectStore(s.dir).open().docs.a).toBe('keep me');
  });
  it('swaps two titles', () => {
    const s = ProjectStore.create(tmp, 'S'); s.project.root[0].children!.push(doc('a', 'One'), doc('b', 'Two')); s.saveProject(s.project); s.saveDoc('a', 'A'); s.saveDoc('b', 'B');
    const p = structuredClone(s.project); p.root[0].children![0].title = 'Two'; p.root[0].children![1].title = 'One'; s.saveProject(p);
    expect(new ProjectStore(s.dir).open().docs).toEqual({ a: 'A', b: 'B' });
  });
  it('recovers from a corrupt project file, and from none at all', () => {
    const s = make(); s.saveDoc('a', 'text'); s.project.title = 'x'; s.saveProject(structuredClone(s.project));
    fs.writeFileSync(path.join(s.dir, 'project.json'), '{"root": [tru');
    let o = new ProjectStore(s.dir).open(); expect(o.warnings[0]).toMatch(/backup copy/);
    fs.rmSync(path.join(s.dir, 'project.json')); fs.rmSync(path.join(s.dir, 'project.json.bak'), { force: true });
    o = new ProjectStore(s.dir).open(); expect(Object.values(o.docs)).toContain('text');
  });
  it('restores a deleted file from a snapshot', () => {
    const s = make(); s.saveDoc('a', 'precious'); s.snapshot('auto'); fs.rmSync(path.join(s.dir, 'Manuscript/Opening.md'));
    const o = new ProjectStore(s.dir).open(); expect(o.docs.a).toBe('precious'); expect(o.warnings[0]).toMatch(/restored/);
  });
  it('snapshots only when something changed', () => {
    const s = make(); s.saveDoc('a', '1'); expect(s.snapshot('auto')).toBeTruthy(); expect(s.snapshot('auto')).toBeNull(); s.saveDoc('a', '2'); expect(s.snapshot('auto')).toBeTruthy();
    const l = s.snapshots(); expect(l).toHaveLength(2); expect(s.readSnapshot(l[1].id).docs.a).toBe('1'); expect(() => s.readSnapshot('../x')).toThrow();
  });
  it('keeps the other version when a file was edited elsewhere', () => {
    const s = make(); s.saveDoc('a', 'mine'); fs.writeFileSync(path.join(s.dir, 'Manuscript/Opening.md'), 'theirs');
    expect(s.saveDoc('a', 'mine 2')).toMatch(/another program/); const d = path.join(s.dir, '.backups/conflicts'); expect(fs.readFileSync(path.join(d, fs.readdirSync(d)[0]), 'utf8')).toBe('theirs');
  });
  it('adopts files dropped into a folder and refuses paths outside', () => {
    const s = make(); fs.writeFileSync(path.join(s.dir, 'Lore/Old Gods.md'), 'gods'); const o = new ProjectStore(s.dir).open(); expect(Object.values(o.docs)).toContain('gods');
    s.project.root[0].children![0].file = '../../evil.md'; expect(() => s.saveDoc('a', 'x')).toThrow(/escapes/);
  });
  it('holds permanently deleted files', () => { const s = make(); s.saveDoc('a', 'bye'); const p = structuredClone(s.project); p.root[0].children!.shift(); s.saveProject(p); expect(fs.readdirSync(path.join(s.dir, '.backups/deleted'))).toHaveLength(1); });
  it('safe names', () => { expect(safeName('CON')).toBe('_CON'); expect(safeName('a<b>:"/\\|?*. ')).toBe('a b'); expect(safeName('...')).toBe('Untitled'); });
});

describe('dictionary', () => {
  const wn = new WordNet(path.resolve('node_modules/wordnet-db/dict')); const all = (w: string, h?: any) => wn.lookup(w, h).flatMap((e) => e.senses.flatMap((s) => [...s.synonyms, ...s.related]));
  it('defines words with synonyms and antonyms', () => { const e = wn.lookup('happy')[0]; expect(e.pos).toBe('adj'); expect(e.senses[0].gloss).toMatch(/joy|pleasure/); expect(e.senses.flatMap((s) => s.antonyms)).toContain('unhappy'); });
  it('inflects synonyms to match the word', () => { expect(all('walked', { pos: 'verb' }).some((x) => /ed$/.test(x))).toBe(true); expect(wn.lookup('children')[0]).toMatchObject({ lemma: 'child', form: 'Plural' }); expect(wn.lookup('children')[0].senses[0].synonyms).toContain('kids'); });
  it('finds irregular forms', () => { expect(wn.lookup('ran', { pos: 'verb' })[0].lemma).toBe('run'); expect(wn.lookup('geese')[0].lemma).toBe('goose'); expect(wn.lookup('bigger')[0]).toMatchObject({ lemma: 'big', form: 'Comparative' }); expect(wn.lookup('wolves')[0].lemma).toBe('wolf'); });
  it('uses the hinted part of speech first', () => { expect(wn.lookup('light', { pos: 'verb' })[0].pos).toBe('verb'); expect(wn.lookup('light', { pos: 'noun' })[0].pos).toBe('noun'); });
  it('unknown words and possessives', () => { expect(wn.lookup('zzqx')).toEqual([]); expect(wn.lookup('dog\u2019s')[0].lemma).toBe('dog'); });
  it('is quick', () => { wn.lookup('a'); const t = performance.now(); for (const w of ['run', 'light', 'good', 'dark', 'moved', 'set', 'take', 'cold']) wn.lookup(w); expect((performance.now() - t) / 8).toBeLessThan(40); });
  it('inflects phrases', () => { expect(inflect('run away', 'PastTense')).toBe('ran away'); expect(inflect('stride', null)).toBe('stride'); });
});

describe('export', () => {
  const o: ExportOptions = { title: 'The Tide & Co', author: 'A. Writer', format: 'docx', stripNotes: true, titlePage: true, font: 'Georgia', items: [
    { title: 'Part One', level: 1, heading: true, text: '' },
    { title: 'Chapter 1', level: 2, heading: true, text: '# Chapter 1\n\nIt was **dark** & *cold*.[^a]\n\n- [ ] todo\n#draft\n\n[^a]: Very cold.' },
    { title: 'Scene', level: 3, heading: false, text: 'Next <!-- hidden -->scene with [[Mara Vey|Mara]]. {.center}\n\n1. one\n2. two\n\n---\n\n==lit=={.blue} ^[inline]' },
  ] };
  it('docx reads back in another library', async () => {
    const f = path.join(tmp, 'x.docx'); const b = await exportDocx(o); fs.writeFileSync(f, b); const h = (await mammoth.convertToHtml({ path: f })).value;
    expect(h).toContain('<strong>dark</strong> &amp; <em>cold</em>'); expect(h).toContain('Very cold.'); expect(h).toContain('with Mara.'); expect(h).toContain('inline'); expect(h.match(/Chapter 1/g)).toHaveLength(1);
    for (const x of ['hidden', 'todo', '#draft', '[[']) expect(h).not.toContain(x);
    const xml = await (await JSZip.loadAsync(b)).file('word/document.xml')!.async('string'); expect(xml).toContain('w:fill="c7e0fb"'); expect(xml).toMatch(/w:jc w:val="center"/);
  });
  it('epub is structurally sound', async () => {
    const b = await exportEpub(o); expect(b.subarray(30, 58).toString()).toBe('mimetypeapplication/epub+zip'); const z = await JSZip.loadAsync(b);
    const opf = await z.file('OEBPS/content.opf')!.async('string'); for (const m of opf.matchAll(/href="([^"]+)"/g)) expect(z.file(`OEBPS/${m[1]}`), m[1]).toBeTruthy(); expect(opf).toContain('The Tide &amp; Co');
    const c = await z.file('OEBPS/ch002.xhtml')!.async('string'); expect(c).toContain('* * *'); expect(c).toContain('epub:type="noteref"');
    const nlp = c.replace(/<\?xml[^>]*>|<!DOCTYPE[^>]*>/g, ''); const st: string[] = []; for (const m of nlp.matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>/g)) { if (m[3]) continue; if (m[1]) expect(st.pop()).toBe(m[2]); else st.push(m[2]); } expect(st).toEqual([]);
  });
  it('txt, md and html', () => { const t = exportTxt(o); expect(t).toContain('It was dark & cold.[1]'); expect(t).toContain('[1] Very cold.'); expect(t).not.toMatch(/\*\*|==|\{\./); expect(exportMd(o)).toContain('## Chapter 1'); expect(exportHtml(o)).toContain('The Tide &amp; Co'); });
  it('copes with nothing', async () => { const e = { ...o, items: [], titlePage: false }; expect((await exportDocx(e)).length).toBeGreaterThan(500); expect((await exportEpub(e)).length).toBeGreaterThan(300); expect(exportTxt(e)).toBe('\n'); });
  it('docx imports back as chapters', async () => {
    const f = path.join(tmp, 'Back.docx'); fs.writeFileSync(f, await exportDocx({ ...o, titlePage: false, items: [{ title: 'One', level: 1, heading: true, text: 'It was **dark**.\n\nMore.' }, { title: 'Two', level: 1, heading: true, text: 'Fine *then*.' }] }));
    expect((await importFile(f)).parts).toEqual([{ title: 'One', text: 'It was **dark**.\n\nMore.\n' }, { title: 'Two', text: 'Fine *then*.\n' }]);
  });
  it('splits and unwraps text', () => { expect(split('# A\nx\n# B\ny', 'f').map((p) => p.title)).toEqual(['A', 'B']); const w = Array(10).fill('This line is wrapped at roughly seventy columns wide by some tool,').join('\n'); expect(unwrap(w).split('\n')).toHaveLength(1); expect(unwrap('Short.\nLines.')).toBe('Short.\nLines.'); });
});
