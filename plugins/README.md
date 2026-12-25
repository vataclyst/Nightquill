# Making a Nightquill plugin

Anyone can make one with Notepad. A plugin is a folder holding a `manifest.json` and, usually, a `main.js`.

## The quick way

1. In the sidebar, open **Plugins** and press **New plugin from a template**.
2. Pick a synonym list, a command or a theme, and give it a name.
3. Switch it on. It already works.
4. Press **Open its folder**, change the files in Notepad, and save.
5. Press **Look for new plugins** to load your changes.

To share a plugin, zip its folder. To install someone else's, press **Open the plugins folder**, unzip it there, and press **Look for new plugins**. Plugins stay off until you switch them on.

## The manifest

```
{
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "1.0.0",
  "author": "You",
  "description": "What it does",
  "main": "main.js"
}
```

The `id` is lowercase letters, digits and dashes, and must be different from every other plugin's.

## Synonym plugins

These add words to the card that opens when you rest on a word.

```
const WORDS = new Map(Object.entries({
  'said': ['murmured', 'snapped'],
  'walk': ['trudge', 'amble'],
}));

studio.registerSynonyms((word, bases) => {
  for (const w of [word, ...bases]) if (WORDS.has(w)) return WORDS.get(w);
  return [];
});
```

- `word` is what the writer is looking at, in lower case, such as "walked".
- `bases` holds its dictionary forms, such as "walk".
- Return a list of up to 40 words or short phrases. Answer within half a second or the card opens without them.
- Capitals are matched for you when the writer picks one.

The bundled **Storyteller's Synonyms** is a full example to copy.

## Command plugins

```
studio.registerCommand('shout', 'Make the selected text upper case', async () => {
  const text = await studio.getSelection();
  if (text) await studio.replaceSelection(text.toUpperCase());
});
```

Commands appear in the Plugins tab and in Ctrl+P.

## Everything a plugin can call

Calls that read or write return a promise, so put `await` in front of them.

- `registerCommand(id, name, fn)` adds a command.
- `registerSynonyms(fn)` adds words to the word card.
- `getText()` and `setText(text)` read and replace the current page, as Markdown. Ctrl+Z undoes it.
- `getSelection()`, `replaceSelection(text)` and `insert(text)` work on the selection.
- `on('change', fn)` runs shortly after the writer pauses.
- `notify(text)` shows a short message.
- `setStatus(text)` puts a note in the status bar.
- `showPanel(title, markdown)` opens a window with your text.
- `load()` and `save(value)` remember up to 500 KB.

## Themes

Add `themes` to the manifest. No `main.js` is needed.

```
"themes": [{ "id": "dusk", "name": "Dusk",
  "vars": { "--bg": "#1c1a22", "--fg": "#ddd8e4", "--accent": "#c79bd8" } }]
```

You can set `--bg --panel --raise --fg --muted --line --accent --sel --adj --verb --noun --adv --conj`. Anything you leave out comes from Charcoal. A plugin can also name a stylesheet with `"styles": "style.css"`.

## Bringing over a Google Chrome extension

Chrome extensions can't be installed in Nightquill. They are built to act on websites, and they expect parts of Chrome that aren't here. If you have the extension's code and its licence allows it, you can often move the useful part into a plugin:

- Reading or changing the page (`document`, content scripts) becomes `getText`, `setText`, `getSelection` and `replaceSelection`.
- `chrome.contextMenus`, `chrome.commands` and toolbar buttons become `registerCommand`.
- `chrome.storage` becomes `load` and `save`.
- `chrome.notifications` and popups become `notify` and `showPanel`.
- A thesaurus or word tool becomes `registerSynonyms`.
- `fetch` and online services have no equivalent. Put the data in `main.js` instead (up to 2 MB).

## What plugins can't do

A plugin runs in a sealed worker: no internet, no files, no access to the app's own window. That is on purpose, so a plugin from a stranger can't send your manuscript anywhere. If one crashes or hangs, it is stopped and you carry on writing.
