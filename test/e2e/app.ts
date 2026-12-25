import { _electron, test as base, expect, type ElectronApplication, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs'; import * as os from 'node:os'; import * as path from 'node:path';
export { expect };
export class App {
  app!: ElectronApplication; page!: Page; errors: string[] = [];
  constructor(readonly tmp: string) {}
  get data() { return path.join(this.tmp, 'data'); } get home() { return path.join(this.tmp, 'home'); }
  async start() {
    this.app = await _electron.launch({ ...(process.env.NQ_EXE ? { executablePath: path.resolve(process.env.NQ_EXE), args: [] } : { args: [path.resolve('.')] }), env: { ...process.env, NIGHTQUILL_DATA: this.data, NIGHTQUILL_HOME: this.home } as Record<string, string> });
    this.open = true; this.page = await this.app.firstWindow(); await this.page.waitForURL(/index\.html/).catch(() => {});
    if (!/index\.html/.test(this.page.url())) this.page = await this.window('index');
    this.page.on('pageerror', (e) => this.errors.push(e.message)); this.page.on('console', (m) => { if (m.type() === 'error') this.errors.push(m.text()); });
    // The tests' pointer is simulated. Ignoring the real one stops other windows on the desktop from sending stray "mouse left" events.
    await this.app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) w.setIgnoreMouseEvents(true); });
    await this.page.evaluate(() => { addEventListener('mouseleave', (e) => { if (!e.relatedTarget) e.stopImmediatePropagation(); }, true); }); // the tests never leave the window
    await this.page.waitForSelector('body[data-ready]'); return this.page;
  }
  async window(name: string) { let p: Page | undefined; await expect.poll(() => (p = this.app.windows().find((w) => w.url().includes(`${name}.html`)))?.url() ?? '').toContain(name); await p!.waitForSelector('body[data-ready]'); return p!; }
  open = false;
  async stop() { if (!this.open) return; this.open = false; await this.page.evaluate(() => (window as any).api.invoke('win:close')).catch(() => {}); await this.app.waitForEvent('close', { timeout: 15000 }).catch(() => this.app.close()); }
  /** Kill without any chance to clean up, like a power cut. */
  async kill() { this.open = false; const p = this.app.process(); const gone = new Promise((r) => p.once('exit', r)); execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); await gone; }
  async sample() { await this.page.getByRole('button', { name: 'Look around a sample' }).click(); await expect(this.page.locator('#words')).toBeVisible(); }
  async blank(title = 'Test Book') { await this.page.getByRole('button', { name: 'New project' }).click(); await this.page.getByLabel('Title').fill(title); await this.page.getByRole('button', { name: 'Create' }).click(); await expect(this.page.locator('.cm-content')).toBeFocused(); }
  get ed() { return this.page.locator('.cm-content'); }
  async type(t: string) { const ls = t.split('\n'); for (let i = 0; i < ls.length; i++) { if (i) await this.page.keyboard.press('Enter'); if (ls[i]) await this.page.keyboard.insertText(ls[i]); } }
  async saved() { await expect(this.page.locator('#save')).toHaveText('Saved'); }
  dir(t = 'Test Book') { return path.join(this.home, t); }
  file(rel: string, t?: string) { return fs.readFileSync(path.join(this.dir(t), rel), 'utf8'); }
  async word(w: string) { return this.page.evaluate((x) => { const r = document.createRange(); const it = document.createTreeWalker(document.querySelector('.cm-content')!, NodeFilter.SHOW_TEXT); while (it.nextNode()) { const i = it.currentNode.textContent!.indexOf(x); if (i >= 0) { r.setStart(it.currentNode, i); r.setEnd(it.currentNode, i + x.length); const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; } } throw new Error(`no ${x}`); }, w); }
  async hover(w: string) { const p = await this.word(w); await this.page.mouse.move(p.x + 30, p.y + 60); await this.page.waitForTimeout(350); await this.page.mouse.move(p.x - 1, p.y, { steps: 3 }); await this.page.mouse.move(p.x + 3, p.y); }
}
export const test = base.extend<{ nq: App }>({ nq: async ({}, use) => { const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nq-e2e-')); const a = new App(tmp); await a.start(); await use(a); await a.stop(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); expect(a.errors).toEqual([]); } });
