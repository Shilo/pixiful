# Known issues and future work

This page lists what was knowingly left, with the reason, so the next person can pick it up. It was last re-judged item by item in iteration 6 (2026-11-30); what that pass closed is listed at the end. Decisions and evidence are in `docs/iterations/iteration-*/decisions.md`. Planned and deferred work is on the [task board](https://github.com/users/Shilo/projects/9).

## Not verified on real hardware

Everything below was exercised only in Playwright emulation on Windows (Chromium, Firefox, and Playwright's WebKit build).

- **Safari on macOS and iOS / iPadOS.** WebKit-on-Windows is close but not identical: it has no iOS touch stack, GPU, memory limits, keyboard, file chooser, home-screen mode or Safari UI, and its `requestAnimationFrame` throttling and pointer-event details differ. The Safari audit (2026-12) reasoned from WebKit's documented behavior; these assumptions stand until a device run:
  - *Trackpad pinch (macOS).* Safari sends `gesturestart`/`gesturechange` (with `scale`) instead of ctrl+wheel; the canvas zooms from `scale` and prevents them so the page does not zoom. A ctrl+wheel arriving during a gesture is ignored, so a pinch never zooms twice. Tested with synthetic gesture events in all three engines.
  - *Touch pinch (iOS, iPadOS).* Pinches come from pointer events; the gesture events iOS also sends are only prevented. `touch-action: none` on the stage and `manipulation` on the rest stop page zoom, double-tap zoom and the tap delay; `-webkit-touch-callout: none` stops the long-press callout.
  - *Apple Pencil.* Reported as `pointerType: "pen"` (hover on supporting iPads as pen moves without buttons). Pressure, tilt and `altitudeAngle` are ignored by design; Pencil has no eraser end, and its double-tap or squeeze is not exposed to the web. Palm rejection is iPadOS's plus ours (touch is ignored while a pen draws).
  - *Coalesced and predicted events* exist only in newer Safari (WebKit added them in 2024). Without them strokes use each `pointermove` (unit-tested with the methods deleted). Pixiful does not use predicted events at all.
  - *Text fields* use 16px text on iOS Safari (matched by `@supports (-webkit-touch-callout: none)`), so focusing one does not zoom the page. The on-screen keyboard covers the bottom of the layout viewport; fields are in dialogs and panels that Safari scrolls into view, which was not tested.
  - *File chooser.* iOS and iPadOS grey out files whose extension has no system type (`.pixiful`, `.pxproj`, `.aseprite`, `.gpl`) when `accept` lists one, so on touch WebKit (`GestureEvent` and touch points) the chooser lists no types and the opener rejects other files with its usual message.
  - *Clipboard.* Safari allows `clipboard.write` only in the gesture's task, so the PNG goes in as a promise inside the `ClipboardItem` (only `image/png` is written). The promise form was checked in Playwright's three engines with a stubbed `clipboard.write`.
  - *Canvas memory.* iOS limits one canvas to 16,777,216 pixels and a page's canvases to a total (about 384 MiB on older devices), counting a dropped canvas until it is collected. Scratch canvases are zeroed once used, and PNGs are encoded without a canvas wherever `CompressionStream` exists (Safari 16.4 and later), so exports at large scales never need one. The total limit with a 4K document, eight layers and onion skin was not measured.
  - *WebGL 2 and WebGPU.* Texture limits are read from the context (`MAX_TEXTURE_SIZE`, `maxTextureDimension2D`) and a document that does not fit uses Canvas 2D. Context loss on backgrounding is handled like any other loss. Safari 26's WebGPU needs only core features (`textureLoad`, `rgba8unorm`, `r32sint`, an opaque canvas).
  - *Storage.* Safari deletes a site's storage after 7 days without a visit unless it is added to the Home Screen; recovery copies in the browser tab are therefore short-lived there. Installed, the app asks for persistent storage. `navigator.deviceMemory` is absent, so the render caches use the desktop budget (see Render caches below).
  - *Saving.* There is no save file picker; Save and Export download through an `<a download>` link, which Safari shows as a download prompt. Downloads from a Home Screen app were not tested.
  - *Home Screen app.* The manifest's `display: standalone` applies on iOS 16.4 and later, so no `apple-mobile-web-app-capable` meta is needed; the status bar keeps its default style. The `apple-touch-icon` is the 192 px icon, whose transparent corners iOS fills with black under its own mask. The service worker's update flow is the same as elsewhere; iOS may stop a hidden app's worker sooner.
  - *Popover scroll shadows* use `background-attachment: local`. Where iOS draws `local` as `scroll`, the covers stay at the edges and the shadows do not show; nothing is hidden.
  - *Page lifecycle.* Safari has no `freeze` event; the autosave flush relies on `visibilitychange` and `pagehide`, and `pageshow` handles a page restored from the back/forward cache. Idle work runs on a 50 ms timeout (no `requestIdleCallback`).
- **Apple Pencil and Windows Ink.** Pen tip, eraser end, hover preview and palm rejection were driven with synthetic, standards-shaped pointer events. Pressure and tilt are ignored by design.
- **Screen readers.** Roles, names and live-region messages were checked in the accessibility tree; no NVDA, JAWS, VoiceOver or TalkBack session was run.
- **Firefox touch.** Touch emulation is limited in Playwright Firefox; touch was tested in Chromium and WebKit.

## Known limitations

| Area | Limitation | Why it was left |
|---|---|---|
| Playback | 1024² × 8 layers × 64 frames can skip frames during playback, worst in WebKit. Composited frames are cached (up to 64 MiB), which covers typical sprite sizes. | A real fix pre-composites in a worker; too large for the final iteration. |
| Memory | Documents are dense: each layer × frame is a full buffer. Projects over the 512 MiB budget are refused with a clear `MemoryBudgetError`. | Sparse copy-on-write tiles are an architecture change. |
| Render caches | The display's extra frame-sized caches follow `navigator.deviceMemory` (8 MiB per GiB, at most 64 MiB): on a phone that reports 2 GiB or less, 4K documents get no prefetched frames and no below-active cache, so 4K frame steps after a pause cost what they did before the prefetch (6.6× slower than with it on the simulated phone at 4× CPU), and strokes composite every layer in the changed rectangle. On every device, the first stroke after 5 s without editing does about 0.1 ms more work per frame at 4K × 8 while the below-active cache is rebuilt. Firefox and Safari report no device memory and keep the full 64 MiB, so an iPhone gets the desktop budget. No browser offers a memory-pressure signal; only a hidden page frees the caches. With WebGL 2 the GPU art texture (31.6 MiB at 4K) and a blank editor's extra stage-sized surfaces (about 12 MiB at 1440 × 900) remain ([18](../research/stack-refactor/18-before-after.md), "Regression fixes"). | Thresholds were set from the cache sizes, not measured on phones; needs devices. |
| Strict CSP | Browsers without constructable stylesheets fall back to a `<style>` element, which needs `style-src 'unsafe-inline'`. GIF encoding and compression of large project and Aseprite cels off the main thread need `worker-src blob:`; without it both run on the main thread (compression in short slices, so the page stays responsive, but one cel at a time). The first large cel tries one worker, so such a policy logs and reports one violation per page. The standalone app's autosave worker is a same-origin file (`worker-src 'self'`). | All target browsers support constructable stylesheets. |
| Compression workers | A compression worker that stays alive but stops answering is given up after 30 s plus 1 s per MiB of its cel (about 63 s for a 4K cel). Until then the save, autosave or update backup waiting on that cel waits too, and the editor stays inert during an update backup. After that, the cel and every later one run on the main thread for the rest of the page. | A shorter deadline would give up on slow but working phones; a silent worker was never seen outside a fault probe. Retrying workers after a missed deadline would repeat the wait. |
| Autosave | Edits are stored 250 ms after they stop, and at once when the page is hidden, left or frozen; the write is started, not awaited, so a tab closed or killed while it runs (about 1–3 s for a 4K drawing) keeps the previous record. While another drawing is in the "previous" slot, each autosave reads it back on the page to refresh the Document menu. Saving an Aseprite file copies the whole document first (about 85 ms at 4K × 4 layers). | A page cannot delay its own unload. The other two are main-thread reads outside the autosave and export paths changed in [13-load-paths.md](../research/stack-refactor/13-load-paths.md). |
| Languages | Ten languages, written and second-read by AI translators, not yet read by native speakers. Key caps (`Ctrl`, `Shift`, `Enter`, `Esc`, `Delete`) are written as on an English keyboard in every language, while German sentences say `Strg` and `Eingabetaste`. Words that are data stay as they were written: document, layer and frame names (also the default "Layer 1"), an undo label from a host, and a provider's own notices, prices and units. The example prompts of the Generate tool are English, because a pressed one is sent to the model as written; a third-party AI provider without catalog keys shows in its own language. A language whose file cannot be fetched leaves the editor in the language it had. Right-to-left languages are not among the ten and the layout was not tested in one. | Native review and device checks of long labels need people; key caps would need a keyboard-layout table per language. |
| Very large screens | On ultrawide and 4K displays the chrome sits at the far corners; there is no UI-scale option. | Works correctly; a density option is polish. |
| Help on touch | Tooltips need a hover or keyboard focus. Touch has the plain labels in the Options popover and the shortcuts sheet, but no long-press help on icon buttons. | A long press on a tool would compete with drawing gestures; needs a design of its own. |
| Very small embeds | When the controls and artwork cannot share the host box, enabled panels can use a launcher or a scrollable controls dock. | The available CSS pixels limit how many full-size controls fit at once. |
| Fitted artwork | The artwork fits around the window center unless that would leave it both under half the size it could have elsewhere and under a quarter of the window's shorter side, or under 48 CSS px when something larger fits. Near those lines, a resize of a few pixels can switch it between a small centered fit and a larger one beside a panel. In windows too small for both the panels and the artwork, such as 320×200, very thin artwork can sit in a narrow gap between the top bars. | A smooth trade between size and centering would move the artwork on every resize; the gap case needs windows smaller than any supported phone. |
| Touch undo gesture | The two-finger and three-finger taps were tested with synthetic touches in Chromium only. | Needs real devices (see above). |
| AI off and bundlers | With AI off, a bundler (Vite, webpack) still copies the editor's AI interface files (`ai-*.js` chunks, about 51 KiB gzip, no provider addresses) into the host's build output. Nothing requests them, but a service worker that precaches every built file downloads them. | Keeping them out needs the host to hand the AI interface in through `ai`, an API change made only if a host needs it. Exclude `ai-*.js` from precache lists. |
| Panel arrangement across editors | A panel's side, size and Float over artwork choice are saved per site in this browser (`localStorage["pixiful-panels"]`), so every editor on one origin shares them, but editors already open don't follow a change live; each picks it up at its next start. A host cannot yet turn this saving off or supply the arrangement itself. | Same trade as Use AI below; a host option is added when an embedding host needs its own arrangement. |
| AI: Use AI across editors | Main menu › AI › Use AI is saved per site in this browser (`localStorage["pixiful-ai-off"]`), so every editor on one origin shares it, but editors already open don't follow a change live; each picks it up at its next start. | A live sync (a `storage` listener) adds eager code for a rare case; PixelDoll recreates its editor per image anyway. |
| AI: AI providers in the loader form | With the `{ load }` form, Main menu › AI lists AI providers until AI first loads, even when `load` returns only host providers. Until then it opens the host's sign-in when signed out and otherwise has nothing to show; once loaded, the row goes. | The menu can't tell which providers `load` returns without loading provider code at start. |
| AI: PixelLab Best results | Small Best (Pixel art Pro) images can come back as several separate pieces (a head, a hand) instead of one sprite; each shows as its own result to page through. | The provider returns them that way; Pixiful shows what came back rather than guessing how to join them. |
| Zen mode, keyboard | Opening an edge from its handle focuses the first control there, but Tab follows document order: the artwork sits between Colors and Zoom, so tabbing out of Colors lands on the artwork and closes the bottom edge before Zoom. Top-edge bars before Tool options are reached with Shift+Tab. | Zoom has shortcuts (+, −, 0, 1). Reordering the groups in the DOM changes the normal Tab order for everyone. |
| Render backends | The Canvas 2D fallback is exact at fractional zoom of at least 1 only while at most 256 document columns plus rows are visible (a fitted document up to 128 × 128); larger views, and zoom below 1, can paint a neighbouring document pixel at pixel boundaries (WebGL 2 is exact), because exact strips cost 3–14 ms more per full redraw there ([17](../research/stack-refactor/17-render-lifecycle.md)). With WebGL 2, screenshot and session-replay tools that copy canvases see only the overlay canvas, and host overlays cannot read or blend with the artwork. A translucent bed or checker theme token draws over black with WebGL 2 but lets the page show through with the Canvas 2D stand-in. Context loss, eviction, the two-context budget, back-off, too-large screens and hidden-page and `display: none` release were tested with `WEBGL_lose_context` and SwiftShader in Playwright; no phone GPU, real eviction or iOS background kill was run. A loss during a stroke demotes at once (the stand-in draws the stroke on); the return to the GPU backend waits for `pointerup`. The off-screen release (3 s after an editor leaves the viewport) was tested by moving editors out of view in Playwright, not on a long scrolling host page. WebGPU (explicit, or `auto` past the WebGL budget) shows its stand-in's frames for its first 80–150 ms on a page; it was tested only in Edge on Windows with a desktop GPU (Playwright's Chromium cannot create a device on Windows; headless Firefox and WebKit have no adapter), so CI skips its e2e tests, and device loss was simulated with `GPUDevice.destroy()`. | Phone measurements are separate work (ADR-0009, [14](../research/stack-refactor/14-challenge-round2.md)). |
| Zen mode, devices | Edge handles against the iOS home indicator and Safari's bottom bar, Android back swipes near the side handles, and Apple Pencil hover were tested only in emulation. | Needs real devices. |
| Exact pixels outside PNG and GIF | PNGs export without a canvas, and still PNGs and a GIF's first frame open without one, so their pixels are exact: a canvas premultiplies alpha in every browser, Brave adds noise to every canvas read and write (default and strict Shields), and Firefox with `privacy.resistFingerprinting` (or fingerprinting protection with all targets) returns random pixels. Checked on 8 December 2026 in Chromium, Brave 1.100 default and strict, and Firefox with each setting: PNG open and export, and GIF open, were exact in all of them. The browser still decodes JPEG, WebP and AVIF (noisy in Brave, random under Firefox's resistFingerprinting, which also reaches AI results that come back in those formats), animated PNGs, PNGs with an EXIF chunk or an unknown critical chunk, GIFs whose frame runs past the screen or that have no palette, damaged files, and every PNG where `DecompressionStream` is missing. 16-bit PNGs keep each sample's high byte, as libpng's strip does. Unverified: the WebGL chrome reads theme colors that are not hex or `rgb()` (such as `color(srgb …)`) through a 1-pixel canvas (`src/ui/render/gpu-shared.ts`), which resistFingerprinting may randomize. | JPEG, WebP and AVIF are lossy, so exact colors carry no meaning there; opening only the first GIF frame matches the browser's behavior before. |

