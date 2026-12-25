import type { OpenedProject, Project, Section, Settings, TreeNode } from '../shared/types';
import { DEFAULTS } from '../shared/types';
import { byTitle, docsIn, find, sectionOf, uid, walk } from '../shared/tree';
import { countWords } from '../shared/text';
import { toast } from './dom';

declare global { interface Window { api: { invoke<T = any>(ch: string, ...a: unknown[]): Promise<T>; on(ch: string, cb: (...a: any[]) => void): void } } }
export const api = window.api;

type Ev = 'plugins' | 'project' | 'tree' | 'doc' | 'selection' | 'settings' | 'save' | 'view';
const subs = new Map<Ev, Set<(a?: any) => void>>();
export const on = (e: Ev, f: (a?: any) => void) => { (subs.get(e) ?? subs.set(e, new Set()).get(e)!).add(f); };
export const emit = (e: Ev, a?: any) => subs.get(e)?.forEach((f) => f(a));

export const S = {
  settings: DEFAULTS as Settings, project: null as Project | null, dir: '', docs: new Map<string, string>(),
  /** The selected binder item: a document, or a folder shown as one continuous page. */
  current: null as string | null, view: 'editor' as 'editor' | 'board' | 'graph', sessionBase: 0, saveState: 'saved' as 'saved' | 'saving' | 'error', saveError: '',
};

// ---------- saving ----------
const dirty = new Set<string>(); let treeDirty = false; let timer: any; let firstDirty = 0; let running: Promise<void> | null = null;
function schedule() {
  const now = Date.now(); if (!firstDirty) firstDirty = now;
  clearTimeout(timer); timer = setTimeout(flush, Math.max(0, Math.min(400, 3000 - (now - firstDirty)))); // every pause, and at least every 3 s
  setSave('saving');
}
function setSave(s: typeof S.saveState, err = '') { S.saveState = s; S.saveError = err; emit('save'); }
export function touchTree(quiet = false) { treeDirty = true; schedule(); if (!quiet) emit('tree'); }
export function setDoc(id: string, text: string) { if (S.docs.get(id) === text) return; S.docs.set(id, text); dirty.add(id); schedule(); emit('doc', id); }
export async function flush(): Promise<void> {
  clearTimeout(timer);
  if (running) { await running; if (!dirty.size && !treeDirty) return; }
  if (!S.project || (!dirty.size && !treeDirty)) return;
  running = (async () => {
    firstDirty = 0; const ids = [...dirty]; const tree = treeDirty;
    try {
      if (tree) { treeDirty = false; const files = await api.invoke<Record<string, string>>('project:save', S.project); for (const { node } of walk(S.project!.root)) if (files[node.id]) node.file = files[node.id]; }
      for (const id of ids) {
        dirty.delete(id); const t = S.docs.get(id); if (t === undefined) continue;
        try { const w = await api.invoke<string | null>('doc:save', id, t); if (w) toast(w); } catch (e) { dirty.add(id); throw e; }
      }
      setSave(dirty.size || treeDirty ? 'saving' : 'saved');
    } catch (e: any) {
      if (tree) treeDirty = true;
      if (S.saveState !== 'error') toast(`Couldn\u2019t save: ${e.message} Your text is still here and saving will be retried.`, 'error');
      setSave('error', e.message); clearTimeout(timer); timer = setTimeout(flush, 3000);
    }
  })();
  await running; running = null;
}
export const hasUnsaved = () => dirty.size > 0 || treeDirty;

