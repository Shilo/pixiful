# AI generation: codebase integration map

Research for the board cards "Add an AI prompt surface to the editor", "Let the host choose the AI provider" and "Publish the AI provider notice before the first request". This page maps where a lazy-loaded, multi-provider AI feature (PixelLab first) attaches to the current source. Every reference is `path:line` at commit `24057bf` (branch `claude/ai-integration-research-6b818e`). Line numbers drift; search for the quoted symbol if one no longer matches.

Sizes in §1 were measured in this worktree with `npm run build:lib && npm run size` on 6 December 2026.

---

## 0. Summary for the implementer

| Need | Use | Where |
|---|---|---|
| Commit generated pixels as **one undoable new layer** | `ed.commitFloating()`, then `doc.batch(label, () => { const l = doc.addLayer(name, index); doc.writeCels([{ layerId: l.id, frameId, x, y, width, height, data }], { label, origin: "user" }); })`, then set `ed.activeLayerId = l.id` and emit `state` | `src/core/document.ts:1041` (`batch`), `:432` (`addLayer`), `:915` (`writeCels`); pattern in `src/host/controller.ts:563` |
| **Replace the selected region** as one undo step | `doc.beginEdit(layerId, frameId, label)`, write through `selection.mask`, `edit.touch(selection.bounds)`, `edit.commit()` | Copy `Editor.deleteSelection`, `src/editor/editor.ts:1396-1412` |
| Read the selection mask | `editor.selection` (`Selection \| null`), fields `mask: Uint8Array` (document-sized, 1 = selected), `bounds: Rect`, `width`, `height` | `src/editor/editor.ts:133`, `src/core/selection.ts:5-11` |
| Quantize / snap to palette | `medianCut(colors, max)` (exported), nearest-color is private | `src/core/gif.ts:229`, `:283` |
| PNG in / out | `decodeImage(Blob)` → `PixelBuffer`; `encodePng(PixelBuffer)` → `Blob` | `src/io/browser.ts:27`, `:73` |
| Lazy chunk boundary | `await import("../ai/ai-sheet.js")` from the workspace on first open, like the GIF encoder | Pattern at `src/ui/workspace.ts:4622-4625` |
| Host passes providers | New `PixelEditorOptions.ai` (object, like `recovery`), optional controller method later | `src/types.ts:75-141` (`recovery` at `:132`) |

There is **no** existing "paste or import as new layer" path. `Editor.paste` writes into the active layer as a floating block (`src/editor/editor.ts:1450-1479`); `addLayer` is only called from `Editor.addLayer` (`src/editor/editor.ts:1502-1509`), the Shift+N shortcut (`src/ui/workspace.ts:1563`) and the Layers panel action (`src/ui/workspace.ts:3631`). The combined step is new code.

---

## 1. Build and lazy loading

### 1.1 How the library splits today

`vite.lib.config.ts:19-31`:

- Three entries: `index: "src/index.ts"`, `core: "src/core/index.ts"`, `version: "src/version.ts"` (`:20`). ES only (`:21`).
- `entryFileNames: "[name].js"`, `chunkFileNames: "chunks/[name]-[hash].js"` (`:29-30`). A dynamically imported module becomes `dist/chunks/<module-name>-<hash>.js`.
- `minify: { codegen: true }` (`:28`), `sourcemap: "hidden"` (`:18`), CSS template literals minified by `scripts/minify-css.mjs` (`:10`).
- No `manualChunks`; splitting comes only from `import()`.

Existing dynamic imports (all of them):

| Site | Loads | Chunk |
|---|---|---|
| `src/element.ts:91` | `./ui/mount.js` (whole editor + UI) | `chunks/mount-*.js` |
| `src/ui/workspace.ts:4624` | `../io/gif-encode.js` (GIF worker wrapper, inline `?worker&inline` at `src/io/gif-encode.ts:7`) | `chunks/gif-encode-*.js` |
| `src/ui/workspace.ts:4989` | `../host/controller.js` | `chunks/controller-*.js` |
| `app/main.ts:214`, `:253` | core/project, selection, io/browser (recovery preview) | app-only |

Current build output (`npm run build:lib`):

```
dist/index.js                         6.76 kB │ gzip:  2.65 kB
dist/core.js                         48.11 kB │ gzip: 16.74 kB   (shared: mount imports it statically)
dist/chunks/mount-*.js              288.69 kB │ gzip: 84.64 kB
dist/chunks/controller-*.js          27.01 kB │ gzip:  8.45 kB
dist/chunks/gif-encode-*.js           4.98 kB │ gzip:  2.29 kB
```

`npm run size`:

```
ok   Loader entry: 2.86 KiB of 3.00 KiB target
OVER Editor chunk: 82.19 KiB of 65.00 KiB target (+17.19 KiB)
OVER First interaction (aggregate): 101.26 KiB of 84.00 KiB target (+17.26 KiB)
ok   GIF encoder module (gif-encode) stays out of the initial graph
```

The editor is **already over** its soft targets by about 17 KiB (`docs/performance/performance-budget.md:5` says targets are soft; `:13-14` define them). Any AI byte in the mount chunk adds to an existing overrun, so the AI code must be lazy.

### 1.2 How `scripts/size-check.mjs` measures

- `staticSpecifiers` / `staticImports` parse `import … from "…"` in minified output (`scripts/size-check.mjs:20-22`); `dynamicImports` parses `import("…")` (`:23`).
- `graph(entry)` follows **static** imports only (`:26-31`).
- Loader = `graph(dist/index.js)`; the editor chunk is the dynamic import of `index.js` whose name matches `/mount-/` (`:33-36`); first interaction = loader ∪ `graph(mount)` (`:37`).
- Budgets at `:41-45`. The only hard check besides `version.js` is "gif-encode not in the initial graph" (`:57-62`).

