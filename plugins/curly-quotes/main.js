const curl = (s) => s.replace(/(?<!<!)--(?!-|>)/g, '—').replace(/\.\.\./g, '…')
  .replace(/(^|[\s(\[—*_])"/gm, '$1“').replace(/"/g, '”').replace(/(^|[\s(\[—*_“])'(?!\d0s)/gm, '$1‘').replace(/'/g, '’');
// Leaves {font="…"} attributes, links and scene breaks alone.
const safe = (t) => t.split('\n').map((l) => (/^\s*-{3,}\s*$/.test(l) ? l : l.split(/(\{[^}]*\}|\]\([^)]*\)|<!--.*?-->)/).map((p, i) => (i % 2 ? p : curl(p))).join(''))).join('\n');
studio.registerCommand('curl', 'Make quotes and dashes curly on this page', async () => {
  const before = await studio.getText(); const after = safe(before);
  if (after === before) return studio.notify('Nothing to change.');
  await studio.setText(after); await studio.notify('Done. Ctrl+Z undoes it.');
});
