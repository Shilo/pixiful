# Architecture

One engine, three distribution surfaces. Everything the user edits lives in a DOM-free core; the UI is a thin, framework-free layer on top; the public entry is a tiny loader that fetches the rest on demand.

```
 host page / standalone app
        │  import { editImage, createPixelEditor, definePixelEditor }   ← dist/index.js  (≈3 KiB gzip, no side effects)
        ▼
 <pixiful-editor>  (src/element.ts)  — custom element shell, public methods, events
        │  dynamic import() on first connect
        ▼
 src/ui/mount.ts → Workspace (src/ui/workspace.ts)                      ← lazy chunk (≈32 KB gzip, engine + UI)
        ├─ Viewport (src/ui/viewport.ts)   render façade: backends, lifecycle, input (src/ui/render/)
        ├─ panels, menus, dialogs, color picker, icons, styles (Shadow DOM)
        └─ Editor (src/editor/editor.ts)   tools, selection, floating pixels, clipboard; UI-agnostic
                 └─ core (src/core/*)      document, raster, history, project format, GIF   ← also exported as dist/core.js
```

## Layers and responsibilities

| Module | Knows about | Does not know about |
|---|---|---|
| `src/core` | Typed arrays, color math, documents, history | DOM, canvas, events from the UI |
| `src/editor` | Core + abstract pointer input in document coordinates | DOM, rendering |
| `src/io/browser.ts` | Browser image decode/encode, clipboard, downloads | Editor state |
| `src/ui` | DOM, Canvas 2D, Shadow DOM, the Editor | Host persistence |
| `src/element.ts`, `src/index.ts` | Custom element lifecycle, lazy loading, host contract | Engine internals (types only) |
| `app/` | The standalone shell: IndexedDB autosave, file save | Editor internals (uses the public element only) |

The standalone app consumes the same public element as any host. There is no second editor implementation.

## Document model (`src/core/document.ts`)

- `PixelDocument` has fixed `width × height`, ordered `layers` (bottom → top: id, name, visible, locked, opacity) and `frames` (id, duration ms), and a sparse map of **cels** keyed `layerId/frameId`. A cel is a `PixelBuffer`: one `Uint32Array` of packed RGBA (`0xAABBGGRR`, matching a little-endian view of `ImageData`). Cels are created on first access, so empty layer × frame pairs cost nothing.
- Colors are straight (non-premultiplied) RGBA. Compositing is source-over with layer opacity, done in JS so the output is exact and identical across browsers (`composite()`), optionally limited to a dirty rectangle.
- Every mutation is a method that applies the change and records a reversible `Command`. Pixel edits go through `CelEdit`.

## History (`src/core/history.ts`, `CelEdit`)

- Linear undo/redo stack of commands with a byte budget and an entry cap; the oldest entries are evicted first. `dirty` compares the stack position to the last saved point.
- `CelEdit` snapshots the cel when an edit begins, tracks touched **32×32 tiles**, and on commit stores before/after patches only for tiles that actually changed. A one-pixel diagonal across a 1024² canvas records ~32 tiles (≈260 KB) instead of a full-canvas rectangle (8 MB). No-op edits record nothing.
- Shape tools preview by `restore()`-ing touched tiles and redrawing, so previews never enter history.
- Structural operations (layers, frames, palette, resize, crop) record closures over the affected objects; deleted cels are retained by reference, not copied.
- `batch(label, fn)` groups several commands into one undo step.

Measured: 500 strokes on a 512² four-layer document retain 4.4 MB; undoing a long stroke on a 1024² eight-layer document takes 0.2 ms (`docs/performance/`).

## Editor controller (`src/editor/editor.ts`)

Owns tool state, primary/secondary colors, the active layer and frame, the selection mask, and the floating block used by move and paste. Input arrives as `PointerInput` in fractional document coordinates. Highlights:

