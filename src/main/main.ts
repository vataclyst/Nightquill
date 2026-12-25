import { app, BrowserWindow, dialog, ipcMain, Menu, safeStorage, screen, session, shell, WebContentsView, type WebContents } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { DEFAULTS, type ExportOptions, type PluginKind, type Project, type Settings, type TaskView } from '../shared/types';
import { parseYouTube, ytUrl, type YtTarget } from '../shared/youtube';
import { ask, type AskInput } from './ai';
import { exportDocx, exportEpub, exportHtml, exportMd, exportTxt } from './exporters';
import { inside, listDir } from './files';
import { importFile } from './importers';
import { createPlugin } from './plugin-templates';
import { scanPlugins } from './plugins';
import { fillSample } from './sample';
import { atomicWrite, ProjectStore } from './storage';
import { WordNet } from './wordnet';

app.setAppUserModelId('com.nightquill.studio');
if (process.env.NIGHTQUILL_DATA) app.setPath('userData', process.env.NIGHTQUILL_DATA);
const USER = app.getPath('userData');
const res = (p: string) => (app.isPackaged ? path.join(process.resourcesPath, p) : path.join(app.getAppPath(), p));
const readJson = <T>(f: string, d: T): T => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

// ---------- settings and window positions ----------
const SETTINGS = path.join(USER, 'settings.json'); const WINDOWS = path.join(USER, 'windows.json'); const KEY = path.join(USER, 'ai-key.bin');
const merge = (a: any, b: any): any => { const o = { ...a }; for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a?.[k] ? merge(a[k], b[k]) : b[k]; return o; };
let settings: Settings = merge(DEFAULTS, readJson(SETTINGS, {}));
interface Placement { x?: number; y?: number; width: number; height: number; max?: boolean; pin?: boolean; opacity?: number; open?: boolean }
const places: Record<string, Placement> = readJson(WINDOWS, {});
const savePlaces = () => { try { atomicWrite(WINDOWS, JSON.stringify(places, null, 2)); } catch { /* cosmetic */ } };
function placed(name: string, d: Placement): Placement {
  const p = { ...d, ...places[name] };
  const visible = p.x != null && screen.getAllDisplays().some(({ workArea: w }) => p.x! + 60 < w.x + w.width && p.x! + p.width - 60 > w.x && p.y! >= w.y - 10 && p.y! + 40 < w.y + w.height);
  if (!visible) { p.x = d.x; p.y = d.y; }
  return p;
}
function track(w: BrowserWindow, name: string) {
  let t: NodeJS.Timeout;
  const save = () => { if (w.isDestroyed() || w.isMinimized()) return; const max = w.isMaximized(); places[name] = { ...places[name], ...(max ? {} : w.getBounds()), max }; clearTimeout(t); t = setTimeout(savePlaces, 250); };
  for (const e of ['resize', 'move', 'maximize', 'unmaximize'] as const) w.on(e as 'move', save);
}

let main: BrowserWindow | null = null; let tasksWin: BrowserWindow | null = null; let ytWin: BrowserWindow | null = null; let ytView: WebContentsView | null = null;
let store: ProjectStore | null = null; let quitting = false; let lastTasks: TaskView | null = null; let backupTimer: NodeJS.Timeout | undefined;
const wn = new WordNet(app.isPackaged ? res('dict') : path.join(app.getAppPath(), 'node_modules/wordnet-db/dict'));
const page = (n: string) => path.join(__dirname, `${n}.html`);
const web = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false };
const all = () => [main, tasksWin, ytWin].filter((w): w is BrowserWindow => !!w && !w.isDestroyed());
const send = (w: BrowserWindow | null, ch: string, ...a: unknown[]) => { if (w && !w.isDestroyed()) w.webContents.send(ch, ...a); };

