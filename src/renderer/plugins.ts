import type { PluginInfo } from '../shared/types';
import { parseDoc, toHtml } from '../shared/markdown';
import { $, dialog, h, toast } from './dom';
import { api, bridge, emit, on, replaceText, S, set } from './state';
import { currentDoc, view } from './editor/editor';
import { applyTheme, pluginThemes } from './themes';

export let installed: PluginInfo[] = []; export const commands = new Map<string, { plugin: string; name: string; run: () => void }>();
const live = new Map<string, { w: Worker; beat: any; url: string }>();
/** Runs inside the worker, before the plugin's own code. This is the whole plugin API. */
const SHIM = `'use strict';(()=>{const cmds=new Map(),evs={change:[]},wait=new Map();let n=0,syn=null;const post=self.postMessage.bind(self);
const call=(m,...a)=>new Promise((ok,no)=>{const id=++n;wait.set(id,[ok,no]);post({t:'call',id,m,a})});
const fail=e=>post({t:'error',m:String(e&&e.message||e)});
self.studio=Object.freeze({registerCommand(id,name,fn){cmds.set(String(id),fn);post({t:'command',id:String(id),name:String(name)})},registerSynonyms(fn){syn=fn;post({t:'synonyms'})},on(ev,fn){if(evs[ev])evs[ev].push(fn);post({t:'listen',ev})},
getText:()=>call('getText'),getSelection:()=>call('getSelection'),replaceSelection:s=>call('replaceSelection',String(s)),setText:s=>call('setText',String(s)),insert:s=>call('insert',String(s)),
notify:s=>call('notify',String(s)),setStatus:s=>call('setStatus',String(s)),showPanel:(t,md)=>call('showPanel',String(t),String(md)),load:()=>call('load'),save:v=>call('save',JSON.stringify(v))});
self.addEventListener('message',async e=>{const d=e.data;e.stopImmediatePropagation();if(d.t==='ping')return post({t:'pong'});if(d.t==='reply'){const w=wait.get(d.id);wait.delete(d.id);return w&&(d.e?w[1](new Error(d.e)):w[0](d.v))}
if(d.t==='syn'){let v=[];try{v=await(syn?syn(d.word,d.bases):[])}catch(x){fail(x)}return post({t:'syn',id:d.id,v})}
try{if(d.t==='run')await cmds.get(d.id)();if(d.t==='event')for(const f of evs[d.ev]||[])await f(d.v)}catch(x){fail(x)}});self.addEventListener('unhandledrejection',e=>fail(e.reason));})();\n`;
const methods: Record<string, (p: PluginInfo, ...a: any[]) => unknown> = {
  getText: () => (currentDoc() ? S.docs.get(currentDoc()!) ?? '' : ''), getSelection: () => { const m = view.state.selection.main; return view.state.sliceDoc(m.from, m.to); },
  replaceSelection: (_p, s) => { view.dispatch(view.state.replaceSelection(s), { userEvent: 'input.plugin' }); }, insert: (_p, s) => { view.dispatch(view.state.replaceSelection(s), { userEvent: 'input.plugin' }); },
  setText: async (_p, s) => { const d = currentDoc(); if (d) replaceText(d, s); },
  notify: (p, s) => toast(`${p.name}: ${s.slice(0, 300)}`), setStatus: (p, s) => { let e = document.querySelector<HTMLElement>(`#pstatus [data-p="${p.id}"]`); if (!e) $('#pstatus').append((e = h('span', { 'data-p': p.id, title: p.name }))); e.textContent = s.slice(0, 60); },
  showPanel: (_p, t, md) => { const b = h('div', { class: 'prose' }); b.innerHTML = toHtml(parseDoc(md)); dialog(t, [b]); },
  load: (p) => { try { return JSON.parse(localStorage.getItem(`plugin:${p.id}`) ?? 'null'); } catch { return null; } }, save: (p, s) => { if (s.length > 5e5) throw new Error('Plugins can store up to 500 KB'); localStorage.setItem(`plugin:${p.id}`, s); },
};
// ---------- synonyms from plugins ----------
const providers = new Set<string>(); const asked = new Map<string, (v: unknown) => void>(); let askN = 0;
/** Whatever a plugin sends back is treated as untrusted: short plain strings only. */
const tidy = (v: unknown, word: string) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string').map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => x && x.length <= 60 && x.toLowerCase() !== word))].slice(0, 40) : []);
bridge.synonyms = async (word, bases) => (await Promise.all([...providers].map((pid) => new Promise<{ from: string; words: string[] }>((res) => {
  const id = `${pid}:${++askN}`; const end = (v: unknown) => { clearTimeout(t); asked.delete(id); res({ from: installed.find((p) => p.id === pid)?.name ?? pid, words: tidy(v, word) }); };
  const t = setTimeout(end, 500, null); asked.set(id, end); live.get(pid)?.w.postMessage({ t: 'syn', id, word, bases });
})))).filter((x) => x.words.length);
function stop(id: string) { providers.delete(id); const l = live.get(id); if (l) { l.w.terminate(); clearInterval(l.beat); URL.revokeObjectURL(l.url); live.delete(id); } for (const [k, c] of commands) if (c.plugin === id) commands.delete(k); document.querySelector(`#pstatus [data-p="${id}"]`)?.remove(); document.querySelector(`style[data-p="${id}"]`)?.remove(); }
const listening = new Set<string>();
function crash(p: PluginInfo, why: string) { stop(p.id); p.error = why; emit('plugins'); toast(`The plugin \u201c${p.name}\u201d was stopped: ${why}`, 'error'); }
function start(p: PluginInfo) {
  if (p.css) document.head.append(h('style', { 'data-p': p.id }, p.css)); if (!p.code) return;
  const url = URL.createObjectURL(new Blob([SHIM, p.code], { type: 'text/javascript' })); const w = new Worker(url, { name: p.id }); let last = Date.now();
  const beat = setInterval(() => { if (Date.now() - last > 12000 && document.visibilityState === 'visible') return crash(p, 'it stopped responding.'); w.postMessage({ t: 'ping' }); }, 3000); live.set(p.id, { w, beat, url }); listening.delete(p.id);
  w.onerror = (e) => { e.preventDefault(); crash(p, e.message || 'it has an error.'); };
  w.onmessage = async ({ data: d }) => {
    last = Date.now(); if (d.t === 'command') commands.set(`${p.id}/${d.id}`, { plugin: p.id, name: d.name, run: () => w.postMessage({ t: 'run', id: d.id }) }); if (d.t === 'command') emit('plugins');
    if (d.t === 'synonyms') providers.add(p.id); else if (d.t === 'syn') { if (String(d.id).startsWith(`${p.id}:`)) asked.get(d.id)?.(d.v); }
    else if (d.t === 'listen') listening.add(p.id); else if (d.t === 'error') toast(`${p.name}: ${d.m}`, 'error');
    else if (d.t === 'call') { try { if (!Object.hasOwn(methods, d.m)) throw new Error(`Unknown call ${d.m}`); w.postMessage({ t: 'reply', id: d.id, v: await methods[d.m](p, ...d.a) }); } catch (e: any) { w.postMessage({ t: 'reply', id: d.id, e: e.message }); } }
  };
}
export async function scan() { installed = await api.invoke<PluginInfo[]>('plugins:list'); for (const id of [...live.keys()]) stop(id); document.querySelectorAll('style[data-p]').forEach((s) => s.remove()); for (const p of installed) if (S.settings.plugins[p.id] && !p.error) start(p); pluginThemes(installed, S.settings.plugins); applyTheme(S.settings); emit('plugins'); }
export async function toggle(p: PluginInfo, onNow: boolean) { stop(p.id); await set({ plugins: { ...S.settings.plugins, [p.id]: onNow } }); if (onNow && !p.error) start(p); pluginThemes(installed, S.settings.plugins); applyTheme(S.settings); emit('plugins'); }
export function initPlugins() { let t: any; on('doc', () => { clearTimeout(t); t = setTimeout(() => { for (const id of listening) live.get(id)?.w.postMessage({ t: 'event', ev: 'change', v: { words: 0 } }); }, 600); }); return scan().catch((e) => toast(`Plugins couldn\u2019t be read: ${e.message}`, 'error')); }
