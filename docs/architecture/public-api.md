# Public API

Package name `pixiful`, installed from npm (`npm install pixiful`). ESM only, with zero runtime dependencies. See [installing and updating Pixiful](../project/releasing.md#installing-and-updating-pixiful).

| Entry | Size (gzip) | Contents |
|---|---|---|
| `pixiful` | ≈3.0 KiB with its shared error chunk | `editImage`, `createPixelEditor`, `definePixelEditor`, `PixelEditorElement`, error classes, types (including the host controller types). Loads the editor chunk (≈84 KiB, plus `core.js`) on first use, and the host controller chunk (≈8 KiB) only on `getController()`. |
| `pixiful/core` | ≈17 KiB with its shared chunks | DOM-free engine: `PixelDocument`, raster functions, history, selection, project (de)serialisation, `encodeGif`, checked edits (`translateCels`, `writeCels`, `setDrafts`) and edit policy (`fixedStructure`). Works in workers and Node. |
| `pixiful/ai` | ≈1.5 KiB | Definitions of the built-in AI providers (`pixelLab()`, `openAi()`, `gemini()`), `AiError`, `isAiError` and every AI type. Each definition imports its adapter only when it connects. See [§9](#9-ai-providers-optional). |
| `pixiful/ai/pixellab`, `pixiful/ai/openai`, `pixiful/ai/gemini` | ≈9.4, ≈5.0 and ≈4.6 KiB, each with the shared HTTP chunk | `createPixelLabProvider`, `createOpenAiProvider`, `createGeminiProvider`: the raw adapters, for hosts that call a provider themselves. They never load the editor. |
| `pixiful/ai/http` | ≈2.0 KiB | `http`, `poll`, `sleep`, `fail`, `AiError`, `isAiError`, `redact`: the transport helpers the adapters use, for third-party providers. See [§9](#writing-a-provider-pixifulaihttp). |
| `pixiful/ai/ai-sdk` | ≈2.4 KiB | `fromAiSdkImageModel()`: wraps a [Vercel AI SDK](https://ai-sdk.dev) image model as a provider without importing the SDK. |

Sizes are checked by `npm run size` against the [performance budget](../performance/performance-budget.md). The AI types are also exported, type-only, from `pixiful`. The editor's AI interface (≈24 KiB) is a lazy chunk that loads the first time the user opens AI; without the `ai` option it never loads.

Project files from `pixiful/core`:

| Function | Result |
|---|---|
| `serializeProject(doc)` | The project as a `ProjectFile` object. |
| `projectToJSON(doc)` | The project as one JSON string. |
| `projectToBlob(doc)` | The same bytes as `projectToJSON`, as an `application/json` Blob built from parts, so a large project never exists as one string. `getProject()` and Save use it. |

Project files are saved as `.pixiful` (`PROJECT_EXTENSION`); files from earlier versions use `.pxproj` (`LEGACY_PROJECT_EXTENSIONS`) and still open. `PROJECT_FILE_NAME` matches both. The installed app and save pickers register the media type `application/vnd.pixiful+json` (`PROJECT_FILE_TYPE`), while the Blob stays `application/json` (`PROJECT_MIME`) for hosts that read it.
| `deserializeProject(input, { history? })` | A `PixelDocument` from a JSON string or a parsed `ProjectFile`. Rejects with `ProjectFormatError` naming the first damaged cel in file order. |

The writers compress cels a few at a time and yield to the event loop, and large cels compress in workers (loading inflates them the same way). A worker that fails for a reason other than the data, or doesn't answer within 30 s plus 1 s per MiB of the cel, is stopped and its cels run on the main thread, so these promises always settle; after a missed deadline, workers stay off for the rest of the page. The writers copy the document's cels when called, so the file holds the document as it was at that moment even if it is edited while the promise is pending.

Import `pixifulVersion` from `pixiful` to read the version of the loaded editor synchronously, including when a cached host bundle is running. Pixiful stamps the string into the JavaScript at build time. Release builds match the package version. The Help menu uses this value by default. Hosts can set `displayVersion` to customize the Help label while `pixifulVersion` continues to report the loaded build.

Activating the version row in Help copies `Pixiful <running version> (<public commit URL>)` as plain text. The URL uses the first seven characters of the build's source SHA and is omitted when the build has no revision metadata. Import `pixifulVersionDetails` to use the same line in a host's About dialog. The copied Pixiful version comes from `pixifulVersion` even when `displayVersion` customizes the row.

Supply public host build details as lines in `hostBuildDetails`, for example `Your App 1.2.3 (https://github.com/example/app/commit/abc1234)`. Nonblank host lines follow Pixiful's line by default. Set `hostBuildDetailsPosition: "before"` to put them first.

## 1. One-call editing — `editImage`

```js
import { editImage } from "pixiful";

const result = await editImage(imageUrlOrBlob, { title: "Avatar", saveLabel: "Use this avatar" });
if (result) await upload(result.png);   // null if the user closed without saving
```

Opens a full-viewport modal editor, resolves once with the `SaveResult` when the user presses the save button (or Ctrl/⌘+S), or `null` on close. The element is removed and its memory released when the promise settles. Closing with unsaved changes asks for confirmation.

## 2. Embedded editor — `createPixelEditor`

```ts
import { createPixelEditor } from "pixiful";

const editor = await createPixelEditor(document.querySelector("#panel")!, {
  width: 32, height: 32,
  onSave: async (r) => { await api.put("/sprites/42", r.project); }, // reject → error shown, document stays dirty
});
```

Creates a `<pixiful-editor>` filling the container (give the container a height) and resolves when ready.

## 3. Custom element — `<pixiful-editor>`

```html
<script type="module">
  import { definePixelEditor } from "pixiful";
  definePixelEditor();               // or definePixelEditor("my-sprite-editor")
</script>
<pixiful-editor src="/sprite.png" save-label="Save" theme="light"></pixiful-editor>
```

### Attributes

| Attribute | Meaning |
|---|---|
| `src` | Image URL to open. Changing it later opens the new image. |
| `width`, `height` | Size of a new blank document when no image is given (default 32×32). |
| `name` | Document title (shown in the bar, used for file names). |
| `theme` | `dark` (default), `light`, or `auto` (follows `prefers-color-scheme`). |
| `chrome` | `full` (default), `minimal` (canvas, tools, tool options and zoom; no document, layers or export bars), `none` (canvas only — drive it with the API). |
| `save-label` | Names the Save button (its accessible name and tooltip) and enables the `save` event. |
| `locale` | The editor's [language](#language), as a language tag. Changing it later switches the language; removing it follows the browser. |
| `closable` | Shows a Close button, in its own bar right of Quick actions, that fires `close` (after asking to save unsaved changes). Off by default. |

### Properties and methods

| Member | Description |
|---|---|
| `options: PixelEditorOptions` | Set **before** connecting the element. |
| `ready: Promise<void>` | Resolves when the UI has loaded and the initial document is open. |
| `open(source)` | Open an image: `Blob`/`File`, URL string, `URL`, `ImageData`, `ImageBitmap`, `<img>`, `<canvas>`. Replaces the document. An Aseprite file (`.aseprite`/`.ase` Blob, File or URL) opens with its layers, frames, durations, blend modes and visibility; see [Aseprite files](#aseprite-files). |
| `loadProject(project)` | Open a project (`Blob`, JSON string or parsed object). |
| `newDocument(w, h)` | Blank document. |
| `exportImage({ format, scale, frame, columns })` | `png` (default, current frame), `gif` (all frames), `spritesheet`, `aseprite` (an editable `.aseprite` sprite; takes no `scale`, `frame` or `columns`). Integer `scale` 1–64, nearest neighbour. `spritesheet` uses one row when that fits the browser's image limits, otherwise a near-square grid; pass `columns` to choose. Pass `signal` (an `AbortSignal`) to cancel a GIF encode. |
| `getProject()` | Editable project as a JSON `Blob`. |
| `save()` | Runs the save flow; resolves `true` on success. |
| `markSaved()` | Clears the unsaved flag (e.g. after you persisted `getProject()` yourself). |
| `markUnsaved()` | Marks a loaded snapshot as needing a save without adding an undo step. |
| `requestClose()` | Closes through `onClose` like the Close button, asking to save unsaved changes first. Use it for the host's own exits (Escape on a modal). Resolves `true` when it closed. In a host session, Save there waits for `acknowledgeSaved()`; `setSaveState({ status: "error" })` keeps the editor open. |
| `refreshRecoveryAttention()` | Updates the recovery badges and passive notice after host recovery metadata changes. |
| `dirty` | `true` when there are unsaved changes. |
| `info` | `{ width, height, layers, frames, dirty, title, format }` or `null` before ready. `format` is `aseprite` after opening an Aseprite file, otherwise `pixiful`. |
| `undo()`, `redo()`, `focus()` | |
| `getState()` | `{ tool, shapeKind, selectMode, primary, secondary, brushSize, mirrorX, mirrorY, pixelPerfect, fillMode, shapeFilled, brushShape }`, or `null` until the initial load settles. |
| `setTool(tool)` | Select a tool by id (`pencil`, `eraser`, `fill`, `picker`, `line`, `rect`, `ellipse`, `select`, `wand`, `move`, `hand`). |
| `setColor(hex, which?)` | Set the `primary` (default) or `secondary` color. |
| `setBrushSize(size)` | Brush size in pixels (1–64). |
| `setToolOptions(options)` | Set any of `mirrorX`, `mirrorY`, `pixelPerfect`, `shapeFilled` (booleans), `fillMode` (`"area"` or `"everywhere"`) and `brushShape` (`"square"` or `"round"`). Keys left out keep their value. Throws `RangeError` for an unknown key or value and `TypeError` for a wrong type; nothing changes when it throws. |
| `setLocale(locale)` | `Promise<boolean>`: show another [language](#language) without remounting. A language tag, or `null` to follow the browser. Resolves `true` once it shows, `false` if its catalog could not be loaded (the editor keeps its language and says so) or a newer call won. |
| `locale` | The language the editor shows (`"en"`, `"pt-BR"`, …), or `""` before it is mounted. Read-only; the `locale` attribute and `setLocale()` change it. |
| `getController()` | `Promise<HostEditorController>`: the [host controller](#8-host-controller) for this mount. Resolves after `ready`. |

The setters throw `InvalidStateError` (a `DOMException`) when called before `ready` resolves, and `RangeError` (or `TypeError` for a malformed hex color) for invalid input. Nothing changes when they throw.

### Errors

`ImageLoadError`, `ProjectFormatError`, `MemoryBudgetError` and `EditRefusedError` are exported from the package entry for `instanceof` checks. `EditRefusedError.reason` is a typed `Refusal` (`{ code, message, address? }`). It is thrown when a host policy refuses an element method, for example `open()` when the document is fixed, or `setTool()` for a tool the policy does not allow. `ready` rejects with `ImageLoadError` or `ProjectFormatError` when the initial `image` or `project` cannot be opened, and with an `AbortError` when the element is removed before it finishes loading.

### Events

| Event | `detail` | When |
|---|---|---|
| `ready` | — | UI loaded, initial document open. |
| `save` | `SaveResult & { waitUntil(promise) }` | User saved and no `onSave` option was given (requires `save-label`). Pass a promise to `waitUntil` to show the saving state; a rejection is shown to the user and the document stays dirty. |
| `dirtychange` | `{ dirty: boolean }` | Unsaved flag flipped. |
| `documentchange` | — | The document was replaced (new, open, project load). |
| `persistrequest` | `{ reason: "hidden" \| "pagehide" \| "freeze" }` | The page is being hidden, unloaded (or stored in the back/forward cache) or frozen while the document has unsaved changes (`dirty`). Store the work now instead of after a debounce, which a hidden or frozen page may never reach: start the write (for example from `getProject()` or the controller's `capture()`) without waiting for it. Sent synchronously from the browser's event, once per departure: again only after the page shows again, or when the work changed since. A host that marks its saves (`markSaved()`, `acknowledgeSaved()`) gets it only while something is unsaved. |
| `localechange` | `{ locale: string, choice: string \| null }` | The editor's [language](#language) changed: after `setLocale()`, the `locale` attribute or a pick in the language menu. `locale` is the language now shown; `choice` is the language asked for, or `null` when the editor follows the browser. Not sent for the language it starts in. |
| `close` | — | The user closed the editor (`closable`): Close, or `requestClose()`, after any unsaved-changes prompt was answered. |
| `error` | the error | The editor chunk failed to load, or the initial `image`/`project` could not be opened (`ready` rejects with the same error). |

## 4. Options — `PixelEditorOptions`

| Option | Type | Default |
|---|---|---|
| `image` | `ImageSource` | — |
| `project` | `Blob \| string \| object` | — (takes precedence over `image`) |
| `width`, `height` | `number` (1–4096) | 32 |
| `palette` | `string[]` (hex) | built-in 24-color palette |
| `title` | `string` | `"Untitled"` |
| `theme` | `"dark" \| "light" \| "auto"` | `"dark"` |
| `themeMenu` | `boolean` | `false` — offer View → Theme (Match system, Light, Dark), which sets the element's `theme` attribute; pass `true` only when the host has no theme setting of its own, and observe the attribute to keep the choice (the standalone app does both) |
| `locale` | `string` (language tag) | — the editor's [language](#language); left out, it follows the browser's languages |
| `languageMenu` | `boolean` | `false` — offer a language picker at the root of the Main menu, above Help; pass `true` only when the host has no language setting of its own, and keep the pick from `localechange` (the standalone app does both) |
| `onLocaleChange` | `(locale: string, choice: string \| null) => void` | — the `localechange` event as a callback |
| `chrome` | `"full" \| "minimal" \| "none"` | `"full"` |
| `renderer` | `"auto" \| "canvas2d" \| "webgl2" \| "webgpu"` | `"auto"` — render backend preference, read at mount. `auto` uses WebGL 2 when the browser has it with hardware acceleration (not software rendering), the document fits its maximum texture size and the page budget allows; else Canvas 2D. `auto` never uses WebGPU: it runs only when asked for by name. An explicit value falls back down WebGPU → WebGL 2 → Canvas 2D, and accepts software rendering for the backend it names. WebGPU is created asynchronously: until its device is ready (about 80–150 ms the first time on a page) the next backend of the chain draws, then WebGPU swaps in without a blank frame and the stand-in is freed. The active backend is published as `data-renderer` on the editor's `.stage` element (diagnostic, not a stable API) and may change at run time: a lost GPU context or device, a too-large document or a screen larger than the GPU's texture or drawing-buffer limit demotes to the next backend; a restore (WebGL 2), a new device (WebGPU, at most twice), or a document or screen that fits again promotes back. A page shown again, and an editor scrolled back into view, draw their first frame with Canvas 2D and take WebGL 2 back right after it. For tests and support, the page URL parameter `?pixiful-renderer=<value>` overrides the option for every editor on the page; a `pixiful-renderer` entry in `localStorage` replaces only `auto` (or a missing option), so a host's explicit choice wins over it. See "Render backends" below |
| `displayVersion` | `string` | `pixifulVersion` — version shown in Help |
| `hostBuildDetails` | `readonly string[]` | — optional public build details appended when copying the version in Help |
| `hostBuildDetailsPosition` | `"before" \| "after"` | `"after"` — where to place the host lines when copying Help details |
| `saveLabel` | `string` | `"Save"` with `onSave`, else `"Save project"` (the Save icon's accessible name and tooltip) |
| `onSave` | `(r: SaveResult) => void \| Promise<void>` | — (without it, Save downloads the project file; `projectDownload: false` then hides the button) |
| `onSaveStart` | `() => void` | — called synchronously when a user-initiated save starts, inside the click's user activation (e.g. to open `showSaveFilePicker`) |
| `saveButton` | `boolean` | `true` — show the Save button, the top-right bar's primary icon button, whenever saving is possible (with `onSave`, or as a project download unless `projectDownload` is `false`); in a host session it requests the host's save; ⌘/Ctrl+S and the Document menu still save |
| `projectDownload` | `boolean` | `true` — show "Download project file" in Main when the host supplies `onSave` and allows export; without `onSave`, `false` also hides the Save button, which would download that file. It does not touch the Export dialog, which offers a Pixiful project and an Aseprite sprite for every document that is not host-owned while the `export` policy allows it |
| `fullscreen` | `"editor" \| "page" \| false` | `"editor"` — Enter/Exit full screen in Main → View fills the editor element; `"page"` fills the whole page (the standalone app); `false` leaves the row out. Shown only where the browser allows full screen (not iPhone Safari, nor an iframe without `allow="fullscreen"`). In F11 browser full screen the row reads Exit full screen and names the key, because pages cannot leave it. Chromium asks to hold Esc to leave page full screen, so Esc still closes menus |
| `imageDownload` | `{ prepare(signal): HostImageDownload \| Promise<HostImageDownload> }` | Opt in to preview and download one host-supplied image from the interactive Export command. Set before mounting. |
| `documentMenuItems` | `() => Array<{ label, run, disabled?, section?, icon? }>` | — extra main-menu rows, read each time the menu opens. Use `section: "app"` for Help submenu actions. An omitted icon uses the ellipsis. |
| `recovery` | `RecoveryProvider` | — shared Recover work chooser. Provide cached metadata via `list()` and exact-revision actions via `recover(id)` and optional `discard(id)`. Reject an action when the record changed or current work cannot be protected. Optional `preview(id, signal)` reads a small image for that exact revision. `savedAt` and `locale()` support compact local timestamps. Optional `blocked()` and `discardBlocked()` explain temporary unavailability. `description` adds context above the list, and `labels` overrides displayed strings. To show recovery attention in full chrome, flag eligible unseen entries with `attention`, provide `acknowledge(ids)` to mark the shown revisions as seen, and call `refreshRecoveryAttention()` after updating the host's cached entries. Optional `announced(ids)` receives the revisions the passive notice named. Flag those entries `quiet` to keep the badge without repeating the notice, for example on a later launch. While the page is hidden, the notice waits and neither callback runs. |
| `onClose` | `() => void` | — (no Close button without it). Close sits alone in its own bar at the top-right edge. With unsaved changes it first asks: Save (closes once the save succeeds; offered whenever saving is possible, even with `saveButton: false`), Don't save, or Keep editing; `onClose` runs only when the editor should close. |
| `closeLabel` | `string` | `"Close Pixiful"` (accessible name and tooltip) |
| `onChange` | `() => void` | — called after every edit/undo/redo; debounce before heavy work |
| `onDirtyChange` | `(dirty: boolean) => void` | — |
| `onDocumentChange` | `() => void` | — called when the document is replaced (new, open, project) |
| `historyLimitMB` | `number` | 128 |
| `ai` | `AiEditorOption \| false` | — or `false`: AI is off ([Turning AI off](#turning-ai-off)). Providers, key storage, limits and activity reports for the optional Generate tool; see [§9](#9-ai-providers-optional). Set before mounting. |

### Render backends

- **WebGL context budget.** All Pixiful editors on a page share one registry at `globalThis[Symbol.for("pixiful.webgl-contexts")]`, whatever bundle or version loaded them. It allows `budget` live WebGL contexts (default 2); editors past it draw with Canvas 2D. A hidden page, a disconnected editor and an editor with no size (`display: none` on it or an ancestor) hold none. The context of a removed editor is kept for up to 5 seconds, one per copy of Pixiful, for the next editor that mounts: it counts against the budget, the next editor takes it over in its slot, and any editor that needs a slot while the budget is spent frees it first; an editor mounted on a hidden page takes its context when the page shows. Browsers cap a page at about 16 WebGL contexts, host included, and evict the oldest, usually the host's: a host that keeps its own WebGL contexts can lower the budget before mounting editors, for example `(globalThis[Symbol.for("pixiful.webgl-contexts")] ??= { budget: 1, live: new Set(), backoff: false }).budget = 1`, or set `renderer: "canvas2d"`. After a WebGL context loss that Pixiful did not cause, the registry backs off: editors that never held a context use Canvas 2D until a lost context is restored and drawn with again, or for 60 seconds after the last loss. An editor that already had a context gets one again when the page shows or the element is re-inserted.
- **WebGPU device.** WebGPU editors share one `GPUDevice` per page, kept at `globalThis[Symbol.for("pixiful.webgpu-device")]` for every bundle or version of Pixiful, so they do not count against the WebGL budget and have no browser cap. Only `renderer: "webgpu"` uses it (`auto` never does): a host that uses many WebGL contexts itself (3D scenes, maps) can set `renderer: "webgpu"` to keep Pixiful off WebGL entirely once the device is ready (Canvas 2D, or a removed editor's spare WebGL context, stands in for the first frames). The device is requested with `powerPreference: "low-power"`, released at once when the page is hidden and no editor uses it, and after 10 s otherwise. WebGPU editors follow the WebGL rules for hidden pages, editors with no size and re-inserted elements: an editor that drew with WebGPU gets WebGPU back. A lost device demotes every editor on it to the next backend at once; each editor asks for a new device at most twice.
- **What differs by backend.** Exports, thumbnails, `sampleDisplay`, the eyedropper and every API read the JS composite and are identical. On screen, WebGL 2 and WebGPU map each device pixel to the document pixel hit testing uses at every zoom; Canvas 2D can show a neighbouring pixel at document pixel boundaries at fractional zoom. The GPU backends draw a translucent bed token over black and a translucent checker token over the bed; Canvas 2D on the transparent top canvas (used when WebGL 2 is allowed but stands down, and for an editor's first frame until WebGL 2 is promoted) lets the page show through a translucent bed. The default tokens are opaque and look the same on both. With a GPU backend, host overlays draw on a transparent canvas over the artwork ([host-controller.md](host-controller.md#48-viewport-hooks)), and screenshot tools that read canvases with `drawImage` or `toDataURL` may see only that overlay canvas.

### Language

The editor speaks English, Simplified Chinese (`zh-Hans`), French, German, Indonesian, Japanese, Korean, Brazilian Portuguese (`pt-BR`), Spanish and Turkish: the same ten languages, with the same ids, as PixelDoll.

- **A host passes its language in** with the `locale` option or attribute, and calls `setLocale()` when its own language changes. The editor shows the closest of its languages: `de-AT` shows German, `pt-PT` Brazilian Portuguese, `zh-CN` Simplified Chinese and so does `zh-TW` (there is no Traditional Chinese catalog, and its readers read Simplified far more easily than English), and a language it does not speak shows English.
- **Without a `locale`** the editor follows the browser's preferred languages, in their order.
- **The editor keeps its language to itself.** It sets `lang` on the container inside its own shadow root, never on the page; it reads and writes no storage; and every mounted editor has a language of its own, so two editors on one page may differ. Its catalogs and translation runtime are bundled into its own files: a host that uses the same library for itself (PixelDoll does) shares no state, no catalogs and no types with it.
- **Switching is live.** The document, the undo history, the selection, the view and the focus stay as they are; open panels and dialogs change in place.
- **English is in the editor's own file.** The AI tool's words are a second file per language, English included, requested with the tool, so an editor that never opens it never downloads them. Each other language is a file of its own, requested when it is first shown and before the editor is built, so the first paint is already in that language. If it cannot be fetched, the editor stays in the language it had and tells the person.
- **Host text is shown as given.** `saveLabel`, `closeLabel`, host tools, host chrome, `documentMenuItems` and `RecoveryProvider` labels are the host's own words in the host's own language. `saveLabel` and `closeLabel` may be functions, read again after a change of language.
- **Data is not translated.** Document titles, layer names, default names written into a document, exported files and the `label` of an undo step in the host API stay as they are; `Refusal.message` and error messages stay English for logs and hosts, and carry a `key` the editor translates where it shows them.
- **The language menu** (`languageMenu: true`) lists Automatic and the ten languages. The editor does not remember a pick: it reports it (`localechange`, `choice`) and the host stores it and passes it as `locale` next time. The standalone app keeps it in `localStorage` under `pixiful.locale` and sets its own `<html lang>`.

```js
editor.options = { locale: myApp.language };          // at mount
myApp.onLanguageChange((id) => editor.setLocale(id)); // later
```

## 5. `SaveResult`

```ts
interface SaveResult {
  png: Blob;            // flattened current frame
  gif: (() => Promise<Blob>) | null; // encodes the animation on demand, when there is more than one frame
  aseprite: () => Promise<Blob>; // encodes an .aseprite sprite on demand
  project: Blob;        // editable JSON (layers, frames, palette)
  width: number; height: number; frames: number; layers: number; title: string;
}
```

### Aseprite files

Pixiful opens and saves Aseprite sprites without adding Aseprite's tools. The codec loads only when a file needs it.

- **Opening** shows what Aseprite draws: every layer and frame, frame durations, layer opacity, blend modes and visibility, linked cels, tilemaps, z-index, and indexed or grayscale colors. Groups flatten into their layers; a cel shown at another z-index gets its own layer named like `body (z+1)`; a group Aseprite composes as one image (an experimental setting in Aseprite 1.3) becomes one layer. Reference layers open hidden.
- **Saving** writes the opened file back with everything Pixiful did not change copied byte for byte: groups, tags, slices, user data, tilesets, color profile and unchanged cels. An untouched file written by Aseprite 1.3 saves identically; older files are written in the current layout. A layer added inside a group stays in it; a cel split off by z-index goes back into its layer with the z-index that keeps it where it is shown. Tags and slices follow frames that are moved, duplicated or deleted, and slices follow canvas resizes and crops. Indexed and grayscale sprites stay that way while every color is in the palette; otherwise the file is saved as RGBA.
- **New drawings** save as RGBA sprites with their layers, frames, durations and opacity.
- The project file (`getProject()`) keeps the original Aseprite file, so an autosaved or recovered drawing still saves back to Aseprite in full.

Limits are listed in [known issues](../project/known-issues.md#aseprite-files).

## 6. Theming

Every visual token is a CSS custom property on the host, prefixed `--pixiful-`, so hosts can restyle without piercing the shadow root:

```css
pixiful-editor { --pixiful-accent: #ff375f; --pixiful-accent-fill: #c9184a; --pixiful-font: "Inter", sans-serif; }
```

The full token list is in [DESIGN.md](../../DESIGN.md). Theme changes (the `theme` attribute, or token changes followed by a theme change) apply at runtime without reloading.

The View menu lets users choose the editor theme (when `themeMenu` is `true`, as in the standalone app), a transparency background, and show pixel grid lines. The Canvas background submenu applies to the canvas, Layers and Animate thumbnails, Export preview, and color and opacity controls. Pixel grid lines are a canvas guide. These settings belong to the mounted editor instance and are independent of document history, exported pixels, and host saves. The `--pixiful-check-a` and `--pixiful-check-b` overrides set the shared colors in Match theme.

The Generate tool's canvas tag (what it changes and, while a run works, for how long) sits on the chrome's own plate. `--pixiful-ai-tag-background`, `--pixiful-ai-tag-color` and `--pixiful-ai-tag-shadow` restyle it; unset, it follows `--pixiful-surface-solid`, `--pixiful-label` and `--pixiful-shadow`.

## 8. Host controller

For apps with their own shell, storage and structure. The design, the feasibility probe and the full contracts are in [host-controller.md](host-controller.md).

```ts
const editor = await createPixelEditor(el, { chrome: "none" });
const ctl = await editor.getController();
const ids = ctl.load({
  width: 32, height: 32,
  layers: [{ key: "back" }, { key: "body" }, { key: "front" }],   // bottom → top
  frames: [{ key: "walk-1", duration: 120 }, { key: "walk-2", duration: 120 }],
  cels: [{ layer: "front", frame: "walk-1", x: 19, y: 9, width: 6, height: 13, data: rgba }], // native pixels + placement
});
ctl.setPolicy({ preset: "fixed-structure", writable: (a) => a.layerId !== ids.layers.body || "Body is reference only." });
```

### Lifecycle and state

| Member | Description |
|---|---|
| `load(input)` | Replaces the document with a host session. Validates everything first and throws `EditRefusedError` (nothing changes). Returns `{ sessionId, layers: {key → id}, frames: {key → id} }`. |
| `mapping()` | The key → id mapping of the current session. |
| `setPolicy(policy or null)` | Replaces the edit policy: `preset`, `capabilities`, `tools`, `writable(address)`, `preflight(proposal)`, `moveGroup(target)`. |
| `getState()` | Frozen snapshot: `target`, `displayFrameId`, `playing`, `tool`, `selectedTool` (before any held shortcut), `hostTool`, `presentation`, `layers`, `frames`, `capabilities`, `dirty`, `canUndo`/`canRedo` with labels, `token`, `sequence`, `zoom`. |
| `subscribe(fn)` | Ordered events, delivered in a microtask after each operation: `commit` (one per edit, Undo or Redo; with `origin`, `label`, `changes`, `token`), `preview`, `refused`, `cancelled`, `target`, `playback`, `view`, `tool`, `dirty`, `saved`, `save-requested` (the user pressed Save; the host saves), `onion-skin` (the user or `setOnionSkin` turned it on or off), `clip` (the active clip or the target's position in it changed: `{ key, occurrence }`), `document`, `disposed`. `playback` also carries `occurrence`, the clip position shown. New event types can be added before 1.0, so give an exhaustive `switch` a default branch. Returns an idempotent disposer. |
| `setTarget(address)`, `setTool(tool)` | Edit cursor and built-in tool. Both throw `EditRefusedError` for unknown addresses or disallowed tools. |
| `active` | `false` once the element was removed. Every method then throws `InvalidStateError`. |

### Source pixels and edits

| Member | Description |
|---|---|
| `readCel(address)` | Detached committed copy of a cel's native rectangle: `{ x, y, width, height, data, status, writable }`. `data` is straight-alpha RGBA, row-major, width × height × 4. `status` is `content`, `transparent` or `unallocated`. Returns `undefined` for unknown addresses. |
| `execute(command, expected?)` | `translate`, `write`, `draft`, `insert-frame`, `delete-frame` or `transaction`. Frame commands are not limited by the user's `frames` capability; preflight still runs. All-or-nothing; returns `{ ok: true, changed, token, sequence }` or `{ ok: false, reason }`. With `expected`, refused as `stale` unless the state still matches that token. |
| `getDraft(key)` | A host draft record (frozen JSON). |
| `undo()`, `redo()` | One shared timeline for pixels, structure and drafts. If something is live (a host gesture, a stroke, a floating block), `undo()` only cancels it and returns `{ ok: true, changed: false }`; the gesture gets `cancel("undo")` once. `redo()` does nothing while anything is live. |

### Saving

| Member | Description |
|---|---|
| `capture()` | Synchronous detached snapshot of committed pixels and draft records at one state, with its `token`. Throws `EditRefusedError` (`busy`) while a change is being checked or applied, as does `readCel()`. |
| `acknowledgeSaved(token)` | Marks exactly that state saved. Returns `saved` (`dirty` says whether newer edits remain), `superseded`, `stale-session`, `invalid` or `busy`. |
| `sameState(a, b)` | Whether two tokens name the same state. |

### View and hooks

| Member | Description |
|---|---|
| `documentToClient(p)`, `clientToDocument(p)` | Exact transform between document pixel edges and CSS client pixels. |
| `fit()`, `saveView()`, `restoreView(view)` | Fit, then park and restore target, zoom and pan. |
| `play()`, `pause()` | Playback moves the display cursor only. Pausing returns to the edit target. |
| `setOnionSkin(on)` | Shows neighbouring frames faintly under the frame being edited. Off by default; the session keeps the choice across a re-insert. `getState().onionSkin` reports it. |
| `setSaveControl({ visible?, label?, feedback?, detail? } or null)` | Customizes the editor's own Save button, which a host session shows by default (`visible: false` hides it). Save is an icon button: `label` is its accessible name and tooltip. `compactLabel` is accepted for compatibility and no longer shown. `feedback: "button"` shows saving, saved and failed on the button instead of as notices. In a host session it sends `save-requested`, like Ctrl/⌘+S and the Document menu's Save row. `null` returns to the default. Save is refused, with a notice, while a floating block overhangs its piece. |
| `setSaveState({ status, message? })` | `"saving"` marks Save `aria-disabled` and busy, shows a spinner on it, names it "Saving…" (with `feedback: "button"` it keeps its label) and stops further requests. `"saved"` and `"error"` show a notice (your message or a default) and enable Save for a retry. `"idle"` resets. A successful `acknowledgeSaved()`, a `load()` and disposal also return it to `"idle"`. |
| `setDisplay(source or null)`, `invalidateDisplay()` | Show a host picture (`render(frameId)` returning `{ width, height, data }`) instead of the source. The view is read-only by default. An optional `editable(target)` can return `{}` for source coordinates or `{ reflectX: { x, width } }` for horizontal reflection within the target's native bounds. A reflected Eyedropper samples the active source cel. Guide overlays and host gestures use visible coordinates. |
| `readDisplayCel(address)` | Copy canonical native RGBA for use by a custom renderer, including uncommitted draw and Move previews. Use `readCel()` for committed source pixels. |
| `addOverlay({ render }, { order })`, `invalidateOverlays()` | Passive drawing on the canvas in a saved context, using `documentToCanvas`. Returns a disposer. |
| `setInteraction(tool or null)` | One active host tool: `{ label, cursor?, begin(sample, ctx), hover?, keydown? }`. `begin` returns a gesture or nothing. A gesture gets `update(samples)` and exactly one `commit` or `cancel(reason)`. |
| `setHostTools([{ button, interaction }])` | Host tools in the native rail, compact dock and tools popover, after the built-in tools. `button`: `{ label, icon, key?, about? }`, where `icon` is SVG path data on a 24 × 24 grid. Pressing one (or its one-letter shortcut) is `setInteraction(interaction)`; it shows as pressed while active. At most eight; `[]` removes them. A shortcut the editor uses is refused. |
| `setHostChrome(chrome or null)` | Adds named native selectors, buttons, tool options, and status text to the editor workspace. See [Native host chrome](#native-host-chrome). |
| `dismissTransient()` | Dismisses the innermost native dialog or popover and restores focus. Returns `false` when none is open, so a host can then handle Back or exit. |
| `setClips(clips or null)` | Scopes the filmstrip, `,` and `.`, playback and onion skin to host clips: `{ key, name, occurrences: [{ frameId, alternateFrameId?, duration?, label? }] }`, with repeated frames allowed. An alternate frame lets a host retarget editing within the current occurrence while playback and filmstrip previews use the primary frame. When no registered clip is active, the filmstrip steps out of the way for the artwork. `null` restores the whole document. View state: `setClips` itself is not an Undo step and `load` clears clips, but frame insertions and deletions (user or host) change clips within their own Undo step. `getState().clips` reports them. |
| `setActiveClip(key or null, occurrence?)` | Makes a clip active and moves the target to a position in it (by default the target's own, or the first). `getState()` reports `activeClip`, `activeOccurrence` and `displayOccurrence`. `setTarget()` outside the clip ends it. |

An editable reflection maps coordinates to the canonical cel. Save, undo and host reads address
that cel. Hosts can store independent artwork for a reflected facing by keeping that ownership in
the saved document and consulting it in `editable(target)` after reopening.

### Native host chrome

Use `setHostChrome({ controls, timelineControls, fitLabel, renameLayers, toolOptions, status })` with full chrome. Each property is optional. `controls` appear in the top chrome. `timelineControls` replace the clip label and stay available when playback is collapsed or there is no active clip. Native selects use the longest choice when space allows. Set `renameLayers: false` when the host owns layer names. `fullscreen: { enterLabel, exitLabel }` localizes the Enter/Exit full screen row in Main → View. `paintPalette` overrides the visible paint choices and samples the active cel with the Eyedropper. It does not mutate the document palette or history. A localized `fitLabel` adds a persistent Fit button to the main toolbar. It recenters the artwork and restores fitted zoom, like pressing 0 or double middle-clicking the canvas. Use `onClose` and `setSaveControl()` for the editor's own Close and Save actions: Save is the primary icon in the top-right bar, and Close sits alone in its own bar at the right edge.

A control is either a native select with `{ id, kind: "select", label, value, options, onChange, disabled? }` or a button with `{ id, kind: "button", label, onClick, disabled?, pressed?, icon? }`. Select options have `{ value, label, disabled? }` and must have unique values. Buttons show their label and can include a stock editor icon (`IconName`). Set `pressed` for a toggle. Use plain text for labels and values.

Publish a fresh configuration to update the controls. Keep each group's IDs unique and reuse them across updates to preserve the controls and keyboard focus. Select values are controlled. After a change, republish with the accepted value. Callbacks may return promises and errors appear in the editor's notice.

`toolOptions: { tool?, controls?, details? }` applies while the matching built-in tool ID or host interaction object is active. Omit `tool` to match any host interaction. Controls appear with the active tool on wide hosts and in Tool options on compact hosts. The Tool options popover also shows `details`, an array of plain-text lines. Existing built-in options stay available.

Use `status: { text, tone?: "info" | "error" }` for an announced message beneath the workspace controls. Leave it out when the message is resolved. Chrome survives document loads on the same controller. Pass `null` to remove it, or publish afresh after the element reconnects and creates a new controller.

Refusal codes: `structure-fixed`, `cel-protected`, `tool-disabled`, `paste-disabled`, `export-disabled`, `display-read-only`, `replace-disabled`, `out-of-bounds`, `clipped`, `stale`, `unknown-address`, `duplicate-address`, `invalid-input`, `budget`, `busy`, `playback`, `preflight`, `no-session`, `disposed`.

In a host session, the user's Save never downloads a file or calls `onSave`: it emits `save-requested`. The policy's `preflight(proposal)` can read the proposed pixels with `proposal.readProposed(address)`.

## 9. AI providers (optional)

AI is off unless the host passes `ai`. With it, the editor shows a **Generate** tool at the end of the tool rail from the start (shortcut P) and an **AI** submenu in the Main menu. The user describes a picture; the result is previewed, snapped to the palette and kept as one undo step. Pixiful never runs a server and never stores keys itself: requests go from the browser to the provider you list, and keys go through your `AiStorage`. The design and the rules each provider must follow are in [ai-providers.md](ai-providers.md); embedding concerns (CSP, privacy, billing) are in the [embedding guide](../guides/embedding.md#ai-optional).

### Turning AI off

Leave out `ai`, or pass `ai: false` to say so in your code; both mean the same and nothing else turns AI on. The editor then shows no AI control, has no P shortcut or shortcut-sheet row, downloads no AI code, reads and writes no AI storage and makes no request to a provider, and no release will turn AI on by default. Provider addresses ship only in the `pixiful/ai` entries, so if you never import `pixiful/ai`, your build names no AI provider and `connect-src 'self'` will block any request to one. `test/e2e/ai.spec.ts` (AI off) and `npm run size` enforce this. One limit: the editor loads its AI interface with a fixed `import()`, so a bundler (Vite, webpack) still copies those unused files into your build output. Nothing requests them; leave `ai-*.js` out of a service worker's precache list ([known issues](../project/known-issues.md#known-limitations)).

The AI port is **experimental until 1.0**: names and shapes may still change in a minor release, and each change is listed in the release notes (see §7).

### `AiEditorOption`

`PixelEditorOptions.ai` is either an `AiOptions` object or a loader `{ load: () => Promise<AiOptions> }`. The editor tells them apart by shape: an object without `providers` and with a `load` function is a loader. The loader keeps provider code and your key store out of the first load: `load` runs the first time the user opens AI.

With either form, the Generate tool shows from the start. The editor loads no provider code and reads none of your storage for this. (Earlier builds had a `ready` hint; it is deprecated and ignored, and still type-checks so older hosts keep compiling.)

**No provider ready yet.** Picking Generate shows the usual bar, with the field and **Generate**, and a line that says what is missing: "Generate asks for an AI key first." for `auth: "key"` providers, or your own signed-out message for an `auth: "host"` provider with `signIn`. Pressing **Generate** with words in the field opens the **Generate with AI** key dialog, whose main button reads **Save and generate**: one press checks and saves the key, then runs those words once. Without words, Generate only opens the dialog. Cancel keeps the words and runs nothing. With only host providers, Generate calls your `signIn()` instead (one at a time); if a provider is ready once it settles, the words run. Enhance stays hidden until a provider is ready. If AI can't start (`load` or provider code fails), the bar says "AI couldn't start." with **Retry**.

**Main menu › AI.** After Palette: **Generate…** (P while Generate shows) selects the tool, and turns Use AI back on if it was off; **AI providers** (when a listed provider takes a key, and always in the loader form, which can't tell before `load`) opens the key dialog; and a **Use AI** checkmark ("On this device").

**Use AI is the user's off switch.** Unchecking it hides the Generate tool, frees P (a host tool may use it) and drops it from the shortcut sheet. The editor saves this itself, as `localStorage["pixiful-ai-off"] = "1"` (removed when turned back on), and reads it once, synchronously, at mount and only when `ai` is set. It is the one thing the editor stores on its own: a non-secret flag, kept out of `AiStorage` so the tool never flashes in and out at start and no provider code loads to decide. No option, `providers()`, key check or sign-in changes it; to keep AI from a user, leave out `ai`. It is shared by every Pixiful editor on the same origin in that browser profile, and an open editor picks up a change at its next start. If storage is blocked, the choice lasts for the page. A result that finishes while Use AI is off is kept without the "AI result ready" offer, and is there when Generate opens again. (A host settings hook for this was considered and deferred until a host asks.)

### `AiOptions`

| Field | Type | Meaning |
|---|---|---|
| `providers` | `AiProviderDefinition[]` or `() => AiProviderDefinition[]` | Required. The function form is read each time the AI interface opens or the menu renders; return `[]` to hide AI for now. Definitions whose `id` does not match `/^[a-z0-9-]{1,32}$/` are ignored. |
| `storage` | `AiStorage` | Where keys and AI preferences persist. Absent: memory only, for the life of this editor. |
| `allow.scopes` | `("create" \| "selection" \| "layer")[]` | What AI may change. Default all. The scope is inferred: `selection` when there is a selection, `layer` when the active cel has pixels, otherwise `create`. |
| `allow.commit` | `("new-layer" \| "replace" \| "frames")[]` | How a kept result may be committed. Default all three. A list without `"frames"` hides actions that return frames and refuses them before any request. Your edit policy still applies on top (for example `fixed-structure` refuses `new-layer`, and new frames need the policy's `frames` capability). |
| `allow.actions` | `boolean` | Whether provider-declared actions (the **More** list, for example Remove background) are offered. Default `true`. |
| `allow.model(providerId, model)` | `(string, AiModelInfo) => boolean` | Hides models from the picker and refuses them at run time. |
| `defaultModel` | `{ provider, model }` | The first choice when the user has no saved choice. |
| `notice` | `false \| string` | The first-run notice (below). `false` removes it; you show your own notice and terms. A string replaces Pixiful's generic paragraph in the key dialog and follows "Generating with {label}." in the first-run toast; the provider's own `notice` lines still follow it in the key dialog. |
| `onActivity(event)` | `(AiActivity) => void` | Lifecycle and provenance reports. Never receives keys or pixels. A throw is passed to `reportError` and ignored. |

**First-run notice.** Information, never a question: no dialog asks before a run. For `auth: "key"` the key dialog says: "Your prompt, any pictures you attach and the part of your drawing the request needs, which can include nearby pixels and other frames, go straight from this browser to **{origin}**. {label} bills your own account under its terms. Pixiful isn't affiliated with {label}." ("its terms" links to `links.terms` when given), and saving a checked key records the preference `notice:<id>` as `"1"`. A run with a provider (by `id`) whose notice isn't recorded starts at once and shows a toast once: "Generating with {label}. Your prompt, any pictures you attach and the part of your drawing the request needs go straight to {label}." with a Terms link for `auth: "key"`, or "Generating with {label}." plus your `notice` string for `auth: "host"` and `"none"`; then it records the preference.

### `AiProviderDefinition`

How a host or the app offers one provider. Plain data plus a lazy `connect`.

| Field | Meaning |
|---|---|
| `id` | Stable, `/^[a-z0-9-]{1,32}$/`. Keys and preferences are stored under it. |
| `label` | Shown in the picker, the notice and messages: "PixelLab", "PixelLab via PixelDoll". |
| `origin` | Shown in the notice: a host name such as `api.pixellab.ai`, or your app's name. |
| `auth` | `"key"`: the user pastes a key in the setup dialog, and `connect(key)` receives it. `"host"`: no key in the editor; `connect()` takes no argument, and your app supplies access: a key it already holds in the browser, or its own server. `"none"`: no key at all, for example a server on the user's own machine; `connect()` takes no argument. Only `"key"` providers appear in the setup dialog. The type is a union on `auth` (`AiKeyProviderDefinition` or `AiKeylessProviderDefinition`), so TypeScript checks `connect` against it. |
| `key` | `auth: "key"` only: `{ label?, getUrl?, format? }`. `getUrl` adds a "Get a key" link; `format` is a `RegExp` checked before the key check. |
| `links` | `{ terms?, privacy?, console? }`. Terms and Privacy show in the key dialog; `console` is offered when an account runs out of credit. |
| `notice` | Extra lines for the key dialog's notice. |
| `costLabel` | Replaces the cost line ("Billed by {label}"), for example "Uses Studio credits". |
| `costHint` | The price of a first run, before any model is listed, for example "≈ $0.006–0.02 per image". It shows, rounded and muted like the bar's price, after the key dialog's **Save and generate** ("Save and generate 1–2¢"). Leave it out when you cannot state a money price; the button then reads plain "Save and generate". |
| `tagline` | One line in the key dialog, for example "Made for pixel art". |
| `connect(key)` or `connect()` | Imports and constructs the provider (`Promise<AiProvider>`). It must not make network requests. `auth: "key"`: called on first use and cached per key. `"host"` and `"none"`: called again for every run and every time the editor lists models, so read your app's credentials there as they are now; a run keeps the provider it started with, so its job polls and cancel use the access that started it. Signed out, throw `new AiError("auth", "<what to do>")`: the editor shows your words. |
| `signIn()` | `auth: "host"` only, optional. Opens your app's own sign-in. The editor offers it as **Sign in** next to an `auth` failure, and and when **Generate** is pressed while only host providers are listed and one is signed out (`connect` fails with `auth`); the words in the field then run once a provider is ready. Return a promise that settles when your sign-in closes, signed in or not: the editor then reads the providers again. |

`pixiful/ai` exports three factories that return definitions:

| Factory | Options | Notes |
|---|---|---|
| `pixelLab()` | `{ baseURL? }` | PixelLab's pixel-art models and actions (Remove background, Convert to pixel art, Make it move, Turn to 8 directions and more). |
| `openAi()` | `{ baseURL?, id?, label?, models?, auth? }` | GPT Image, or an OpenAI-compatible service (below). |
| `gemini()` | `{ baseURL? }` | Gemini image models. The key goes in the `x-goog-api-key` header, never the URL. |

Every `baseURL` must be `https://`, or `http://` on `localhost`, `127.0.0.1` or `[::1]`; anything else throws when the definition is created, because the key would travel in clear text. A query, a fragment or credentials in it also throw. The origin shown before the first send is the base URL's host.

**OpenAI-compatible services.** `openAi({ baseURL, id, label, models? })` sends the same Images API requests to another service. Give it its own `id` and `label` (without a `label` it is named by the base URL's host); the OpenAI links, key format and notice line are left out, and cost notes say "Billed by {label}". The model list is every id the service's `GET /models` returns, or the `models` you pass (ids, or `{ id, ...AiModelInfo overrides }`, for example `{ id: "flux", label: "Flux", maxCount: 4 }`); OpenAI's own model list is never offered for such a service, and a failed list is reported. With `models` given, the key check doesn't need `GET /models`: a service without it is accepted, while a rejected key is still reported. Models whose id starts with `gpt-image-` get the GPT Image fields (`quality`, `background`, `output_format`, `image[]`) and sizes; any other model gets `size: "1024x1024"`, `response_format: "b64_json"` and a single `image` field for edits, and edits without a mask (`edit: "source"`) unless you override it.

Compatible means compatible with the OpenAI **Images API** (`/images/generations` and `/images/edits` under `baseURL`, and `GET /models`). Services that make images through chat completions or another path don't fit; OpenRouter, for example, isn't supported this way (its image endpoint is `/api/v1/images`, and its `GET /models` lists every chat model), so write a provider for it instead (§9). For a server that takes no key, such as one on the user's own machine, pass `auth: "none"` with the `baseURL`: the setup dialog is skipped and no `Authorization` header is sent. `auth: "none"` without a `baseURL` throws.

```ts
openAi({ baseURL: "http://localhost:8080/v1", id: "local", label: "LocalAI", models: ["sdxl"] });
openAi({ baseURL: "http://127.0.0.1:7860/v1", id: "my-sd", label: "My SD", models: ["sdxl"], auth: "none" });
```

General image models (`kind: "image"`) are converted to pixels by the editor: it keys out a plain background when transparency is wanted, resamples to the target size and snaps to the palette. Sources larger than 1024 pixels on a side are box-downscaled (each box keeps its most common color) before the built-in OpenAI and Gemini adapters and the AI SDK bridge send them.

### `AiStorage`

Your key and preference store. Every method may return a promise.

| Member | Meaning |
|---|---|
| `getKey(providerId)` | The saved key, or `null`. |
| `setKey(providerId, key, persistence)` | Called after the key passes its check. `persistence` is `"session"` or `"device"`. If it throws, the dialog says the key was accepted but couldn't be saved here (code `unavailable`), and the key isn't used. |
| `removeKey(providerId)` | Called by Remove in the key dialog. |
| `persistence` | The choices the key dialog offers; the first is the default. With both, a "Remember on this device" checkbox appears, checked when `"device"` is first. With one, the dialog states how long the key is kept. Default `["session"]`. |
| `getPreference(name)`, `setPreference(name, value)` | Optional. Non-secret names: `model` (`"<provider>/<model>"`), `notice:<providerId>`, `palette` (`"keep"` or `null`), `tier:<providerId>` and `prompts` (the last 20 prompts sent, as a JSON array of strings). `prompts` holds the person's own words: store it no more durably than keys, or not at all. Without them, preferences last for the life of the editor. |

The editor holds keys only in memory, inside the connected provider, and drops them when the element is destroyed. They never enter the project, exports, autosave, URLs or `onActivity`.

### `AiProvider`

What `connect` returns. Core decides *what* to make (scope, size, source pixels, mask, background, palette); the provider decides *how* (endpoint, padding, encoding, polling).

| Member | Meaning |
|---|---|
| `models(ctx)` | The models offered, as `AiModelInfo` data (static, or a free read). Must not bill. `ctx` is `AiReadContext`, `{ signal, fetch }`: use `ctx.fetch`, the editor's fetch, for the read (tests inject one) and honor `ctx.signal`. |
| `verify?(ctx)` | Optional free key check (`ctx` as for `models`), run by **Check** in the key dialog. Resolve with `{ summary? }` (for example "$24.21 credits") or throw an `AiError` with code `"auth"`. After a `network` failure, the editor calls it once to tell a bad key from a dropped connection. |
| `run(request, ctx)` | The paid call. Resolve with `AiResult` (`images`, and optional `model`, `cost`, `warnings`, `sentPrompt`). Honor `ctx.signal`, cancel remote jobs when it aborts, and never retry a submit. |
| `enhance?(request, ctx)` | Optional: **Enhance prompt**, one short paid call that rewrites `request.prompt` with more detail and makes no picture. `request` is what Generate would send now (art, box, frames and pictures included). `ctx` is `AiEnhanceContext`: `{ signal, fetch, codec, maxLength }`, `maxLength` being the most characters wanted. Resolve with `{ prompt, cost? }`; the editor cleans it to one line and trims anything past `maxLength` at a sentence, clause or word. Without `enhance` the button doesn't show. Which requests it serves is the data's `enhance` (below). |

`AiModelInfo` describes a model: `id`, `label`, `description?`, `kind` (`"pixel"` for a real pixel grid, `"image"` for a general model), `edit` (`"none"`, `"source"` or `"mask"`), `transparency?` (`"native"` or `"none"`, default `"none"`), `palette?` (`"enforce"`, `"hint"` or `"none"`, default `"none"`), `limits?` and `editLimits?` (largest create and edit window in document pixels; larger requests are refused before any call), `maxCount?` (images per call, default 1), `maxPromptLength?` (default 1000), `actions?`, `options?` (advanced settings shown behind Options), `costHint?` (display text only), `timeoutMs?` (default 120 000) and `attachments?` (pictures it takes beside the prompt: `max` per request kind `"create"`, `"layer"` or `"selection"` with words, `wordless?` the same with an empty prompt where it differs, `roles?: { scopes, look, content, editsFrom? }` kinds where each picture is a look or content with the most of each (`content` a number or one per kind; on an edit only from `editsFrom` pictures, the first then a look and the rest content unless chosen), `as?: { all?, look?, content?, kinds?, wordless? }` the word or two each sent picture's chip shows (by role, else by kind, with an empty prompt where it differs), `note?` one sentence shown on pictures an edit can't use, `efforts?` when the provider's models are efforts in listed order, so the editor may move up to one that uses the pictures; a model without it gets none), `enhance?` (`AiEnhanceInfo { scopes?, costHint? }`: Enhance prompt serves this model's own requests, only the request kinds in `scopes` when given; needs the provider's `enhance`) and `tiers?` (up to three `AiTierInfo { label, model?, options?, costHint? }`, cheapest first: the editor's one Fast / Better / Best control; a tier runs another of the provider's models or this one with option values, and tiers that run the same thing for a request show as one choice; absent: no control). An `AiActionInfo` adds a one-shot action under **More**, with its `input` (`"none"`, `"image"` or `"frames"`), `prompt` (`"required"`, `"optional"` or `"none"`), `output` (`"image"` or `"frames"`) and optional `size`, `limits`, `options`, `costHint`, `timeoutMs` and `maxPromptLength` (overrides the model's). `group` (`"Fix"`, `"Redraw"` or `"Frames"`) places it in the More list; `commit: "new-layer"` makes Keep default to a new layer, added on top of the stack. `palette: "keep"` marks an action whose colors are the result (a normal map, a chosen number of colors): the editor never snaps it to the palette and hides its Colors choice, and the palette is always sent so the action can use it. Other results are snapped to the palette plus the colors already in the art that was sent, so the person's own colors stay. An `AiOptionInfo` (`id`, `label`, `type`, and optional `choices`, `min`, `max`, `step`, `default`, `hint`) may set `when: { option, values }` to show only while another option of the same model or action has one of `values`; an older editor shows it always. An image action that takes no words and has no options runs on one press; any other shows its options and runs with Generate. `insert: "between"` (input and output `"frames"`) sends only the current frame and the next one as `frames` and inserts the result frames between them; it is refused on the last frame unless it sends an attached picture to end on (then `frames` is the current frame alone). `pictures?: { max, use, as? }` lets an action take the first `max` attached pictures (`use` says what for, `as` names it on the chip); `enhance?` (`AiEnhanceInfo`) offers Enhance prompt for the action's words. `perFrame?: true` makes each new frame its own paid run, counted by its `frames` option, for the price shown and the timeout. For other input `"frames"` actions, `AiRequest.current` is the index in `frames` of the frame the person is on.

`AiRequest` carries `model`, `prompt`, `action?`, `size`, `source?` (straight RGBA, exactly `size`), `mask?` (one byte per pixel, 1 = may change; sent only to `edit: "mask"` models), `frames?`, `background` (`"transparent"` or `"opaque"`), `palette?` (`{ colors: "#rrggbb"[], strict }`), `count`, `current?` (see above), `options?` and `attachments?` (pictures the person attached, `{ image: AiRaster, role?: "look" | "content", note?: string }`, `note` being the person's caption of at most 120 characters, sent as the picture's own description where the endpoint has one and as a "Picture: …" line after the prompt elsewhere, only those the model's `attachments` take for the request's kind, words and roles, or an action's `pictures`; a request with pictures the model takes without words may have an empty prompt; session-only, never saved). There is no operation field: no `source` means create, `source` means edit, and `action` names a declared action. The Generate tool asks for one image per run; **Try another** runs again.

**Forward compatibility.** The editor hides any model, action or option whose enum-typed fields (`kind`, `edit`, `transparency`, `palette`; an action's `input`, `prompt`, `output`, `insert`, `size`, `palette`; an option's `type`) hold a value it doesn't know, and any definition with an unknown `auth`. A provider written for a newer Pixiful therefore offers fewer choices in an older one instead of breaking it; give such a provider at least one model this version understands.

Each `AiOutputImage` is `{ image: Blob | AiRaster, fit?: "exact" | "resample" | "subject", seed? }`; a returned `seed` is recorded in the kept result's provenance. Without `fit`, the editor treats the image as `"exact"` when it already has the target size and resamples it otherwise; say `"resample"` explicitly for a general model that may happen to return the target size, and `"subject"` for something new drawn on a larger canvas than asked for (core keys out its background and fits the subject, rather than cropping the center). Core clips every result to the mask, so a provider that cannot honor a mask can ignore it.

`AiRunContext` gives every run what `AiReadContext` gives `models` and `verify`, plus a codec and progress:

- `signal`: aborts on Stop, on the model's timeout and when the editor is destroyed;
- `fetch`: use it instead of the global (tests inject a fake);
- `codec`: `png(raster, { scale?, pad? })` (nearest-neighbor scale, then centered on a transparent pad), `maskPng(mask, { change: "white" | "transparent", scale?, pad? })`, `base64(blob)` (no `data:` prefix), `blob(base64, type?)`, `decode(blob)` and `crop(raster, x, y, w, h)`;
- `progress({ stage, queuePosition?, etaSeconds?, fraction? })`, with `stage` one of `"sending"`, `"queued"`, `"running"` and `"receiving"`.

### Errors: `AiError` and `isAiError`

Throw `new AiError(code, message, { status?, retryAfterMs?, detail? })` from `pixiful/ai` or `pixiful/ai/http`. `isAiError(e)` is duck-typed on `name === "AiError"` plus string `code` and `message`, so a provider can throw a plain object of that shape without importing anything.

Codes: `auth`, `forbidden`, `quota`, `rate-limit`, `refused`, `too-large`, `unsupported`, `invalid`, `network`, `timeout`, `cancelled`, `unavailable` and `bad-response`. The editor shows its own plain message for each code, naming the provider (for example "Your Acme account is out of credit…"). For `unsupported`, `too-large`, `invalid`, `refused`, `quota`, `forbidden` and `unavailable`, a non-empty `message` is shown instead (redacted, first line only, cut to about 200 characters; markup is ignored), because the provider can often say exactly what to change ("Rotate works on up to 128×128 pixels.", or why a job failed); keep it to one short sentence the person can act on, and leave it empty (`""`) to get the standard text. Raw provider text belongs in `detail` (clipped to 500 characters), which appears only behind **Details**; for the other codes the message also goes there. For a provider with `auth: "host"` or `"none"`, an `auth` message is shown too (there is no key to check; say how to sign in again), and the editor offers no **Fix key** button. A code this version doesn't know (from a newer Pixiful) becomes `unavailable`, with the original code at the start of `detail`, so `onActivity` only ever sees the codes listed here. Anything else a provider throws is classified: an `AbortError` becomes `cancelled` (or `timeout`), a `TypeError` becomes `network` and anything else becomes `unavailable`. The key is redacted from every message, detail and warning. Paid calls are never retried automatically.

Text a provider supplies is shown as plain text and bounded: model, action and option labels at 60 characters, descriptions, hints and notice lines at 300, warnings at 200, and taglines, origins, cost text and account summaries at 100, cut with "…". Control and bidirectional control characters become spaces. `key.getUrl` and every `links` entry must start with `https://`; other links are dropped. A progress `fraction` is clamped to 0–1.

### `AiActivity`

`onActivity` receives, in order for each run:

| `type` | Fields |
|---|---|
| `start` | `runId`, `provider`, `model`, `scope`, `action?` |
| `result` | `runId`, `images`, `cost?`, `warnings` |
| `error` | `runId`, `code`: an `AiError` code, or a core refusal (`stale`, `policy`, `memory`, `busy`, `empty`) |
| `cancel` | `runId` (the user pressed Stop, or the editor closed) |
| `commit` | `runId`, `mode` (`new-layer`, `replace` or `frames`), `layerId`, `frameIds`, `label` (the undo label) and `provenance` |

An **Enhance prompt** call (a paid rewrite of the words) reports `start`, then `result` (with `images: 0` and its `cost`), `error` or `cancel`, each with `enhance: true`; it never commits. `provenance` is `{ provider, model, prompt, sentPrompt?, action?, seed?, cost?, createdAt }`. Requests refused before they start (limits, `allow`, a run already in progress) show a message and emit nothing. Undo of a kept result arrives through the normal editor events and the controller's `commit` feed, not through `onActivity`.

### Examples

**Built-in providers with the user's own key**, stored by the host:

```ts
import { createPixelEditor } from "pixiful";
import type { AiStorage } from "pixiful/ai";

const prefix = "myapp:ai:";
const storage: AiStorage = {
  persistence: ["session", "device"],          // "Remember on this device", unchecked by default
  getKey: (id) => sessionStorage.getItem(prefix + "key:" + id) ?? localStorage.getItem(prefix + "key:" + id),
  setKey(id, key, persistence) {
    this.removeKey(id);
    (persistence === "device" ? localStorage : sessionStorage).setItem(prefix + "key:" + id, key);
  },
  removeKey(id) {
    sessionStorage.removeItem(prefix + "key:" + id);
    localStorage.removeItem(prefix + "key:" + id);
  },
  getPreference: (name) => localStorage.getItem(prefix + name),
  setPreference: (name, value) => (value === null ? localStorage.removeItem(prefix + name) : localStorage.setItem(prefix + name, value)),
};

const editor = await createPixelEditor(container, {
  ai: {
    load: async () => {
      const { pixelLab, openAi, gemini } = await import("pixiful/ai");
      return { providers: [pixelLab(), openAi(), gemini()], storage };
    },
  },
});
```

**A key your app already holds** (`auth: "host"`). An app that keeps the user's provider key in the browser, with its own sign-in, passes the key to a built-in adapter, so the editor asks for no key. No server is involved; requests go from the browser to the provider:

```ts
import { AiError, pixelLab, type AiProviderDefinition } from "pixiful/ai";

const lab = pixelLab();
const myLab: AiProviderDefinition = {
  id: lab.id, label: lab.label, origin: lab.origin, ...(lab.links && { links: lab.links }),
  auth: "host",
  // Called for every run and model list: the key as your app holds it now.
  connect: async () => {
    const key = account.key();                                  // your app's own sign-in state
    if (!key) throw new AiError("auth", "Connect PixelLab to generate.");
    return lab.connect(key);
  },
  signIn: () => account.openSignIn(),                           // a promise that settles when it closes
};

await createPixelEditor(container, { ai: {
  providers: [myLab],                                           // or () => (account.key() ? [myLab] : []) to hide AI while signed out
  onActivity: (e) => { if (e.type === "error" && e.code === "auth") account.markRejected(); },
} });
```

**Access that changes.** The editor follows your app's access without a refresh call:

- *Sign-out, or another account* (in this tab or another): the next run and the next model list call `connect` again and get the current key. A run already sent finishes on the access that started it: it is paid for, and its result stays the person's.
- *A key the provider rejects*: the run fails with `auth`. The card says your provider's message, or "{label} needs you to sign in again.", with **Sign in** when you give `signIn`. `onActivity` reports `{ type: "error", code: "auth" }`, so your app can mark the key as rejected in its own interface.
- *Short-lived tokens*: `connect` is async, so await a fresh token there; every run gets one. A provider you write can also fetch a token for each request in its own `run`.
- *Spend and approval*: `onActivity` reports the cost of each result and failed paid run (`cost`) with its `runId`. To approve or cap spending before a paid call, wrap the provider's `run` and throw an `AiError` (for example `"quota"` with your own words) instead of calling it.

**A provider your server runs** (`auth: "host"`). The key stays on your server, and you can restrict what AI may do and record what was kept:

```ts
import { AiError, type AiProviderDefinition } from "pixiful/ai";

const studio: AiProviderDefinition = {
  id: "studio",
  label: "Studio AI",
  origin: "studio.example.com",
  auth: "host",
  costLabel: "Uses Studio credits",
  connect: async () => ({
    models: async ({ signal, fetch }) => (await fetch("/api/ai/models", { signal })).json(),   // AiModelInfo[]
    async run(req, ctx) {
      const { source, mask, frames, ...rest } = req;
      const body = new FormData();
      body.append("request", JSON.stringify(rest));
      if (source) body.append("source", await ctx.codec.png(source));
      if (mask) body.append("mask", await ctx.codec.maskPng(mask, { change: "white" }));
      ctx.progress({ stage: "running" });
      const res = await ctx.fetch("/api/ai/run", { method: "POST", body, signal: ctx.signal });
      if (res.status === 402) throw new AiError("quota", "Your Studio plan is out of AI credits. Top up in Studio › Billing.", { status: 402 });
      if (!res.ok) throw new AiError("unavailable", "", { status: res.status, detail: await res.text() });
      return { images: [{ image: await res.blob(), fit: "resample" }] };
    },
  }),
};

await createPixelEditor(container, {
  ai: {
    providers: [studio],
    allow: { scopes: ["create", "selection"], commit: ["new-layer"], actions: false },
    notice: false,                             // your app already showed its own terms
    onActivity(e) {
      if (e.type === "commit") void fetch("/api/ai/provenance", { method: "POST", body: JSON.stringify(e.provenance) });
    },
  },
});
```

### Writing a provider: `pixiful/ai/http`

Third-party providers can use the transport the built-in adapters use. `pixiful/ai/http` exports:

| Export | What it does |
|---|---|
| `http(o, url, r?)` | One request with safe defaults (no cookies, no cache, redirects refused, no referrer). `o` is `{ fetch, key?, mapError? }`; `r` is `{ method?, headers?, json?, form?, signal?, credentials?, as? }`. Resolves `{ status, body }` with the parsed JSON of a 2xx reply, or, with `as: "blob"`, with the reply as a `Blob` (an image on a CDN, raw PNG bytes; an empty body throws `bad-response`). `credentials: "same-origin"` sends the page's cookies to its own origin, for a host provider whose session is a cookie; the default `"omit"` never does. Otherwise throws an `AiError` from the status (401 `auth`, 402 `quota`, 403 `forbidden`, 413 `too-large`, 429/529 `rate-limit`, other 4xx `invalid`, else `unavailable`), with an empty message, the reply's text in `detail`, Retry-After in `retryAfterMs`, and the `key` redacted. `mapError(body, init)` can return a better `AiError` first; pass `init` straight to `fail()`. |
| `poll({ signal, read, settled, tick?, cancel, first?, max?, retries? })` | Polls a paid job: waits 2 s, then ×1.5 up to 8 s; retries a failed read (network or `unavailable`) up to 3 times; on abort calls `cancel()` once and throws `cancelled`. |
| `sleep(ms, signal)` | Resolves after `ms`, or throws `cancelled` when the signal aborts. |
| `fail(code, message?, init?)` | `new AiError(code, message ?? "", init)`: an empty message means "show the standard text". |
| `AiError`, `isAiError`, `redact(text, key?)` | As above; `redact` removes the key and common secret shapes. |

```ts
import type { AiProvider } from "pixiful";
import { fail, http, poll, type HttpOptions } from "pixiful/ai/http";

interface Job { id: string; status: "running" | "done" | "failed"; images?: string[] }

export function jobsProvider(api: string, key: string): AiProvider {
  const auth = { authorization: `Bearer ${key}` };
  return {
    models: () => [{ id: "sprite", label: "Sprite", kind: "pixel", edit: "none" }],
    async run(req, ctx) {
      // Always the editor's fetch (ctx.fetch), never the global one: hosts and tests inject it.
      const o: HttpOptions = { fetch: ctx.fetch, key, mapError: (_body, init) => (init.status === 402 ? fail("quota", "", init) : undefined) };
      const { body } = await http<Job>(o, `${api}/jobs`, { headers: auth, json: { prompt: req.prompt }, signal: ctx.signal });
      const job = await poll({
        signal: ctx.signal,
        read: async () => (await http<Job>(o, `${api}/jobs/${body.id}`, { headers: auth, signal: ctx.signal })).body,
        settled: (j) => j.status !== "running",
        cancel: () => http(o, `${api}/jobs/${body.id}`, { method: "DELETE", headers: auth }),
      });
      if (job.status === "failed" || !job.images?.length) throw fail("bad-response");
      return { images: job.images.map((b64) => ({ image: ctx.codec.blob(b64) })) };
    },
  };
}
```

This example and the provider written from scratch below are compiled by `npm run typecheck` (`test/types/third-party-providers.ts`); keep them in step.

The helpers make no assumptions about the provider: no label, no message table. The subpath is about 1.9 KiB gzip and shares its chunk with the built-in adapters.

**A Vercel AI SDK image model.** The bridge is structural: Pixiful never imports the SDK. Given a model, the key stays in your SDK instance, so the definition is `auth: "host"`. It accepts image model specification `v2` to `v4`; for any other version the definition is still created, and connecting fails as `unsupported` ("This AI SDK image model uses spec v5. Update Pixiful."), so only that provider is affected.

```ts
import { createOpenAI } from "@ai-sdk/openai";
import { fromAiSdkImageModel } from "pixiful/ai/ai-sdk";

// Never ship your own organization's key to visitors' browsers. Either let each
// user paste their own key, or point the SDK at your own proxy that holds the key.
const openai = createOpenAI({ baseURL: "https://my-app.example/api/openai/v1", apiKey: "unused" });
const gptImage = fromAiSdkImageModel(openai.image("gpt-image-2"), {
  id: "sdk-openai",
  label: "GPT Image (AI SDK)",
  origin: "api.openai.com",
  model: { description: "General images, converted to pixels" },
});

await createPixelEditor(container, { ai: { providers: [gptImage] } });
```

The bridge sends the nearest common aspect ratio (1:1, 2:3, 3:2, 3:4, 4:3, 4:5, 5:4, 9:16, 16:9 or 21:9), never the raw document size. For a model that takes exact sizes, pass `size: (target) => \`${w}x${h}\`` to choose the size yourself; the bridge then sends `size` and no ratio. Sources over 1024 pixels on a side are box-downscaled first. v3 and v4 models receive the source as a PNG file and can edit; v2 models can only create. Set `mask: "white"` or `"transparent"` only when you know the model's mask convention. `providerOptions` passes through. Results are resampled by the editor, warnings are shown, and token usage is reported as cost. The SDK's own retries do not apply, because the bridge calls `doGenerate` directly. The SDK does its own fetching, so Pixiful's request hygiene (no cookies, no referrer, redirects refused) does not apply to it; configure the SDK if you need that.

**Each user's own key through the AI SDK.** Pass a function instead of a model, and the definition is `auth: "key"`: the user pastes a key in AI providers, and the function builds the model from it when the provider connects. Give `origin` (required here, because the model doesn't exist yet), and optionally `key` (`label`, `getUrl`, `format`) and `links`. There is no free key check, so a wrong key shows up on the first run. Any AI SDK image provider whose API allows browser requests (CORS) works this way.

```ts
import { createFal } from "@ai-sdk/fal";

const fal = fromAiSdkImageModel((key) => createFal({ apiKey: key }).image("fal-ai/flux/schnell"), {
  id: "fal",
  label: "fal",
  origin: "fal.run",
  key: { label: "API key", getUrl: "https://fal.ai/dashboard/keys" },
});
```

**A third-party provider from scratch.** No dependency on the SDK or on Pixiful's adapters; only `AiError` is imported, and even that is optional (`pixiful/ai/http`, above, saves the status mapping and redaction):

```ts
import { AiError, type AiProviderDefinition } from "pixiful/ai";

export function acmePixels(): AiProviderDefinition {
  return {
    id: "acme",
    label: "Acme Pixels",
    origin: "api.acme.example",
    auth: "key",
    key: { label: "API key", getUrl: "https://acme.example/keys" },
    links: { terms: "https://acme.example/terms", privacy: "https://acme.example/privacy" },
    connect: async (key) => {
      const api = "https://api.acme.example/v1";
      const auth = { authorization: `Bearer ${key}` };
      return {
        models: () => [{
          id: "sprite-1", label: "Sprite", kind: "pixel", edit: "source", transparency: "native",
          palette: "hint", limits: { maxWidth: 128, maxHeight: 128 }, costHint: "≈ $0.01 per image",
        }],
        async verify({ signal, fetch }) {
          // Always the editor's fetch, never the global one: hosts and tests inject it.
          const res = await fetch(`${api}/account`, { headers: auth, signal });
          if (res.status === 401) throw new AiError("auth", "Acme didn't accept the key.", { status: 401 });
          return { summary: `${(await res.json()).credits} credits` };
        },
        async run(req, ctx) {
          ctx.progress({ stage: "sending" });
          const res = await ctx.fetch(`${api}/generate`, {
            method: "POST",
            headers: { ...auth, "content-type": "application/json" },
            body: JSON.stringify({
              prompt: req.prompt, width: req.size.width, height: req.size.height,
              image: req.source && (await ctx.codec.base64(await ctx.codec.png(req.source))),
              transparent: req.background === "transparent", colors: req.palette?.colors,
            }),
            signal: ctx.signal,                // Stop, timeout and destroy abort the request
          });
          if (res.status === 402) throw new AiError("quota", "", { status: 402 });            // standard text
          if (res.status === 429) throw new AiError("rate-limit", "", { status: 429 });
          if (!res.ok) throw new AiError(res.status >= 500 ? "unavailable" : "invalid", "", { status: res.status, detail: await res.text() });
          ctx.progress({ stage: "receiving" });
          const out = await res.json();       // { png: base64, seed }
          return {
            images: [{ image: ctx.codec.blob(out.png, "image/png"), fit: "exact", seed: out.seed }],
            cost: { units: { amount: 1, unit: "generations" } },
          };
        },
      };
    },
  };
}
```

A provider that runs a long remote job reports `{ stage: "queued", queuePosition }` and `{ stage: "running", fraction }` while it polls, and sends its cancel request when `ctx.signal` aborts. A working host provider with no network is in [`examples/ai-host/`](../../examples/ai-host/).

## 7. Stability

The public contract is this document plus the exported TypeScript types. Exception: the AI port (§9: `PixelEditorOptions.ai`, the `Ai*` types and the `pixiful/ai`, `pixiful/ai/http`, `pixiful/ai/pixellab`, `pixiful/ai/openai`, `pixiful/ai/gemini` and `pixiful/ai/ai-sdk` subpaths) is **experimental until 1.0**: it may change in a minor release, always with a note in the release notes. Anything under `chunks/`, `ui/`, `editor/` and `io/` in `dist/` is internal and may change in any release. The project format carries a version number; newer editors open older projects, and older editors refuse newer projects with a clear message.