**Consequence:** a module reached from the mount chunk only through `import()` is automatically excluded from "Editor chunk" and "First interaction". Nothing has to be configured to exclude it. It is also not measured at all today.

To make the AI chunk visible and protected, add to `size-check.mjs`, after `:37`:

1. Find AI chunks: `dynamicImports(mount).filter((f) => /ai-/.test(f))`.
2. Report `sum(graph(aiChunk)) - shared with firstInteraction` as "AI sheet (lazy)" with its own soft target.
3. Enforce, like `gifInInitial` (`:57`): `[...firstInteraction].some((f) => /ai-/.test(f))` fails the build.

Name the lazy module so its chunk name is distinct, for example `src/ai/ai-sheet.ts` → `chunks/ai-sheet-<hash>.js`, and adapters `src/ai/ai-pixellab.ts`. A generic name such as `sheet.ts` or `index.ts` would produce an unrecognizable chunk name.

**Hoisting risk:** Rolldown moves a module into the static graph when both an eager and a lazy chunk import it. Helpers the AI code needs that are already in core (`medianCut`, `PixelBuffer`) or in the mount chunk (`decodeImage`, `encodePng`) cost nothing extra. A new helper imported by both eager code and AI code would land in the eager chunk. Keep every AI-only helper under `src/ai/` and import it only from there. The workspace may use `import type` from `src/ai/` freely (erased).

### 1.3 Library entry points and a subpath export

- `package.json` `exports` (`package.json` lines 38-52: `"."`, `"./core"`, `"./version"`, `"./package.json"`). Types come from `tsc -p tsconfig.build.json` (`rootDir: "src"`, declarations into `dist/` mirroring `src/`).
- `src/index.ts` re-exports the element, helpers, errors and **type-only** host API (`src/index.ts:14-30`). The loader must stay ≤3 KiB (currently 2.86 KiB), so the AI port should be exported as types only, the way `src/host/types.ts` is (its header comment, `src/host/types.ts:1-5`).

A subpath fits the existing pattern:

```jsonc
// package.json "exports"
"./ai/pixellab": { "types": "./dist/ai/ai-pixellab.d.ts", "import": "./dist/ai-pixellab.js" }
```

```ts
// vite.lib.config.ts:20
entry: { index: "src/index.ts", core: "src/core/index.ts", version: "src/version.ts", "ai-pixellab": "src/ai/ai-pixellab.ts" },
```

- `pixiful/ai/pixellab` gives hosts (PixelDoll) the first-party adapter as an ordinary import they can pass in, and the workspace can `import()` the same module for the standalone app. Rolldown emits it once as `dist/ai-pixellab.js`; the dynamic import points at it.
- A bare `pixiful/ai` subpath is only useful if it carries runtime code (for example a provider picker or a helper to build an "OpenAI-compatible" adapter). The port types belong in the root entry's type exports; a runtime `pixiful/ai` entry is optional.
- The adapter imports nothing from the editor. If it needs PNG or base64 helpers, give it its own tiny ones, or accept `Blob`s from the caller, so the entry stays standalone.
- `scripts/integration.mjs` installs the packed tarball into the example apps (`scripts/integration.mjs:25`, `:78`); add an import of the subpath there to prove the export resolves in a strict TypeScript consumer.

### 1.4 The standalone app build

`vite.app.config.ts:13-21` has no chunk configuration; dynamic imports in `app/main.ts` and `src/` become chunks in `dist-app/assets/`. The offline worker precaches **every file** in `dist-app` except `sw.js`, `og.png` and maps (`app/pwa-build.ts:18-25`). A lazy AI chunk therefore stays out of first interaction but is downloaded once when the PWA installs or updates. That is acceptable (offline guarantee), but report its size in the release notes.

---

## 2. Editor model

### 2.1 Reading state

| Value | Read with | Ref |
|---|---|---|
| Document | `editor.doc` (`PixelDocument`) | `src/editor/editor.ts:113` |
| Size | `doc.width`, `doc.height` | `src/core/document.ts:66-67` |
| Palette | `doc.palette: Color[]` (packed `0xAABBGGRR`) | `src/core/document.ts:70` |
| Palette the user actually paints with | `editor.paintPalette ?? doc.palette` (a host can override with `HostChrome.paintPalette`) | `src/editor/editor.ts:1052`, `src/ui/workspace.ts:2127-2129`, `src/host/types.ts:48` |
| Active layer | `editor.activeLayerId`, `editor.activeLayer` (name, visible, locked, opacity) | `src/editor/editor.ts:131`, `:313-315` |
| Edit frame | `editor.activeFrameId` | `src/editor/editor.ts:132` |
| Frame on screen (playback) | `editor.displayFrameId` | `src/editor/editor.ts:326` |
| Active cel pixels | `doc.peekCel(layerId, frameId)` (undefined if never drawn; does not allocate). Avoid `doc.cel()` for reads: it allocates and counts against the memory budget | `src/core/document.ts:210`, `:135` |
| A rectangle as RGBA bytes | `doc.readRect(layerId, frameId, rect, { committed?: true })` → `Uint8ClampedArray` | `src/core/document.ts:739` |
| Flattened frame | `doc.composite(frameId)` or `flattenFrame(doc, frameId, scale)` | `src/core/document.ts:255`, `src/core/export.ts:7` |
| Selection | `editor.selection: Selection \| null`; `mask: Uint8Array` of `width × height`, `bounds: Rect` | `src/editor/editor.ts:133`, `src/core/selection.ts:5-11` |
| Selected pixels only | `selection.extract(buffer)` → bounds-sized `PixelBuffer`, unselected pixels transparent | `src/core/selection.ts:69-80` |
| Floating block (move/paste in progress) | `editor.floating` (`{ buffer, mask, x, y, lifted }`) | `src/editor/editor.ts:34-42`, `:134` |
| Whether painting is allowed | `Editor.canPaint()` is **private** (playback, read-only display, host write policy, locked, hidden) | `src/editor/editor.ts:649-676` |
| Host policy | `doc.can(cap)`, `doc.requireCapability(cap)`, `doc.writeRefusal(l, f)`, `doc.writeBounds(l, f)` | `src/core/document.ts:314`, `:321`, `:333`, `:344` |

