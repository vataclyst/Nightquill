# Nightquill

A quiet, dark, local-first writing studio for Windows. Electron, TypeScript and CodeMirror 6.

## Run it

- **Install:** download `Nightquill-Setup` from the [Releases page](../../releases) and run it.
- **No install:** download `Nightquill-Portable` from the same page.
- **From source:** install [Node.js](https://nodejs.org), then run `npm install` and `npm start`.

The builds aren't code-signed, so Windows SmartScreen may warn the first time.

## Where your work lives

Each project is a folder (by default in `Documents\Nightquill`):

```
My Novel\
  project.json          order, synopses, tasks, goals
  Manuscript\*.md       one plain Markdown file per scene
  Characters\  Locations\  Lore\  Research\  Trash\
  .backups\snapshots\   dated copies    .backups\conflicts\  .backups\deleted\
```

Text is saved 0.4 s after you pause and at least every 3 s while you type. Each write goes to a temporary file that then replaces the old one, so a crash can't leave half a file.

## The sidebar

Ctrl+\ shows or hides it.

- **Binder:** your book. Right-click a page in Characters, Locations, Lore or Research to make it the default that new pages copy, or use the + menu to set one up.
- **Files:** the real folder your project sits in, with other projects and documents around it.
- **Plugins:** switch them on, run them, or start one from a template.

**Synonyms:** rest the pointer on a word, right-click it, or press Synonyms in the toolbar.

## Names in your text

Names of your characters, locations and lore light up as you write. Click one, then **Go to** in the dropdown, to open its page; Ctrl+click goes straight there. Characters are also found by a single name ("Vico" for "Vico Rio"). For the dictionary card on a highlighted word, right-click it. Turn this off in Settings > Words > Highlight names.

## Markdown extras

Each line is a paragraph. Besides the usual Markdown: `==highlight=={.blue}`, `[text]{font="Lora"}`, `<u>underline</u>`, `A line {.center}`, `[[Page|shown text]]`, `#tag`, `[^1]` and `^[inline]` footnotes, `<!-- private note -->`.

## Develop

| Command | Does |
| --- | --- |
| `npm test` | Type check, unit tests, end-to-end tests in the real app |
| `npm run dist` | Installer and portable build in `release/` |

Build installers from a short folder path (such as `C:\dev\nightquill`): the installer tool fails on paths over 260 characters.

To test the packaged app: set `NQ_EXE=release/win-unpacked/Nightquill.exe`, then `npx playwright test`.

`src/shared` holds pure logic (Markdown, counting, style checks), `src/main` files and windows, `src/renderer` the interface. Plugins: see [plugins/README.md](plugins/README.md).

Before the first `npm test`, run `npx install-electron --no` once, or the tests all try to download Electron at the same time.

## License

[MIT](LICENSE). The bundled fonts, dictionary and libraries keep their own licenses, which ship with the app as `THIRD-PARTY.txt`.