/** App pages never navigate away or open windows; links go to the default browser. */
function lock(wc: WebContents) {
  wc.on('will-navigate', (e) => e.preventDefault());
  wc.setWindowOpenHandler(({ url }) => { if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
}
function createMain() {
  const p = placed('main', { width: 1400, height: 900 });
  main = new BrowserWindow({ ...p, minWidth: 640, minHeight: 420, show: false, backgroundColor: '#1a1a1a', titleBarStyle: 'hidden', title: 'Nightquill', icon: path.join(__dirname, 'icon.png'), webPreferences: { ...web, spellcheck: true } });
  if (p.max) main.maximize();
  track(main, 'main'); lock(main.webContents); main.loadFile(page('index'));
  main.once('ready-to-show', () => { main!.show(); setTimeout(() => { try { wn.load(); } catch (e) { console.error('dictionary', e); } }, 400); });
  main.on('maximize', () => send(main, 'win:state', true)); main.on('unmaximize', () => send(main, 'win:state', false));
  main.on('focus', () => { if (store) send(main, 'project:check'); });
  main.webContents.on('render-process-gone', (_e, d) => { if (!quitting && d.reason !== 'clean-exit') main?.reload(); });
  main.webContents.on('context-menu', (_e, a) => {
    if (!a.isEditable && !a.selectionText) return;
    const m: Electron.MenuItemConstructorOptions[] = [];
    if (a.misspelledWord) {
      m.push(...a.dictionarySuggestions.slice(0, 6).map((s) => ({ label: s, click: () => main!.webContents.replaceMisspelling(s) })));
      if (!a.dictionarySuggestions.length) m.push({ label: 'No suggestions', enabled: false });
      m.push({ label: 'Add to dictionary', click: () => main!.webContents.session.addWordToSpellCheckerDictionary(a.misspelledWord) }, { type: 'separator' });
    }
    if (a.formControlType === 'none' && a.isEditable) m.push({ label: 'Synonyms and definition', click: () => send(main, 'dict:at', a.x, a.y) }, { type: 'separator' });
    m.push({ role: 'cut', enabled: a.editFlags.canCut }, { role: 'copy', enabled: a.editFlags.canCopy }, { role: 'paste', enabled: a.editFlags.canPaste }, { role: 'pasteAndMatchStyle', label: 'Paste as plain text', enabled: a.editFlags.canPaste }, { type: 'separator' }, { role: 'selectAll' });
    Menu.buildFromTemplate(m).popup({ window: main! });
  });
  // Closing waits for the page to confirm that everything is on disk.
  main.on('close', (e) => {
    if (quitting) return;
    e.preventDefault(); send(main, 'app:flush');
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      const r = dialog.showMessageBoxSync(main!, { type: 'warning', message: 'Nightquill could not confirm that your last changes were saved.', detail: 'Go back and copy any recent text somewhere safe, or close anyway.', buttons: ['Go back', 'Close anyway'], defaultId: 0, cancelId: 0 });
      if (r === 1) finish();
    }, 8000);
  });
}
let closeTimer: NodeJS.Timeout | undefined;
function finish() {
  clearTimeout(closeTimer); quitting = true;
  for (const [n, w] of [['tasks', tasksWin], ['yt', ytWin]] as const) places[n] = { ...(places[n] ?? { width: 360, height: 480 }), open: !!w && !w.isDestroyed() };
  savePlaces();
  try { store?.snapshot('closed'); } catch (e) { console.error(e); }
  app.quit();
}

function toggleTasks(show?: boolean) {
  if (tasksWin && !tasksWin.isDestroyed()) { if (show) tasksWin.show(); else tasksWin.close(); return; }
  const w = screen.getPrimaryDisplay().workArea; const p = placed('tasks', { width: 340, height: 460, x: w.x + w.width - 370, y: w.y + 60, pin: true });
  tasksWin = new BrowserWindow({ ...p, minWidth: 240, minHeight: 200, frame: false, maximizable: false, fullscreenable: false, alwaysOnTop: p.pin !== false, backgroundColor: '#1a1a1a', title: 'Tasks', icon: path.join(__dirname, 'icon.png'), webPreferences: web });
  places.tasks = { ...places.tasks, ...tasksWin.getBounds(), pin: p.pin !== false };
  track(tasksWin, 'tasks'); lock(tasksWin.webContents); tasksWin.loadFile(page('tasks'));
  tasksWin.on('closed', () => { tasksWin = null; send(main, 'win:aux', 'tasks', false); }); send(main, 'win:aux', 'tasks', true);
}

