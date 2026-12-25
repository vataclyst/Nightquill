import { describe, expect, it } from 'vitest';
import { countWords, findTasks, matchCase, readingTime, sentences, stats, taskEdit } from '../../src/shared/text';
import { maskLine, parseDoc, parseInline, plainLine, sepLine, tags, toHtml, wikilinks } from '../../src/shared/markdown';
import { checkLine, checkRepeats } from '../../src/shared/style';
import { contains, docsIn, find, move, newProject, sectionOf } from '../../src/shared/tree';

describe('word count', () => {
  it.each([
    ['', 0], ['   \n\n ', 0], ['One two three', 3], ["Don't well-known o\u2019clock", 3], ['wait\u2014what', 2], ['wait--what', 2],
    ['# Chapter One\n\nIt **began** *here*.', 5], ['un**believ**able', 1], ['3.14 and 1,000', 3], ['***', 0], ['* * *', 0],
    ['- [ ] fix this', 2], ['[[Mara Vey|Mara]] ran', 2], ['[[Mara Vey]] ran', 3], ['a <!-- secret note --> b', 2],
    ['==glow=={.blue} [big]{font="Lora"}', 2], ['text[^1]\n\n[^1]: a note', 3], ['caf\u00e9 na\u00efve', 2], ['\u6211\u559c\u6b22', 3], ['Centered {.center}', 1], ['#draft words', 1],
    [sepLine('abc123') + '\nword', 1],
  ])('%j → %i', (t, n) => expect(countWords(t)).toBe(n));
  it('matches a whitespace count on ordinary prose', () => {
    const p = 'The tide went out and did not come back. '.repeat(500);
    expect(countWords(p)).toBe(p.trim().split(/\s+/).length);
  });
});
describe('sentences and stats', () => {
  it('handles abbreviations, dialogue and ellipses', () => {
    const p = '\u201cStop!\u201d he said. Dr. Vey didn\u2019t. She waited\u2026 then ran. Why?';
    expect(sentences(p).map((s) => p.slice(s.from, s.to).trim())).toEqual(['\u201cStop!\u201d he said.', 'Dr. Vey didn\u2019t.', 'She waited\u2026 then ran.', 'Why?']);
  });
  it('covers the paragraph without gaps', () => { const p = 'One. Two! Three'; const s = sentences(p); expect(s[0].from).toBe(0); expect(s.at(-1)!.to).toBe(p.length); s.slice(1).forEach((x, i) => expect(x.from).toBe(s[i].to)); });
  it('totals', () => { const s = stats('# Hi\n\nOne two. Three four.'); expect([s.words, s.sentences, s.paragraphs]).toEqual([5, 3, 2]); });
  it('reading time', () => { expect(readingTime(0)).toBe('0 min'); expect(readingTime(0.4)).toBe('< 1 min'); expect(readingTime(130)).toBe('2 h 10 min'); });
  it('preserves case', () => { expect(matchCase('Quick', 'rapid')).toBe('Rapid'); expect(matchCase('QUICK', 'rapid')).toBe('RAPID'); expect(matchCase('quick', 'rapid')).toBe('rapid'); expect(matchCase('A', 'one')).toBe('One'); });
});
describe('markdown', () => {
  const html = (t: string) => toHtml(parseDoc(t)).trim();
  it('nests emphasis', () => {
    expect(html('***both***')).toBe('<p><strong><em>both</em></strong></p>');
    expect(html('*a **b***')).toBe('<p><em>a <strong>b</strong></em></p>');
    expect(html('**a *b***')).toBe('<p><strong>a <em>b</em></strong></p>');
    expect(html('*a **b** c*')).toBe('<p><em>a <strong>b</strong> c</em></p>');
  });
  it('leaves stray marks alone', () => { for (const t of ['2 * 3 * 4', 'snake_case_name', '**', '*', 'a ** b', '[x', '==', '[[', '~~']) expect(plainLine(t)).toBe(t); });
  it('blocks', () => {
    expect(html('Hi {.center}')).toBe('<p style="text-align:center">Hi</p>');
    expect(html('- a\n  - b\n- c')).toBe('<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>');
    expect(html('> q\n> r')).toBe('<blockquote><p>q</p><p>r</p></blockquote>');
    expect(html('---')).toBe('<p class="break">* * *</p>');
  });
  it('escapes html and unsafe links', () => { expect(html('<script>x</script>')).not.toContain('<script>'); expect(html('[a](javascript:alert)')).toBe('<p>a</p>'); });
  it('mask keeps every offset', () => {
    for (const s of ['# A **b** [[C|d]] ==e=={.blue} x', '- [ ] *hi* there', 'plain', 'a\\*b `c` {.right}']) {
      const m = maskLine(s); expect(m.length).toBe(s.length);
      [...m].forEach((c, i) => c !== ' ' && expect(c).toBe(s[i]));
    }
  });
  it('offsets tile the line', () => { const s = 'a *b* **c** [d](http://x) <!-- e --> #f'; let at = 0; for (const n of parseInline(s)) { expect(n.from).toBe(at); at = n.to; } expect(at).toBe(s.length); });
  it('links and tags', () => { expect(wikilinks('[[A]] x [[B b|c]]')).toEqual(['A', 'B b']); expect(tags('#pov/mara and # not #1 x#no\n# Head #two')).toEqual(['pov/mara', 'two']); });
  it('survives junk quickly', () => { const s = '*_[=~`'.repeat(400); const t = Date.now(); parseInline(s); expect(Date.now() - t).toBeLessThan(1500); });
});
describe('tasks', () => {
  const md = 'x\n- [ ] one\n  - [x] two\ny';
  it('finds', () => expect(findTasks(md)).toEqual([{ line: 1, text: 'one', done: false, depth: 0 }, { line: 2, text: 'two', done: true, depth: 1 }]));
  it('edits exactly one character, even with a stale line', () => {
    const e = taskEdit(md, 9, 'one', true)!; expect(md.slice(0, e.from) + e.insert + md.slice(e.to)).toBe('x\n- [x] one\n  - [x] two\ny');
    expect(taskEdit(md, 1, 'gone', true)).toBeNull();
  });
});
describe('style', () => {
  const on = { passive: true, filler: true, cliche: true };
  const k = (s: string) => checkLine(s, on).map((h) => `${h.kind}:${s.slice(h.from, h.to)}`);
  it('flags', () => { expect(k('The door was slowly opened.')).toEqual(['passive:was slowly opened']); expect(k('It was really red.')).toEqual(['filler:really']); expect(k('Her blood ran cold.')).toEqual(['cliche:blood ran cold']); expect(k('She opened the door.')).toEqual([]); });
  it('repeats across paragraphs but ignores names', () => {
    const hit = checkRepeats([{ from: 0, text: 'The lantern swung near Mara.' }, { from: 100, text: 'Two lanterns, and Mara again.' }]);
    expect(hit.map((h) => [h.from, h.to])).toEqual([[4, 11], [104, 112]]);
  });
});
describe('tree', () => {
  it('moves safely', () => {
    const p = newProject('T'); const ms = p.root[0];
    ms.children = [{ id: 'a', type: 'folder', title: 'A', children: [{ id: 'b', type: 'doc', title: 'B' }] }, { id: 'c', type: 'doc', title: 'C' }];
    expect(move(p, 'a', 'b', 'after')).toBe(false); expect(contains(ms, 'b')).toBe(true);
    expect(move(p, 'c', 'b', 'before')).toBe(true); expect(docsIn(ms).map((d) => d.id)).toEqual(['c', 'b']);
    expect(move(p, 'c', 'b', 'inside')).toBe(false); expect(move(p, 'manuscript', 'lore', 'inside')).toBe(false);
    expect(move(p, 'b', 'characters', 'inside')).toBe(true); expect(sectionOf(p, 'b')).toBe('characters'); expect(find(p, 'b')!.parent!.id).toBe('characters');
  });
});
