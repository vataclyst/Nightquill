# Nightquill

A quiet, dark, local-first writing studio for Windows. Electron, TypeScript and CodeMirror 6.

## Run it

- **Install:** download `Nightquill-Setup` from the [Releases page](../../releases) and run it.
- **No install:** download `Nightquill-Portable` from the same page.
- **From source:** install [Node.js](https://nodejs.org), then run `npm install` and `npm start`.

The builds aren't code-signed, so Windows SmartScreen may warn the first time.

## Screenshots
<img width="2802" height="1706" alt="Screenshot 2026-12-25 113533" src="https://github.com/user-attachments/assets/fb2cf10e-744d-4e08-801b-5d9133fbd76c" />
<img width="2802" height="1706" alt="Screenshot 2026-12-25 113438" src="https://github.com/user-attachments/assets/5f49895a-9d31-4771-b181-05e72b9a1179" />
<img width="722" height="962" alt="Screenshot 2026-12-25 114227" src="https://github.com/user-attachments/assets/78885fe6-5ba2-40e8-a63b-48b1baa9724d" />
<img width="2802" height="1706" alt="Screenshot 2026-12-25 114126" src="https://github.com/user-attachments/assets/3b39a1e9-ac0b-4ca5-b41d-c58d078ebefe" />
<img width="2802" height="1706" alt="Screenshot 2026-12-25 113753" src="https://github.com/user-attachments/assets/afe42200-e2bf-4a4a-b008-189478973d23" />
<img width="2802" height="1706" alt="Screenshot 2026-12-25 113417" src="https://github.com/user-attachments/assets/addd4268-a8d9-47e6-a8d0-5abee32737a4" />
<img width="2802" height="1706" alt="Screenshot 2026-12-25 113356" src="https://github.com/user-attachments/assets/a348f9fd-1d07-45c7-b6c4-97b7d16c44d9" />
<img width="2802" height="1706" alt="Screenshot 2026-12-25 113338" src="https://github.com/user-attachments/assets/ef75119f-f9c4-4fb8-842c-67e0e233d292" />
<img width="2802" height="1706" alt="Screenshot 2026-12-25 113044" src="https://github.com/user-attachments/assets/655b9506-4cd3-46b3-87c3-7b9fcb4b1c05" />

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



## License

[MIT](LICENSE). The bundled fonts, dictionary and libraries keep their own licenses, which ship with the app as `THIRD-PARTY.txt`.
