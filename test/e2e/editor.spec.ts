import * as fs from 'node:fs'; import * as path from 'node:path';
import { expect, test } from './app';

test('typing is saved to a readable file and counted', async ({ nq }) => {
  await nq.blank(); await nq.type('# The Tide\n\nIt **went** out. It didn\u2019t come back\u2014not once.'); await nq.saved();
  expect(nq.file('Manuscript/Scene 1.md')).toBe('# The Tide\n\nIt **went** out. It didn\u2019t come back\u2014not once.');
  await expect(nq.page.locator('#words')).toHaveText('11 words'); await expect(nq.page.locator('#sents')).toHaveText('3 sentences'); await expect(nq.page.locator('#rtime')).toHaveText('< 1 min read');
  await nq.stop(); await nq.start(); await expect(nq.ed).toContainText('come back'); await expect(nq.page.locator('.row.on .tt')).toHaveText('Scene 1');
});
test('a hard kill loses nothing typed before the last pause', async ({ nq }) => {
  await nq.blank(); await nq.type('Every word here must survive.'); await nq.saved(); await nq.type(' Even this.'); await nq.page.waitForTimeout(700); await nq.kill();
  await nq.start(); await expect(nq.ed).toContainText('must survive. Even this.');
});
test('closing straight after a keystroke still saves it', async ({ nq }) => { await nq.blank(); await nq.type('last gasp'); await nq.stop(); expect(nq.file('Manuscript/Scene 1.md')).toBe('last gasp'); });
test('continuous typing is saved without waiting for a pause', async ({ nq }) => {
  await nq.blank(); const end = Date.now() + 4500; while (Date.now() < end) { await nq.page.keyboard.insertText('x '); await nq.page.waitForTimeout(80); }
  expect(nq.file('Manuscript/Scene 1.md').length).toBeGreaterThan(20);
});
test('hover card replaces a word, keeping case, ending and punctuation', async ({ nq }) => {
  const p = nq.page; await nq.blank(); await nq.type('Quickly, she walked home. The children laughed.'); const card = p.locator('.card.dict');
  await nq.hover('Quickly'); await expect(card).toBeVisible(); await expect(card).toContainText('adverb'); await card.locator('.syn button', { hasText: /^rapidly$/ }).first().click(); await expect(nq.ed).toHaveText('Rapidly, she walked home. The children laughed.'); await expect(card).toHaveCount(0);
  await nq.hover('children'); await card.locator('.syn button', { hasText: /^kids$/ }).first().click(); await expect(nq.ed).toHaveText('Rapidly, she walked home. The kids laughed.');
  await nq.hover('walked'); await expect(card.locator('header').first()).toContainText('verb'); await expect(card.locator('.chips button', { hasText: /ed$/ }).first()).toBeVisible();
  await p.keyboard.press('Escape'); await expect(card).toHaveCount(0); await p.keyboard.press('Control+z'); await expect(nq.ed).toContainText('children'); await p.keyboard.press('Control+z'); await expect(nq.ed).toContainText('Quickly,');
});
test('looking up by keyboard, and no card while typing', async ({ nq }) => {
  await nq.blank(); await nq.type('a dark lamp'); await nq.page.keyboard.press('Control+Shift+D'); await expect(nq.page.locator('.card.dict')).toContainText('lamp'); await nq.page.keyboard.type('s'); await expect(nq.page.locator('.card')).toHaveCount(0); await nq.page.waitForTimeout(900); await expect(nq.page.locator('.card')).toHaveCount(0);
});
test('toolbar writes clean Markdown and hides the symbols', async ({ nq }) => {
  const p = nq.page; await nq.blank(); await nq.type('one two three\nfour'); const btn = (n: string) => p.getByRole('toolbar').getByRole('button', { name: n, exact: true });
  await p.keyboard.press('Control+Home'); await p.keyboard.press('Control+Shift+ArrowRight'); await btn('Bold').click(); await nq.saved(); expect(nq.file('Manuscript/Scene 1.md')).toBe('**one** two three\nfour');
  await btn('Bold').click(); await nq.saved(); expect(nq.file('Manuscript/Scene 1.md')).toBe('one two three\nfour'); await btn('Italic').click(); await btn('Highlight').click(); await p.getByRole('menuitem', { name: 'Blue' }).click(); await nq.saved(); expect(nq.file('Manuscript/Scene 1.md')).toContain('=={.blue}');
  await p.keyboard.press('Control+End'); await btn('Centre').click(); await nq.type(' five'); await nq.saved(); expect(nq.file('Manuscript/Scene 1.md')).toMatch(/\nfour five \{\.center\}$/); await expect(nq.ed).not.toContainText('{'); await expect(p.locator('.cm-line').last()).toHaveCSS('text-align', 'center');
  await p.keyboard.press('End'); await nq.type('!'); await nq.saved(); expect(nq.file('Manuscript/Scene 1.md')).toMatch(/four five! \{\.center\}$/); await btn('Align left').click(); await p.keyboard.press('Control+1'); await nq.saved(); expect(nq.file('Manuscript/Scene 1.md')).toMatch(/\n# four five!$/);
  await btn('Footnote').click(); await nq.type('Nobody knows.'); await nq.saved(); expect(nq.file('Manuscript/Scene 1.md')).toMatch(/five!\[\^1\]\n\n\[\^1\]: Nobody knows\.$/);
});
test('font for a selection, and for the page', async ({ nq }) => {
  const p = nq.page; await nq.blank(); await nq.type('a letter'); await p.keyboard.press('Control+Shift+ArrowLeft'); await p.locator('#fnt').click(); await p.getByRole('menuitemcheckbox', { name: 'Courier Prime' }).click(); await nq.saved(); expect(nq.file('Manuscript/Scene 1.md')).toBe('a [letter]{font="Courier Prime"}');
  await p.keyboard.press('Control+Home'); await p.locator('#fnt').click(); await p.getByRole('menuitemcheckbox', { name: 'Literata' }).click(); await expect(p.locator('.cm-scroller')).toHaveCSS('font-family', /Literata/); expect(await p.evaluate(() => document.fonts.check('16px Literata'))).toBe(true);
});
test('lists continue and end with Enter; tasks tick in place', async ({ nq }) => {
  const p = nq.page; await nq.blank(); await nq.type('- [ ] buy ink\nmend net'); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await nq.type('1. a\nb'); await nq.saved(); expect(nq.file('Manuscript/Scene 1.md')).toBe('- [ ] buy ink\n  - [ ] mend net\n\n1. a\n2. b'.replace('\n\n1.', '\n1.'));
  await p.locator('.nq-check').first().click(); await nq.saved(); expect(nq.file('Manuscript/Scene 1.md')).toMatch(/^- \[x\] buy ink/); await expect(p.locator('.nq-done')).toHaveCount(1);
});
test('parts of speech switch on one at a time', async ({ nq }) => {
  const p = nq.page; await nq.blank(); await nq.type('The old keeper slowly climbed and waited.'); await expect(p.locator('[class*="pos-"]')).toHaveCount(0); await p.locator('#gram').click(); await p.getByRole('menuitemcheckbox', { name: 'Adjectives' }).click(); await expect(p.locator('.pos-adj')).toHaveText('old'); await expect(p.locator('.pos-verb')).toHaveCount(0);
  for (const n of ['Verbs', 'Nouns', 'Adverbs', 'Conjunctions']) await p.getByRole('menuitemcheckbox', { name: n, exact: true }).click(); await expect(p.locator('.pos-verb')).toHaveText(['climbed', 'waited']); await expect(p.locator('.pos-noun')).toHaveText('keeper'); await expect(p.locator('.pos-adv')).toHaveText('slowly'); await expect(p.locator('.pos-conj')).toHaveText('and');
  await p.getByRole('menuitemcheckbox', { name: 'Adjectives' }).click(); await expect(p.locator('.pos-adj')).toHaveCount(0); await expect(p.locator('.pos-verb')).toHaveCount(2);
});
test('style checks', async ({ nq }) => {
  const p = nq.page; await nq.blank(); await nq.type('The door was opened. It was really cold as ice.\nAnother lantern swung.\nThe lantern fell.'); await p.locator('#gram').click(); for (const n of ['Passive voice', 'Filler words', 'Clich\u00e9s', 'Repeated words']) await p.getByRole('menuitemcheckbox', { name: n, exact: true }).click();
  await expect(p.locator('.st-passive')).toHaveText('was opened'); await expect(p.locator('.st-filler')).toHaveText('really'); await expect(p.locator('.st-cliche')).toHaveText('cold as ice'); await expect(p.locator('.st-repeat')).toHaveText(['lantern', 'lantern']);
});
test('focus modes and typewriter scrolling', async ({ nq }) => {
  const p = nq.page; await nq.blank(); await nq.type('First para.\nOne here. Two here. Three here.'); await p.keyboard.press('Control+Shift+F'); await expect(p.locator('.nq-dim')).toHaveText('First para.'); await expect(p.locator('.nq-dimp')).toHaveText('One here. Two here. '); await p.keyboard.press('Home'); await expect(p.locator('.nq-dimp')).toHaveText('Two here. Three here.');
  await p.keyboard.press('Control+Shift+F'); await expect(p.locator('.nq-dimp')).toHaveCount(0); await expect(p.locator('.nq-dim')).toHaveCount(1); await p.keyboard.press('Control+Shift+F'); await expect(p.locator('.nq-dim')).toHaveCount(0);
  await p.keyboard.press('Control+End'); await nq.type('\nline'.repeat(60)); await p.keyboard.press('Control+Shift+T'); await nq.type('\nmiddle'); const off = () => p.evaluate(() => { const c = document.querySelector('.cm-cursor-primary')!.getBoundingClientRect(), s = document.querySelector('.cm-scroller')!.getBoundingClientRect(); return Math.abs(c.top + c.height / 2 - (s.top + s.height / 2)); });
  await expect.poll(off).toBeLessThan(40); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); await expect.poll(off).toBeLessThan(40);
});
test('controls fade while typing and return at the edges', async ({ nq }) => {
  const p = nq.page; await nq.blank(); await p.mouse.move(700, 400); await p.keyboard.type('hello'); await expect(p.locator('#toolbar')).toHaveCSS('opacity', '0'); await expect(p.locator('#status')).toHaveCSS('opacity', '0'); await p.mouse.move(720, 420); await expect(p.locator('#toolbar')).toHaveCSS('opacity', '0'); await p.mouse.move(720, 30); await expect(p.locator('#toolbar')).toHaveCSS('opacity', '1');
});
test('page width, margins and themes can be changed and stick', async ({ nq }) => {
  const p = nq.page; await nq.blank(); await nq.type('word '.repeat(200)); const w = () => p.locator('.cm-content').evaluate((e) => e.getBoundingClientRect().width); const w0 = await w(); await nq.saved(); const b = (await p.locator('#hr').boundingBox())!; await p.mouse.move(b.x + 7, 400); await p.mouse.down(); await p.mouse.move(b.x + 67, 400, { steps: 4 }); await p.mouse.up(); await expect.poll(w).toBeGreaterThan(w0 + 100);
  await p.keyboard.press('Control+,'); const d = p.getByRole('dialog', { name: 'Settings' }); await d.getByLabel('Page position').selectOption('full'); await expect.poll(w).toBeGreaterThan(900); await d.getByRole('radio', { name: 'Pitch black' }).click(); await expect(p.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)'); await d.getByLabel('Line spacing').fill('2'); await p.keyboard.press('Escape');
  await nq.stop(); await nq.start(); await expect(nq.page.locator('body')).toHaveCSS('background-color', 'rgb(0, 0, 0)'); await expect(nq.page.locator('body')).toHaveAttribute('data-align', 'full');
});
test('typewriter sounds play only when on', async ({ nq }) => { const p = nq.page; await nq.blank(); await p.evaluate(() => { (window as any).n = 0; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a: any[]) { (window as any).n++; return s.apply(this, a as any); }; }); await p.keyboard.type('abc'); expect(await p.evaluate(() => (window as any).n)).toBe(0); await p.mouse.move(700, 20); await p.locator('#foc').click(); await p.getByRole('menuitemcheckbox', { name: 'Typewriter sounds' }).click(); await nq.ed.click(); await p.keyboard.type('abc'); expect(await p.evaluate(() => (window as any).n)).toBeGreaterThanOrEqual(3); });
test('stays quick in a very long page', async ({ nq }) => {
  await nq.blank(); await nq.saved(); await nq.stop(); const para = 'The old keeper slowly climbed the winding stairs, and nobody below had thought to tell him that the lantern was broken. '.repeat(5).trim(); fs.writeFileSync(path.join(nq.dir(), 'Manuscript/Scene 1.md'), Array(1200).fill(para).join('\n\n')); await nq.start(); const p = nq.page; await expect(p.locator('#words')).toHaveText('126,000 words'); await p.keyboard.press('Control+Shift+G'); await expect(p.locator('.pos-adj').first()).toBeVisible();
  await nq.ed.click(); const ms = await p.evaluate(async () => { const t: number[] = []; for (let i = 0; i < 30; i++) { const s = performance.now(); document.execCommand('insertText', false, 'a'); t.push(performance.now() - s); await new Promise((r) => setTimeout(r, 30)); } return t.sort((a, b) => a - b)[27]; }); console.log(`90th percentile keystroke: ${ms.toFixed(1)} ms`); expect(ms).toBeLessThan(50);
});