- Pencil and eraser rasterise Bresenham segments between pointer samples (and coalesced events), so fast strokes never gap. Optional pixel-perfect mode removes L-corner pixels from 1 px strokes.
- Shapes: line (Shift snaps to 45°), rectangle and ellipse (Zingl's integer algorithm, Shift = square/circle, Alt = from centre), outline or filled.
- Fill: exact-match scanline fill, contiguous or global, clipped by the selection mask.
- Selection is a per-pixel mask plus bounds (rectangle or same-color "wand"). Moving lifts pixels into a floating buffer with its own mask; the whole move, nudge, flip or rotate commits as one undo step; Esc cancels.
- Locked or hidden layers refuse edits with a visible explanation instead of failing silently.

## Rendering (`src/ui/viewport.ts` and `src/ui/render/`)

`Viewport` is the façade the workspace, the host controller and tests use. It keeps the frame scheduler, drawing, the editor subscriptions, the resize, DPR, visibility and intersection watchers, the per-frame theme read, the view API, `readScreen` and the DOM contract (`data-view` on the canvas, `--pixiful-art-x`, `--pixiful-art-bottom`, `data-art-room` and `data-renderer` on the stage). It wires these parts:

- `view-model.ts`: zoom, pan, fit and centre in device pixels, with the rendered origin rounded to a device pixel. No DOM. Fit can use a fractional zoom to fill the available space. Fit to whole pixels uses an integer scale whenever the artwork is large enough.
- `frame-source.ts`: the 1× composite of the displayed frame in a `PixelBuffer`, the source of truth every backend uploads from. Only dirty rectangles are recomposited. It composites through `Compositor` (`src/core/compositor.ts`), which gives the same bytes as `PixelDocument.composite` but keeps per-cel 64 × 64 tile summaries (empty, opaque, mixed) and the composite of the layers below the active layer, invalidated by document change events. A full recomposite runs in 64-row bands, spending 60% of the measured frame interval per animation frame (at most 12 ms; 5 ms at 120 Hz), and any complete picture on screen (the previous frame, a host picture, a playback frame) stays up until the new one is complete; the onion neighbours are composited with it and swapped in together. In idle time it prefetches the next and previous frames (each with its onion neighbours when the onion skin is on, in whole groups that fit) into the playback cache in 8 ms slices, within its 64 MiB cap, and drops them on any change to those frames, playback or a new document; a hidden page frees them and the below-active cache (`releaseCaches`). It also owns host display pictures, the playback cache policy and `sampleDisplay`. See [compositor performance](../performance/compositor.md).
- `backend.ts`: the `RenderBackend` seam. A backend draws the pixel layer described by a pure `FramePlan` (`plan.ts`): bed, artboard shadow, checker, onion, artwork, pixel grid and edge hairline. `chooseBackend()` resolves the `renderer` option (`effectiveRenderer()`: the `?pixiful-renderer=` URL override beats it, a `localStorage` override replaces only `auto`): `auto` tries WebGL 2, then WebGPU when WebGL 2 is refused (`wantsWebGPU()`), then Canvas 2D; an explicit backend falls back down WebGPU → WebGL 2 → Canvas 2D. It also holds the page-wide WebGL context registry (`Symbol.for("pixiful.webgl-contexts")`, budget 2) the context-loss policy and `PendingBackend`, the ticket that voids a WebGPU backend arriving after the page was hidden or the editor removed, and `GpuProvider`, which creates and releases the GPU backends of one kind for one editor. The active backend is on the stage as `data-renderer`; while the page is hidden it keeps naming the backend the editor drew with last.
- `lifecycle.ts`: `BackendLifecycle`, the state machine that decides which backend draws and when it changes: creation at mount, WebGPU arriving in the background, context and device losses with their retries, suspend and resume (a hidden page or a stage without size), parking out of view and returning, the hold that keeps promotions for the end of a gesture, and the document and screen fit checks. It reaches the façade through a narrow `LifecycleHost` (document and screen size, `busy`, `adopt`, `draw`, prefetch and cache release) and each GPU kind through its `GpuProvider` (`release(gpu, "remove" | "park" | "suspend" | "replaced")`). The WebGL 2 provider (`webgl2Provider` in `webgl2.ts`) owns the spare-context and reservation policy: only a removed editor's context may be kept spare, and a parked editor's slot is reserved before its context is freed. Node unit tests drive it with fake backends and providers (`test/unit/render-lifecycle.test.ts`).
- `webgl2.ts`: the default backend. A mount adopts a removed editor's spare context at once; otherwise Canvas 2D draws the first frame and WebGL 2 is promoted in a task after it (a page's first context is slow in Firefox and WebKit). Its canvas sits after the top canvas in a closed shadow root of an `aria-hidden`, `pointer-events: none` layer under it, and the top canvas becomes a transparent vector layer. One shader draws the whole pixel layer from a straight RGBA8 texture, mapping device pixels to document pixels through lookup tables computed with the hit-testing formula, so it is exact at every zoom. The tables are indexed by the offset from the pan, so a pan rewrites them only when it leaves their window. It skips frames whose plan and uploads are unchanged, and the façade clears the vector layer over it only after a frame drew on it. The context of a removed editor is kept for 5 s for the next editor that mounts; it holds a budget slot, which the next editor takes over and which any editor needing a slot frees first (a parked or suspended editor, or a WebGL 2 stand-in WebGPU replaces, keeps none). The lifecycle demotes to Canvas 2D on a context loss, a document larger than the maximum texture size or a screen larger than the texture or drawing-buffer limit. It releases every backend while the page is hidden or the stage has no size, and promotes back after a restore, a document or screen that fits, or showing again. An editor scrolled out of view for `offscreenMs` (3 s) parks on Canvas 2D and keeps a reservation for its context. Promotions wait for the end of a stroke or gesture (`ViewportInput.busy`); demotions do not. See ADR-0009 and [17](../research/stack-refactor/17-render-lifecycle.md).
- `webgpu.ts`: its own lazy chunk, imported only when an editor wants WebGPU (explicit `renderer: "webgpu"`, or `auto` with WebGL 2 refused). The same shader in WGSL, from the uniform block, colors and device-pixel lookup shared with WebGL 2 in `gpu-shared.ts`; `rgba8unorm` texture with `writeTexture` dirty uploads, opaque canvas in the same closed-shadow-root layer. One `GPUDevice` per page in a `Symbol.for("pixiful.webgpu-device")` registry shared by every copy of Pixiful, so WebGPU editors have no context cap. Creation is asynchronous: the lifecycle draws with the next backend of the chain, swaps to WebGPU in the task that receives it (drawing at once, so no blank frame) and frees the stand-in. A lost device demotes every editor on it at once; each asks for a new device at most twice. Like WebGL 2 it refuses a screen larger than `maxTextureDimension2D`, releases while the page is hidden or the stage has no size, and an editor that drew with WebGPU gets it back (not a WebGL context) when shown or re-inserted. See ADR-0009 and [15](../research/stack-refactor/15-webgpu-backend.md).
- `canvas2d.ts`: the fallback; draws on the top canvas itself (one opaque canvas, or a transparent-capable one when it stands in for WebGL 2). Everything under the artwork is cached in an offscreen canvas and repainted only when the view, size, theme values or onion change; each frame blits it and draws the artwork with smoothing disabled, the grid and the edge. At fractional zoom of at least 1 with at most 256 visible columns plus rows (`useStrips`), the artwork and onion are drawn exactly in one-texel strips (`StripMap`), cached in a screen-sized canvas and redrawn only where the artwork changed. A 2D `contextrestored` rebuilds everything from the JS composite.
- `vector.ts`: one shared Canvas 2D pass on the top canvas, drawn after the pixel layer: floating overhang, selection ants, mirror axes, host overlays, tool cursor, rulers. The brush cursor and footprint preview are drawn at the pointer's predicted position (`PointerEvent.getPredictedEvents`, mouse and pen) where the browser offers one; painted pixels and `editor.hover` use only real events. Frames are requested with `requestAnimationFrame` only when something changed.
- `input.ts`: Pointer Events with pointer capture and `getCoalescedEvents` on the top canvas, which stays the focus, `role="application"` and `data-view` element; right button paints the secondary color; middle button or Space pans; wheel zooms around the cursor for mouse wheels and pans for trackpad scrolls; pinch zooms on trackpads and touch. It also runs the host interaction lifecycle.

