import { expect, test, type App } from './app';
const row = (nq: App, t: string) => nq.page.locator('#tree .row', { has: nq.page.locator('.tt', { hasText: new RegExp(`^${t}$`) }) });
const add = async (nq: App, s: string, item: string, name: string) => { await row(nq, s).hover(); await row(nq, s).locator('.plus').click(); await nq.page.getByRole('menuitem', { name: item }).click(); await nq.page.keyboard.type(name); await nq.page.keyboard.press('Enter'); };
const click = async (nq: App, w: string) => { const p = await nq.word(w); await nq.page.mouse.click(p.x, p.y); };

test('names light up as they are typed, and a click offers a way to their page', async ({ nq }) => {
  const p = nq.page; await nq.blank(); await add(nq, 'Locations', 'New location', 'Locsund Kingdom'); await add(nq, 'Characters', 'New character', 'Vico Rio'); await add(nq, 'Characters', 'New character', 'Ana Rio'); await add(nq, 'Lore & Magic', 'New lore entry', 'Tidebinding');
  await row(nq, 'Scene 1').click(); await nq.ed.click(); await p.keyboard.type('The elves go to war at Locsund Kingdom. Vico knew **Tidebinding**. The Rio clan met [[Ana Rio]].'); const names = p.locator('.nq-name');
  await expect(names).toHaveText(['Locsund Kingdom', 'Vico', 'Tidebinding', 'Rio']); await expect(names.first()).toHaveClass(/g-locations/); await nq.saved(); expect(nq.file('Manuscript/Scene 1.md')).toContain('war at Locsund Kingdom. Vico');
  const card = p.locator('.card.names'); await click(nq, 'clan'); await expect(card).toHaveCount(0); await click(nq, 'Rio'); await expect(card.getByRole('button')).toHaveCount(2);
  await p.keyboard.type('x'); await expect(card).toHaveCount(0); await p.keyboard.press('Control+z');
  await click(nq, 'Locsund Kingdom'); await expect(card.getByRole('button')).toHaveText(/Locsund Kingdom.*Location/); await card.getByRole('button').click(); await expect(p.locator('#title')).toContainText('Locsund Kingdom'); await expect(p.locator('.row.on .tt')).toHaveText('Locsund Kingdom');
  await p.keyboard.press('Control+End'); await p.keyboard.type('Locsund Kingdom is where Vico Rio lives'); await expect(names).toHaveText(['Vico Rio']);
});
test('names follow renames, work in a whole chapter, and can be switched off', async ({ nq }) => {
  const p = nq.page; await nq.blank(); await add(nq, 'Characters', 'New character', 'Ryan'); await row(nq, 'Chapter 1').click(); await nq.ed.click(); await p.keyboard.press('Control+End'); await p.keyboard.type('Ryan met Bram.'); const names = p.locator('.nq-name'); await expect(names).toHaveText(['Ryan']);
  await row(nq, 'Ryan').focus(); await p.keyboard.press('F2'); await p.keyboard.type('Bram'); await p.keyboard.press('Enter'); await expect(names).toHaveText(['Bram']); await click(nq, 'Bram'); await p.locator('.card.names').getByRole('button').click(); await expect(p.locator('#title')).toContainText('Bram');
  await row(nq, 'Scene 1').click(); await expect(names).toHaveCount(1); await p.keyboard.press('Control+,'); const d = p.getByRole('dialog', { name: 'Settings' }); await d.getByRole('tab', { name: 'Words' }).click(); await d.getByRole('switch', { name: 'Highlight names' }).uncheck(); await p.keyboard.press('Escape'); await expect(names).toHaveCount(0);
});
