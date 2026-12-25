type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, any>;
/** Tiny element builder. Strings always become text nodes, never HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k in e && !k.startsWith('aria') && k !== 'list' && k !== 'role') (e as any)[k] = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  add(e, kids); return e;
}
export function add(e: Node, kids: Child[]) { for (const c of kids) { if (c == null || c === false) continue; if (Array.isArray(c)) add(e, c); else e.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c))); } }
export const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;

const P: Record<string, string> = {
  menu: 'M3 6h18M3 12h18M3 18h18', undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  left: 'M4 6h16M4 12h10M4 18h13', center: 'M4 6h16M7 12h10M6 18h12', right: 'M4 6h16M10 12h10M7 18h13', justify: 'M4 6h16M4 12h16M4 18h16',
  ul: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01', ol: 'M10 6h10M10 12h10M10 18h10M4 4.5 5.5 4v4M4 11h2l-2 3h2M4 17h2v1.5H5M6 18.500v1.500H4', task: 'M4 5h6v6H4zM13 8h7M5 17l2 2 4-4M14 17h6',
  break: 'M4 12h2M11 12h2M18 12h2', note: 'M5 4h14v16H5zM9 9h6M9 13h4', link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  folder: 'M3 6h6l2 2h10v11H3z', doc: 'M6 3h8l4 4v14H6zM14 3v4h4', person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', pin: 'M9 3h6l-1 7 4 4H6l4-4zM12 14v7',
  place: 'M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', lore: 'M12 3l2.500 6 6.500.5-5 4 1.500 6.500L12 16.500 6.500 20 8 13.500l-5-4L9.500 9z', book: 'M4 5a3 3 0 0 1 3-2h13v15H7a3 3 0 0 0-3 3zM4 21h16', trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
  board: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', graph: 'M6 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 6.500l8 2M7 8l1.500 8M10.500 16.500 16.500 11', page: 'M5 4h14M5 9h14M5 14h14M5 19h8',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2', play: 'M3 6h18v12H3zM10 9l5 3-5 3z', check: 'M4 12l5 5L20 6', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6 6 18',
  min: 'M6 12h12', max: 'M6 6h12v12H6z', chevron: 'm9 6 6 6-6 6', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4', info: 'M4 4h16v16H4zM14 4v16', spark: 'M12 3v6M12 15v6M3 12h6M15 12h6', back: 'M15 6l-6 6 6 6', corner: 'M4 4h16v16H4zM12 12h8v8h-8z', tag: 'M4 4h8l8 8-8 8-8-8zM8 8h.01',
};
export function icon(name: string, size = 16) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, String(v));
  const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', P[name] ?? P.doc); s.appendChild(p); return s;
}
export const iconBtn = (name: string, title: string, onclick: (e: MouseEvent) => void, extra: Props = {}) => h('button', { type: 'button', class: 'ib', title, 'aria-label': title.replace(/ \(.*\)$/, ''), onclick, ...extra }, icon(name));

// ---------- floating pieces ----------
let openMenu: { el: HTMLElement; close: () => void } | null = null;
export function popover(anchor: HTMLElement | { x: number; y: number }, content: HTMLElement, cls = 'menu', onClose?: () => void) {
  openMenu?.close();
  const el = h('div', { class: `pop ${cls}` }, content); document.body.appendChild(el);
  const r = anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : { left: anchor.x, bottom: anchor.y, top: anchor.y, right: anchor.x };
  let x = r.left; let y = r.bottom + 4;
  if (x + el.offsetWidth > innerWidth - 8) x = Math.max(8, r.right - el.offsetWidth);
  if (y + el.offsetHeight > innerHeight - 8) y = Math.max(8, r.top - el.offsetHeight - 4);
  el.style.left = `${x}px`; el.style.top = `${y}px`;
  const prev = document.activeElement as HTMLElement | null;
  const out = (e: Event) => { if (!el.contains(e.target as Node)) close(); };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); prev?.focus(); }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && cls === 'menu') { e.preventDefault(); const b = [...el.querySelectorAll<HTMLElement>('button:not(:disabled)')]; const i = b.indexOf(document.activeElement as HTMLElement); b[(i + (e.key === 'ArrowDown' ? 1 : b.length - 1) + b.length) % b.length]?.focus(); }
  };
  const close = () => { if (openMenu?.el !== el) return; openMenu = null; el.remove(); document.removeEventListener('mousedown', out, true); document.removeEventListener('keydown', key, true); onClose?.(); };
  openMenu = { el, close };
  setTimeout(() => { if (openMenu?.el === el) { document.addEventListener('mousedown', out, true); document.addEventListener('keydown', key, true); } });
  return close;
}
export const closeMenus = () => openMenu?.close();
export interface Item { label: string; run?: () => void; checked?: boolean; hint?: string; disabled?: boolean; swatch?: string; icon?: string; keep?: boolean; style?: Props }
export function menu(anchor: HTMLElement | { x: number; y: number }, items: (Item | '-' | { head: string })[]) {
  const build = (): HTMLElement => h('div', { role: 'menu' }, items.map((i) => (i === '-' ? h('hr') : 'head' in i ? h('div', { class: 'mhead' }, i.head)
    : h('button', { type: 'button', role: i.checked === undefined ? 'menuitem' : 'menuitemcheckbox', 'aria-checked': i.checked === undefined ? null : String(i.checked), disabled: i.disabled, style: i.style,
      onclick: (e: MouseEvent) => { if (i.keep) { i.checked = !i.checked; const b = e.currentTarget as HTMLElement; b.setAttribute('aria-checked', String(i.checked)); } else close(); i.run?.(); } },
    h('span', { class: 'mc' }, i.checked !== undefined ? icon('check', 13) : i.icon ? icon(i.icon, 14) : null), i.swatch && h('span', { class: 'sw', style: { background: i.swatch } }), h('span', { class: 'ml' }, i.label), i.hint && h('kbd', null, i.hint)))));
  const close = popover(anchor, build());
}
let toastT: any;
export function toast(msg: string, kind: 'info' | 'error' = 'info', action?: { label: string; run: () => void }) {
  $('#toast')?.remove(); clearTimeout(toastT);
  const el = h('div', { id: 'toast', class: kind, role: kind === 'error' ? 'alert' : 'status' }, h('span', null, msg), action && h('button', { type: 'button', onclick: () => { el.remove(); action.run(); } }, action.label), h('button', { type: 'button', class: 'x', 'aria-label': 'Dismiss', onclick: () => el.remove() }, icon('close', 12)));
  document.body.appendChild(el); toastT = setTimeout(() => el.remove(), kind === 'error' ? 12000 : 4500);
}
export function dialog(title: string, body: Child[], cls = ''): { close: () => void; el: HTMLElement; closed: Promise<void> } {
  closeMenus(); let done!: () => void; const closed = new Promise<void>((r) => (done = r)); const prev = document.activeElement as HTMLElement | null;
  const el = h('dialog', { class: `dlg ${cls}`, 'aria-label': title, onclose: () => { el.remove(); prev?.focus?.(); done(); } }, h('header', null, h('h2', null, title), iconBtn('close', 'Close', () => el.close())), h('div', { class: 'dbody' }, body));
  el.tabIndex = -1; el.autofocus = true; document.body.appendChild(el); el.showModal();
  return { close: () => el.close(), el, closed };
}
export function ask(title: string, o: { label?: string; value?: string; ok: string; text?: string; danger?: boolean }): Promise<string | null> {
  return new Promise((res) => {
    let v: string | null = null; const inp = o.label ? h('input', { type: 'text', value: o.value ?? '', 'aria-label': o.label }) : null;
    const f = h('form', { onsubmit: (e: Event) => { e.preventDefault(); if (inp && !inp.value.trim()) return inp.focus(); v = inp ? inp.value.trim() : ''; d.close(); } }, o.text && h('p', null, o.text), inp && h('label', { class: 'fld' }, h('span', null, o.label!), inp),
      h('div', { class: 'acts' }, h('button', { type: 'button', onclick: () => d.close() }, 'Cancel'), h('button', { type: 'submit', class: o.danger ? 'danger' : 'primary' }, o.ok)));
    const d = dialog(title, [f], 'small'); inp?.focus(); inp?.select(); d.closed.then(() => res(v));
  });
}
