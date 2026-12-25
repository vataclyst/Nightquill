import type { PluginInfo, Settings } from '../shared/types';
type Vars = Record<string, string>;
const dark: Vars = { '--adj': '#d9a662', '--verb': '#7fb0dd', '--noun': '#e58b7b', '--adv': '#b79ae0', '--conj': '#8fbf87', '--danger': '#e07a6c', '--shade': 'rgba(0,0,0,.45)', '--hl-yellow': 'rgba(222,190,70,.28)', '--hl-green': 'rgba(110,180,100,.28)', '--hl-blue': 'rgba(90,150,220,.30)', '--hl-pink': 'rgba(225,110,150,.28)', '--hl-orange': 'rgba(230,140,60,.30)', '--hl-purple': 'rgba(160,120,225,.30)', 'color-scheme': 'dark' };
export const THEMES: { id: string; name: string; vars: Vars }[] = [
  { id: 'charcoal', name: 'Charcoal', vars: { ...dark, '--bg': '#1a1a1a', '--panel': '#202020', '--raise': '#292929', '--fg': '#d4d4d4', '--muted': '#949494', '--line': '#323232', '--accent': '#e0a458', '--sel': 'rgba(224,164,88,.24)' } },
  { id: 'black', name: 'Pitch black (OLED)', vars: { ...dark, '--bg': '#000000', '--panel': '#080808', '--raise': '#161616', '--fg': '#c8c8c8', '--muted': '#858585', '--line': '#222222', '--accent': '#e0a458', '--sel': 'rgba(224,164,88,.28)' } },
  { id: 'blue', name: 'Dark blue', vars: { ...dark, '--bg': '#131a26', '--panel': '#182131', '--raise': '#212c40', '--fg': '#cdd6e4', '--muted': '#8896ad', '--line': '#29364c', '--accent': '#7cc4d8', '--sel': 'rgba(124,196,216,.24)' } },
  { id: 'sepia', name: 'Warm sepia dark', vars: { ...dark, '--bg': '#221c16', '--panel': '#2a231b', '--raise': '#352c22', '--fg': '#d9c9b0', '--muted': '#a08f77', '--line': '#3f3529', '--accent': '#d98e4a', '--sel': 'rgba(217,142,74,.26)' } },
  { id: 'light', name: 'Light', vars: { ...dark, '--bg': '#f7f7f5', '--panel': '#eeeeeb', '--raise': '#ffffff', '--fg': '#2b2b2b', '--muted': '#6a6a68', '--line': '#d9d9d5', '--accent': '#9a5b13', '--sel': 'rgba(190,130,50,.25)', '--adj': '#94600f', '--verb': '#1d64a3', '--noun': '#b53d2b', '--adv': '#7446b8', '--conj': '#35752d', '--danger': '#b3352a', '--shade': 'rgba(60,60,50,.18)', '--hl-yellow': '#fff0a0', '--hl-green': '#cdeec4', '--hl-blue': '#c7e0fb', '--hl-pink': '#fbd0e0', '--hl-orange': '#fddcb5', '--hl-purple': '#e2d3f7', 'color-scheme': 'light' } },
];
export const FONTS: { name: string; kind: string }[] = [
  { name: 'iA Writer Mono', kind: 'Monospace' }, { name: 'JetBrains Mono', kind: 'Monospace' }, { name: 'Courier Prime', kind: 'Monospace' },
  { name: 'iA Writer Duo', kind: 'Duospace' }, { name: 'iA Writer Quattro', kind: 'Duospace' },
  { name: 'Literata', kind: 'Serif' }, { name: 'EB Garamond', kind: 'Serif' }, { name: 'Georgia', kind: 'Serif' },
  { name: 'Inter', kind: 'Sans-serif' }, { name: 'Atkinson Hyperlegible', kind: 'Sans-serif' }, { name: 'Segoe UI', kind: 'Sans-serif' },
];
export const extra: { id: string; name: string; vars: Vars }[] = [];
export function pluginThemes(ps: PluginInfo[], on: Record<string, boolean>) { extra.length = 0; for (const p of ps) if (on[p.id] && !p.error) extra.push(...p.themes); }
let applied: string[] = [];
export function applyTheme(s: Settings) {
  const st = document.documentElement.style; const t = [...THEMES, ...extra].find((x) => x.id === s.theme) ?? THEMES[0]; const v = { ...THEMES[0].vars, ...t.vars };
  for (const k of applied) st.removeProperty(k); applied = Object.keys(v); for (const k of applied) st.setProperty(k, v[k]);
}
