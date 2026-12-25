# Nightquill

A quiet, dark, local-first writing studio for Windows. Electron, TypeScript and CodeMirror 6.

## Run it

- **Install:** `release/Nightquill-Setup-1.0.0.exe`
- **No install:** `release/Nightquill-Portable-1.0.0.exe`
- **From source:** `npm install`, then `npm start`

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