"Hidden" in the provider card means the selection is not part of any public API: `HostEditorState` has no selection field (`src/host/types.ts:184-227`) and the element has no getter. Inside the workspace (and any lazy chunk it hands the `Editor` to) it is an ordinary public field. v1 can use it directly; exposing it to hosts is a separate API decision.

Pixel format: `PixelBuffer.data` is a `Uint32Array` of `0xAABBGGRR`, which is the little-endian view of RGBA bytes (`docs/architecture/architecture.md:34`). `buffer.bytes()` gives RGBA bytes; `PixelBuffer.fromRGBA(w, h, bytes)` builds one (`src/core/buffer.ts:26`). `assertLittleEndian()` runs at mount (`src/ui/mount.ts:7`).

**Floating pixels are written into the cel buffer while they float** (`renderFloating`, `src/editor/editor.ts:1206-1228`). Before sampling the cel for a request, either call `editor.commitFloating()` or read with `doc.readRect(…, { committed: true })` (`src/core/document.ts:739-750`), or the request includes an unplaced paste.

### 2.2 History primitives

- `History.push` (`src/core/history.ts:122`) records an applied command; inside an open group it is collected instead (`:123-126`).
- `History.group(label, fn)` (`src/core/history.ts:158-191`): runs `fn`, records every pushed command as **one** entry, all or nothing (reverts on throw, `:163-167`), refuses a group larger than the whole budget (`:172-176`). It throws `HistoryBusyError` if `busy` (`:159`, `busy` at `:105`).
- `PixelDocument.batch(label, fn)` is the document wrapper (`src/core/document.ts:1041-1043`).
- Structural changes (`addLayer` and friends) go through `structural()` (`src/core/document.ts:410-430`): capability check, host preflight, **`settle()`** (`:304-309`), apply, push.
- `settle()` calls `beforeStructuralChange`, which the editor sets to "commit the open stroke and the floating block" (`src/editor/editor.ts:236-243`). Inside a group that commit would be **recorded into the group**. Always call `editor.cancelStroke()`/`commitFloating()` before opening the batch, so an unrelated pending move is its own undo step.
- `writeCels(writes, { label, origin })` (`src/core/document.ts:915-953`): validates addresses and write boundaries, checks the memory budget (`:934`), skips unchanged rectangles, refuses oversize history (`:949`), runs host preflight with the proposed pixels (`:951`), applies with before/after patches (`applyPatches`, `:955-982`). A cel the write allocated is released again on undo (`:964-971`). **`origin` defaults to `"host"`**; pass `origin: "user"` for a user action so the host's commit feed reports it correctly.
- `CelEdit` (`src/core/document.ts:1084`): `beginEdit` snapshots the cel; tools write `edit.buffer.data`, call `touch(rect)` (`:1130`) and `commit()` (`:1234`). Commit stores 32×32 tile patches, rechecks write policy and runs preflight; on refusal it restores and records nothing (`:1268-1280`). `cancel()` at `:1316`.

### 2.3 Commit generated pixels as one undoable new layer

No method does this today. Add one to `Editor` next to `addLayer` (`src/editor/editor.ts:1502`), or keep it in the lazy chunk if it needs nothing private:

```ts
/** Adds a layer above the active one holding `pixels` at (x, y): one undo step. */
addLayerWithPixels(name: string, pixels: PixelBuffer, x: number, y: number, label = name): Layer | null {
  const doc = this.doc;
  doc.requireCapability("layers");          // refuses in fixed-structure host sessions
  this.cancelStroke();
  if (!this.commitFloating()) return null;  // settle BEFORE the group (see 2.2)
  const r = clipRect({ x, y, w: pixels.width, h: pixels.height }, doc.width, doc.height);
  if (r.w < 1 || r.h < 1) return null;
  const data = new Uint8ClampedArray(r.w * r.h * 4);
  const view = new Uint32Array(data.buffer);
  for (let row = 0; row < r.h; row++) {
    const s = (r.y - y + row) * pixels.width + (r.x - x);
    view.set(pixels.data.subarray(s, s + r.w), row * r.w);
  }
  if (!view.some((c) => c >>> 24)) return null; // writeCels would skip it and leave a blank layer
  const frameId = this.activeFrameId;
  let layer!: Layer;
  doc.batch(label, () => {
    layer = doc.addLayer(name, doc.layerIndex(this.activeLayerId) + 1);
    doc.writeCels([{ layerId: layer.id, frameId, x: r.x, y: r.y, width: r.w, height: r.h, data }], { label, origin: "user" });
  });
  this.activeLayerId = layer.id;
  this.events.emit("state", undefined);
  return layer;
}
```

- The Undo row then reads "Undo <label>" (`src/ui/workspace.ts:3179`); the board card wants the layer named after the prompt, so pass a shortened prompt as both `name` and `label`.
- Undo removes the layer and its cel; `onDocChange` moves `activeLayerId` back to an existing layer (`src/editor/editor.ts:271-273`).
- `doc.addLayer(name, index)` already accepts a name (`src/core/document.ts:432`). Keep names unique the way `uniqueLayerName` does (`:1066-1070`) if two runs share a prompt.
- Refusals throw `EditRefusedError` (already reported through `doc.onRefusal` → editor `refused` event → toast). `MemoryBudgetError` can come from `writeCels` (`:934`). The batch reverts the added layer on either.
- For an animation, write one cel per frame in the same batch (one `writeCels` call accepts several writes).
- The host controller's `transaction` command is exactly this pattern for hosts (`src/host/controller.ts:563-568`, `applyOne` `:584-597`), except it cannot add layers.