## Aseprite files

| Limitation | Why |
|---|---|
| An edited cel keeps only the pixels inside the canvas; untouched cels keep their off-canvas pixels. | Pixiful cels are canvas-sized. |
| Layer opacity is stored in 8 bits, so 50% saves as 128/255. Frame durations are 10 ms to 10 s. | Aseprite's file format. |
| Groups show as their layers; a group composed as one image (experimental in Aseprite 1.3) opens as one layer and saves back as a group only while unchanged. | Pixiful has no layer groups. |
| An edited tilemap cel saves its layer as an image layer; the tileset is kept. Pixiful shows the first frame's palette; a sprite with a different palette per frame is saved as RGBA once that palette is edited. | Pixiful has no tile or per-frame palette editing. |
| Normal-blend layers mix with Pixiful's own blending, which can differ from Aseprite by a few steps per channel where translucent pixels mix: most where a cel's opacity and its layer's combine, or where a blend mode such as Color Dodge magnifies a difference below it. | Pixiful's documented compositing, and cel opacity kept in the pixels. |
| Reference layers open hidden and stay reference layers. | Aseprite never draws them in the sprite. |
| An indexed or grayscale sprite is saved as RGBA, without a notice, once a drawn color is not in its palette (for example a translucent color, or the transparent entry's color on a normal layer), once a cel drawn at less than full cel opacity is edited (Pixiful keeps cel opacity in the pixels), or once a Background must hold a color its palette lacks (such as the transparent area a canvas resize adds). | The colors could not be kept otherwise. |
| A Background stays one while it is the bottom layer at full opacity and Normal blend; otherwise it is saved as a normal layer. | Aseprite draws a Background before every other layer and ignores its opacity and blend mode. |
| A blend value Aseprite keeps for internal use (only a script can set one) draws as Normal, and is saved back while the layer stays Normal. | It is not one of Aseprite's documented blend modes. |
| A cel split off by z-index stays a separate layer after saving when its look (visibility, opacity, blend) differs from its layer's, when it shares a frame with it, or, with composed groups, when layers were added, removed or moved. | Only then can its z-index place it where Pixiful shows it. |
| A tag spans from its first to its last remaining frame, so moving frames out of order can widen it. Slice keys follow their source frames (a new frame shows the key of the frame before it). | Pixiful has no tag or slice editing. |
| Old chunks (old slices, masks and paths) are dropped when the file is saved. | Aseprite no longer writes them. |
| Project files and recovery copies of an opened Aseprite sprite include the original file, so they grow by its size. Saving re-reads it on the main thread. | The original file is what lets everything Pixiful does not show save back unchanged. |
| A `.pixiful` project saved from an opened Aseprite sprite keeps that sprite, so when it is opened again Save still offers Aseprite first. | The project still holds everything the Aseprite file needs. |
| Sprites with more than 4,096 frames do not open, and palettes longer than 4,096 colors show their first 4,096 (the rest is saved back while the palette is not edited). | Editor limits. |

## Host controller (added after iteration 5)

Covered by unit, end-to-end and integration tests in emulation only. See [host-controller.md](../architecture/host-controller.md) §7.

| Area | Limitation | Why it was left |
|---|---|---|
| Linked cels | One source shown in several frames (mirrored or repeated cels) is not modelled; equal images are separate cels. | The host adapter can write the same bytes to several addresses in one `transaction`. |
| As worn editing | A host display (`setDisplay`) is read-only; painting needs the source view. | A writable composite needs hit testing through the host's compositor. Deferred until a consumer needs it. |
| Working-set size | Cels are full document-size buffers; a whole-character projection must be bounded by the host before `load`. | Sparse storage is an architecture change (see Memory above). |
| Durable history | Undo history, draft records and tokens are session-local; reloading restores saved pixels and drafts only. | Persistence and conflict handling are the host's. |
| Tooltip after a policy change | If a policy change hides a tool button while the pointer rests on it, its tooltip stays until the pointer moves. | Needs a policy change mid-hover; harmless and self-correcting. |
| Host tool keys | A host tool can claim keys only while the canvas has focus. | Global shortcut ownership would conflict with the host page. |

## Deferred polish (design)

- Corner radii are not fully concentric in a few nested controls.
- The layer opacity knob sits close to the sheet edge on touch.
- On wide-but-short embeds the rail sits 8 px under the options capsule.
- Motion uses fixed curves with a small overshoot, not interruptible springs.

## Future features (not defects)

Selection add/subtract; image and selection scaling; palette lock and recent colors; dither and outline tools; frame tags and sprite-sheet JSON; sprite-sheet import and tiled preview; touch paths for grid and rulers; a fingers-navigate-only mode once a pen is seen; a "welcome back" notice when recovery restores a drawing; a UI-scale option for very large screens.

**Rejected:** Lospec (or any) network palette import. The editor makes no network requests of its own; AI requests go only to a provider the user or host configured, and only when the user asks.

## Deliberate behavior

- There is no element-level onion-skin option for drop-in embeds; the host controller has one.

## Tooling

- Node 25 is outside Vitest's declared engine range: npm warns, and the tests pass.
- Test servers never reuse a running server. Concurrent runs in two checkouts need `PE_TEST_PORT_BASE` (see [playwright.config.ts](../../playwright.config.ts)).
- The Firefox 512 MiB budget test in `iteration3.spec.ts` is sensitive to machine load.
- `scripts/review-shots.mjs` needs the dev server on port 5173.
- Screenshots are not kept in the repository. Tests still write them locally; past ones remain in the git history. The design mockups under `mockups/` stay.

## Closed in iteration 6

| Item | How |
|---|---|
| Compact options bar showed unlabelled icons | Options open in a popover with a label and one explanation line each. |
| Embed API could not set mirror, pixel-perfect, fill mode or filled shapes | `setToolOptions()`; `getState()` reports the same keys. |
| Help was native `title` tooltips | Custom tooltips with name, shortcut and one plain line; no `title` attributes remain on controls. |
| "Filled" reused the bucket glyph | Its own icon (a solid square). |
| Color well swatches overlapped too much | The well was redrawn for the palette bar. |
| DESIGN.md had drifted | Rewritten from `src/ui/styles.ts`. |
| Undo and redo rows did not name the action | They do (menu rows and tooltips). |
| The browser tab did not show the document title | It does, with a dot for unsaved work. |
| Pixel-perfect had no explanation | "Clean lines", with one line that explains it. |