See ADR-0003 for the JS compositor and zoom levels, ADR-0009 for the render backends and ADR-0005 for the measured trade-off.

## UI (`src/ui/workspace.ts` and its modules)

Built with plain DOM and the `h()` helper in an open Shadow root. The Editor emits `state`, `pixels`, `overlay`, `history`, `dirty`, and `notice`; its setters emit nothing when a value does not change, and a `state` event names what changed (`StateChange`: `tool`, `colors`, `layer`, `frame`, `history`, `selection`, `structure`, ...; none means anything may have changed). The workspace re-renders in a microtask and skips work when a panel's input key is unchanged. There is no framework or reactive library (ADR-0002). Container queries adapt individual controls to the host box. The workspace docks groups by their measured rectangles.

`Workspace` holds the state, builds the DOM and renders; feature modules beside it take the workspace as their first argument: `layout.ts` (observers, docking, toasts, Fit), `tool-options.ts`, `colors-panel.ts`, `layers-panel.ts`, `frames-panel.ts`, `thumbnails.ts`, `status.ts`, `popovers.ts`, `main-menu.ts`, `keyboard.ts`, `tooltips.ts`, `host-tools.ts`, `zen.ts` (zen mode: edge peeks, touch handles and their timers, in `ZenState`), `file-io.ts` and the dialogs (`dialogs.ts`, `export-dialog.ts`, `recovery-dialog.ts`). Shared constants and helpers live in `workspace-shared.ts`.