### 2.4 Replace the selected region as one undo step

Mirror `deleteSelection` (`src/editor/editor.ts:1396-1412`), which already does "write through the mask, one step":

```ts
/** Replaces the selected pixels of the active cel with `pixels` (bounds-sized): one undo step. */
replaceSelection(pixels: PixelBuffer, label: string): boolean {
  if (this.stroking || !this.selection || !this.canPaint()) return false; // canPaint is private: this belongs in Editor
  if (!this.commitFloating()) return false;
  const s = this.selection;
  if (!s) return false;                  // committing an implicit transform clears it (editor.ts:1333)
  const b = s.bounds;
  const e = this.doc.beginEdit(this.activeLayerId, this.activeFrameId, label);
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const i = (b.y + y) * s.width + b.x + x;
    if (s.mask[i]) e.buffer.data[i] = pixels.data[y * b.w + x]!;
  }
  e.touch(b);
  e.commit();
  return !e.commitRefused;
}
```

- `beginEdit` refuses unwritable cels (`src/core/document.ts:1106-1107`); `commit` rechecks policy and runs host preflight. `touch` already confines pixels to a host write boundary (`:1133-1152`).
- Because `canPaint()` is private and also covers locked/hidden layers and playback, this method belongs in `Editor` (about 15 lines in the eager chunk) rather than in the lazy chunk.
- Alternative: `doc.writeCels` over `selection.bounds` after merging unselected pixels from `doc.readRect`. Same single step, but it stores full-rectangle patches instead of 32×32 tiles and skips the locked/hidden checks.
- For "replace into a new layer instead" (non-destructive inpaint), use §2.3 with `pixels` masked by the selection (`selection.extract`-style loop).

### 2.5 Floating paste and an on-canvas preview

How floating works:

- `paste(buf, at)` (`src/editor/editor.ts:1450-1479`): refuses without the Move tool or the `paste` capability (`:1452-1460`), checks `canPaint` (`:1461`), commits any previous block, **switches to the Move tool** (`:1464`), opens a `CelEdit` labelled "Paste" on the **active** layer (`:1468`), sets `floating` with a full mask and a matching `selection` (`:1469-1474`), renders it into the cel buffer (`renderFloating`, `:1206-1228`).
- Moving: `moveFloating` (`:1230-1237`), arrows `nudge` (`:1239-1255`); flips/rotation `transform` (`:1361-1394`).
- Enter or Done: `placeFloating` (`:1308-1315`) → `commitFloating` (`:1322-1340`) commits the one `CelEdit`: **one undo step**. The options bar shows a Done button automatically while `editor.floating` is set (`src/ui/workspace.ts:2121`); Enter and Escape are wired at `src/ui/workspace.ts:1641-1648`.
- Escape or Undo while floating: `cancelFloating` (`:1342-1358`) restores the cel.

Using it for AI results:

- **Into the active layer:** `editor.paste(resultBuffer, { x, y })` works today with no editor change and gives the user Move/flip/rotate/Done/Escape for free. Good for "Edit" and "Inpaint" previews where the result goes back into the same layer.
- **Into a new layer, one undo step:** not possible with the current floating model. `addLayer` is a structural step and the floating `CelEdit` commits later as a second step; history has no "merge the last two entries" API (`src/core/history.ts`). Options:
  1. Preview without history, then commit with §2.3. Draw candidates with a viewport overlay (`Viewport.addOverlay(entry)`, `src/ui/viewport.ts:348-359`; entries draw after the artwork in their own saved context, `:829-862`; the host-facing equivalent is `PassiveOverlay`, `src/host/types.ts:433-452`). Offset handles can come later; the Move tool then repositions the new layer.
  2. Extend `Floating` with an optional `newLayer: { name, index }` and make `commitFloating` wrap layer creation and the edit in one `doc.batch`. The open `CelEdit` needs an existing layer, so this means creating the layer inside the commit and replaying the floating buffer into it. Larger editor change; touches the most delicate code in the editor (host overhang rules at `:1262-1301`).
  Recommendation: option 1 for v1.

### 2.6 Quantizing to a palette

- `medianCut(colors: number[], max: number): number[]` (`src/core/gif.ts:229-281`) takes and returns `0xBBGGRR` (no alpha). Strip alpha first (`c & 0xffffff`). It is exported through `src/core/index.ts:14` and ships in `core.js`, which the editor already loads, so using it costs nothing.
- Nearest-color mapping exists only as the private `nearest(palette, rgb)` with a weighted RGB distance (`src/core/gif.ts:283-301`). Export it (or a `snapToPalette(buffer, palette, alphaThreshold)` helper in `src/core/palette.ts`) rather than duplicating it; AGENTS.md asks to reuse existing logic.
- `collectColors(datas, limit)` lists the distinct colors of buffers (`src/core/palette.ts:47`); `dedupe` at `:42`.
- `doc.setPalette(colors, label)` replaces the palette as an undoable structural step (`src/core/document.ts:653`), gated by the `palette` capability. Adding generated colors to the palette should be its own explicit choice, not a side effect.
- Pixel art usually wants binary alpha: threshold alpha (for example `a < 128 → 0`, else 255) before snapping.

### 2.7 PNG and image helpers

- `decodeImage(source)` (`src/io/browser.ts:27-71`): Blob/File/URL/ImageData/bitmap → `PixelBuffer`, `premultiplyAlpha: "none"`, `colorSpaceConversion: "none"`, refuses images over `MAX_SIZE` (4096, `src/core/document.ts:42`) and files over 256 MB (`src/io/browser.ts:25`). For a base64 provider response: `decodeImage(new Blob([bytes], { type: "image/png" }))`.
- `encodePng(buffer)` (`src/io/browser.ts:73-84`) → PNG `Blob` via `OffscreenCanvas` when available. No base64 helper exists; use `FileReader.readAsDataURL` or `btoa` over the bytes in the AI chunk.
- `scaleNearest(src, w, h)` (`src/core/selection.ts:123`) for nearest-neighbour resizing (providers that return 4 px steps or a larger image).
- `src/io/browser.ts` is already in the mount chunk (statically imported at `src/ui/workspace.ts:13`).