// ---------- project ----------
export function loadProject(o: OpenedProject) {
  dirty.clear(); treeDirty = false; clearTimeout(timer); firstDirty = 0;
  S.project = o.project; S.dir = o.dir; S.docs = new Map(Object.entries(o.docs)); wc.clear(); S.sessionBase = totalWords(); S.current = null; S.view = 'editor';
  setSave('saved'); emit('project'); if (o.warnings.length) toast(o.warnings.join(' '), 'error');
}
const wc = new Map<string, { t: string; n: number }>();
export function wordsOf(id: string): number { const t = S.docs.get(id) ?? ''; const c = wc.get(id); if (c && c.t === t) return c.n; const n = countWords(t); wc.set(id, { t, n }); return n; }
export const wordsIn = (n: TreeNode) => docsIn(n).reduce((a, d) => a + wordsOf(d.id), 0);
export const totalWords = () => (S.project ? wordsIn(root('manuscript')) : 0);
export const root = (s: Section) => S.project!.root.find((r) => r.id === s)!;
export const node = (id: string | null) => (id && S.project ? find(S.project, id)?.node ?? null : null);
export const section = (id: string) => sectionOf(S.project!, id);
export const allDocs = (trash = false) => S.project!.root.filter((r) => trash || r.id !== 'trash').flatMap(docsIn);
export const resolveLink = (t: string) => { const n = byTitle(S.project!, t); return n && section(n.id) !== 'trash' ? n : null; };
// ---------- default pages ----------
const STARTERS: Partial<Record<Section, string>> = { characters: '**Role:** \n\n**Wants:** \n\n**Fears:** \n\n**Looks like:** \n', locations: '**Where:** \n\n**Feels like:** \n\n**What happened here:** \n', lore: '**Rule:** \n\n**Cost:** \n\n**Who knows:** \n' };
export const hasDefaults = (s: Section | null) => !!s && s !== 'manuscript' && s !== 'trash';
/** The page new ones in this section are copied from, if the writer has set one. */
export const defaultPage = (s: Section | null) => { const id = s && S.project?.defaults?.[s]; return id && section(id) === s ? node(id) : null; };
export const isDefault = (id: string) => Object.values(S.project?.defaults ?? {}).includes(id) && defaultPage(section(id))?.id === id;
export const starter = (s: Section) => { const d = defaultPage(s); return d ? S.docs.get(d.id) ?? '' : STARTERS[s] ?? ''; };
export function setDefault(s: Section, id: string | null) { const d = { ...S.project!.defaults }; if (id) d[s] = id; else delete d[s]; S.project!.defaults = d; touchTree(); }
export function newNode(type: 'doc' | 'folder', title: string, parentId: string, afterId?: string, text = ''): TreeNode {
  const n: TreeNode = { id: uid(), type, title, ...(type === 'folder' ? { children: [] } : {}) }; const p = node(parentId)!; const kids = p.children!;
  const i = afterId ? kids.findIndex((k) => k.id === afterId) : -1; kids.splice(i >= 0 ? i + 1 : kids.length, 0, n); p.collapsed = false;
  if (type === 'doc') { S.docs.set(n.id, text); dirty.add(n.id); }
  touchTree(); return n;
}
export function rename(id: string, title: string) {
  const n = node(id); title = title.trim(); if (!n || !title || n.title === title) return; const old = n.title; n.title = title;
  if (n.type === 'doc') {
    // Links follow the page they point to.
    const re = new RegExp(`\\[\\[\\s*${old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(?=[|\\]])`, 'gi');
    for (const [d, t] of S.docs) { const x = t.replace(re, () => `[[${title}`); if (x !== t) replaceText(d, x); }
  }
  touchTree();
}
/** Set by the editor so that changes from elsewhere go through its undo history when the page is open. */
export const bridge = {
  apply: (_id: string, _text: string): boolean => false,
  /** Set by the plugin host: extra synonyms from plugins that offer them. */
  synonyms: async (_word: string, _bases: string[]): Promise<{ from: string; words: string[] }[]> => [],
};
export function replaceText(id: string, text: string) { if (!bridge.apply(id, text)) setDoc(id, text); }
export async function set(patch: Partial<Settings>) {
  S.settings = { ...S.settings, ...patch }; emit('settings');
  clearTimeout(setT); pending = { ...pending, ...patch }; setT = setTimeout(() => { const p = pending; pending = {}; api.invoke('settings:set', p).catch((e) => toast(`Settings weren\u2019t saved: ${e.message}`, 'error')); }, 150);
}
let setT: any; let pending: Partial<Settings> = {};
export const flushSettings = async () => { clearTimeout(setT); const p = pending; pending = {}; if (Object.keys(p).length) await api.invoke('settings:set', p); };
export const settingsPending = () => Object.keys(pending).length > 0;
