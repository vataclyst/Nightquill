import * as fs from 'node:fs';
import * as path from 'node:path';
import type { PluginKind } from '../shared/types';

const COMMAND = `// This runs when the plugin is switched on. \`studio\` is the whole plugin API:
// see "How to make one" in the Plugins tab.

studio.registerCommand('shout', 'Make the selected text upper case', async () => {
  const text = await studio.getSelection();
  if (!text) return studio.notify('Select some text first.');
  await studio.replaceSelection(text.toUpperCase());
});
`;
const SYNONYMS = `// Your own synonyms. They appear on the word card, under this plugin's name.
// Left: the word, in lower case. Right: what to offer instead.
const WORDS = new Map(Object.entries({
  'dark': ['lightless', 'unlit', 'ink-black'],
  'said': ['murmured', 'snapped', 'offered'],
  'walk': ['trudge', 'amble', 'pick a way'],
}));

// word:  what the writer is looking at, for example "walked"
// bases: its dictionary forms, for example ["walk"]
studio.registerSynonyms((word, bases) => {
  for (const w of [word, ...bases]) if (WORDS.has(w)) return WORDS.get(w);
  return [];
});
`;
const THEME = [{ id: 'mine', name: 'My theme', vars: { '--bg': '#1c1a22', '--panel': '#23202b', '--raise': '#2e2a38', '--fg': '#ddd8e4', '--muted': '#9a92a8', '--line': '#3a3546', '--accent': '#c79bd8' } }];

/** Writes a small working plugin for someone to build on. It stays off until switched on, like any other. */
export function createPlugin(dir: string, taken: string[], name: string, kind: PluginKind): { id: string; dir: string } {
  name = String(name).trim().slice(0, 60); const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'my-plugin';
  let id = base; for (let i = 2; taken.includes(id) || fs.existsSync(path.join(dir, id)); i++) id = `${base}-${i}`;
  const description = { command: 'Adds a command. Describe yours here.', synonyms: 'Adds synonyms to the word card.', theme: 'Adds a theme. Pick it in Settings, Appearance.' }[kind];
  if (!description) throw new Error('Unknown kind of plugin');
  const manifest = { id, name: name || 'My plugin', version: '1.0.0', author: '', description, ...(kind === 'theme' ? { themes: THEME } : { main: 'main.js' }) };
  const at = path.join(dir, id); fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  if (kind !== 'theme') fs.writeFileSync(path.join(at, 'main.js'), kind === 'synonyms' ? SYNONYMS : COMMAND);
  return { id, dir: at };
}