---

## 3. UI

### 3.1 Structure of `src/ui/workspace.ts`

- Plain DOM via `h(tag, attrs, ...children)` (`src/ui/dom.ts:7`; `html:` sets `innerHTML`, `:24`, used only with vendored icon strings). One open shadow root; CSS in one constructable stylesheet adopted once per page (`adoptStyles`, `src/ui/workspace.ts:5055-5067`; fallback `<style>`). Styles are a template literal `STYLES` in `src/ui/styles.ts:16` with `--pixiful-*` tokens (`:17-60`), container queries on `.app` (`@container pe`, e.g. `:453`, `:969`, `:1025-1087`).
- `Workspace` constructor (`:202-236`) builds the document, `Editor`, DOM (`build`, `:330-572`), `Viewport`, layout observers (`observeChrome`, `:238-326`), bindings (`bind`, `:1252`) and the first render.
- Render loop: editor events queue `render()` (`:1687`, `:1706`); each part skips work when its input key is unchanged (for example `renderOptions`, `:1973-1998`).
- Floating groups: every direct child of `.app` with class `float` (`floatingGroups`, `:628-630`) is measured for Fit and docking (`chromeRects`, `:632-643`; `measureRoom`, `:653-656`). `data-artwork-overlay` lets a group cover the artwork (`:645-651`).

Groups built in `build()`:

| Group | Built at | Notes |
|---|---|---|
| Document bar (Main menu, undo/redo) | `:337-350` | Main menu `openDocMenu` `:3147-3236` |
| Tool options bar | `:352-364` | content by `fillOptions` `:2010-2123`; options popover `openOptionsPopover` `:3579` |
| Panels and output bar | `:366-385` | Panels button opens `panelVisibilityItems("toolbar")` (`:368`) |
| Host controls | `:387-390` | `HostChromeControls` (`src/ui/host-chrome.ts`) |
| Tool rail | `:392-411` | from `TOOLS` (`:53-61`) |
| Palette bar | `:413-428` | color popover `openColors` `:3370` |
| Stage and canvas | `:430-439` | |
| Zoom bar | `:441-466` | |
| Layers side panel | `:468-478`, registered `:529-549` | `createSidePanel` (`src/ui/side-panel.ts:4`) |
| Timeline | `:480-518`, registered `:550-569` | |
| Toasts | `:187-189`, lane `:526` | `Toast` (`src/ui/toast.ts:20`), `notify()` `:2825-2831` |

Transient surfaces:

- **Popover** (non-modal, one at a time, anchored): `openPopover(anchor, content, placement, keepOpen?)` (`:2874-3058`). Opening a new one closes the previous unless nested in it (`:2875-2888`); outside pointerdown closes it unless `keepOpen()` (`:3019-3025`); Escape closes (`:3030-3034`); Tab is trapped unless pinned (`:3034-3048`). Placements `below | above | beside | aside | art-side | panel` (`:5045`). The color popover's **pin** is the precedent for a sheet that stays open while you draw (`:3368-3400`), and `art-side` moves it beside the artwork (`:2921-2942`).
- **Dialog** (modal): `dialog(title, body, actions, options)` (`:3780-3901`). Scrim inside the editor, **every other workspace group becomes `inert`** (`:3795-3801`), focus trap (`:3843-3864`), Escape (`:3865-3868`), busy/abort handling (`:3815-3837`, `:3877`). Good for a one-time "what leaves your device" notice or a provider-key form; **not usable** for a sheet that must leave the canvas interactive for previewing or moving results.
- **Menus**: `this.menu(anchor, items, placement, label)` (`:3092`) over `openMenu` (`src/ui/menu.ts:16`). `MenuItem` supports `run`, `kbd`, `checkbox`, `disabled`, `description`, `attention`, submenus, `href`, notes and `"sep"` (`src/ui/menu.ts:5-10`).
- **Toasts**: `notify(message, "info" | "error")` (`:2825`); also announces to the live region (`:2490`).

Icons: `icon(name)` returns an SVG string (`src/ui/icons.ts`, bottom); `IconName` is a public type (exported from `src/index.ts:23`). Icons are vendored from Lucide by `scripts/vendor-icons.mjs` (map at `:8-23`); `sparkles` is already vendored under the name `global` and `wand-sparkles` under `wand`. A new name means adding it to the map and regenerating, which also widens the public `IconName` type.

Keyboard: one handler, `onKey` (`:1504-1677`). Fields swallow keys (`:1517-1525`); an open popover takes Escape first (`:1541`); host tools may claim keys (`:1543`); Ctrl/Cmd combos at `:1544-1559`; single keys after. There is no registry: a shortcut is an `if` in `onKey`, a `kbd` string on the menu row, and a row in the shortcuts sheet (`openShortcuts`, `:4468-4497`). `RESERVED_KEYS` (`:69`) blocks host tools from editor letters.

**Conflict:** `if (k === "a") return handled(() => ed.selectAll())` (`:1551`) does not check Shift, so Ctrl/Cmd+Shift+A currently selects all. The card's ⇧⌘A must be tested before that line. Ctrl+Shift+A is also Chrome's "Search tabs" on Windows and Linux; the editor only receives it when the browser does not consume it, so test it in each browser or pick another chord.

