# Nightquill: project context

Read this first when picking up the project. It covers what exists, why it is built this way, and what is still unproven. `README.md` covers running it and where files live; `plugins/README.md` is the plugin API.

## What it is

A local-first, dark-first, distraction-free creative writing studio for Windows. Built from a written spec titled "The Ultimate Creative Writing Studio". "Nightquill" is a placeholder name chosen by Claude, not by the owner.

**Status (25 December 2026):** version 1.1.0. Every section of the spec is built. 1.1.0 added, at the owner's request, the sidebar tabs (Binder, Files, Plugins), default pages, synonym plugins, a Synonyms button and right-click item, and the pixel orange cat icon. There is no agreed next step.

## What the spec asked for

1. Themes (charcoal `#1A1A1A` / `#D4D4D4` by default, OLED, dark blue, sepia, light), auto-hiding toolbars, adjustable margins, fonts and spacing, optional typewriter sounds, sentence/paragraph focus, typewriter scrolling.
2. Live part-of-speech colours, each switched separately; style checks (passive, filler, clichés, nearby repeats); an offline dictionary and thesaurus card with one-click replacement that keeps capitals and punctuation.
3. Markdown plus a rich toolbar, live stats and goals, readable local files, export to docx, pdf, epub and txt, whole or by chapter.
4. A binder with drag and drop, the whole manuscript as one editable page, wikilinks with previews, tags, a relationship graph and a corkboard.
5. A separate always-on-top task window, synced both ways with `- [ ]` lines in the manuscript.
6. A floating, frameless YouTube player with pin, opacity and a search bar.
7. Plugins that can be switched on and off. AI is optional and **off by default**, with AI-written text marked.
8. Autosave that survives crashes, dated backups, unit and end-to-end tests.

## Commands

`npm install` first: `node_modules` isn't kept with the project. Developed on Node 26.

| Command | Does |
| --- | --- |
| `npm start` | Build and run from source |
| `npm run typecheck` | Types only |
| `npm run test:unit` | vitest, 67 tests |
| `npm run test:e2e` | Build, then 37 Playwright tests in the real app (about 75 s) |
| `npm test` | All three |
| `npm run dist` | Installer and portable exe in `release/` |

One end-to-end test: `node build.mjs`, then `npx playwright test -g "part of the name"`.

Against the packaged app, in PowerShell: `$env:NQ_EXE='release/win-unpacked/Nightquill.exe'; npx playwright test`. Clear `NQ_EXE` afterwards.

## Stack

Electron, TypeScript, esbuild, CodeMirror 6 and plain DOM code (no UI framework). wink-nlp tags parts of speech, WordNet 3.1 is the dictionary, compromise handles word forms, d3-force lays out the graph. docx, jszip, mammoth and turndown handle export and import.

## Where things are

| Path | Holds |
| --- | --- |
| `src/shared/` | Pure logic with no Electron or DOM. `types.ts` (project format, settings and defaults), `markdown.ts` (the parser), `text.ts` (counts, sentences, tasks), `style.ts`, `tree.ts`, `youtube.ts` |
| `src/main/main.ts` | Windows, requests from the pages, closing, the YouTube view, export and import |
| `src/main/storage.ts` | `ProjectStore`: reading, atomic writes, conflicts, snapshots |
| `src/main/` (others) | `files.ts` (the Files tab), `plugin-templates.ts` (New plugin), `wordnet.ts`, `exporters.ts`, `importers.ts`, `ai.ts`, `plugins.ts`, `sample.ts` |
| `src/preload/preload.ts` | The bridge to the pages. Only channels with a known prefix (`doc:`, `project:`, `ai:` and so on) get through, so **a new prefix must be added here** |
| `src/renderer/app.ts` | App shell, commands and shortcuts, toolbar, goals, task sync |
| `src/renderer/state.ts` | The shared state `S`, events, and autosave |
| `src/renderer/editor/` | `editor.ts`, `live.ts` (live preview, colours, focus), `scenes.ts` (whole manuscript), `hover.ts` (dictionary and link cards), `authorship.ts`, `nlp.ts`, `commands.ts` |
| `src/renderer/` (others) | `binder.ts`, `files.ts` and `plugpane.ts` (the sidebar tabs), `views.ts` (corkboard, graph), `panels.ts` (details, AI), `dialogs.ts`, `plugins.ts`, `themes.ts`, plus `tasks` and `youtube`, which are separate windows |
| `test/unit`, `test/e2e` | `test/e2e/app.ts` is the fixture that launches the app |

`dist/`, `release/` and `assets/icon.png` are generated. `build.mjs` draws the icon from a 16 by 16 grid of letters, so change it there.

## How it works, and why

