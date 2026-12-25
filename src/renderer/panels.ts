import { countWords, findTasks } from '../shared/text';
import { tags } from '../shared/markdown';
import { SECTIONS } from '../shared/types';
import { $, add, h, iconBtn, toast } from './dom';
import { api, node, S, section, set, touchTree, wordsIn, wordsOf } from './state';
import { backlinks, STATUS } from './views';
import { currentDoc, insertAi, reveal, view } from './editor/editor';

// ---------- inspector ----------
export function drawInspector(open: (id: string) => void) {
  const el = $('#inspector'); el.hidden = !S.settings.inspectorOpen || !S.project; if (el.hidden) return; if (el.contains(document.activeElement) && /TEXTAREA|INPUT/.test(document.activeElement!.tagName) && el.dataset.for === (currentDoc() ?? S.current)) return;
  const id = currentDoc() ?? S.current; const n = node(id); el.replaceChildren(); if (!n || !id) return; el.dataset.for = id; const doc = n.type === 'doc'; const text = S.docs.get(id) ?? ''; const w = doc ? wordsOf(id) : wordsIn(n); const back = doc ? backlinks(id) : []; const tk = findTasks(text);
  const bar = h('i', { style: { width: `${n.goal ? Math.min(100, (w / n.goal) * 100) : 0}%` } });
  add(el, [h('header', null, h('h2', null, n.title), iconBtn('close', 'Close details', () => set({ inspectorOpen: false }))),
    h('label', { class: 'fld' }, h('span', null, 'Synopsis'), h('textarea', { rows: 4, value: n.synopsis ?? '', spellcheck: true, placeholder: 'One or two lines for the corkboard', oninput: (e: Event) => { n.synopsis = (e.target as HTMLTextAreaElement).value; touchTree(true); } })),
    h('label', { class: 'fld' }, h('span', null, 'Status'), h('select', { onchange: (e: Event) => { n.status = (e.target as HTMLSelectElement).value; touchTree(); } }, STATUS.map((s) => h('option', { value: s, selected: s === (n.status ?? '') }, s || 'No status')))),
    h('label', { class: 'fld' }, h('span', null, 'Word target'), h('input', { type: 'number', min: 0, step: 100, value: n.goal ? String(n.goal) : '', placeholder: 'None', onchange: (e: Event) => { n.goal = Math.max(0, Math.round(+(e.target as HTMLInputElement).value)) || undefined; touchTree(); bar.style.width = `${n.goal ? Math.min(100, (w / n.goal) * 100) : 0}%`; } }), n.goal ? h('div', { class: 'bar' }, bar) : null),
    tags(text).length ? h('div', { class: 'fld' }, h('span', null, 'Tags'), h('div', { class: 'tags' }, tags(text).map((t) => h('span', null, `#${t}`)))) : null,
    doc ? h('div', { class: 'fld' }, h('span', null, 'Linked from'), back.length ? h('div', { class: 'bl' }, back.map((b) => h('button', { type: 'button', onclick: () => open(b.id) }, h('b', null, b.title), h('small', null, SECTIONS.find((s) => s.id === section(b.id))!.title)))) : h('p', { class: 'none' }, 'No pages link here yet.')) : null,
    tk.length ? h('div', { class: 'fld' }, h('span', null, 'To-dos in the text'), h('div', { class: 'bl' }, tk.map((t) => h('button', { type: 'button', class: t.done ? 'done' : '', onclick: () => reveal(id, t.line) }, t.text)))) : null]);
}

// ---------- optional AI ----------
let busy = false;
const SYS = 'You are helping a novelist inside their writing app. Match the voice, tense and point of view of their text. Reply with prose only: no preamble, no headings, no commentary, no quotation marks around the whole answer.';
export function drawAi() {
  const el = $('#ai'); const on = S.settings.ai.enabled && !!S.project; $('#aibtn').hidden = !on; if (!on) { el.hidden = true; el.replaceChildren(); return; } if (el.childElementCount) return;
  const note = h('textarea', { rows: 3, 'aria-label': 'What do you want?', placeholder: 'Anything to steer it? (optional)' }); const out = h('div', { class: 'aout', 'aria-live': 'polite' }); let used: { from: number; to: number; text: string } | null = null; let answer = '';
  const go = async (kind: string) => {
    if (busy) return; const m = view.state.selection.main; const sel = view.state.sliceDoc(m.from, m.to); if (kind === 'rewrite' && !sel.trim()) return toast('Select the passage you want rewritten first.'); const extra = note.value.trim(); if (kind === 'ask' && !extra) return note.focus();
    const before = view.state.sliceDoc(Math.max(0, m.from - 6000), m.from).replace(/\u2063.*\n/g, ''); used = { from: m.from, to: m.to, text: sel }; const steer = extra ? `\n\nThe writer adds: ${extra}` : '';
    const prompt = kind === 'continue' ? `Continue this story with the next one or two paragraphs.${steer}\n\n---\n${before}` : kind === 'rewrite' ? `Rewrite this passage so it reads better while keeping its meaning.${steer}\n\n---\n${sel}` : kind === 'ideas' ? `Suggest five short, distinct directions this scene could take next, one per line.${steer}\n\n---\n${before}` : `${extra}\n\nFor context, the text so far:\n---\n${sel || before}`;
    busy = true; out.replaceChildren(h('p', { class: 'none' }, 'Thinking\u2026'), h('button', { type: 'button', onclick: () => api.invoke('ai:stop') }, 'Stop'));
    try { answer = await api.invoke<string>('ai:ask', { system: SYS, prompt }); const same = () => used && used.text && view.state.sliceDoc(used.from, used.to) === used.text;
      out.replaceChildren(h('div', { class: 'aitext' }, answer), h('small', null, `${countWords(answer)} words, written by AI`), h('div', { class: 'acts l' }, h('button', { type: 'button', class: 'primary', onclick: () => { insertAi(answer, false); out.replaceChildren(); } }, 'Insert'), same() ? h('button', { type: 'button', onclick: () => { if (!same()) return toast('That passage has changed since you asked.'); view.dispatch({ selection: { anchor: used!.from, head: used!.to } }); insertAi(answer, true); out.replaceChildren(); } }, 'Replace selection') : null, h('button', { type: 'button', onclick: () => out.replaceChildren() }, 'Discard')));
    } catch (e: any) { out.replaceChildren(h('p', { class: 'err' }, e.message)); } busy = false;
  };
  add(el, [h('header', null, h('h2', null, 'Assistant'), iconBtn('close', 'Close assistant', () => (el.hidden = true))), note, h('div', { class: 'agrid' }, ([['continue', 'Continue'], ['rewrite', 'Rewrite selection'], ['ideas', 'What next?'], ['ask', 'Ask']] as const).map(([k, l]) => h('button', { type: 'button', onclick: () => go(k) }, l))), out]);
}