Compact layouts: `layoutChrome` (`:933-1151`) sets classes by width (`compact` ≤640 px at `:956`, `file-compact` ≤440 px at `:957`) and tries fallbacks (`tight`, `tighter`, `tightest`, `save-compact`, `tiniest`, `:967`, `:993`); `layoutPanels` (`:711-925`) docks groups and moves side panels behind launcher chips (`openPanelChip`, `:689-707`) when they cannot fit. The narrowest host the card asks about (280×280) is below the `@container pe (max-width: 300px) and (max-height: 200px)` rules (`src/ui/styles.ts:969`); test it explicitly.

### 3.2 Adding each kind of entry

**(a) A tool in the rail.** Add to `TOOLS` (`:53-61`), widen `ToolId` (`src/types.ts:144`, a **public** type that host policies list in `EditPolicy.tools`, `src/core/session.ts:61`), handle it in `Editor.pointerDown` (`src/editor/editor.ts:677`) and `fillOptions` (`:2054-2102`), keep `RESERVED_KEYS` (`:69`) and the shortcuts sheet (`:4474-4477`) in step. About 60-120 lines across five files plus public API docs. The card rules this out ("never in the tool rail"), and it would break the "seven tools" principle (`docs/design/design-principles.md:6`). Not recommended.

**(b) A panel in the Panels menu.** Register a `PanelDefinition` (`src/ui/panels.ts:42-44`) in `build()` next to Layers (`:529-570`):

```ts
this.registerPanel({ kind: "side", id: "ai", label: "AI", icon: "global", defaultVisible: false,
  available: () => !!this.opts.ai,            // hides the row and the shortcut when no provider is configured
  surface: { element: aiShell /* empty aside from createSidePanel */, artwork: "overlay" },
  changed: (open) => { if (open) void this.loadAiSheet(); },   // the lazy import() happens here
  menu: () => [/* "Generate…" etc. → Main → AI submenu */] });
```

- `PanelRegistration` creates a toolbar shortcut button for every default-off panel (`src/ui/panels.ts:72-76`, inserted before the Panels button at `src/ui/workspace.ts:579`) and, for a surface, a launcher chip (`:77-80`).
- The Panels menu row is a **checkbox** (`panelVisibilityItems`, `:3270-3289`); `menu()` becomes a Main submenu (`panelMenus`, `:3291-3297`).
- Toggling runs `setPanelEnabled` (`:2734-2741`) and `changed`.
- Effort: about 40 eager lines; the panel content lives in the lazy chunk. Footprint: a permanent shortcut icon in the Panels and output bar whenever `available()` is true, which the card does not want before the first run. A side panel also reserves artwork space unless `artwork: "overlay"`.
- The `Workspace` constructor already takes `panels: readonly PanelDefinition[]` (`:202`, applied at `:570`; documented in `src/ui/panels.ts:41` and `docs/architecture/architecture.md:71`), but `mount()` never passes any (`src/ui/mount.ts:6-8`).

**(c) A menu command with a shortcut.** The card's "Panels → AI… (⇧⌘A)" is a command, not a toggle, and `panelVisibilityItems` only builds checkbox rows (`:3279-3286`). Two places fit:

- A command row in Main: insert into `openDocMenu` (`:3157-3236`), for example after Export (`:3165`) or as its own group. Pattern: `...row(!!this.opts.ai, { label: "Generate with AI…", icon: "global", kbd: \`${mod}${shift}A\`, run: () => this.openAi() })`.
- The shortcut: in `onKey` add `if (k === "a" && ev.shiftKey) return handled(() => this.openAi());` **before** `:1551`.
- The shortcuts sheet: a row in `openShortcuts` (`:4472-4497`).
- The menu inventory: `docs/design/menu-review.md` (required by `docs/design/menu-guidelines.md:43`).
- Effort: about 15 eager lines. Placing a command inside the Panels list contradicts `docs/design/menu-guidelines.md:11` (Panels rows are checkmarks tracking the enabled preference); that needs the owner's decision.

**(d) A floating sheet.** No non-modal sheet component exists. Choose one:

1. **Pinned popover** (smallest): build the sheet content in the lazy chunk and show it with `openPopover(anchor, content, "art-side" | "below", () => pinned)` (`:2874`). Escape and outside clicks already work; focus return works. Limits: only one popover at a time, so opening the color popover or a menu closes it (`:2888`), and it is anchored to a control.
2. **A new floating group** (recommended for the card's "collapses back to the tool-options bar" behavior): the lazy chunk creates `h("section", { class: "float ai-sheet", role: "dialog", "aria-label": "AI" })` and appends it to `this.app`. `observeChrome` picks it up automatically (`:298-313`) and Fit keeps the artwork clear of it unless it sets `data-artwork-overlay`. Position it next to the options bar in `layoutPanels`, or register it as a side panel (option b) and let the existing docking and launcher logic place it. Needs its own Escape handling in `onKey` (before `:1646`), its own focus management, and its CSS adopted as a second sheet (`root.adoptedStyleSheets = [...root.adoptedStyleSheets, aiSheet]`, as `adoptStyles` does at `:5062`) so the CSS stays in the lazy chunk.
3. `dialog()` only for the first-send notice and key entry (modal is right there).

Effort: option 1 about 150-250 lines in the lazy chunk plus about 20 eager; option 2 about 300-500 lines in the lazy chunk, 30-60 eager lines for placement, Escape and focus, plus e2e coverage at compact sizes.

Workspace dependencies the lazy chunk needs: `editor`, `viewport`, `root`, `app`, `notify`, `announce`, `openPopover`/`dialog`, `describeTips`. Most are `private`. Follow `controller()` (`:4988-5021`): pass a small host object with exactly those callbacks to the lazy module's constructor, like `ControllerHost` (`src/host/controller.ts:20-38`).

---

## 4. Host configuration

### 4.1 How hosts configure the editor today

- **Element attributes** (strings only): `observedAttributes = ["src", "theme", "chrome", "name"]` (`src/element.ts:26`); also read once: `width`, `height`, `save-label`, `closable` (`effectiveOptions`, `:160-193`).
- **`options` property** (`src/element.ts:67-73`), read once at connect and passed to `mount()` (`:91-94`) and from there to `Workspace` (`src/ui/mount.ts:6-8`). Type `PixelEditorOptions` (`src/types.ts:75-141`). It accepts functions and objects, for example `recovery: RecoveryProvider` (`src/types.ts:44-64`, `:132`), `imageDownload.prepare(signal)` (`:124`), `documentMenuItems()` (`:130`).
- **Element methods**: `open`, `exportImage`, `setTool`, `setToolOptions`, `getState`, `getController()` and others (`src/element.ts:202-300`).
- **Host controller** (lazy, `getController()`): `load`, `setPolicy`, `execute`, `subscribe`, `setHostChrome`, `setHostTools`, overlays, display and more (`src/host/types.ts:474-569`). Policies and capabilities: `src/core/session.ts:16-35` (`Capabilities`), `:51-84` (`EditPolicy`), `:108-110` (`fixed-structure` preset turns off layers, frames, timing, canvas size, replace document and export). Commands: `write`, `translate`, `draft`, `transaction` (`src/host/types.ts:314-322`). Events: `src/host/types.ts:330-364`.

### 4.2 Where a host-supplied provider goes

Recommended: **an options field**, following `recovery`.

```ts
// src/types.ts (type-only; the loader stays small)
ai?: {
  providers: readonly AiProvider[] | (() => Promise<readonly AiProvider[]>);  // a thunk lets the app lazy-load adapters
  verbs?: readonly AiVerb[];           // the card's "host override for the verb list"
  notice?: string | false;             // host-owned notice text, or false when the host shows its own
  labels?: Partial<Record<string, string>>;
};
```

- Works identically for `<pixiful-editor>`, `createPixelEditor` and `editImage`, and for the standalone app, which sets `el.options` like any host (`app/main.ts:171-229`). This answers the provider card's question about `src/ui/mount.ts:6`: the app does not mount `Workspace` directly; it uses the public element, so its providers arrive through `options` like everyone else's.
- Attributes cannot carry functions or keys; do not use them.
- `options` is read once at connect (`src/element.ts:67-73`). To change providers at runtime, add either an element method or a controller method (`setAiProviders(providers | null)`, `src/host/types.ts:474-569`). A controller method alone would not serve hosts that do not use the controller.
- Host sessions: honor the session's policy. With `fixed-structure`, `doc.can("layers")` is false (`src/core/session.ts:109`), so the new-layer path (§2.3) must be hidden or fall back to §2.4; write boundaries apply to both (`writeCels` `:928-931`, `CelEdit.touch` `:1133-1152`). PixelDoll embeds through the controller (AGENTS.md); add an e2e case under `test/e2e/host.spec.ts` with a policy so AI insertion cannot bypass it.
- The board card proposes a separate capability flag rather than reusing `paste`; adding a key to `Capabilities` is a public API change (`docs/architecture/public-api.md` §8).

### 4.3 Standalone app settings and storage

- No settings store. Storage today: IndexedDB autosave and recovery (`app/autosave.ts:45`, DB `pixel-editor`), and `sessionStorage` for the update-reload mark only (`app/pwa.ts:50-52`). No `localStorage` anywhere in `app/` or `src/`.
- The editor itself stores nothing (`docs/architecture/architecture.md:100`, "Persistence boundary"). Two card requirements touch this: "provider remembered per browser" and "remember uses sessionStorage". Keep key and provider memory in the **app** (or a callback the host supplies), not in `src/ui`, so embedded editors never write storage on the host's origin. Example shape: `ai.remember?: { load(): …; save(…): … }`, like `RecoveryProvider`.

---

## 5. Testing

### 5.1 Unit (Vitest)

- `vitest.config.ts:4-7`: `test/unit/**/*.test.ts`, `environment: "node"`. `happy-dom` is a devDependency but no unit test opts into it today.
- Pattern: build an `Editor` over a `PixelDocument`, drive it with synthetic `PointerInput`, assert pixels and `doc.history` (`test/unit/editor.test.ts:1-30`). Host contract tests use `test/unit/host-fixture.ts` (`test/unit/host-controller.test.ts:1-16`).
- What to add: `addLayerWithPixels` and `replaceSelection` (one history entry each, undo/redo exact, refused under `fixed-structure` and protected cels, no blank layer for an all-transparent result, a pending floating block becomes its own earlier step); palette snapping; adapter request building and response parsing against recorded fixtures with a stubbed `fetch` (Node has global `fetch`; pass a `fetch` implementation into the adapter rather than patching globals).

### 5.2 End-to-end (Playwright)

- `playwright.config.ts:4` reads `PE_TEST_PORT_BASE` (default 4317). `webServer` runs `node test/e2e/serve.mjs <port>` (`:16-23`) and never reuses a server (`:21-22`). Projects: Chromium, Firefox, WebKit (`:24-28`).
- `test/e2e/serve.mjs:9-12` serves `dist-app` at `/pixiful/`, `dist` at `/lib/`, `examples` at `/examples/`. Run `npm run build:app` (and `build:lib` for host tests) first.
- `openApp(page)` clears IndexedDB, opens `/pixiful/`, waits for `body.ready` and collects page errors (`test/e2e/helpers.ts:6-23`); `shadow(page)` scopes locators to the editor (`:76`); `pixelAt` reads exported pixels (`:41`).
- Network stubbing precedent: `page.route("https://pixiful.app/**", …)` (`test/e2e/canvas-view.spec.ts:532`), `route.fulfill` for host pages (`test/e2e/host.spec.ts:173-179`, `test/e2e/host-clips.spec.ts:21-25`), never-answering routes (`test/e2e/iteration5.spec.ts:13`).
- Mocking PixelLab: `await page.route("https://api.pixellab.ai/**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixture) }))`, plus a 401, a 429, an aborted request and a slow response for Cancel. The production app registers its service worker on secure contexts (`app/pwa.ts:40`, `:249`) and claims open pages (`app/pwa-worker.js:49`). Playwright does not see requests a service worker intercepts, so set `test.use({ serviceWorkers: "block" })` in the AI spec. CORS preflights are real requests: fulfill `OPTIONS` with the right `Access-Control-Allow-*` headers too, or the stub hides a CORS failure the real API would cause.
- Accessibility: `test/e2e/a11y.spec.ts` runs axe (`@axe-core/playwright`) once in Chromium with WCAG A/AA tags over the workspace, dialogs and menus (`:5-30`). Add the AI sheet (open, with results, error state) to the same file.
- Integration (`scripts/integration.mjs`) and perf suites exist (`docs/testing/testing-strategy.md:7-10`); add a subpath import to the integration apps if `pixiful/ai/pixellab` ships.

---

## 6. Constraints and risks

### 6.1 Principles and documented rules

- "No network" (`docs/design/design-principles.md:11`) and "The editor makes no network requests of its own" (`docs/project/known-issues.md:51`, the card cites `:52`). The only network use today is fetching image URLs a host passes in (`src/io/browser.ts:36-41`; README "only fetches image URLs you give it", `README.md:76`). AI requests need the amendment the notice card proposes ("no network except a user- or host-supplied AI provider on an explicit action") before code ships. `docs/architecture/extension-system-proposal.md:8-9` says the same about extensions.
- "Plugins" are explicitly excluded (`PRODUCT.md:38`), and the host controller rejected a plugin registry (`docs/architecture/host-controller.md:32`). A provider port passed in `options` fits; a registry or loader does not.
- "Seven tools … always on screen" (`docs/design/design-principles.md:6`), "Fewer, better" (`PRODUCT.md:60`), "no confirmation dialogs except before discarding unsaved work" (`docs/design/design-principles.md:9`). The first-send notice and cost confirmation are new exceptions to record.
- Menu rules: Panels rows are toggles (`docs/design/menu-guidelines.md:11`); commands start with a verb and use an ellipsis when a further choice follows (`:16-17`); hide commands outside the host's capabilities (`:24`); update the menu inventory and shortcut help (`:43`).
- Labels in plain words (`PRODUCT.md:61`): "AI" is acceptable as a name; verbs like "Inpaint" should follow a plain word.

### 6.2 CSP

- `app/index.html` has **no** CSP meta tag (`app/index.html:1-56`), and GitHub Pages cannot set headers, so the standalone app has no `connect-src` restriction.
- Hosts with a CSP need `connect-src` for each provider origin (for example `https://api.pixellab.ai`). Document it next to the existing strict-CSP notes (`docs/project/known-issues.md:21`: constructable stylesheets, `worker-src blob:` for the GIF worker).
- If the AI sheet's CSS is adopted as a constructable stylesheet (like `adoptStyles`, `src/ui/workspace.ts:5055-5067`), it needs no `style-src 'unsafe-inline'`.

### 6.3 Service worker

`app/pwa-worker.js:162-182`:

- Ignores every non-GET request (`:163`), so provider POSTs go straight to the network.
- Ignores GETs with a query string (`:165`).
- Responds only for files in its inventory or same-scope paths (`:169-181`); cross-origin GETs (job polling, result downloads) fall through untouched.

So the worker does not interfere with cross-origin provider calls. Two effects remain: the AI chunk is precached for every installed user (`app/pwa-build.ts:18-25`), and e2e routing needs `serviceWorkers: "block"` (§5.2).

### 6.4 Other risks

1. **Bundle size.** The editor is already 17 KiB over target. Anything eager beyond the menu row, shortcut and `import()` call should be challenged. Add the "AI stays out of the initial graph" check to `size-check.mjs` from day one.
2. **Group recording side effects.** `structural()` calls `settle()` (`src/core/document.ts:413`), which commits open edits into the current group. Settle first (§2.2), or an in-progress Move becomes part of "Undo <prompt>".
3. **`writeCels` default origin is `"host"`** (`src/core/document.ts:951-952`). Pass `"user"`, or the commit feed reports AI results from the UI as host edits.
4. **History and memory budgets.** One generated layer per frame on a large animation can exceed `historyLimitMB` (default 128 MB, `src/ui/workspace.ts:211`) or the 512 MiB live budget (`src/core/document.ts:45`). Both refuse cleanly; show their messages.
5. **Async results and a changed document.** A request can return after the user switched documents, layers or frames, deleted the target layer or started playback. Capture `doc.sessionId` (`src/core/document.ts:76`), layer and frame IDs at request time; on return, refuse quietly if `editor.doc` changed (as `open()` does with `openGeneration`, `src/ui/workspace.ts:4556-4563`) and recheck `writeRefusal`. Abort with an `AbortSignal` on close, as Export does (`src/ui/workspace.ts:3877`, `src/io/gif-encode.ts:26-30`).
6. **Element re-insert.** Disconnecting destroys the workspace and keeps only the document (`src/element.ts:130-148`). An in-flight request must be aborted in `Workspace.destroy` (`src/ui/workspace.ts:5023`).
7. **Keys and privacy.** The workspace has no storage and should stay that way (§4.3). Never put keys in the project file (`src/core/project.ts`) or draft records.
8. **Shortcut conflicts.** Ctrl/Cmd+Shift+A currently selects all (`src/ui/workspace.ts:1551`) and is a browser shortcut in Chrome.
9. **Selection API exposure.** v1 can read `editor.selection` internally; exposing a selection or mask to hosts is a new public contract (`HostEditorState`, `src/host/types.ts:184-227`).
10. **Policy parity for PixelDoll.** Every AI write must go through `writeCels` or `CelEdit` so host preflight and write boundaries apply (`docs/architecture/architecture.md:97`); never `_setCel` or direct `cel().data` writes.
