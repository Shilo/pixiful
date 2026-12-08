# Putting the editor's words in the catalogs

Working notes for moving Pixiful's English text out of the code and into `src/locales/en.json`, so the editor can show ten languages and switch between them while it runs. Read all of it before editing.

## What is already there

- `src/ui/i18n.ts`: the editor's language. Every mounted editor has its own instance. `ws.i18n` is the instance, `ws.locale` the language shown.
- `ws.t("group.key", vars?)`: the message **now**, as a string. Typed: a key that is not in `en.json` does not compile.
- `ws.l("group.key", vars?)`: the message as **text that follows the language** (a function, type `Live`). `h()` accepts it as an attribute value or a child, and reads it again after every change of language. `tip()` accepts it for any part and then returns a `Live` too. `read(text)` in `dom.ts` turns a `Text` (`string | Live`) into a string.
- `ws.say(value)`: the words for an error, a refusal or a notice that came from code without a language (see "Text from code without a language").
- `ws.relocalize()` runs on every change of language: it re-reads every `Live`, empties every string property of the workspace whose name ends in `Key` (the render memo keys), calls each function in `ws.relocalizers`, then calls `ws.render()` for all parts.
- A module function that has no workspace takes the translator as a parameter: `import type { T } from "./i18n.js"` and `(t: T, …)`.

## The one rule that decides which to use

Ask: **is this line run again by `ws.render()`?**

- **No** (it runs once: `build()`, a constructor, a module that creates a dialog, a popover or a row and then only updates values): use `ws.l(...)` inside `h()`, or `follow(node, apply)` from `dom.ts` for anything `h()` cannot express. Otherwise the text stays in the language it was built in.
- **Yes** (a render or update function writes it with `setText`, `setAttr`, `setTip`, `textContent`, …): use `ws.t(...)`.
- **A menu** (a list of `MenuItem` built when the menu opens) or a **toast/announcement** (shown for a moment): `ws.t(...)`.

When unsure, `ws.l(...)` in `h()` is always safe.

If a module keeps a memo key that guards text and it is not a property of the workspace ending in `Key`, add a function to `ws.relocalizers` that empties it. If a module keeps words anywhere else (a cached string, a `<canvas>` it drew text on), re-create them from a function in `ws.relocalizers`.

## Rules for the English catalog

- Each agent owns one or more files in `src/locales/parts/`. The file name is the group: `parts/layers.json` with `{ "title": "Layers" }` is the key `layers.title`. **Edit only your own part files.** Never edit `src/locales/en.json` by hand: run `node scripts/merge-locales.mjs`, which rebuilds it from the parts (run it whenever you added keys; it is safe to run at any time, and other agents run it too).
- JSON with tabs. Keys are camelCase words that say what the message is for, grouped by where it shows: `layers.menu.duplicate`, `export.scale.label`. No dots inside a key name.
- **The English text must stay exactly as it is today**, character for character, including punctuation, `…`, `×`, `›` and capitals: the test suites look for it. Do not reword, do not fix typos.
- One sentence or label is one message. **Never build a sentence from translated pieces** (`t("a") + " " + t("b")`, or a translated word dropped into a template string): word order differs between languages. Use placeholders: `"Frame {number} added"`, `t("frames.added", { number })`.
- Placeholders are `{name}` (named). Names, counts, shortcuts, file names and numbers are placeholders.
- Counts are plural groups, selected by a `count` variable: `"layers": { "one": "{count} layer", "other": "{count} layers" }`, `t("x.layers", { count })`. Write `one` and `other` for English even when the sentence reads the same, so other languages can differ. Never write `count === 1 ? … : …` in code.
- The same English words in two places with different meaning or grammar (a button "Copy" and a noun "Copy") are two keys. The same meaning may share one key inside your own group. Do not use another agent's keys; duplicates across groups are fine.
- A list of things joined with commas or "and" uses `new Intl.ListFormat(ws.locale, …)`, not `join(", ")`.
- A displayed number that has decimals, a percent sign or thousands separators uses `formatNumber(value, options, ws.locale)` or `formatPercent(fraction, precision, ws.locale)` from `"svelte-whisper"`, **only if the English result is exactly what is shown today**. Whole numbers shown as they are (a frame number, a pixel size) stay as they are.
- Do not use `toUpperCase()`, `toLowerCase()` or CSS `text-transform` logic on translated text. If the code does today, make it a message of its own.
- Shortcut names shown to people (`Ctrl+`, `Shift+`, `Enter`, `Esc`, `Space`) come from `dom.ts` (`mod`, `alt`, `shift`) or stay as they are; do not translate key names. A sentence that contains a shortcut takes it as a placeholder.

## What is not translated

