import type { Settings } from '../shared/types';
import { $, add, h, iconBtn } from './dom';
import { applyTheme } from './themes';
const api = window.api;
async function start() {
  const input = $<HTMLInputElement>('#go input'); $('#go').onsubmit = (e) => { e.preventDefault(); if (input.value.trim()) { $('#msg').replaceChildren(h('p', null, 'Loading\u2026')); api.invoke('yt:go', input.value); } }; input.onfocus = () => input.select();
  const pin = iconBtn('pin', 'Always on top', () => api.invoke('yt:pin', pin.getAttribute('aria-pressed') !== 'true'), { id: 'pin' }); const full = iconBtn('page', 'Switch between the player and the full YouTube page', () => api.invoke('yt:player', full.getAttribute('aria-pressed') === 'true'), { id: 'full' });
  const op = h('input', { type: 'range', min: 20, max: 100, value: '100', title: 'Opacity', 'aria-label': 'Opacity', oninput: () => api.invoke('yt:opacity', +op.value / 100) }); add($('#mb'), [op, full, iconBtn('corner', 'Move to the next corner', () => api.invoke('yt:corner')), pin, iconBtn('close', 'Close', () => api.invoke('yt:close'))]);
  api.on('yt:state', (s) => { pin.setAttribute('aria-pressed', String(s.pin)); full.setAttribute('aria-pressed', String(!s.player)); op.value = String(Math.round(s.opacity * 100)); if (s.url && document.activeElement !== input) input.value = s.url; if (s.kind) $('#msg').replaceChildren(h('p', null, 'If a video refuses to play here, switch to the full page with the button above.')); });
  api.on('yt:last', (u: string) => { $('#msg').append(h('button', { type: 'button', onclick: () => { input.value = u; api.invoke('yt:go', u); } }, 'Resume what was playing')); }); api.on('yt:error', (m: string) => $('#msg').replaceChildren(h('p', null, m)));
  api.on('settings:changed', (s: Settings) => applyTheme(s)); applyTheme((await api.invoke('settings:get')).settings); document.body.dataset.ready = '1';
}
start();
