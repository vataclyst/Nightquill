import type { PluginInfo, PluginKind } from '../shared/types';
import { parseDoc, toHtml } from '../shared/markdown';
import { $, dialog, h, icon, menu, toast } from './dom';
import { api, on, S } from './state';
import * as P from './plugins';

/** The Plugins tab in the sidebar. */
let lookUp: () => void = () => {};
export function drawPlugins() {
  if (!S.project || !S.settings.binderOpen || S.settings.sideTab !== 'plugins') return; const box = $('#sp-plugins'); const top = box.scrollTop;
  const btn = (label: string, ic: string, f: () => void) => h('button', { type: 'button', class: 'pbtn', onclick: f }, icon(ic, 14), label);
  box.replaceChildren(
    h('h3', null, 'Synonyms'), h('p', { class: 'none' }, 'Built in, nothing to install. Rest the pointer on a word, or right-click it, then click a synonym to swap it in.'), btn('Synonyms for the word at the cursor', 'search', () => lookUp()),
    h('h3', null, 'Your plugins'), ...(P.installed.length ? P.installed.map(item) : [h('p', { class: 'none' }, 'None found.')]),
    h('h3', null, 'Add more'), btn('New plugin from a template', 'plus', newPlugin), btn('Look for new plugins', 'undo', () => P.scan().then(() => toast('Plugins refreshed.'), (e) => toast(e.message, 'error'))), btn('Open the plugins folder', 'folder', () => { api.invoke('plugins:folder'); }), btn('How to make one', 'info', () => { guide(); }),
    h('p', { class: 'none' }, 'Google Chrome extensions can\u2019t be installed here: they\u2019re built to run on websites. The guide shows how to turn one into a plugin.'));
  box.scrollTop = top;
}
function item(p: PluginInfo) {
  const live = !!S.settings.plugins[p.id] && !p.error; const i = h('input', { type: 'checkbox', role: 'switch', checked: live, disabled: !!p.error, 'aria-label': p.name, onchange: () => { P.toggle(p, i.checked); } });
  const cmds = live ? [...P.commands.values()].filter((c) => c.plugin === p.id) : [];
  return h('div', { class: 'pitem', 'data-plugin': p.id }, h('div', { class: 'phead' }, h('b', { oncontextmenu: (e: MouseEvent) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ label: 'Open its folder', icon: 'folder', run: () => { api.invoke('plugins:show', p.id); } }]); } }, p.name), h('label', { class: 'switch' }, i, h('i'))),
    h('p', { class: p.error ? 'err' : 'none' }, p.error ? `Can\u2019t load: ${p.error}` : p.description), cmds.map((c) => h('button', { type: 'button', class: 'pbtn', onmousedown: (e: Event) => e.preventDefault(), onclick: c.run }, icon('play', 14), c.name)));
}
function newPlugin() {
  const name = h('input', { type: 'text', required: true, maxLength: 60, 'aria-label': 'Name', placeholder: 'My plugin' }); let kind: PluginKind = 'synonyms';
  const kinds: [PluginKind, string, string][] = [['synonyms', 'Synonym list', 'Your own words, shown on the word card'], ['command', 'Command', 'Reads or changes the page when you run it'], ['theme', 'Theme', 'Your own colours']];
  const d = dialog('New plugin', [h('form', { onsubmit: async (e: Event) => { e.preventDefault(); if (!name.value.trim()) return name.focus(); try { const r = await api.invoke<{ id: string }>('plugins:create', name.value.trim(), kind); d.close(); await P.scan(); toast(`Made \u201c${name.value.trim()}\u201d. Switch it on when you\u2019re ready.`, 'info', { label: 'Open its folder', run: () => { api.invoke('plugins:show', r.id); } }); } catch (x: any) { toast(x.message, 'error'); } } },
    h('label', { class: 'fld' }, h('span', null, 'Name'), name), h('div', { class: 'fld' }, h('span', null, 'Start from'), kinds.map(([k, l, t]) => h('label', { class: 'pkind' }, h('input', { type: 'radio', name: 'kind', checked: k === kind, onchange: () => { kind = k; } }), h('span', null, l, h('small', null, t))))),
    h('p', { class: 'none' }, 'This makes a folder with a small working example. Open the files in Notepad, change them, then press Look for new plugins.'), h('div', { class: 'acts' }, h('button', { type: 'submit', class: 'primary' }, 'Make plugin')))], 'small'); name.focus();
}
async function guide() {
  try {
    const md = await api.invoke<string>('plugins:guide');
    const parts = md.replace(/\r\n?/g, '\n').split(/^```.*$/m).map((s, i) => { if (i % 2) return h('pre', { class: 'code' }, s.trim()); const b = h('div'); b.innerHTML = toHtml(parseDoc(s.trim())); return b; }); // toHtml escapes all source text
    dialog('Making a plugin', [h('div', { class: 'prose guide' }, parts)], 'wide');
  } catch (e: any) { toast(e.message, 'error'); }
}
export function initPlugPane(find: () => void) { lookUp = find; on('plugins', drawPlugins); on('project', drawPlugins); }
