# Writing a Nightquill plugin

A plugin is a folder with a `manifest.json`. Put it in the folder that **Settings > Plugins > Open plugins folder** shows, press **Look for new plugins**, and switch it on.

```json
{ "id": "my-plugin", "name": "My Plugin", "version": "1.0.0", "description": "What it does",
  "main": "main.js", "styles": "style.css",
  "themes": [{ "id": "dusk", "name": "Dusk", "vars": { "--bg": "#1c1a22", "--accent": "#c79bd8" } }] }
```

`main`, `styles` and `themes` are all optional. Theme variables you leave out come from Charcoal: `--bg --panel --raise --fg --muted --line --accent --sel --adj --verb --noun --adv --conj`.

`main` runs in a Web Worker with no network, no file access and no access to the page. If it crashes or hangs, it is stopped and the app carries on. It gets one global, `studio`; everything that reads or writes returns a promise.

| Call | Does |
| --- | --- |
| `registerCommand(id, name, fn)` | Adds a command to Ctrl+P |
| `getText()` / `setText(s)` | The Markdown of the current page (undoable) |
| `getSelection()` / `replaceSelection(s)` / `insert(s)` | The selection |
| `on('change', fn)` | Runs shortly after the writer pauses |
| `notify(s)` / `setStatus(s)` / `showPanel(title, markdown)` | Shows something |
| `load()` / `save(value)` | Remembers up to 500 KB of JSON |