- Product and format names: Pixiful, PixelLab, PNG, GIF, WebP, JPEG, Aseprite, `.pixiful`, WebGL, WebGPU and so on. Units and symbols on their own: `px`, `ms`, `×`, `%`.
- What the person or the host wrote: the document title, layer and frame names, file names, host labels (`saveLabel`, `closeLabel`, host tools, host chrome, host menu rows, `RecoveryProvider.labels`, `documentMenuItems`).
- Data that is stored or exported: project JSON, default names written into a document (`"Layer 1"`, `"Frame 1"`, `"Untitled"` stay English data; do not rename existing documents), history labels as stored (see below), `data-*` values, ids, CSS classes, event names.
- Messages for developers: `console.*`, errors that report a host's programming mistake (`RangeError`/`TypeError`/`DOMException` thrown by API methods for a wrong argument or a call before `ready`). They are never shown in the editor.
- Tests select elements by English text. With English unchanged they keep passing. Do not edit a test unless a function it calls changed its parameters; then pass a translator: `createI18n().t` from `src/ui/i18n.ts`.

## Shared tables and constants

A constant or a field that held English text and now holds a message key **is renamed**, with the suffix `Key` (`ToolDef.name` → `nameKey`, `PANELS_MENU_LABEL` → `PANELS_MENU_KEY`), and typed `MessageKey` (from `i18n.ts`). The rename makes every place that still treats it as text fail to compile. Fix those places: in your own files fully; in another agent's file make only the smallest change that translates that one use (`ws.t(tool.nameKey)` or `ws.l(...)` by the rule above). Other agents are editing files at the same moment: re-read a file right before you edit it, and never revert or reformat lines you did not need to change.

A function whose parameter was English text built by the caller may take `Text` (`string | Live`) instead of `string`, so callers can pass `ws.l(...)`.

## Text from code without a language

`src/core`, `src/editor`, `src/io`, `src/host` and `src/ai` have no language: they are also used without the editor. Their messages stay English, for logs and hosts. A message that **can reach the screen** is named beside its English text with `keyed()` from `src/errors.ts` (import it through `src/index.ts` exactly as the error classes are imported in that file's neighbours; in `src/ai` and `src/core` use a relative import of the same module the neighbours use for the error classes):

```ts
throw keyed(new ProjectFormatError("This project file is too large."), "error.projectTooLarge");
this.events.emit("refused", keyed({ code: "playback", message: "Pause playback to edit." }, "refusal.playback"));
throw keyed(new Error(`"${name}" is not an image.`), "error.notAnImage", { name });
```

The key is a plain string there (those modules must not import the catalog types); a unit test checks every `keyed(` key against `en.json`. The UI shows such a value with `ws.say(value)`, which uses the catalog message when the value names one and its own text when it does not. Where the UI today does `err instanceof Error ? err.message : String(err)` or `notify(r.message)`, it becomes `ws.say(err)`.

History labels (`{ label: "Move" }`, shown as "Undo Move") stay English in the document, because they are stored and part of the host API. They are translated where they are displayed, by `ws.historyLabel(label)`: the catalog group `history` holds one message per English label, keyed by a camelCase form of it (the mapping lives in `src/ui/i18n.ts`). The agent that owns `parts/history.json` lists them all.

## Checks before you finish

1. `node scripts/merge-locales.mjs`
2. `npm run typecheck`: no error in your files. Errors in files other agents own may be their work in progress; re-run once after a minute, and report what is left, do not fix their files beyond the "Shared tables" rule.
3. `npx vitest run --maxWorkers=4 <the unit tests that cover your files>`, then once `npx vitest run --maxWorkers=4`. Report failures that remain and whether they are yours.
4. Search your files for leftovers: quoted or template strings with a capital letter followed by lowercase letters that end up in the DOM, in `aria-*`, `title`, `placeholder`, `alt`, `data-tip`, `notify(`, `announce(`, `confirm`, dialog titles, option labels, `textContent`.

Do not run Playwright, do not start a dev server or a browser, do not run `npm run build`, do not commit, do not use git stash, checkout or reset. Do not start subagents.

## What to report

A short list: files changed, part files written with the number of messages, every string you left English on purpose and why, every place where the right choice was unclear, any behavior you had to change, and the result of each check.

## Additions

- `keyed` and the `Keyed` type are exported from `src/index.ts`. `src/ai` must not import either at runtime (its entries must not load the loader): there, write the properties in the object itself, `{ code, message, key: "aiError.quota", vars: { … } }`, or `Object.assign(new Error(message), { key })`; `AiError` takes `key` and `vars` in its init object.
- `ws.historyLabel(label)` exists. The key of a label is `historyKey(label)` in `src/ui/i18n.ts`: `"Layer properties"` → `history.layerProperties`.
- Display data from code without a language (an AI provider's models, actions, options and hints; anything with `label`, `description`, `hint`, `placeholder` fields that the editor shows) may carry `keys`, a record from field name to catalog key: `{ label: "Outline", keys: { label: "aiPixellab.option.outline" } }`. The UI reads such a field with `ws.field(data, "label")`, which falls back to the field's own text, so a third-party provider without keys shows as it does today.
