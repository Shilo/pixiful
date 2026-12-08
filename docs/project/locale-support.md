# Locale language support

Status: implemented on the `feat/locales` branch. This is the proposal the work started from, kept for its research; where it and the code differ, the code and [Language](../architecture/public-api.md#language) are right. How the code is written is in [localizing-code.md](localizing-code.md), how to translate in [`src/locales/TRANSLATING.md`](../../src/locales/TRANSLATING.md).

## Instructions to the implementing agent

**This document is an idea, not a specification.** Its job is to save research time, not to decide the work for you. Before editing code:

1. Read this document, the Pixiful and PixelDoll code it names, and the current `svelte-whisper` source and docs.
2. Review and challenge it. If the code contradicts this document, the code wins.
3. Write a short review first: what is actually required, what is unnecessary, what is wrong, what is simpler, what is risky, and what you cannot verify.
4. Settle disagreements with evidence: a compile, a test, a bundle inspection, or a run in a browser. Do not settle them by preference.
5. If you find a simpler design that still meets the goal, propose it before implementing. Do not follow this plan just because it is written down.

Questions you are expected to answer, not assume:

- Is the core/wrapper split the smallest change that works?
- Does Pixiful need the Svelte wrapper at all, or only the core?
- Does PixelDoll need the wrapper, or can it use the core directly?
- Is one package correct, or do the wrappers need separate packages?
- Does the root entry accidentally pull in a wrapper?
- Is an instance per app enough, or is a single shared instance actually simpler and safe?
- Can the existing locale JSON files and CLI be reused without changes?
- Which user-facing strings did this plan miss?
- Are undo labels, errors and default names small enough to leave English for now, or do they block parity?
- Does the package install and build with no framework installed when only the core is imported?

## Goal

Pixiful should offer the same ten languages and the same language behavior as PixelDoll, in the standalone app and when embedded in a host such as PixelDoll.

- Pixiful keeps its own message catalogs. PixelDoll's Studio strings do not apply to Pixiful's editor.
- The language ids, detection behavior, file format, plural rules, translation tools and review process are shared.
- The embedded editor follows the host language and does not change the host page.
- The standalone editor detects the browser, remembers an explicit choice and offers a picker.

## Affected projects

All four are the owner's projects. Backwards compatibility is not required in any of them.

| Project | Current role | Change |
|---|---|---|
| [svelte-whisper](https://github.com/Shilo/svelte-whisper) | The library and source of this split | Rename, make the root the core, move the Svelte binding to a subpath, remove the old global behavior |
| [rg-backpack-planner](https://github.com/Shilo/rg-backpack-planner) | Svelte consumer | Move to the new package and Svelte subpath; remove any dependence on deleted legacy forms |
| [PixelDoll](https://github.com/Shilo/PixelDoll) | Svelte consumer and Pixiful host | Move to the new package and Svelte subpath; set its own page language; pass its language to Pixiful |
| [Pixiful](https://github.com/Shilo/pixiful) | Planned non-Svelte consumer | Use the core directly for standalone and embedded use |

`rg-backpack-planner` is not in this checkout. The implementing agent must inspect it before changing the library, because it may use the legacy `$t`/`$locale` forms that the MVP removes. If it does, update it in that repository; do not add compatibility code.

## MVP scope

Ship the smallest thing that achieves the goal:

1. A framework-agnostic core that owns translation, loading, plurals, formatting and change notifications.
2. A thin Svelte wrapper, because PixelDoll and rg-backpack-planner are the existing Svelte consumers.
3. Pixiful uses the core directly, both standalone and embedded.
4. Ten locale catalogs and the Pixiful language picker.
5. The host API needed to set a language and disable the picker.
6. Tests that cover core-only use, Svelte use, standalone Pixiful and embedded Pixiful.

Explicit non-goals for this card:

- No backwards compatibility. Rename, delete old APIs, change imports, and update all four projects.
- No server-side rendering work.
- No framework version ranges or peer-dependency policy. The wrapper imports the framework the app already has.
- No React, Vue, Solid or other wrappers. The package layout should not prevent them later, but they are not built here.
- No new translation features, formats or runtime dependencies.
- No multi-language UI beyond the ten listed languages.
- No picker redesign or settings screen.

If you believe a non-goal is actually required, say so with evidence before adding it.

## Languages and behavior

Copy these ids exactly. They are PixelDoll's file names.

| Language | Locale id | Picker name | Plural forms to write |
|---|---|---|---|
| English | `en` | English | `one`, `other` |
| Spanish | `es` | Español | `one`, `other` |
| Simplified Chinese | `zh-Hans` | 简体中文 | `other` |
| Brazilian Portuguese | `pt-BR` | Português (Brasil) | `one`, `other` |
| Japanese | `ja` | 日本語 | `other` |
| German | `de` | Deutsch | `one`, `other` |
| French | `fr` | Français | `one`, `other` |
| Korean | `ko` | 한국어 | `other` |
| Turkish | `tr` | Türkçe | `one`, `other` |
| Indonesian | `id` | Bahasa Indonesia | `other` |

Behavior to match:

- Match by language and script. `zh-Hans` serves `zh`, `zh-CN` and `zh-SG`; `zh-TW`, `zh-HK` and `zh-MO` fall back to English. `pt-BR` also serves `pt-PT` when nothing better exists.
- Detection walks the browser's preferred languages in order and takes the first supported one.
- English is bundled. The other nine are lazy and normally only the active one is downloaded.
- Only an explicit choice is remembered. The automatic choice is not.
- The picker has an Automatic row that names the detected language, then the supported languages alphabetically by English name. Each option shows its native name and, where different, its name in the active language, with `lang` set.
- A failed download keeps the previous language and tells the user. It never leaves raw keys on screen.
- No right-to-left language is in scope.
- The first paint uses the chosen language, not English followed by a switch.
- Counts use plural keys. Displayed numbers, percentages and dates use `Intl` with the active locale.

## What exists today

### svelte-whisper

- Version 2.3.0, installed from GitHub. PixelDoll pins it.
- One runes module, `index.svelte.js`, compiled by the consuming app's Svelte plugin. No build step, no imports except a dev overlay.
- One `$state` signal drives reactivity. `storeOf()` adds legacy Svelte store forms.
- A single module-global instance. Every import in a build shares it.
- `init()` reads `localStorage`, detects the browser and loads a locale. `apply()` sets `document.documentElement.lang` and `dir`.
- No plain JavaScript entry. A non-Svelte build cannot import it as shipped.
- The locale JSON shape, plural handling, `Intl` formatting and CLI do not depend on Svelte and are reusable.

### Pixiful

- No i18n today. English strings are spread across `src/ui`, `src/editor`, `src/element.ts`, `src/host` and `app/`.
- The UI is imperative. `Workspace.build()` creates the chrome once; `Workspace.render()` refreshes dynamic values. `src/ui/workspace.ts` alone is about 4,200 lines.
- A rough scan found 374 unique multi-word literals in 18 UI files before single-word labels, menus, accessible names and errors. Expect roughly 500 to 800 messages.
- About 52 `notify()` or announcement sites exist, plus dialogs, confirmations, empty states and errors.
- History labels such as `"Move"`, `"Crop"` and `"Layer properties"` are stored in the document and shown in Undo and Redo tooltips. They live in the DOM-free core and are part of the public host API.
- No `Intl` formatting is used today.
- The editor is a Shadow DOM guest: no global CSS, no host-page mutation, no network requests of its own, host-owned data and zero runtime dependencies.
- Soft size targets are 103 KiB gzip for the editor chunk and 127 KiB for first interaction. The runtime and English catalog will push against them.
- The standalone PWA precaches every file in the build output, so emitted locale chunks are picked up automatically.
- `app/index.html` hard-codes `<html lang="en">`. Boot text, update notices and recovery warnings live outside the editor.

### PixelDoll

- Uses svelte-whisper 2.3.0 and the ten locale files under `app/src/locales/`.
- Owns its own `pixeldoll.locale` storage key, detection, picker and startup wait.
- It is a standalone app, so setting `<html lang>` is appropriate for it.
- It embeds Pixiful through the host controller.

### rg-backpack-planner

- A separate Svelte app that also consumes svelte-whisper.
- Not in this checkout. Its use of `$t`, `$locale`, `$format...`, `init` and `documentElement.lang` must be inspected before the old API is removed.
- Update it to the new package and Svelte subpath. No compatibility layer.

## Proposed approach

**One framework-agnostic core, one optional Svelte wrapper, and an app-owned language policy.**

Dependency direction:

```text
core  ←  svelte wrapper  ←  PixelDoll
  ↑
  └── Pixiful (standalone and embedded)
```

The core does not know about Svelte, React, Vue, Solid, the DOM, storage, browser detection or page language.

### Core API

Something close to:

```js
const whisper = createWhisper({
  fallback: "en",
  loaders: { de: () => import("./de.json") },
  onMissing(entry) {},
});

whisper.t("key");
await whisper.setLocale("de");
whisper.getLocale();
whisper.getLocales();
whisper.subscribe(() => {
  // re-render the app
});
```

- No module-global state. Each app or editor creates its own instance.
- No `document`, `window`, `navigator` or `localStorage` access.
- No automatic `<html lang>` or `dir`.
- No automatic detection. A pure helper may match a supplied language list against supported ids.
- Locale loading is injected. Pixiful and PixelDoll use dynamic imports.
- English must be loadable from memory before the first `t()`.
- Keep the existing JSON format, plural handling and `Intl` formatting.
- Keep the public methods small. Do not add options without a concrete need.

### Svelte wrapper

- Thin. It owns one `$state` signal, subscribes to a core instance and exposes reactive `t`, `getLocale`, `setLocale`, `getLocales`, `localeName` and the formatters.
- PixelDoll has no legacy components and no `$t`, `$locale` or `$format...` calls. Confirm this with a search, then delete the legacy store forms rather than porting them. Inspect rg-backpack-planner before deleting: if it uses those forms, update that repository in the same change. No compatibility layer.
- A default module instance is enough for PixelDoll. The core remains instance-based.
- The wrapper must not set the page language by default. PixelDoll can set its own after `setLocale`, or the wrapper can expose a tiny opt-in helper. Pick the smallest option that keeps the host page safe.
- No SSR code, no hydration path, no framework version metadata.

### Package layout

Root is the core. Wrappers are explicit subpaths.

```text
<new-package>/
  core/            root export
  svelte/          optional wrapper
  cli/             existing locale tools
  editor/          existing locale editor
```

```json
"exports": {
  ".": "./core/index.js",
  "./svelte": "./svelte/index.js"
}
```

Rules:

- The root entry must not import or re-export the Svelte wrapper.
- No barrel file that re-exports every wrapper.
- `sideEffects: false`.
- No peer dependencies for the MVP. A core-only install must not install Svelte. A Svelte user already has Svelte; importing `./svelte` without it should fail normally.
- Verify with a real install and build that a core-only project never resolves or bundles Svelte.
- Adding React, Vue or Solid later means adding one more explicit subpath, not changing the core.

### Rename

The current name is tied to Svelte and is wrong after the split. Rebranding is part of the proposal, but the name is not chosen.

- Research an available package and repository name. Two words describe the product better than a generic one.
- Update the package name, repo name, README, docs, editor URL, install instructions, and all four projects.
- No alias or compatibility package. The owner is the only consumer.
- Do not rename until the new name is checked for availability. If that check blocks work, implement the split under a temporary name and rename before completion.

## Pixiful integration

### Standalone

- Create a core instance with the ten locales.
- English bundled; the other nine loaded on demand.
- Detect the browser, remember `pixiful.locale`, and set the standalone page's `<html lang>`.
- Show the language picker.
- Await the chosen locale before the first editor paint.

### Embedded

- Create a separate core instance per editor.
- Accept a `locale` option or attribute from the host. The host choice wins.
- If there is no host choice, use a supported host `lang` or document language, then the browser, then English.
- Do not read or write a stored Pixiful choice by default.
- Do not change `document.documentElement.lang` or `dir`.
- Set `lang` on Pixiful's own shadow container.
- Hide the picker by default when the host supplies a language. Expose `languagePicker` for hosts that want it.
- Expose `setLocale()` and a `localechange` event.
- Keep host-provided labels unchanged: `saveLabel`, `closeLabel`, host tools, host chrome and host menu rows.

The exact precedence and the default picker behavior are decisions. Test them; do not assume this document is right.

### Live switching

Do not remount the workspace. Preserve the document, undo history, selection, floating paste, focus, open menus and scroll position.

- Route user-visible strings through `t()`, or through a small binding helper that records the key and re-applies it on change.
- Store keys in module-level tables such as `TOOLS`, `PANELS`, menu definitions and shortcut rows. Resolve them where they are displayed.
- On a language switch, reapply bound text and attributes, rerun `render()`, refresh open menus and popovers, update `lang`, and restore focus.
- Watch for text computed once in constructors, defaults or module constants.

### Special text

- **History labels.** Either add a stable action key and translate it at display, or leave Undo/Redo labels English and record that gap. Do not replace the public English label with translated text.
- **Errors and notices.** Keep English `Error.message` for logs and host code. Add a code or key where the UI displays it, and translate at the display boundary. `RefusalCode` already exists.
- **Accessibility.** Localize `aria-label`, `aria-description`, live announcements and dialog titles. Replace English-text test selectors with stable `data-*` attributes or element references.
- **Keyboard names.** Shortcut handling stays the same. Displayed key names may follow the language's keyboard (`Ctrl`/`Strg`, `Delete`/`Entf`). A message containing a shortcut is one key.
- **Plurals and lists.** Use `{count}` plural messages and `Intl.ListFormat` with the active locale.
- **Case.** Do not use `toUpperCase()` or `toLowerCase()` to style labels. Turkish dotted and dotless i differ.
- **Default names.** Decide whether `"Untitled"`, `"Layer 1"` and `"Frame 1"` are stable English data or generated in the user's language. Do not rename existing documents on a language switch.
- **Never translated.** Product names, file extensions, format names, URLs, document titles, layer names, file names, project JSON, exports, pixel data, host-provided labels and developer diagnostics.
- **No behavior by English text.** Use ids, codes or flags.

### Picker

Put it in an existing full-chrome menu, such as the Pixiful section of the Document menu. Keep it out of the way when embedded.

- Automatic row with the detected language.
- Ten languages, native name and translated secondary name, checkmark on the active one.
- `lang` on each name.
- Pending state during a download; inline failure message.
- Keyboard, focus, Escape and popover behavior consistent with existing menus.

### Startup and fallback

- English is always available in memory.
- Await the chosen locale before the first UI render.
- On a failed load, use English, keep the explicit choice, show a non-blocking notice, allow a retry.
- Never show raw keys.
- A later switch does not reload the page or replace the document.
- Verify the PWA caches all locale chunks and works offline in each language.

### Size

- The runtime is about 1.8 to 2.1 KiB gzip before the adapter and English catalog. The editor chunk is already near its soft target.
- Measure `npm run size` before and after. Raise the target deliberately and record why. Do not hide the cost by moving bytes between chunks.
- Keep locale code out of `src/core`.

## PixelDoll integration

- Update its import to the new wrapper path and package name.
- Set PixelDoll's own `<html lang>` when its language changes, since the core no longer does it.
- Pass its active language to Pixiful and update it on every switch.
- Hide Pixiful's picker in that context.
- Keep PixelDoll's storage key and picker behavior.
- Run its existing checks and add an embedded-language case.

## Message catalogs and translation

- `src/locales/en.json` is the source. Every locale mirrors its keys.
- One sentence, one key. No joined translated fragments. Placeholders for names, counts, shortcuts and lists.
- Reuse a key only when meaning, grammar and placeholders are identical.
- Add `src/locales/TRANSLATING.md` adapted from PixelDoll: audience, tone, non-translatable terms, address form, placeholder safety, plural/counter rules, French typography, Chinese/Japanese punctuation, and the Pixiful term table.
- Add `src/locales/glossary/<id>.json` only for messages that must be exact.
- Translate one language at a time with `npx <cli> apply <id> <file>`. Do not hand-edit whole catalogs.
- Run the catalog check with usage scanning and fix missing keys, extra keys and placeholder mismatches.
- Every language gets a second reader that did not write it. A third reader settles disagreements.
- Check long German, French, Turkish, Portuguese and Indonesian labels in the real layout. Check CJK and Turkish glyphs.
- Do not copy PixelDoll's Studio strings. Only shared terms and rules.

## Tests

Minimum:

- Core: no DOM access; two instances isolated; injected loaders; fallback; missing-key reporting; subscribe notifications.
- Core-only install: a plain build with no Svelte installed resolves and bundles only core.
- Svelte wrapper: plain function reactivity; no legacy forms; PixelDoll's and rg-backpack-planner's imports compile; bundle does not include core twice.
- Package rename: all four projects resolve the new name; no old name remains in code or docs.
- Pixiful standalone: detection, persistence, first paint, picker, live switch, fallback on failed load.
- Pixiful embedded: host locale wins, no storage, picker hidden, shadow `lang`, document `lang` unchanged, two editors with different locales.
- Pixiful strings: catalog check, plural forms, placeholders, accessibility names, undo labels if localized.
- Export parity: PNG/GIF/project bytes and file names unchanged by a language switch.
- Layout: all ten languages at phone and desktop widths, dark and light, with panels open.
- PWA: all locale chunks cached; offline works per language.
- Size: measured and recorded.
- PixelDoll: existing checks plus language passed into Pixiful.
- rg-backpack-planner: its full checks after updating imports and any legacy forms. If it is unavailable in the working environment, say so explicitly; do not claim it was verified.

Pin Playwright to `en-US` so existing English tests stay deterministic.

## Milestones

1. **Review and decide.** Verify the code facts, challenge the plan, choose the MVP boundaries, check the new name. Do not edit until the review exists.
2. **Core split.** Root plain-JS core with no globals. Core tests. Core-only install/build proof.
3. **Svelte wrapper.** Thin wrapper; update PixelDoll and rg-backpack-planner to it and the new name. No legacy API.
4. **Pixiful English plumbing.** Runtime, `en.json`, initialization, live-update mechanism, all strings including errors, undo labels and accessibility. The app looks unchanged.
5. **Pixiful languages.** Picker, persistence, detection, nine translations, review, layout, tests.
6. **Embedding and release.** Host API, shadow language behavior, PixelDoll integration, PWA/offline, docs, full checks, known gaps.

## Decisions the agent must make or confirm

- The new package and repository name, checked for availability.
- Whether MVP really ships only core plus Svelte, or whether a second wrapper is needed to prove the core is framework-agnostic.
- Whether the Svelte wrapper uses a default module instance or requires an explicit instance.
- Whether PixelDoll uses the wrapper or the core directly.
- Whether rg-backpack-planner uses the legacy store forms, and how much of it must change.
- Whether embedded Pixiful ever stores a language, and whether the picker is ever on by default.
- Whether undo/redo labels are localized now or left English and recorded as a gap.
- Whether default document, layer and frame names are translated or stable data.
- Whether the standalone app shell is localized or left English.
- Whether the one-package, no-peer-dependency layout survives a real core-only install and production build.

## Refs

- svelte-whisper: https://github.com/Shilo/svelte-whisper
- rg-backpack-planner: https://github.com/Shilo/rg-backpack-planner
- PixelDoll: https://github.com/Shilo/PixelDoll
- Pixiful: https://github.com/Shilo/pixiful
- PixelDoll locales: https://github.com/Shilo/PixelDoll/tree/main/app/src/locales
- PixelDoll translation rules: https://github.com/Shilo/PixelDoll/blob/main/app/src/locales/TRANSLATING.md
- PixelDoll localization handoff: https://github.com/Shilo/PixelDoll/blob/main/docs/handoff/svelte-whisper-localization.md
- PixelDoll i18n setup: https://github.com/Shilo/PixelDoll/blob/main/app/src/lib/i18n.ts
- PixelDoll language picker: https://github.com/Shilo/PixelDoll/blob/main/app/src/studio/LanguagePicker.svelte
- svelte-whisper runtime: https://github.com/Shilo/svelte-whisper/blob/main/index.svelte.js
- svelte-whisper package: https://github.com/Shilo/svelte-whisper/blob/main/package.json
- svelte-whisper rules: https://github.com/Shilo/svelte-whisper/blob/main/AGENTS.md
- Pixiful UI: `src/ui/workspace.ts`, `src/ui/panels.ts`, `src/ui/menu.ts`, `src/ui/host-chrome.ts`
- Pixiful API: `src/types.ts`, `src/element.ts`, `docs/architecture/public-api.md`
- Pixiful build/offline: `vite.app.config.ts`, `vite.lib.config.ts`, `app/pwa-build.ts`, `app/pwa-worker.js`
- Pixiful budgets: `docs/performance/performance-budget.md`
