# Writing code that speaks ten languages

Every word the editor shows comes from `src/locales/en.json`, the AI tool's from `src/locales/ai/en.json` and the standalone app's own from `app/locales/en.json`, and the editor changes language while it runs.

The AI tool's catalog holds every group whose name starts with `ai`. It is not in the editor's file: `loadAiWords` (`src/ui/i18n.ts`) fetches it with the AI surface, in English and in the language of the moment, and a later change of language brings that language's AI words along. So code that runs before the AI tool has opened (anything outside `src/ui/ai/` and `src/ai/`) must not name an `ai…` key: its message would not be there yet. The Main menu's AI rows use `menu.ai.*` for that reason. This page is for anyone who adds or changes text in the code. How the feature behaves for hosts is in [Language](../architecture/public-api.md#language); how to translate is in [`src/locales/TRANSLATING.md`](../../src/locales/TRANSLATING.md).

## The pieces

- `src/ui/i18n.ts`: the editor's language. Every mounted editor has its own instance of [whisper-i18n](https://github.com/Shilo/whisper-i18n)'s core, bundled into Pixiful's files. `ws.i18n` is the instance, `ws.locale` the language shown.
- `ws.t("group.key", vars?)`: the message **now**, as a string. Typed: a key that is not in `en.json` does not compile.
- `ws.l("group.key", vars?)`: the message as **text that follows the language** (a function, type `Live`). `h()` accepts it as an attribute value or a child and reads it again after every change of language. `tip()` accepts it for any part and then returns a `Live` too. `read(text)` in `dom.ts` turns a `Text` (`string | Live`) into a string.
- `ws.say(value)`: the words for an error, a refusal or a notice from code that has no language (see below).
- `ws.relocalize()` runs on every change of language: it reads every `Live` again, empties every string property of the workspace whose name ends in `Key` (the render memo keys), calls each function in `ws.relocalizers`, closes open menus, then calls `ws.render()`.
- A module function that has no workspace takes the translator as a parameter: `import type { T } from "./i18n.js"` and `(t: T, …)`.

## Which one to use

Ask: **is this line run again by `ws.render()`?**

- **No** (it runs once: `build()`, a constructor, a module that creates a dialog, a popover or a row and then only updates values): use `ws.l(...)` inside `h()`, or `follow(node, apply)` from `dom.ts` for anything `h()` cannot express. Otherwise the text stays in the language it was built in.
- **Yes** (a render or update function writes it with `setText`, `setAttr`, `setTip`, `textContent`, …): use `ws.t(...)`.
- **A menu** (a list of `MenuItem` built when the menu opens) or a **toast or announcement** (shown for a moment): `ws.t(...)`.

When unsure, `ws.l(...)` in `h()` is always safe.

If a module keeps a memo key that guards text and it is not a property of the workspace ending in `Key`, add a function to `ws.relocalizers` that empties it. If a module keeps words anywhere else (a cached string, a `<canvas>` it drew text on), re-create them from a function in `ws.relocalizers`.

## Rules for the English catalog

- JSON with tabs. Keys are camelCase words that say what the message is for, grouped by where it shows: `layers.menu.duplicate`, `export.scale.label`. No dots inside a key name.
- One sentence or label is one message. **Never build a sentence from translated pieces** (`t("a") + " " + t("b")`, or a translated word dropped into a template string): word order differs between languages. Use placeholders: `"Frame {number} added"`, `t("frames.added", { number })`.
- Placeholders are `{name}`. Names, counts, shortcuts, file names and numbers are placeholders.
- Counts are plural groups, selected by a `count` variable: `"layers": { "one": "{count} layer", "other": "{count} layers" }`, `t("x.layers", { count })`. Write `one` and `other` for English even when the sentence reads the same, so other languages can differ. Never write `count === 1 ? … : …` in code.
- The same English words in two places with a different meaning or grammar (a button "Copy" and a noun "Copy") are two keys.
- A list of things joined with commas or "and" uses `new Intl.ListFormat(ws.locale, …)`, not `join(", ")`.
- A displayed number with decimals, a percent sign or thousands separators uses `formatNumber(value, options, ws.locale)` or `formatPercent(fraction, precision, ws.locale)` from `"whisper-i18n"`.
- Do not use `toUpperCase()`, `toLowerCase()` or CSS `text-transform` logic on translated text. If a place needs another form, it is a message of its own.
- Key caps (`Ctrl+`, `Shift+`, `Enter`, `Esc`, `Space`) come from `dom.ts` (`mod`, `alt`, `shift`) or stay as they are. A sentence that contains a shortcut takes it as a placeholder.
- A new or changed message goes to all ten languages in the same change: follow `src/locales/TRANSLATING.md`, then run `npm run check:locales`.

## What is not translated

- Product and format names: Pixiful, PixelLab, PNG, GIF, WebP, JPEG, Aseprite, `.pixiful`, WebGL, WebGPU and so on. Units and symbols on their own: `px`, `ms`, `×`, `%`.
- What the person or the host wrote: the document title, layer and frame names, file names, host labels (`saveLabel`, `closeLabel`, host tools, host chrome, host menu rows, `RecoveryProvider` labels, `documentMenuItems`).
- Data that is stored or exported: project JSON, default names written into a document (`"Layer 1"`, `"Frame 1"`, `"Untitled"` are English data), history labels as stored (see below), `data-*` values, ids, CSS classes, event names. A drawing nobody named is shown as "Untitled" in the editor's language (`ws.shownName`); its stored name stays as it is.
- Messages for developers: `console.*`, and errors that report a host's programming mistake (a `RangeError`, `TypeError` or `DOMException` thrown by an API method for a wrong argument or a call before `ready`). They are never shown in the editor.
- Example prompts offered by the Generate tool: a pressed one is sent to the model as written.

## Shared tables and constants

A constant or a field that holds a message key has the suffix `Key` (`ToolDef.nameKey`, `PANELS_MENU_KEY`) and the type `MessageKey` (from `i18n.ts`), so a place that treats it as text does not compile. A function whose parameter is text built by the caller may take `Text` (`string | Live`) instead of `string`, so callers can pass `ws.l(...)`.

## Text from code without a language

`src/core`, `src/editor`, `src/io`, `src/host` and `src/ai` have no language: they are also used without the editor. Their messages stay English, for logs and hosts. A message that **can reach the screen** is named beside its English text with `keyed()` from `src/errors.ts`:

```ts
throw keyed(new ProjectFormatError("This project file is too large."), "error.projectTooLarge");
this.events.emit("refused", keyed({ code: "playback", message: "Pause playback to edit." }, "refusal.playback"));
throw keyed(new Error(`"${name}" is not an image.`), "error.notAnImage", { name });
```

The key is a plain string there (those modules must not import the catalog types); `test/unit/catalog-keys.test.ts` and `test/unit/ai-catalog.test.ts` check every such key against `en.json`, with the same English. The editor shows such a value with `ws.say(value)`, which uses the catalog message when the value names one and its own text when it does not. A placeholder value that is itself a message names its key in a sibling: `{ action: "Remove background", actionKey: "aiProviderPixellab.action.removeBackground.label" }`.

`src/ai` must not import `keyed` at runtime (its entries must not load the editor): there the properties are written in the object itself, `{ code, message, key, vars }`, and `AiError` takes `key` and `vars` in its init object.

Display data from code without a language (an AI provider's models, actions, options and hints) may carry `keys`, a record from field name to catalog key: `{ label: "Outline", keys: { label: "aiProviderPixellab.option.outline.label" } }`. The editor reads such a field with `ws.field(data, "label")`, which falls back to the field's own text, so a third-party provider without keys shows as it is.

History labels (`{ label: "Move" }`, shown as "Undo Move") stay English in the document, because they are stored and part of the host API. They are translated where they are shown, by `ws.historyLabel(label)`: the catalog group `history` holds one message per English label, keyed by a camelCase form of it (`historyKey()` in `src/ui/i18n.ts`: `"Layer properties"` is `history.layerProperties`). A label the catalogs do not know, such as a host's, is shown as it is.

## Checks

1. `npm run typecheck`: a key that is in neither `en.json` nor `ai/en.json` fails here.
2. `npm run check:locales`: every language has every message with the same placeholders and none is outdated (`whisper-i18n.lock` in each catalog folder remembers the English each was translated from), in all three catalogs (listed under `"whisper-i18n"` in `package.json`), and the app's code names no key that does not exist (the editor's keys are typed, so step 1 covers them).
3. `npm test`: `test/unit/i18n.test.ts` covers the catalogs, the instance and live text.
4. `npm run build:app`, then `npx playwright test test/e2e/locales.spec.ts`: detection, the language menu, an embedded editor, and a tour of the interface in every language that fails on any text left in English.
5. Search your change for leftovers: quoted or template strings that end up in the DOM, in `aria-*`, `title`, `placeholder`, `alt`, `data-tip`, `notify(`, `announce(`, dialog titles, option labels or `textContent`.
