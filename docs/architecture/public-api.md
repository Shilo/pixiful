# Public API

Package name `pixiful`, installed from GitHub (`npm install github:Shilo/pixiful#vX.Y.Z` for a pinned release). ESM only, with zero runtime dependencies. See [installing and updating Pixiful](../project/releasing.md#installing-and-updating-pixiful).

| Entry | Size (gzip) | Contents |
|---|---|---|
| `pixiful` | ≈3.0 KiB with its shared error chunk | `editImage`, `createPixelEditor`, `definePixelEditor`, `PixelEditorElement`, error classes, types (including the host controller types). Loads the editor chunk (≈62 KiB, plus `core.js`) on first use, and the host controller chunk (≈8 KiB) only on `getController()`. |
| `pixiful/core` | ≈16 KiB | DOM-free engine: `PixelDocument`, raster functions, history, selection, project (de)serialisation, `encodeGif`, checked edits (`translateCels`, `writeCels`, `setDrafts`) and edit policy (`fixedStructure`). Works in workers and Node. |

Sizes are checked by `npm run size` against the [performance budget](../performance/performance-budget.md).

Project files from `pixiful/core`:

| Function | Result |
|---|---|
| `serializeProject(doc)` | The project as a `ProjectFile` object. |
| `projectToJSON(doc)` | The project as one JSON string. |
| `projectToBlob(doc)` | The same bytes as `projectToJSON`, as an `application/json` Blob built from parts, so a large project never exists as one string. `getProject()` and Save use it. |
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
| `save-label` | Shows a save button with this label and enables the `save` event. |
| `closable` | Shows a close button that fires `close`. |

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
| `refreshRecoveryAttention()` | Updates the recovery badges and passive notice after host recovery metadata changes. |
| `dirty` | `true` when there are unsaved changes. |
| `info` | `{ width, height, layers, frames, dirty, title, format }` or `null` before ready. `format` is `aseprite` after opening an Aseprite file, otherwise `pixiful`. |
| `undo()`, `redo()`, `focus()` | |
| `getState()` | `{ tool, shapeKind, selectMode, primary, secondary, brushSize, mirrorX, mirrorY, pixelPerfect, fillMode, shapeFilled, brushShape }`, or `null` until the initial load settles. |
| `setTool(tool)` | Select a tool by id (`pencil`, `eraser`, `fill`, `picker`, `line`, `rect`, `ellipse`, `select`, `wand`, `move`, `hand`). |
| `setColor(hex, which?)` | Set the `primary` (default) or `secondary` color. |
| `setBrushSize(size)` | Brush size in pixels (1–64). |
| `setToolOptions(options)` | Set any of `mirrorX`, `mirrorY`, `pixelPerfect`, `shapeFilled` (booleans), `fillMode` (`"area"` or `"everywhere"`) and `brushShape` (`"square"` or `"round"`). Keys left out keep their value. Throws `RangeError` for an unknown key or value and `TypeError` for a wrong type; nothing changes when it throws. |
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
| `close` | — | Close button pressed (`closable`). |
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
| `chrome` | `"full" \| "minimal" \| "none"` | `"full"` |
| `renderer` | `"auto" \| "canvas2d" \| "webgl2" \| "webgpu"` | `"auto"` — render backend preference, read at mount. `auto` uses WebGL 2 when the browser has it with hardware acceleration (not software rendering), the document fits its maximum texture size and the page budget allows; else WebGPU when the browser has a hardware (not fallback) adapter; else Canvas 2D. An explicit value falls back down WebGPU → WebGL 2 → Canvas 2D, and accepts software rendering for the backend it names. WebGPU is created asynchronously: until its device is ready (about 80–150 ms the first time on a page) the next backend of the chain draws, then WebGPU swaps in without a blank frame and the stand-in is freed. The active backend is published as `data-renderer` on the editor's `.stage` element (diagnostic, not a stable API) and may change at run time: a lost GPU context or device, a too-large document or a screen larger than the GPU's texture or drawing-buffer limit demotes to the next backend; a restore (WebGL 2), a new device (WebGPU, at most twice), or a document or screen that fits again promotes back. For tests and support, the page URL parameter `?pixiful-renderer=<value>` overrides the option for every editor on the page; a `pixiful-renderer` entry in `localStorage` replaces only `auto` (or a missing option), so a host's explicit choice wins over it. See "Render backends" below |
| `displayVersion` | `string` | `pixifulVersion` — version shown in Help |
| `hostBuildDetails` | `readonly string[]` | — optional public build details appended when copying the version in Help |
| `hostBuildDetailsPosition` | `"before" \| "after"` | `"after"` — where to place the host lines when copying Help details |
| `saveLabel` | `string` | `"Save"` |
| `onSave` | `(r: SaveResult) => void \| Promise<void>` | — (button hidden without it) |
| `onSaveStart` | `() => void` | — called synchronously when a user-initiated save starts, inside the click's user activation (e.g. to open `showSaveFilePicker`) |
| `saveButton` | `boolean` | `true` — show the Save button when `onSave` is set; ⌘/Ctrl+S and the Document menu still save |
| `projectDownload` | `boolean` | `true` — show "Download project file" in Main when the host supplies `onSave` and allows export |
| `fullscreen` | `"editor" \| "page" \| false` | `"editor"` — Enter/Exit full screen in Main → View fills the editor element; `"page"` fills the whole page (the standalone app); `false` leaves the row out. Shown only where the browser allows full screen (not iPhone Safari, nor an iframe without `allow="fullscreen"`). In F11 browser full screen the row reads Exit full screen and names the key, because pages cannot leave it. Chromium asks to hold Esc to leave page full screen, so Esc still closes menus |
| `imageDownload` | `{ prepare(signal): HostImageDownload \| Promise<HostImageDownload> }` | Opt in to preview and download one host-supplied image from the interactive Export command. Set before mounting. |
| `documentMenuItems` | `() => Array<{ label, run, disabled?, section?, icon? }>` | — extra main-menu rows, read each time the menu opens. Use `section: "app"` for Help submenu actions. An omitted icon uses the ellipsis. |
| `recovery` | `RecoveryProvider` | — shared Recover work chooser. Provide cached metadata via `list()` and exact-revision actions via `recover(id)` and optional `discard(id)`. Reject an action when the record changed or current work cannot be protected. Optional `preview(id, signal)` reads a small image for that exact revision. `savedAt` and `locale()` support compact local timestamps. Optional `blocked()` and `discardBlocked()` explain temporary unavailability. `description` adds context above the list, and `labels` overrides displayed strings. To show recovery attention in full chrome, flag eligible unseen entries with `attention`, provide `acknowledge(ids)` to mark the shown revisions as seen, and call `refreshRecoveryAttention()` after updating the host's cached entries. |
| `onClose` | `() => void` | — (button hidden without it) |
| `closeLabel` | `string` | `"Close editor"` (accessible name and tooltip) |
| `onChange` | `() => void` | — called after every edit/undo/redo; debounce before heavy work |
| `onDirtyChange` | `(dirty: boolean) => void` | — |
| `onDocumentChange` | `() => void` | — called when the document is replaced (new, open, project) |
| `historyLimitMB` | `number` | 128 |

### Render backends

- **WebGL context budget.** All Pixiful editors on a page share one registry at `globalThis[Symbol.for("pixiful.webgl-contexts")]`, whatever bundle or version loaded them. It allows `budget` live WebGL contexts (default 2); editors past it draw with Canvas 2D (or WebGPU in `auto`, where available). A hidden page, a disconnected editor and an editor with no size (`display: none` on it or an ancestor) hold none. The context of a removed editor is kept for up to 5 seconds, one per copy of Pixiful, for the next editor that mounts: it counts against the budget, the next editor takes it over in its slot, and any editor that needs a slot while the budget is spent frees it first; an editor mounted on a hidden page takes its context when the page shows. Browsers cap a page at about 16 WebGL contexts, host included, and evict the oldest, usually the host's: a host that keeps its own WebGL contexts can lower the budget before mounting editors, for example `(globalThis[Symbol.for("pixiful.webgl-contexts")] ??= { budget: 1, live: new Set(), backoff: false }).budget = 1`, or set `renderer: "canvas2d"`. After a WebGL context loss that Pixiful did not cause, the registry backs off: editors that never held a context use Canvas 2D until a lost context is restored and drawn with again, or for 60 seconds after the last loss. An editor that already had a context gets one again when the page shows or the element is re-inserted.
- **WebGPU device.** WebGPU editors share one `GPUDevice` per page, kept at `globalThis[Symbol.for("pixiful.webgpu-device")]` for every bundle or version of Pixiful, so they do not count against the WebGL budget and have no browser cap. Editors past the WebGL budget use it in `auto`; a host that uses many WebGL contexts itself (3D scenes, maps) can set `renderer: "webgpu"` to keep Pixiful off WebGL entirely once the device is ready (Canvas 2D, or a removed editor's spare WebGL context, stands in for the first frames). The device is requested with `powerPreference: "low-power"`, released at once when the page is hidden and no editor uses it, and after 10 s otherwise. WebGPU editors follow the WebGL rules for hidden pages, editors with no size and re-inserted elements: an editor that drew with WebGPU gets WebGPU back. A lost device demotes every editor on it to the next backend at once; each editor asks for a new device at most twice.
- **What differs by backend.** Exports, thumbnails, `sampleDisplay`, the eyedropper and every API read the JS composite and are identical. On screen, WebGL 2 and WebGPU map each device pixel to the document pixel hit testing uses at every zoom; Canvas 2D can show a neighbouring pixel at document pixel boundaries at fractional zoom. The GPU backends draw a translucent bed token over black and a translucent checker token over the bed; Canvas 2D on the transparent top canvas (used when WebGL 2 is allowed but stands down, and for an editor's first frame until WebGL 2 is promoted) lets the page show through a translucent bed. The default tokens are opaque and look the same on both. With a GPU backend, host overlays draw on a transparent canvas over the artwork ([host-controller.md](host-controller.md#48-viewport-hooks)), and screenshot tools that read canvases with `drawImage` or `toDataURL` may see only that overlay canvas.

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

The View menu lets users choose a transparency background and show pixel grid lines. The Background submenu applies to the canvas, Layers and Animate thumbnails, Export preview, and color and opacity controls. Pixel grid lines are a canvas guide. These settings belong to the mounted editor instance and are independent of document history, exported pixels, and host saves. The `--pixiful-check-a` and `--pixiful-check-b` overrides set the shared colors in Match theme.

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
| `execute(command, expected?)` | `translate`, `write`, `draft` or `transaction`. All-or-nothing; returns `{ ok: true, changed, token, sequence }` or `{ ok: false, reason }`. With `expected`, refused as `stale` unless the state still matches that token. |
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
| `setSaveControl({ visible?, label?, compactLabel? } or null)` | Shows the editor's own Save button (no `onSave` needed). Supply a localized `compactLabel` for narrow layouts. The full label remains the accessible name and tooltip. In a host session it sends `save-requested`, like Ctrl/⌘+S and the Document menu's Save row. `null` returns to the `onSave` default. Save is refused, with a notice, while a floating block overhangs its piece. |
| `setSaveState({ status, message? })` | `"saving"` disables Save, shows "Saving…" and stops further requests. `"saved"` and `"error"` show a notice (your message or a default) and enable Save for a retry. `"idle"` resets. A successful `acknowledgeSaved()`, a `load()` and disposal also return it to `"idle"`. |
| `setDisplay(source or null)`, `invalidateDisplay()` | Show a host picture (`render(frameId)` returning `{ width, height, data }`) instead of the source. The view is read-only by default. An optional `editable(target)` can return `{}` for source coordinates or `{ reflectX: { x, width } }` for horizontal reflection within the target's native bounds. A reflected Eyedropper samples the active source cel. Guide overlays and host gestures use visible coordinates. |
| `readDisplayCel(address)` | Copy canonical native RGBA for use by a custom renderer, including uncommitted draw and Move previews. Use `readCel()` for committed source pixels. |
| `addOverlay({ render }, { order })`, `invalidateOverlays()` | Passive drawing on the canvas in a saved context, using `documentToCanvas`. Returns a disposer. |
| `setInteraction(tool or null)` | One active host tool: `{ label, cursor?, begin(sample, ctx), hover?, keydown? }`. `begin` returns a gesture or nothing. A gesture gets `update(samples)` and exactly one `commit` or `cancel(reason)`. |
| `setHostTools([{ button, interaction }])` | Host tools in the native rail, compact dock and tools popover, after the built-in tools. `button`: `{ label, icon, key?, about? }`, where `icon` is SVG path data on a 24 × 24 grid. Pressing one (or its one-letter shortcut) is `setInteraction(interaction)`; it shows as pressed while active. At most eight; `[]` removes them. A shortcut the editor uses is refused. |
| `setHostChrome(chrome or null)` | Adds named native selectors, buttons, tool options, and status text to the editor workspace. See [Native host chrome](#native-host-chrome). |
| `dismissTransient()` | Dismisses the innermost native dialog or popover and restores focus. Returns `false` when none is open, so a host can then handle Back or exit. |
| `setClips(clips or null)` | Scopes the filmstrip, `,` and `.`, playback and onion skin to host clips: `{ key, name, occurrences: [{ frameId, alternateFrameId?, duration?, label? }] }`, with repeated frames allowed. An alternate frame lets a host retarget editing within the current occurrence while playback and filmstrip previews use the primary frame. When no registered clip is active, the filmstrip steps out of the way for the artwork. `null` restores the whole document. View state: separate from Undo and cleared by `load`. |
| `setActiveClip(key or null, occurrence?)` | Makes a clip active and moves the target to a position in it (by default the target's own, or the first). `getState()` reports `activeClip`, `activeOccurrence` and `displayOccurrence`. `setTarget()` outside the clip ends it. |

An editable reflection maps coordinates to the canonical cel. Save, undo and host reads address
that cel. Hosts can store independent artwork for a reflected facing by keeping that ownership in
the saved document and consulting it in `editable(target)` after reopening.

### Native host chrome

Use `setHostChrome({ controls, timelineControls, fitLabel, renameLayers, toolOptions, status })` with full chrome. Each property is optional. `controls` appear in the top chrome. `timelineControls` replace the clip label and stay available when playback is collapsed or there is no active clip. Native selects use the longest choice when space allows. Set `renameLayers: false` when the host owns layer names. `fullscreen: { enterLabel, exitLabel }` localizes the Enter/Exit full screen row in Main → View. `paintPalette` overrides the visible paint choices and samples the active cel with the Eyedropper. It does not mutate the document palette or history. A localized `fitLabel` adds a persistent Fit button to the main toolbar. It recenters the artwork and restores fitted zoom, like pressing 0 or double middle-clicking the canvas. Use `onClose` and `setSaveControl()` for the editor's own Close and Save actions.

A control is either a native select with `{ id, kind: "select", label, value, options, onChange, disabled? }` or a button with `{ id, kind: "button", label, onClick, disabled?, pressed?, icon? }`. Select options have `{ value, label, disabled? }` and must have unique values. Buttons show their label and can include a stock editor icon (`IconName`). Set `pressed` for a toggle. Use plain text for labels and values.

Publish a fresh configuration to update the controls. Keep each group's IDs unique and reuse them across updates to preserve the controls and keyboard focus. Select values are controlled. After a change, republish with the accepted value. Callbacks may return promises and errors appear in the editor's notice.

`toolOptions: { tool?, controls?, details? }` applies while the matching built-in tool ID or host interaction object is active. Omit `tool` to match any host interaction. Controls appear with the active tool on wide hosts and in Tool options on compact hosts. The Tool options popover also shows `details`, an array of plain-text lines. Existing built-in options stay available.

Use `status: { text, tone?: "info" | "error" }` for an announced message beneath the workspace controls. Leave it out when the message is resolved. Chrome survives document loads on the same controller. Pass `null` to remove it, or publish afresh after the element reconnects and creates a new controller.

Refusal codes: `structure-fixed`, `cel-protected`, `tool-disabled`, `paste-disabled`, `export-disabled`, `display-read-only`, `replace-disabled`, `out-of-bounds`, `clipped`, `stale`, `unknown-address`, `duplicate-address`, `invalid-input`, `budget`, `busy`, `playback`, `preflight`, `no-session`, `disposed`.

In a host session, the user's Save never downloads a file or calls `onSave`: it emits `save-requested`. The policy's `preflight(proposal)` can read the proposed pixels with `proposal.readProposed(address)`.

## 7. Stability

The public contract is this document plus the exported TypeScript types. Anything under `chunks/`, `ui/`, `editor/` and `io/` in `dist/` is internal and may change in any release. The project format carries a version number; newer editors open older projects, and older editors refuse newer projects with a clear message.