- **One Markdown parser.** `markdown.ts` keeps source positions and feeds the editor preview, the word counts and every exporter. Add new syntax there, not in one consumer. Each line is a paragraph, which differs from standard Markdown.
- **Files are the truth.** One `.md` file per scene, readable without the app. File names follow titles. `project.json` holds order, synopses, tasks and goals. If it is damaged, the binder is rebuilt from its backup or the files.
- **Saving.** Edits go through `setDoc` / `touchTree` in `state.ts`, which save 400 ms after a pause and at least every 3 s. Files are written to a temporary file, flushed, then renamed, with retries because antivirus and sync tools lock files.
- **Changing a page from outside the editor:** use `replaceText`, so it lands in undo history. Don't call `setDoc` directly.
- **Outside edits.** Main sends `project:check`; the page saves its own unsaved text first, then asks for `project:external`. The writer's unsaved text wins and the outside version is kept in `.backups/conflicts`. Keep that order: reversing it once overwrote unsaved work.
- **Nothing is truly deleted.** Files removed from Trash move to `.backups/deleted`.
- **Whole manuscript.** Scenes are joined with protected marker lines, and each edit is mapped back to its own file.
- **Plugins** run in Web Workers with no network, file or page access, and are stopped if they hang for about 12 s. This is deliberately stricter than Obsidian.
- **Default pages.** `project.defaults` maps a section to the page new ones copy. It is an ordinary page, but `isDefault` keeps it out of the graph, link suggestions and the task window. If it is trashed or moved to another section, the built-in starter is used.
- **Files tab.** Read-only, one folder level at a time, and only below the folder shown (`inside` follows links before checking). `filesRoot` can only be set by the main process, never through `settings:set`. Files outside a project open as a preview with an offer to copy them in; editing them in place is not supported, because saving, conflicts and backups all belong to a project.
- **Synonym plugins.** `studio.registerSynonyms` answers over the worker's messages, with a 0.5 s limit. Results are treated as untrusted text. Chrome extensions are not supported; `plugins/README.md` explains porting and is also the in-app guide, so keep it free of tables, which the renderer doesn't draw.
- **Word card.** A card opened on purpose is `pinned` and stays until dismissed. A hovered one goes when the pointer leaves.
- **Security.** Context isolation, sandboxed pages, a strict content security policy, whitelisted channels. The AI key is encrypted with Electron `safeStorage`. Don't loosen these for convenience.

App settings, window positions, the AI key and user plugins are in Electron's `userData` folder (`%APPDATA%\Nightquill`), not in the project. Writing goes to `Documents\Nightquill`.

## Traps already hit

- **Class name clashes.** The body class `tw` for typewriter mode matched the binder's `.tw` arrows and blanked the whole app. It is now `typewriter`. Check `app.css` before adding a short class name.
- **Long paths break the installer build.** NSIS fails over 260 characters, so build from a short folder path.
- **Hover card timers.** The hide timer once cancelled the next preview. Take care with timing in `hover.ts`.
- **Focus.** The editor must get focus back after the command palette closes or a folder opens.
- **Tests must not touch real writing.** The fixture sets `NIGHTQUILL_DATA` and `NIGHTQUILL_HOME` to temporary folders. Set both whenever launching the app from a script.
- **Stray mouse events in tests.** Test windows open over each other, and Windows tells the covered ones that the pointer left, which closes hover cards. The fixture drops those events.
- **First end-to-end run after `npm install`.** Run `npx install-electron --no` first, or parallel tests race to download Electron and fail.
- End-to-end tests fail on any console error, even if the feature worked.

## Tested so far

- Version 1.1.0, 25 December 2026: 67 of 67 unit tests pass, and 37 of 37 end-to-end tests pass against the app unpacked from `Nightquill-Setup-1.1.0.exe`.
- Typing in a 126,000-word page with colours on: under 1 ms per keystroke at the 90th percentile. This is edit handling, not screen painting.
- Live YouTube playback and search were checked by eye. The automated test blocks the network and checks addresses only.
- The 1.0.0 portable exe opens and closes cleanly. The 1.1.0 one has not been opened.

Builds and tests run in a temporary copy outside OneDrive, so `node_modules` is not in this folder.

## Not tested

- The owner installed 1.0.0 successfully. Installing 1.1.0 over it has not been tried.
- AI has only met a stand-in Ollama server. No real model has been used, and the Anthropic and OpenAI-compatible routes have never been exercised.
- Exported files have not been opened in Word or an e-reader, only checked by code.
- Typewriter sounds were counted, never listened to.

## Known limits

- The exes are not code-signed, so Windows may warn.
- The part-of-speech tagger makes mistakes ("glittering" was tagged as a noun in the sample).
- Synonyms come from WordNet alone, so some words have few.
- Some YouTube videos refuse embedding. A button switches to the full YouTube page.
- The project is in Git, managed with GitHub Desktop. Installers are over GitHub's 100 MB file limit, so they go on the Releases page, never in the repository.

Update this file when any of the above changes.
