// `studio` is the whole plugin API. See README.md in the plugins folder.
const SKIP = new Set('the and for that with was his her she had you they this from but not have him are were said their what there then them been would could into when out who all one like just your more'.split(' '));
function top(text, n) {
  const seen = new Map();
  for (const w of text.toLowerCase().match(/\p{L}[\p{L}'’]{2,}/gu) || []) if (!SKIP.has(w)) seen.set(w, (seen.get(w) || 0) + 1);
  return [...seen].filter((x) => x[1] > 1).sort((a, b) => b[1] - a[1]).slice(0, n);
}
studio.registerCommand('top', 'Show the most used words on this page', async () => {
  const list = top(await studio.getText(), 25);
  await studio.showPanel('Most used words', list.length ? list.map(([w, c]) => `- **${w}** ${c} times`).join('\n') : 'No word appears twice yet.');
});
