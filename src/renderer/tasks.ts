import type { Settings, TaskView } from '../shared/types';
import { $, add, h, iconBtn } from './dom';
import { applyTheme } from './themes';
const api = window.api; let v: TaskView = { project: null, docs: [], current: null, tasks: [], manuscript: [] }; let scope = 'all'; let parent: string | null = null;
const act = (a: object) => api.invoke('tasks:action', a);
const box = (done: boolean, label: string, f: (v: boolean) => void) => h('input', { type: 'checkbox', class: 'nq-check', checked: done, 'aria-label': label, onchange: (e: Event) => f((e.target as HTMLInputElement).checked) });
function draw() {
  const sc = $('#scope'); const opts: [string, string][] = [['all', 'Everything'], ['here', 'This page'], ['general', 'General'], ...v.docs.map((d): [string, string] => [d.id, d.title])]; if (!opts.some(([k]) => k === scope)) scope = 'all';
  sc.replaceChildren(h('select', { 'aria-label': 'Which tasks', onchange: (e: Event) => { scope = (e.target as HTMLSelectElement).value; parent = null; draw(); } }, opts.map(([k, l]) => h('option', { value: k, selected: k === scope }, l))));
  const l = $('#list'); const top = l.scrollTop; l.replaceChildren(); $('#add').hidden = !v.project; if (!v.project) { add(l, [h('p', { class: 'none' }, 'Open a project to see its tasks.')]); return; }
  const id = scope === 'here' ? v.current : scope; const show = (d: string | null) => scope === 'all' || (scope === 'general' ? d === null : d === id); const name = (d: string | null) => (d ? v.docs.find((x) => x.id === d)?.title ?? 'Other page' : 'General'); let any = false;
  for (const d of [null, ...new Set([...v.docs.map((x) => x.id), ...v.manuscript.map((m) => m.docId), ...v.tasks.map((t) => t.docId).filter((x): x is string => !!x)])]) {
    if (!show(d)) continue; const own = v.tasks.filter((t) => t.docId === d); const ms = v.manuscript.find((m) => m.docId === d); if (!own.length && !ms) continue; any = true;
    add(l, [h('h3', null, d ? h('button', { type: 'button', title: 'Open this page', onclick: () => act({ type: 'open', docId: d }) }, ms?.title ?? name(d)) : name(d)),
      own.map((t) => h('div', { class: `tk${t.done ? ' done' : ''}${parent === t.id ? ' par' : ''}`, 'data-id': t.id, style: { paddingLeft: `${t.depth * 20}px` } }, box(t.done, t.text, (done) => act({ type: 'toggle', id: t.id, done })),
        h('input', { type: 'text', value: t.text, 'aria-label': 'Task', onchange: (e: Event) => { const x = (e.target as HTMLInputElement).value.trim(); act(x ? { type: 'edit', id: t.id, text: x } : { type: 'remove', id: t.id }); }, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Tab') { e.preventDefault(); act({ type: 'indent', id: t.id, by: e.shiftKey ? -1 : 1 }); } if (e.key === 'Enter') (e.target as HTMLElement).blur(); } }),
        iconBtn('plus', 'Add a sub-task', () => { parent = parent === t.id ? null : t.id; draw(); $<HTMLInputElement>('#add input').focus(); }), iconBtn('close', 'Delete', () => act({ type: 'remove', id: t.id })))),
      ms?.items.map((t) => h('div', { class: `tk ms${t.done ? ' done' : ''}`, style: { paddingLeft: `${t.depth * 20}px` } }, box(t.done, t.text, (done) => act({ type: 'manuscript', docId: ms.docId, line: t.line, text: t.text, done })), h('button', { type: 'button', class: 'tl', title: 'Written in the text. Click to go there.', onclick: () => act({ type: 'open', docId: ms.docId, line: t.line }) }, t.text)))]);
  }
  if (!any) add(l, [h('p', { class: 'none' }, 'Nothing to do here. Add a task below, or write \u201c- [ ] something\u201d in your text.')]); if (v.tasks.some((t) => t.done)) add(l, [h('button', { type: 'button', class: 'clr', onclick: () => act({ type: 'clear' }) }, 'Clear finished tasks')]);
  const p = v.tasks.find((t) => t.id === parent); if (!p) parent = null; $<HTMLInputElement>('#add input').placeholder = p ? `Sub-task of \u201c${p.text}\u201d` : 'Add a task'; l.scrollTop = top;
}
async function start() {
  const pin = iconBtn('pin', 'Always on top', async () => { const n = await api.invoke('tasks:pin', pin.getAttribute('aria-pressed') !== 'true'); pin.setAttribute('aria-pressed', String(n)); }, { id: 'pin' }); add($('#mb'), [pin, iconBtn('close', 'Close', () => api.invoke('tasks:close'))]);
  $('#add').onsubmit = (e) => { e.preventDefault(); const i = $<HTMLInputElement>('#add input'); const text = i.value.trim(); if (!text) return; const here = scope === 'here' ? v.current : scope; act({ type: 'add', text, parent, docId: ['all', 'general'].includes(scope) ? null : here }); i.value = ''; }; $('#add input').onkeydown = (e) => { if (e.key === 'Escape') { parent = null; draw(); } };
  api.on('tasks:view', (x) => { v = x; const a = document.activeElement as HTMLInputElement; if (a?.closest?.('.tk') && a.type === 'text' && a.value !== a.defaultValue) return; draw(); }); api.on('settings:changed', (s: Settings) => applyTheme(s));
  const { settings } = await api.invoke('settings:get'); applyTheme(settings); pin.setAttribute('aria-pressed', String(await api.invoke('tasks:pin'))); v = (await api.invoke('tasks:get')) ?? v; draw(); document.body.dataset.ready = '1';
}
start();