Update rules that keep a render cheap:

- **Events render only what they can change.** `render-plan.ts` maps each `StateChange` to the parts it can affect (`Part.tool`, `options`, `colors`, `layers`, `frames`, `status`); `history` and `dirty` events ask for the chrome alone. `queueRender(parts)` collects every part asked for in a task and one microtask renders their union, so ordering and timing are those of a single render. The chrome (history buttons, title, Save and Export, `[data-requires]`, panel actions and visibility) runs on every render. A `state` event without a payload, and every workspace caller of `queueRender()` or `render()` without parts, renders everything. When a part starts reading new editor state, add that state's change to its mask in `render-plan.ts` (the unit tests list the mapping).
- **Write only what changed.** Render paths set DOM values through `setAttr`, `toggleAttr`, `toggleClass`, `setText`, `setProp`, `setData` and `setStyle` (`dom.ts`), which compare with the node's current value first. An identical write still queues a mutation record and can invalidate style. Use `setAttr(el, "tabindex", ...)` rather than `setProp` for `tabIndex`, whose getter reports a default the attribute does not hold.
- **Layout runs when layout inputs change.** Every layout request goes through `requestLayout()`, which runs one pass at the end of the task. A render asks for a pass only when `layoutKey()` (bar content and labels, shown groups and panels, and the editor state layout reads) differs from the last pass. The ResizeObserver and MutationObserver still lay out on any size change, batched into one animation frame, except when `layoutSignature()` (the layout key, the host box, and each group's classes and sizes) equals what the last pass left: that resize is the echo of the pass itself, and a second pass would measure the same chrome and write it back. Add a new input to `layoutKey()` when it can change the chrome's layout without changing a group's size. Zen mode lays out when it is toggled; its peeks only mark groups already laid out (`data-zen-shown`), so they never lay out, and every pass reclassifies the groups by edge and reapplies the peek.
- **A layout pass clears only what measuring needs.** A pass undocks the groups whose docked width or height differs from their natural size (the rail, Colors, Animate and side panels) and removes only the measured classes that are set; Zoom keeps `data-docked` while measuring (its docked width is `max-content`); a docked panel launcher takes its last dock width, so it is undocked like the others. Final values are written so that what ends as it started writes nothing: `dataset` and `hidden` through the `dom.ts` helpers (a `dataset` or `hidden = true` write is a mutation even when unchanged), classes and boolean attributes with `classList.toggle(name, force)` and `toggleAttribute(name, force)`, and styles with `style.setProperty` and `removeProperty`, which already skip unchanged values. Do not put a measuring attribute on the app: an attribute change there invalidates the style of the whole chrome. Zen mode marks only the two side bars with `data-zen-measure` while it measures.
- **Separators always have a value.** A side panel's resize handle carries `aria-valuemin`, `aria-valuemax` and `aria-valuenow` from creation, and every layout pass (including the one an observed resize of the panel runs) writes the measured ones.
- **Tooltips are described when set.** Set `data-tip` through `h()` or `setTip()`, which also writes the `aria-description` it implies. Writing `dataset.tip` directly leaves the description stale.
- **Lists are keyed.** Layer rows and frame tiles use `KeyedList` (`keyed.ts`): a row keeps its node, focus and painted thumbnail while its key remains, and only new rows paint.

For a standalone workspace panel, build its live controls with `createSidePanel` or a feature-owned element and register one `PanelDefinition` during workspace construction. The registration supplies its label, icon, initial visibility, and surface. It can also supply a minimum usable height, preferred alignment along the right dock, a focus target, and feature actions. The workspace generates the visibility menus and launcher, observes the mounted panel's size, and adds toolbar shortcuts for panels that start closed. Docking preserves the enabled state, and the launcher and overflow dock move the existing element so its controls retain their state. Animate owns its shared bottom row with Colors. The [Inspector browser fixture](../../test/e2e/fixtures/panel-probe.ts) shows the extension path through the internal workspace constructor.

The feature creates its initial content when it builds the surface. The registration's `changed` hook runs on subsequent visibility changes. The workspace reevaluates `available` when it renders editor state or receives a host chrome update.

### Toasts

Use the shared `Toast` in `src/ui/toast.ts` for editor feedback and standalone messages, including recovery and update prompts. Toasts float above the canvas with shared typography and minimum height. Prefer centered placement and an 8 px gap to the closest dock or editor edge. Reduce the gap if doing so keeps a toast clear of the controls. When the upper and lower lanes compete for space, keep the lower standalone messages and their actions visible first. A deferred message resumes its timer once visible. Pointer input passes through the message surface, and buttons receive input where they are drawn. Keep toast elements out of the floating groups used by docking and Fit so showing, resizing, or dismissing a toast leaves the artwork safe area and viewport transform unchanged.

### Artwork safe area and Fit

The workspace measures visible floating groups in stage-relative CSS pixels. The outer gutter and display insets bound the room, and the panel gap expands each obstruction. Docking uses every group. Artwork measurement and the docking planner's minimum-artwork check use the same filtering rule. A registered surface with `artwork: "overlay"` can cover fitted artwork while continuing to clear other panels. It still receives pointer input over the part of the canvas it covers. Reserving space is the default. Docked launcher buttons and the shared overflow dock reserve space, and an opened panel dialog can cover the artwork.

The viewport rounds the outer bounds inward and the obstructions outward in device pixels and accounts for rulers. `findSafeArea` sweeps obstacle edge coordinates for the largest unobstructed rectangle. Equal areas favor proximity to the midpoint of the inset room, with a stable scan order for any remaining ties. The rectangle is independent of the artwork aspect ratio. A corner obstruction can make a different rectangle win on resize, and a document can fit at a smaller scale in the winning rectangle than it would in a narrower or shorter pocket.

`fitScale` chooses the smaller of the width and height ratios. Whole-pixel Fit rounds down when at least 1× fits. `positionInArea` takes the resulting size and the full editor stage midpoint. It clamps the preferred origin independently on each axis to legal device-pixel positions. The stage is the embedded editor's viewport and fills the window in the standalone app. Manual pan and zoom remain under user control.

Panel attachment, size changes, and position updates invalidate fitting through the shared observers. Group changes are batched on animation frames, and the viewport skips the rectangle search when measured geometry, stage size, and artwork dimensions match its previous Fit. The search uses the panel edges and prunes spans that cannot beat the best area so far. It does not depend on viewport pixel count. For future height controls, set the surface's preferred CSS height. The dock caps the surface at the lane's available height, and the existing observer refits when its rendered height changes. Embedded interfaces with persistent timeline controls may retain an already-clear view during ordinary edits.

## Public surface (`src/index.ts`, `src/element.ts`)

See [public-api.md](public-api.md). The entry module is side-effect free and SSR-safe (no DOM access at import time; `HTMLElement` is shimmed when absent). The element registers only when `definePixelEditor()` is called. The heavy chunk loads the first time an element connects.

## Host controller (`src/host/`, `src/core/session.ts`)

See [host-controller.md](host-controller.md). `getController()` lazily loads a façade over the same `Editor`, `Viewport`, document and history.
- **Session state** lives on the `PixelDocument`, so it survives an element re-insert together with the Undo history. It holds the host keys, per-cel write boundaries, the edit policy and the draft records.
- **Policy** is checked inside the document's own mutation methods and in `CelEdit`, so every route meets the same rule: pointer, keyboard, menus, element methods and controller calls.
- **Viewport hooks** extend the existing renderer and pointer router: ordered overlays, one host interaction, and a read-only host display. Playback moves a separate display cursor (`Editor.playFrameId`) and leaves the edit target alone.

## AI providers (`src/ai/`, `src/ui/ai/`)

Optional and off unless the host passes `ai`. The full spec is [ai-providers.md](ai-providers.md); its Rulings section wins over the rest of that page.

- **Lazy boundary.** The editor chunk holds only the Edit row, the rail button, the P shortcut, one `import("./ai/ai-surface.js")` and a destroy hook. It imports AI types only. `npm run size` fails the build if any module under `src/ai/` or `src/ui/ai/` reaches the first-interaction graph, or if a `dist/ai*.js` entry loads the editor (`mount` or `core.js`).
- **Port** (`src/ai/types.ts`, types only). An `AiProviderDefinition` is plain data plus a lazy `connect(key)`; the `AiProvider` it returns offers `models`, an optional free `verify` and the paid `run(request, ctx)`. Core decides *what* (scope, size, source pixels, mask, background, palette); the provider decides *how* (endpoint, padding, encoding, polling, cancellation). There is no operation enum: the inputs present say create, edit or action, and actions are data the model declares.
- **Runtime** (`ai-runtime.ts`). Reads keys and preferences only through the host's `AiStorage` (memory without one), caches connected providers per key, infers the scope, guards limits and `allow` before any paid call, and runs one request at a time. `ctx.signal` joins Stop, the model's timeout and destroy. It classifies everything thrown into the `AiError` codes, redacts the key and never retries a submit. It reports `start`, `result`, `error`, `cancel` and `commit` to `onActivity`.
- **Normalization** (`ai-normalize.ts`, pure, no DOM). Decode, key out a plain background when transparency is wanted, fit to the target (crop, nearest-neighbor or dominant-color resample), threshold alpha, clip to the selection mask and snap to the palette. Host policy therefore always sees ordinary pixels.
- **Commit** (`ai-commit.ts`). Keeping a result is one undo step through the same policy-checked paths as a user edit (`writeCels` with origin `"user"`, or `CelEdit`): a new layer for a create or a box edit (holding only the changed pixels), a replace for a whole-layer edit, or new frames for frame actions. A result whose document, size or frame changed meanwhile is dropped as stale.
- **Adapters** (`src/ai/providers/`). PixelLab, OpenAI and Gemini, each one file of raw `fetch` over the shared `ai-http.ts` helper, with no dependencies. They are reachable only through `connect`, never from the editor chunk, and image work goes through `ctx.codec`. `ai-sdk.ts` wraps any AI SDK image model structurally, without importing the SDK.
- **Interface** (`src/ui/ai/`). The Generate tool's options bar, results pill and viewport preview; the AI providers key dialog and the first-run notice toast; and constructable-stylesheet CSS that stays out of the eager styles. The standalone app supplies its own `AiStorage` (`app/ai-storage.ts`).

## Persistence boundary

The editor never stores data on its own. Hosts receive a `SaveResult` (PNG, GIF when animated, and the editable project JSON) through `onSave` or the `save` event, and can pull data at any time with `exportImage()` / `getProject()`. The standalone app is just such a host: it autosaves the project to IndexedDB and saves files with the File System Access API or a download. The autosave's transaction runs in a module worker (`app/recovery-writer.ts`, `recovery.worker.ts`) with the same record format and conflict check as the page path, which it falls back to; pending edits are stored at once when the page is hidden, left or frozen.

## Project format (`src/core/project.ts`)

JSON with `format: "pixel-editor-project"`, a version number, size, palette (hex), layers, frames, and non-empty cels as raw RGBA bytes, `deflate-raw` compressed via `CompressionStream` where available, then base64. Loading validates format, version, sizes and cel lengths and reports human-readable errors. Exported images are never the editable format.

The byte work lives in `src/core/codec.ts`: native `Uint8Array` base64 where the browser has it (a table-based fallback otherwise), and compression streams fed in slices that yield to the event loop, so a large project never holds the main thread for long. Cels of 1 MiB or more compress and inflate in a small worker pool (`src/core/codec-pool.ts`, a lazy chunk with an inlined worker; entry and job limits in `codec-offload.ts`), at most four cel jobs at a time; the pool starts one worker and grows once it answers. When workers cannot start (a CSP without `worker-src blob:`) the same streams run on the main thread. Aseprite saves send large cels to the same pool as zlib jobs. `getProject()` and Save assemble the project Blob from parts (`projectToBlob`), byte-identical to `projectToJSON`. None of this changes the file format. Measurements: [13-load-paths.md](../research/stack-refactor/13-load-paths.md).

## Testing

See [../testing/testing-strategy.md](../testing/testing-strategy.md).