// ---------- YouTube ----------
const BAR = 44; const PAD = 5;
let yt: { target: YtTarget | null; player: boolean } = { target: null, player: true };
const YT_HOSTS = /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be|google\.com|gstatic\.com|googlevideo\.com|ytimg\.com|consent\.youtube\.com)$/;
const ytOk = (u: string) => { try { const x = new URL(u); return x.protocol === 'https:' && YT_HOSTS.test(x.hostname); } catch { return false; } };
function ytLayout() { if (!ytWin || !ytView) return; const [w, h] = ytWin.getContentSize(); ytView.setBounds({ x: PAD, y: BAR, width: Math.max(1, w - PAD * 2), height: Math.max(1, h - BAR - PAD) }); }
function ytLoad(t: YtTarget, player = yt.player) {
  yt = { target: t, player }; if (!ytView) return;
  // YouTube asks embedded players inside desktop apps to identify the app through the Referer header.
  ytView.webContents.loadURL(ytUrl(t, player), { httpReferrer: 'https://com.nightquill.studio/' }).catch((e) => { if (e.code !== 'ERR_ABORTED') send(ytWin, 'yt:error', 'YouTube could not be reached. Check the connection and try again.'); });
  ytView.setVisible(true); places.yt = { ...places.yt!, ...({ last: t } as object) }; savePlaces(); ytState();
}
const ytState = () => send(ytWin, 'yt:state', { pin: ytWin?.isAlwaysOnTop(), opacity: places.yt?.opacity ?? 1, player: yt.player, kind: yt.target?.kind ?? null, url: yt.target ? ytUrl(yt.target, false) : '' });
function toggleYt(show?: boolean) {
  if (ytWin && !ytWin.isDestroyed()) { if (show) ytWin.show(); else ytWin.close(); return; }
  const w = screen.getPrimaryDisplay().workArea; const p = placed('yt', { width: 480, height: 319, x: w.x + w.width - 500, y: w.y + w.height - 339, pin: true, opacity: 1 });
  ytWin = new BrowserWindow({ ...p, minWidth: 280, minHeight: 200, frame: false, maximizable: false, alwaysOnTop: p.pin !== false, backgroundColor: '#1a1a1a', title: 'YouTube', icon: path.join(__dirname, 'icon.png'), webPreferences: { ...web, backgroundThrottling: false } });
  ytWin.setOpacity(p.opacity ?? 1); places.yt = { ...places.yt, ...ytWin.getBounds(), pin: p.pin !== false, opacity: p.opacity ?? 1 };
  track(ytWin, 'yt'); lock(ytWin.webContents); ytWin.loadFile(page('youtube'));
  ytView = new WebContentsView({ webPreferences: { partition: 'persist:youtube', sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } });
  ytView.setBackgroundColor('#000000'); ytView.setVisible(false); ytWin.contentView.addChildView(ytView); ytLayout(); ytWin.on('resize', ytLayout);
  const wc = ytView.webContents;
  wc.session.setPermissionRequestHandler((_w, perm, cb) => cb(perm === 'fullscreen'));
  wc.on('will-navigate', (e) => { if (!ytOk(e.url)) { e.preventDefault(); if (/^https?:/.test(e.url)) shell.openExternal(e.url); } });
  wc.setWindowOpenHandler(({ url }) => { if (ytOk(url)) ytLoad(parseYouTube(url)); else if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  // Picking a search result swaps the full site for the compact player.
  const seen = (url: string) => { const t = parseYouTube(url); if (t.kind !== 'video' || !/\/(watch|shorts)/.test(url)) return; if (yt.target?.kind === 'search' && yt.player) ytLoad(t); else { yt.target = t; ytState(); } };
  wc.on('did-navigate-in-page', (_e, url, isMain) => { if (isMain) seen(url); }); wc.on('did-navigate', (_e, url) => seen(url));
  ytWin.webContents.once('did-finish-load', () => { ytState(); const last = (places.yt as any)?.last as YtTarget | undefined; if (last) send(ytWin, 'yt:last', ytUrl(last, false)); });
  ytWin.on('closed', () => { ytView?.webContents?.close(); ytWin = null; ytView = null; yt = { target: null, player: true }; send(main, 'win:aux', 'yt', false); }); send(main, 'win:aux', 'yt', true);
}

// ---------- requests from the pages ----------
const h = (ch: string, fn: (...a: any[]) => unknown) => ipcMain.handle(ch, async (e, ...a) => {
  if (!all().some((w) => w.webContents === e.sender)) return { __error: 'Not allowed' };
  try { return await fn(...a); } catch (err: any) { console.error(ch, err); return { __error: err?.message ?? String(err) }; }
});
const need = () => { if (!store) throw new Error('No project is open.'); return store; };
function setSettings(patch: Partial<Settings>) {
  settings = merge(settings, patch); if (patch.plugins) settings.plugins = patch.plugins;
  atomicWrite(SETTINGS, JSON.stringify(settings, null, 2)); for (const w of all()) send(w, 'settings:changed', settings);
  if (patch.backupMinutes) startBackups(); return settings;
}
function startBackups() { clearInterval(backupTimer); backupTimer = setInterval(() => { try { store?.snapshot('auto'); } catch (e: any) { send(main, 'app:warn', `Backup failed: ${e.message}`); } }, Math.max(1, settings.backupMinutes) * 60000); }
function openStore(s: ProjectStore) {
  try { store?.snapshot('closed'); } catch { /* old project's drive may be gone */ }
  const o = s.open(); store = s; s.saveProject(o.project); try { s.snapshot('opened'); } catch (e: any) { o.warnings.push(`Backup failed: ${e.message}`); }
  setSettings({ recent: [s.dir, ...settings.recent.filter((r) => r !== s.dir)].slice(0, 10) }); startBackups();
  main?.setTitle(`${o.project.title} \u2014 Nightquill`); return o;
}
const HOME = () => process.env.NIGHTQUILL_HOME || path.join(app.getPath('documents'), 'Nightquill');
const pluginDirs = () => [res('plugins'), path.join(USER, 'plugins')];

h('settings:get', () => ({ settings, version: app.getVersion() })); h('settings:set', ({ filesRoot: _own, ...patch }: Partial<Settings>) => setSettings(patch));
h('project:create', (o: { title: string; author?: string; sample?: boolean; parent?: string }) => {
  const s = ProjectStore.create(o.parent || HOME(), o.title || 'Untitled', o.author);
  if (o.sample) { const docs = fillSample(s.project); s.saveProject(s.project); for (const id in docs) s.saveDoc(id, docs[id]); }
  return openStore(s);
});
h('project:home', () => HOME());
h('project:pick-parent', async () => (await dialog.showOpenDialog(main!, { title: 'Where should the project folder go?', properties: ['openDirectory', 'createDirectory'] })).filePaths[0] ?? null);
h('project:pick', async () => {
  const r = await dialog.showOpenDialog(main!, { title: 'Open a project folder', defaultPath: fs.existsSync(HOME()) ? HOME() : undefined, properties: ['openDirectory'] });
  if (r.canceled) return null;
  if (!ProjectStore.isProject(r.filePaths[0])) throw new Error('That folder isn\u2019t a Nightquill project (it has no project.json).');
  return openStore(new ProjectStore(r.filePaths[0]));
});
h('project:open', (dir: string) => { if (!settings.recent.includes(dir) || !ProjectStore.isProject(dir)) { setSettings({ recent: settings.recent.filter((r) => r !== dir) }); throw new Error('That project can\u2019t be found any more. It may have been moved or renamed.'); } return openStore(new ProjectStore(dir)); });
h('project:save', (p: Project) => need().saveProject(p)); h('project:reveal', () => shell.openPath(need().dir));
h('project:external', () => store?.externalChanges() ?? {});
h('doc:save', (id: string, text: string) => need().saveDoc(id, text));
h('snapshot:list', () => need().snapshots()); h('snapshot:make', () => need().snapshot('manual', true)); h('snapshot:read', (id: string) => need().readSnapshot(id));
h('snapshot:guard', () => need().snapshot('before restore', true));
h('dict:lookup', (w: string, hint: any) => wn.lookup(w, hint));
h('import:pick', async () => { const r = await dialog.showOpenDialog(main!, { title: 'Import', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Documents', extensions: ['docx', 'md', 'markdown', 'txt'] }] }); return Promise.all(r.filePaths.map(importFile)); });

// ---------- the Files tab: read-only, and only below the folder it shows ----------
const filesRoot = () => (settings.filesRoot && fs.existsSync(settings.filesRoot) ? settings.filesRoot : store ? path.dirname(store.dir) : HOME());
const near = (p: string) => { if (!inside(filesRoot(), p)) throw new Error('That is outside the folder shown in Files.'); return p; };
h('files:root', () => ({ root: filesRoot(), picked: !!settings.filesRoot && filesRoot() === settings.filesRoot }));
h('files:list', (dir: string) => listDir(near(dir)));
h('files:read', (f: string) => { if (!/\.(md|markdown|txt|docx)$/i.test(f)) throw new Error('Nightquill can\u2019t read that kind of file.'); return importFile(near(f)); });
h('files:show', (f: string) => shell.showItemInFolder(near(f)));
h('files:project', (dir: string) => { if (!ProjectStore.isProject(near(dir))) throw new Error('That folder isn\u2019t a Nightquill project.'); return openStore(new ProjectStore(dir)); });
h('files:pick', async () => { const r = await dialog.showOpenDialog(main!, { title: 'Show which folder?', defaultPath: filesRoot(), properties: ['openDirectory'] }); if (r.filePaths[0]) setSettings({ filesRoot: r.filePaths[0] }); return !!r.filePaths[0]; });
h('files:reset', () => { setSettings({ filesRoot: '' }); });

async function pdf(o: ExportOptions): Promise<Buffer> {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nightquill-')), 'print.html'); fs.writeFileSync(f, exportHtml(o));
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  try { await w.loadFile(f); return await w.webContents.printToPDF({ pageSize: 'Letter', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="font-size:9px;width:100%;text-align:center;color:#666"><span class="pageNumber"></span></div>', margins: { top: 1, bottom: 1, left: 1, right: 1 }, generateDocumentOutline: true }); }
  finally { w.destroy(); fs.rmSync(path.dirname(f), { recursive: true, force: true }); }
}
h('export:run', async (o: ExportOptions) => {
  const names = { docx: 'Word document', pdf: 'PDF', epub: 'EPUB ebook', txt: 'Plain text', md: 'Markdown' };
  const r = await dialog.showSaveDialog(main!, { title: 'Export', defaultPath: path.join(app.getPath('documents'), `${o.title.replace(/[<>:"/\\|?*]/g, ' ').trim() || 'Manuscript'}.${o.format}`), filters: [{ name: names[o.format], extensions: [o.format] }] });
  if (r.canceled || !r.filePath) return null;
  const data = o.format === 'docx' ? await exportDocx(o) : o.format === 'pdf' ? await pdf(o) : o.format === 'epub' ? await exportEpub(o) : o.format === 'txt' ? exportTxt(o) : exportMd(o);
  try { fs.writeFileSync(r.filePath, data); } catch (e: any) { throw new Error(['EBUSY', 'EPERM'].includes(e.code) ? 'That file is open in another program. Close it there and export again.' : e.message); }
  return r.filePath;
});
h('export:reveal', (f: string) => { if (fs.existsSync(f)) shell.showItemInFolder(f); });
h('plugins:list', () => scanPlugins(pluginDirs())); h('plugins:guide', () => fs.readFileSync(res('plugins/README.md'), 'utf8'));
h('plugins:create', (name: string, kind: PluginKind) => createPlugin(path.join(USER, 'plugins'), scanPlugins(pluginDirs()).map((p) => p.id), name, kind));
h('plugins:show', (id: string) => { const p = scanPlugins(pluginDirs()).find((x) => x.id === id); if (p) return shell.openPath(p.dir); }); h('plugins:folder', () => { const d = path.join(USER, 'plugins'); fs.mkdirSync(d, { recursive: true }); return shell.openPath(d); });

const aiKey = () => { try { return safeStorage.decryptString(fs.readFileSync(KEY)); } catch { return ''; } };
let aiAbort: AbortController | null = null;
h('ai:key', (k: string) => { if (k) { if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows can\u2019t encrypt the key on this account, so it was not saved.'); fs.writeFileSync(KEY, safeStorage.encryptString(k)); } else fs.rmSync(KEY, { force: true }); return setSettings({ ai: { ...settings.ai, hasKey: !!k } }); });
h('ai:ask', (i: AskInput) => { aiAbort?.abort(); aiAbort = new AbortController(); return ask(settings.ai, aiKey(), i, AbortSignal.any([aiAbort.signal, AbortSignal.timeout(180000)])); }); h('ai:stop', () => aiAbort?.abort());

h('win:min', () => main?.minimize()); h('win:max', () => (main?.isMaximized() ? main.unmaximize() : main?.maximize())); h('win:close', () => main?.close());
h('win:full', () => { main?.setFullScreen(!main.isFullScreen()); return main?.isFullScreen(); });
h('win:tasks', (s?: boolean) => toggleTasks(s)); h('win:yt', (s?: boolean) => toggleYt(s)); h('win:aux-state', () => ({ tasks: !!tasksWin, yt: !!ytWin }));
h('app:flushed', () => finish());
h('app:flush-failed', (m: string) => { clearTimeout(closeTimer); const r = dialog.showMessageBoxSync(main!, { type: 'error', message: 'Some changes could not be saved.', detail: `${m}\n\nGo back to copy your text somewhere safe, or close and lose the unsaved part.`, buttons: ['Go back', 'Close anyway'], defaultId: 0, cancelId: 0 }); if (r === 1) finish(); });
h('app:link', (u: string) => { if (/^(https?|mailto):/i.test(u)) shell.openExternal(u); });

h('tasks:push', (v: TaskView) => { lastTasks = v; send(tasksWin, 'tasks:view', v); }); h('tasks:get', () => lastTasks); h('tasks:action', (a: unknown) => send(main, 'tasks:action', a));
h('tasks:pin', (v?: boolean) => { if (!tasksWin) return false; if (v !== undefined) { tasksWin.setAlwaysOnTop(v); places.tasks = { ...places.tasks, pin: v }; savePlaces(); } return tasksWin.isAlwaysOnTop(); }); h('tasks:close', () => tasksWin?.close());
h('yt:go', (s: string) => { if (s.trim()) ytLoad(parseYouTube(s)); }); h('yt:pin', (v: boolean) => { ytWin?.setAlwaysOnTop(v); places.yt = { ...places.yt!, pin: v }; savePlaces(); ytState(); });
h('yt:opacity', (v: number) => { const o = Math.min(1, Math.max(0.2, v)); ytWin?.setOpacity(o); places.yt = { ...places.yt!, opacity: o }; savePlaces(); });
h('yt:player', (v: boolean) => { if (yt.target) ytLoad(yt.target, v); else { yt.player = v; ytState(); } }); h('yt:back', () => ytView?.webContents.navigationHistory.goBack()); h('yt:close', () => ytWin?.close());
h('yt:corner', () => { if (!ytWin) return; const b = ytWin.getBounds(); const w = screen.getDisplayMatching(b).workArea; const g = 16; const right = b.x + b.width / 2 < w.x + w.width / 2; const bottom = b.y + b.height / 2 >= w.y + w.height / 2;
  // Steps round the corners, clockwise from wherever the window is now.
  const at = (r: boolean, d: boolean) => ytWin!.setPosition(r ? w.x + w.width - b.width - g : w.x + g, d ? w.y + w.height - b.height - g : w.y + g);
  const isRight = !right; if (!isRight && !bottom) at(true, false); else if (isRight && !bottom) at(true, true); else if (isRight && bottom) at(false, true); else at(false, false); });

if (!process.env.NIGHTQUILL_DATA && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (main) { if (main.isMinimized()) main.restore(); main.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    session.defaultSession.setPermissionRequestHandler((_w, p, cb) => cb((p as string) === 'local-fonts' || p === 'clipboard-sanitized-write'));
    session.defaultSession.setPermissionCheckHandler((_w, p) => (p as string) === 'local-fonts' || p === 'clipboard-sanitized-write');
    createMain();
    main!.webContents.once('did-finish-load', () => { if (places.tasks?.open) toggleTasks(true); if (places.yt?.open) toggleYt(true); main?.focus(); });
  });
  app.on('window-all-closed', () => app.quit());
}
