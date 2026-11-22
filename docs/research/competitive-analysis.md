# Competitive analysis — browser pixel-art editor + embeddable SDK

**Date:** 2026-11-22  
**Author:** research/review role (no product code written)  
**Scope:** desktop and browser pixel editors, plus embeddable image-editor SDK APIs.  
**Rule:** every repo below was used for research/inspiration only. No third-party code was copied into this product.

---

## 1. Scope & method

- Shallow clones (`git clone --depth 1`) into `research-cache/` (git-ignored), then read actual `LICENSE`/`EULA`, entry points, model classes, rendering, undo, drawing algorithms, I/O, build files, and test layout.
- Repos read: `aseprite/aseprite`, `LibreSprite/LibreSprite`, `Orama-Interactive/Pixelorama`, `piskelapp/piskel`, `lospec/pixel-editor`, `maierfelix/poxi`, `rhinoc/xprite`, `0b01/xprite-editor`, `jvalen/pixel-art-react`, `scaleflex/filerobot-image-editor`, `nhn/tui.image-editor`.
- Closed products (GraphicsGale, Pro Motion NG, Pyxel Edit, Pixilart) were assessed from public product/docs pages only; anything not directly visible there is marked **unverified**.
- SDK API notes for Pintura, Photopea and Uppy come from their public docs (URLs in section 9). Exact version-specific behavior not exercised here is marked **unverified**.
- “Verified” means read in source or official docs on the date above. Commit heads observed: Aseprite `e593180`, LibreSprite `5f8c7ed`, Pixelorama `5609dba`, Piskel `d5522e6`, Lospec `e22aba4` (deprecation commit), Poxi `08e58c0`, Xprite `2bbf68f`, xprite-editor `660b07f`, pixel-art-react `73b57b6`, Filerobot `a7cce31`, TUI `9ee993e`.

---

## 2. Per-product findings

### 2.1 Desktop

#### Aseprite
- **License:** `EULA.txt` (proprietary EULA), not OSI open source. EULA §2(c) bans reverse engineering; §2(g) permits compiling/modifying source only for personal use or contribution. Repo README says app is EULA while some modules are MIT (`README.md`, `src/README.md`); `src/doc/LICENSE.txt` is MIT. Historically GPLv2 until 2016 — LibreSprite’s README records the exact fork commit.
- **Entry/build:** `src/main/main.cpp`; CMake/C++17 (`CMakeLists.txt`), laf + Skia UI backend, many vendored third-party libs (libpng, libwebp, freetype, harfbuzz, lua, curl, etc.).
- **Document model:** `Sprite` owns a layer tree and frame count (`src/doc/sprite.h`); `Layer`/`LayerGroup`; `Cel` has a `gfx::Rect bounds`, opacity, and an `Image*` (`src/doc/cel.h`). Frames are indices; cels are looked up per layer/frame.
- **Pixels:** `doc::Image` is a typed, row-addressed buffer with `uint8_t*` addresses, `rowBytes()`, `bytesPerPixel()` and templated pixel traits (`src/doc/image.h`, `src/doc/image_impl.h`). Formats: RGB, grayscale, indexed, bitmap.
- **Rendering:** software compositor `render::Render` composites cels/layers into `Image` buffers, then the UI layer presents them (`src/render/render.cpp`, `src/render/render.h`). Not canvas/WebGL.
- **Undo:** command pattern. `app::Cmd : undo::UndoCommand`, grouped by `CmdTransaction`; `DocUndo` owns an `undo::UndoHistory` (`src/app/cmd.h`, `src/app/cmd_transaction.h`, `src/app/doc_undo.h`). Commands expose `onMemSize()` — memory-aware but still command/snapshot-per-edit.
- **Algorithms:** `src/doc/algo.h` distinguishes “perfect” and “continuous” lines (Bresenham-family), plus ellipse/arc/spline. Flood fill is the Allegro/Shawn Hargreaves segmented scanline algorithm with tolerance and non-contiguous mode (`src/doc/algorithm/floodfill.cpp`).
- **Formats:** native `.ase/.aseprite` chunked/zlib format, publicly specified in `docs/ase-file-specs.md`; imports/exports PNG/GIF/JPEG/WebP via `src/dio`, imports PSD via `src/psd`, filters/quantization in `src/render`. CLI tooling in `tests/`.
- **Tests:** 37 `*_tests.cpp` in `src/` plus shell-based CLI tests in `tests/`.

#### LibreSprite
- **License:** GPL-2.0 (`LICENSE.txt`); fork of Aseprite at the last GPLv2 commit (documented in `README.md`). Source headers in `src/main/main.cpp` still say GPLv2.
- **Entry/build:** `src/main/main.cpp`; CMake with SDL2/SDL2_image backend (`CMakeLists.txt`, `src/she/`), QuickJS scripting, embedded `src/undo` library.
- **Document model/pixels:** same Aseprite lineage — `src/doc/image.h` exposes `getPixelAddress/getPixel/putPixel` over typed row-strided buffers; `Sprite`/`Layer`/`Cel` in `src/doc/`.
- **Rendering:** software compositor (`src/render/render.cpp`) with onion-skin support; SDL surfaces for presentation.
- **Undo:** own `src/undo/undo_history.{h,cpp}`, `undo_state.h`, `undo_command.h`; command objects linked as states, undo/redo pointers. Same design as Aseprite, now vendored in-tree.
- **Algorithms:** `src/doc/algorithm/floodfill.cpp` (Allegro-derived segments), `hline.h`, polygon/rotate/resize.
- **Formats:** `.ase` lineage, PNG/GIF/JPEG/WebP via loadpng/libarchive, plus QOI; scripting API.
- **Tests:** 39 `*_tests.cpp`; `src/tests/test.h`.

#### Pixelorama
- **License:** MIT (`LICENSE`).
- **Entry/build:** Godot 4.7 project; main scene `src/Main.tscn` / `src/Main.gd` (`project.godot`). GDScript, no npm build; CI exports native and **Web** presets (`export_presets.cfg`). Runtime deps are Godot plus bundled addons (`aimg_io`, `gdgifexporter`, `keychain`, `SmartSlicer`, etc.).
- **Document model:** `Project` holds `frames: Array[Frame]`, `layers: Array[BaseLayer]`, `undo_redo := UndoRedo.new()` (`src/Classes/Project.gd`). `Frame.cels` is an array parallel to layers; each cel is a `PixelCel`/`GroupCel`/`CelTileMap` (`src/Classes/Frame.gd`, `src/Classes/Cels/`).
- **Pixels:** each `PixelCel` stores a Godot `ImageExtended` (extends `Image`) plus an `ImageTexture`; indexed mode uses a separate `R8` `indices_image` and palette (`src/Classes/Cels/PixelCel.gd`, `src/Classes/ImageExtended.gd`).
- **Rendering:** Godot `CanvasItem` with a `Texture2DArray` of layer textures and a shader (`src/UI/Canvas/Canvas.gd`); not web canvas.
- **Undo:** Godot `UndoRedo` actions with `add_do_method`/`commit_action` (`src/Autoload/DrawingAlgos.gd`, `src/Autoload/Global.gd`); max steps configurable (`Global.max_undo_steps`).
- **Algorithms:** `Geometry2D.bresenham_line`, custom ellipse rasterizer derived from the easyfilter Bresenham reference (`src/Autoload/DrawingAlgos.gd`, `get_ellipse_points`); flood fill is a GDScript port of the Allegro segmented algorithm (`src/Classes/FloodFillObject.gd`, comment cites Allegro 4.2.1).
- **Formats:** `.pxo` = ZIP with `data.json` + PNG payloads (`src/Autoload/OpenSave.gd`); imports APNG/GIF/video via addons; exports PNG/spritesheet/GIF.
- **Tests:** no first-party test suite found; `addons/` contains third-party plugins.

#### GraphicsGale (closed, freeware since 2017)
- **License:** proprietary freeware; no source. Official site: <https://graphicsgale.com/us/>.
- **Platform:** Windows.
- **Model/features (docs):** layers, frame-by-frame animation, real-time preview, onion skinning, palette control, selective color erase, sprite-sheet/per-frame/GIF export, TWAIN import. Formats advertised: `.ico`, `.gif`, `.avi`, `.cur`, `.ani`.
- **Assessment:** strong animation/icon workflow and very light; dated UI, Windows-only, no modern web/pipeline interop. No public API/embedding. **Internals:** no source, so entry point, pixel storage, rendering and undo design are not auditable.

#### Pro Motion NG (closed, commercial)
- **License:** proprietary commercial; no source. Official site: <https://www.cosmigo.com/promotion/>.
- **Platform:** Windows (Linux/macOS only via compatibility layers — **unverified**).
- **Model/features (docs):** Deluxe Paint-like workflow, image + animation layers, tile-map engine, onion skin/light table, tile/pattern drawing, bitmap fonts, flexible/isometric grids, extended palette editor.
- **Assessment:** deepest tile/palette workflow for production pixel art; commercial, Windows-centric, dense UI. No embedding. **Internals:** closed source; no entry/pixel/undo audit possible.

#### Pyxel Edit (closed, commercial)
- **License:** proprietary commercial; no source. Official docs: <https://pyxeledit.com/features.php>, changelog <https://pyxeledit.com/etc/changelog.php>.
- **Platform:** Windows/macOS.
- **Model/features (docs):** tile references with rotate/flip, tile-set import and auto-identification, tilemap export to XML/JSON/plain text, frame animation + onion skin, sprite-sheet/GIF export, group layers.
- **Assessment:** best-in-class tile workflow; not a general editor, small team, slow release cadence (0.4.9 in 2020 → 0.4.96 in 2026), no Linux/web. **Internals:** closed source; no entry/pixel/undo audit possible.

### 2.2 Browser

#### Piskel
- **License:** Apache-2.0 (`LICENSE`), package `Apache-2.0`.
- **Entry/build:** `src/index.html` + `src/piskel-boot.js`; Vite build concatenates the legacy namespace scripts (`vite.config.js`). Runtime dependency only `minimist`; jQuery-like `$.namespace` in-tree.
- **Model:** `Piskel.layers[]`; each `Layer.frames[]` (layer-major) (`src/js/model/Layer.js`, `Piskel.js`). `Frame` stores a `Uint32Array` RGBA pixel grid, not a canvas (`src/js/model/Frame.js`).
- **Rendering:** canvas2d, off-DOM 1:1 frame canvas scaled to a display canvas; per-layer composite renderers and caching (`src/js/rendering/frame/FrameRenderer.js`, `src/js/rendering/layer/LayersRenderer.js`).
- **Undo:** replay + periodic snapshot hybrid. `HistoryService` records actions, serializes full Piskel snapshots every 50 states, max 500, and replays from the nearest snapshot (`src/js/service/HistoryService.js`).
- **Algorithms:** Bresenham lines (`src/js/utils/PixelUtils.js`); queue-based linear flood fill; PaintBucket tool replays actions for undo (`src/js/tools/drawing/PaintBucket.js`).
- **Formats:** `.piskel` JSON with base64 PNG layer spritesheets (`src/js/utils/serialization/Serializer.js`); PNG/GIF/spritesheet export.
- **Tests:** 32 Karma/Jasmine unit tests + Playwright e2e/visual suites (235 files under `tests/`).

#### Lospec Pixel Editor
- **License:** GPL-3.0-only (`LICENCE`, package). **Deprecated** 2024-06-29: “no longer in development … may contain bugs” (`README.md`).
- **Entry/build:** legacy script includes (`js/pixel-editor.js` uses `//=include`), gulp + Handlebars + Sass build (`build.js`, `views/*.hbs`), Express dev server.
- **Model:** one `<canvas>` per layer (`js/layers/Layer.js`); no animation frames (single-frame document). Layer list with visibility/lock/merge/flatten.
- **Rendering:** canvas2d per layer, plus a temporary preview canvas for line/rect/ellipse, a VFX selection canvas and pixel-grid canvas (`js/layers/PixelGrid.js`).
- **Undo:** command objects (`HistoryState`) that capture per-layer `ImageData` for canvas edits and specific before/after data for resize/color operations (`js/History.js`); limit default 200 states.
- **Algorithms:** Bresenham lines drawn with `fillRect` (`js/layers/Layer.js` `drawLine`); scanline/stack flood fill on `ImageData` (`js/tools/FillTool.js`); ellipse by parametric `sqrt` sampling plus per-pixel `fillRect` (`js/tools/EllipseTool.js` `previewEllipse`).
- **Formats:** `.lpe` JSON project (layer data URLs), PNG export (`js/FileManager.js`); autosave to localStorage.
- **Tests:** none found.

#### Pixilart (closed, web + apps)
- **License:** proprietary service; no source. Public feature page: <https://www.pixilart.com/features>.
- **Features (docs/UI):** layers (blend modes, opacity, clipping, filters, transform), frames/GIF animation with onion skin and per-frame speed, tile mode, custom canvas sizes, text tool, dithering, custom brushes, autosave, download layers/frames/GIF/sprite sheet/transparent GIF, `.pixil` files, community/accounts, ads/PRO.
- **Assessment:** strongest free social/community loop and broad feature set; closed, account-centric, ads, no embeddable API. Exact engine/undo internals **unverified**; all internals (entry, pixel storage, rendering, undo) are unavailable for source audit.

#### Pixelorama Web
- Godot Web export of the Pixelorama project; `export_presets.cfg` defines a `Web` preset. It is the full desktop app in WASM, not a small SDK component.
- **Verified:** web export preset exists. **Unverified:** official hosted URL, load size, mobile browser performance, and whether project files round-trip identically in the web build.

#### Poxi
- **License:** BSD-2-Clause (`LICENSE`), package `BSD-2-Clause`; last commit 2017.
- **Entry/build:** `src/index.js` class `Poxi`; Rollup 0.41 + Buble bundle, Electron 1.6 dev shell (`build.js`, `package.json`); no runtime dependencies.
- **Model:** layers contain “batches” (tile-like chunks with bounds and a WebGL texture) rather than one flat buffer (`src/layer/index.js`, `src/batch/index.js`); animation preview/onion filters exist, but no full frame timeline verified.
- **Rendering:** WebGL with custom shaders (`src/render/shaders.js`, `src/render/main.js`); flat UI.
- **Undo:** command stack of batch operations; each command holds before/after batch data; undo/redo triggers GPU redraw (`src/stack/undo.js`, `src/stack/cmd.js`, `src/env/fill.js`).
- **Algorithms:** flood fill over a binary shape mask, then batch writes (`src/env/fill.js`).
- **Formats:** PNG download (`src/index.js`), localStorage persistence (`src/storage/*`); no documented project format.
- **Tests:** none found. Abandoned, experimental.

#### Xprite (rhinoc/xprite)
- **License:** GPL-2.0-only (`LICENSE`, root `package.json`); independent project inspired by Aseprite/LibreSprite.
- **Entry/build:** pnpm monorepo; React 18 app in `apps/editor` (`apps/editor/index.html`, Vite), core package `packages/editor-core`; 156 `*.test.ts` files.
- **Model:** `EditorDocument.timeline` with `layers[]` and `frames[]`, each frame’s `cels[]` parallel to layers (`packages/editor-core/src/document/`). Strong validation/limits.
- **Pixels:** `PixelBuffer` RGBA `Uint8ClampedArray`; history snapshots can be zlib-compressed immutable `EncodedRgbaPixels` with a bounded decoded cache (`packages/editor-core/src/document/pixel-storage.ts`).
- **Rendering:** canvas2d presentation with source/base canvases and `putImageData` (`apps/editor/src/components/canvas/editor-canvas.tsx`); WebGL only for optional normal-map lighting.
- **Undo:** command objects (`HistoryCommand`) with copy-on-write **32×32 tile patches** captured once per stroke, plus structure/mask/palette commands; `maxBytes` memory budget (`packages/editor-core/src/history/history.ts`). Very good reference.
- **Algorithms:** Bresenham centerline expansion, ellipse and polygon scanline geometry (`packages/editor-core/src/canvas/raster/geometry.ts`); run/span-based flood fill with visited markers (`packages/editor-core/src/canvas/raster/index.ts`).
- **Formats:** `.aseprite` decode/encode (`src/import-export/aseprite/`), PNG/WebP/GIF import, PNG/APNG/WebP/GIF export (`src/import-export/image/`), sprite sheets; local project/recovery storage.
- **Embedding:** `apps/editor/src/embedded-runtime.ts` + `host-contracts.ts` expose an app runtime and host ports; not documented as a stable public SDK (**unverified**).

#### pixel-art-react
- **License:** MIT (`LICENSE.md`).
- **Entry/build:** React 16 + Redux + Immutable.js (`src/index.jsx`, `package.json`), webpack/Babel.
- **Model:** a frame is an Immutable `List` of CSS color strings per cell; frames live in Redux (`src/store/reducers/framesReducer.js`, `activeFrameReducer.js`). No layer stack, no pixel buffer.
- **Rendering:** one DOM element per pixel cell (`src/components/PixelCanvas.jsx`); export rasterizes to canvas for PNG/GIF (`src/utils/canvasGIF.js`).
- **Undo:** `redux-undo` full-state snapshots filtered to drawing actions (`src/store/configureStore.js`).
- **Algorithms:** BFS flood fill over the cell list (`activeFrameReducer.js` `applyBucketToGrid`); no Bresenham line tool.
- **Formats:** project state stored in localStorage (frames/palette/cell size); PNG/GIF export (`src/utils/canvasGIF.js`) and CSS `box-shadow` export (`src/utils/cssParse.js`). No portable project-file format found.
- **Tests:** 10 Jest suites (`test/`).

#### xprite-editor (0b01, Rust)
- **License:** GPL-3.0 (`LICENSE`); last commit 2020.
- **Entry/build:** Cargo workspace (`xprite`, `native`, `web`); native uses glium + imgui (`native/Cargo.toml`), web uses stdweb + WebGL (`web/Cargo.toml`).
- **Model:** `Frames` = `Vec<Layers>`; `Layer.content` is a **sparse `IndexSet<Pixel>`** of edited pixels, not a full raster (`xprite/src/core/frames.rs`, `xprite/src/layer/mod.rs`, `xprite/src/core/pixels.rs`).
- **Rendering:** native OpenGL / web WebGL, immediate-mode UI.
- **Undo:** full `Frames` clone snapshots in two stacks (`xprite/src/core/history.rs`); simple but memory-hungry.
- **Algorithms:** separate `algorithms/` for line (Bresenham, pixel-perfect, continuous, 45° snap), ellipse, flood fill (4/8-neighbour DFS with visited grid), rotsprite, selective antialias, WFC texture synthesis.
- **Formats:** `.ase` via bundled `ase-rs`, image export.
- **Tests:** none found. Useful as an algorithm catalogue, not as a product reference.

### 2.3 Embeddable SDKs (source findings)

#### Filerobot Image Editor
- **License/build:** MIT; Lerna monorepo with `packages/filerobot-image-editor` (vanilla wrapper) and `packages/react-filerobot-image-editor` (React UI); Babel build to `lib/`, not a bundler-first ESM package.
- **Entry/API:** `packages/filerobot-image-editor/src/index.js` is a class around `ReactDOM.createRoot`, exposing `render()`, `terminate()`, `getCurrentImgData()`, `updateState()`.
- **Model:** a photo-editing design state, not a layer/frame document — image plus annotations/filters/crop/rotate state. Undo/redo stores **past/future design states** (`src/actions/undo.js`, `src/actions/redo.js`), i.e. snapshots rather than pixel patches.
- **Rendering:** React + `react-konva` scene graph on canvas (`packages/*/package.json`), styled-components UI.
- **Formats:** source URL/File/data URL; `onSave` returns edited image object + serializable `designState`; no native pixel format.
- **Deps/tests:** React 18, Konva 9, styled-components 5, `@scaleflex/ui`/icons; no first-party tests found. Heavy but integration-friendly.

#### TOAST UI Image Editor
- **License/build:** MIT; Lerna, webpack, Babel; `apps/image-editor` is the core package, with official React/Vue wrappers.
- **Entry/API:** `apps/image-editor/src/js/imageEditor.js` class; public methods include `loadImageFromURL`, `loadImageFromFile`, `addImageObject`, `addText`, `undo`, `redo`, `toDataURL`.
- **Model:** fabric.js object canvas (image + shapes/text/mask objects), not a pixel buffer. Undo/redo is a **command + Invoker** stack (`src/js/invoker.js`, `src/js/command/*.js`); each command implements execute/undo.
- **Rendering:** fabric.js canvas2d (`src/js/graphics.js`), CSS max-width/height scaling.
- **Formats:** image URL/File input, data URL output; no layered project format.
- **Deps/tests:** fabric 4, `tui-code-snippet`, `tui-color-picker`; 38 Jest spec files under `apps/image-editor/tests/`.

---

## 3. Feature matrix

Legend: **Y** = verified in source/docs; **P** = partial/limited; **N** = absent; **?** = unverified. Values with “unverified” were not explicitly documented.

| Product | Layers | Frames | Onion | Tilemap | Selection | Indexed palette | Undo | Native interop | Embed/SDK | License | Maintained 2026 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Aseprite | Y | Y | Y | Y | Y | Y | Y | `.ase`, PNG, GIF, WebP; PSD in | N | EULA | Y |
| LibreSprite | Y | Y | Y | N | Y | Y | Y | `.ase`, PNG, GIF, WebP | N | GPL-2.0 | Y |
| Pixelorama | Y | Y | Y | Y | Y | Y | Y | `.pxo`, PNG, GIF, APNG in | Web export only | MIT | Y |
| GraphicsGale | Y | Y | Y | N | ? | P | ? | ICO/GIF/AVI/CUR/ANI | N | Proprietary freeware | Low activity |
| Pro Motion NG | Y | Y | Y | Y | Y | Y | ? | PNG + own (unverified) | N | Commercial | Y |
| Pyxel Edit | Y | Y | Y | Y | ? | ? | ? | PNG/GIF/XML/JSON | N | Commercial | Y |
| Piskel | Y | Y | Y | N | P | N | Y | `.piskel`, PNG, GIF | N | Apache-2.0 | Y |
| Lospec | Y | N | N | N | Y | N | Y | `.lpe`, PNG | N | GPL-3.0 | N (deprecated) |
| Pixilart | Y | Y | Y | Y | Y | ? | ? | `.pixil`, PNG/GIF/sheet | N | Proprietary | Y |
| Pixelorama Web | Y | Y | Y | Y | Y | Y | Y | `.pxo`, PNG | P (WASM app) | MIT | Y |
| Poxi | Y | P | P | N | Y | N | Y | PNG | N | BSD-2 | N (2017) |
| Xprite | Y | Y | Y | Y | Y | P | Y | `.ase`, PNG/GIF/WebP | P (runtime) | GPL-2.0 | Y |
| pixel-art-react | N | Y | N | N | N | N | Y | PNG, GIF, CSS; localStorage | N | MIT | Y |
| xprite-editor | Y | Y | N | N | Y | P | Y | `.ase` | N | GPL-3.0 | N (2020) |

**Matrix takeaways**
- Table stakes for a credible 2026 editor: layers, frames, onion skin, rectangular/lasso selection, PNG + native-format interop, bounded undo.
- Tilemaps are the main desktop differentiator, but they are a product-sized subsystem (Pyxel Edit/Pro Motion/Aseprite), not a v1 checkbox.
- Among the products reviewed, none combines **MIT/Apache licensing + a small embeddable web component + pixel-native tooling**. That is the opening.
- The only actively maintained browser-native, Aseprite-interoperable competitor is Xprite — and it is GPL-2.0, so it cannot be reused in an MIT product.

---

## 4. Architecture observations from source

| Product | Pixel storage | Rendering | Undo design | Drawing / fill | Build & tests |
|---|---|---|---|---|---|
| Aseprite | Typed `doc::Image` row buffers (`uint8_t*`) | Software compositor into images, Skia/laf UI | Command + transaction, memory-size reporting | Perfect/continuous Bresenham lines; segmented Allegro flood fill | CMake/C++17; 37 unit files + CLI tests |
| LibreSprite | Same `doc::Image` model | Software compositor, SDL2 surfaces | Command states in vendored `src/undo` | Same lineage | CMake/SDL2/QuickJS; 39 unit files |
| Pixelorama | Godot `Image` per cel; separate R8 index image | `Texture2DArray` + shader in `CanvasItem` | Godot `UndoRedo` do-methods | `Geometry2D.bresenham_line`; Allegro flood port | Godot 4.7; no first-party tests |
| Piskel | `Uint32Array` per frame | canvas2d, off-DOM frame + scaled display canvas | Replay actions + snapshot every 50, max 500 | Bresenham; queue linear fill | Vite concat; 32 unit + Playwright |
| Lospec | Canvas + `ImageData` per layer | canvas2d per layer, temp preview canvas | Per-edit `ImageData` snapshots / state objects | Bresenham via `fillRect`; stack scanline fill | gulp/Handlebars; no tests |
| Poxi | Batching tiles with GPU textures | WebGL shaders | Batch-command stack with before/after data | Binary-shape flood fill | Rollup/Electron; no tests |
| Xprite | RGBA `Uint8ClampedArray`; zlib-compressed history buffers | canvas2d `putImageData` | **32×32 copy-on-write tile patches + `maxBytes`** | Bresenham geometry; span flood fill | pnpm/TS/React; 156 tests |
| xprite-editor | Sparse `IndexSet<Pixel>` per layer | OpenGL/WebGL | Full `Frames` clone per step | Rich algorithm catalogue | Cargo; no tests |
| pixel-art-react | Immutable list of color strings | One DOM element per pixel | `redux-undo` full-state snapshots | BFS bucket; no line tool | webpack/React; 10 Jest suites |
| Filerobot | Konva scene graph / image bitmap | Konva canvas | Command/history stack (docs) | Photo transforms, not pixel tools | Lerna/React/Konva; no tests found |
| TUI Image Editor | fabric.js object canvas | fabric canvas2d | Command + Invoker stacks | Object/shape editing, not pixel grid | Lerna/webpack/fabric; 38 spec files |

**Cross-cutting observations**
1. **Separate model from render.** Every serious editor keeps pixels in a typed buffer/Image and renders separately. The DOM-per-pixel approach (pixel-art-react) collapses at moderate canvas sizes.
2. **Canvas-per-layer is convenient but not free.** Piskel/Lospec do it; compositing and memory grow with layers. A single composite canvas with dirty rectangles and offscreen buffers is simpler to keep fast.
3. **Undo is the main memory risk.** Snapshotting full documents per stroke (xprite-editor, redux-undo) is easy but explodes; replay (Piskel) is compact but complex; command+patch (Aseprite, Xprite) is the best trade-off. Xprite’s 32×32 tile patches with a byte budget is directly applicable.
4. **Flood fill must be span/segment based.** Every mature implementation uses scanline segments or horizontal runs (Aseprite, LibreSprite, Pixelorama, Piskel’s linear fill, Xprite). Naive per-pixel BFS allocates too much and is visibly slow on large fills.
5. **Lines must be integer rasterized.** Mature tools use Bresenham-family integer walks and stamp a brush per pixel; canvas2d `lineTo` with antialiasing is unsuitable for pixel art.
6. **File formats split into two camps.** JSON + base64 PNG (`.piskel`, `.lpe`) is easy but bloated and slow; ZIP + JSON + PNG (`.pxo`) is better; binary chunked `.ase` is the interoperability standard artists expect.
7. **Tests are the exception, not the rule.** Only Piskel, Xprite and Aseprite have meaningful automated coverage; algorithm regressions (fill, selection bounds, export bytes) are common in issues.
8. **Browser input is under-engineered.** Pointer capture, coalesced events, pressure, touch-vs-scroll and devicePixelRatio are recurring bug sources; desktop-first code often ignores them.

---

## 5. Embeddable SDK API patterns

| SDK | Install | Public API shape | Events / callbacks | Wrappers | Lazy loading | Notes |
|---|---|---|---|---|---|---|
| **Filerobot Image Editor** | `npm i filerobot-image-editor` (+ React package) or CDN | `new FilerobotImageEditor(container, config)`, `render()`, `terminate()`, `getCurrentImgData()`, `updateState()` (`packages/filerobot-image-editor/src/index.js`) | `onSave(imageData, designState)`, `onClose(reason)`, `onBeforeSave`; design state is serializable and reloadable (`README.md`) | Official React; vanilla; community wrappers **unverified** | No built-in lazy loader; tree-shakable ESM; mount on demand | React 18 + Konva + styled-components is heavy; photo-editing model (crop/annotate/filters), not pixel layers. |
| **TOAST UI Image Editor** | `npm i tui-image-editor`; `@toast-ui/react-image-editor`, `@toast-ui/vue-image-editor` | `new ImageEditor(el, { includeUI, cssMaxWidth, cssMaxHeight })`; `loadImageFromURL`, `loadImageFromFile`, `addImageObject`, `addText`, `undo`, `redo`, `toDataURL` (`apps/image-editor/src/js/imageEditor.js`) | `objectAdded`, `objectModified`, `undoStackChanged`, `redoStackChanged`, `afterUndo`, `afterRedo` (`src/js/consts.js`) | Official React + Vue | No built-in lazy loading; large fabric.js bundle | fabric object model; no pixel grid/layers/frames; last commit 2022. |
| **Pintura** | Commercial modular ESM (`pintura.js`/CSS), custom element, framework adapters | `appendDefaultEditor(el, { src, imageReader, imageWriter, ... })` or `appendEditor`; image editor methods `loadImage`, `processImage`, `editImage`, `updateImage` (`docs/v8/installation/javascript`, `api/image-editor/methods`) | `load*`, `update`, `process*` events (`api/image-editor/events`) | Official React/Vue/Svelte/Angular/jQuery adapters | Modular plugin imports enable code splitting; no built-in lazy mount | **Commercial license**, photo/markup oriented; useful API precedent: `src` accepts File/Blob/URL/ImageData/ImageBitmap/canvas. |
| **Photopea** | No npm; `<iframe src="https://www.photopea.com#<encoded JSON>">` | Hash config: `files`, `resources`, `server`, `environment`, `script`; live messaging via `iframe.contentWindow.postMessage(scriptOrArrayBuffer, "*")` (`/api/`, `/api/live`) | Handshake strings `"done"`; `app.activeDocument.saveToOE("png")` returns ArrayBuffer; `app.echoToOE(...)`; optional server POST save | None official; any wrapper is community | Iframe is naturally lazy; load only when opened | Powerful PSD-class editor, but proprietary hosted service, network/CSP/privacy constraints, not pixel-native. |
| **Uppy Image Editor** | `npm i @uppy/core @uppy/dashboard @uppy/image-editor` | `uppy.use(ImageEditor, { quality, cropperOptions, actions, locale })`; Dashboard `autoOpen` | `file-editor:start`, `file-editor:complete`, `file-editor:cancel` (`uppy.io/docs/image-editor`) | Official Uppy plugins/framework integrations | Plugin loaded with Uppy; can be dynamically imported by host | Uses Cropper.js; crop/rotate/zoom/flip only — no drawing/layers. |

**Patterns worth adopting**
- **Container + explicit lifecycle** (`render`/`terminate`) rather than auto-global mount; Filerobot’s model is the cleanest for an embed.
- **One serializable design-state object** for save/resume (Filerobot), not just a raster blob.
- **Promise-returning commands** (`loadImageFromURL`, `toDataURL`) and explicit events for stack changes (TUI).
- **`src` accepts many input types** and an injectable writer (Pintura) — useful for host-controlled upload/storage.
- **Iframe/postMessage fallback** (Photopea) proves demand for “drop-in editor”; but it costs control, offline support and CSP simplicity.

---

## 6. Opportunities & shortcomings

### Gaps in the market
- **No MIT/Apache, small, embeddable, pixel-native web component.** Pixelorama is MIT but a full Godot app; Piskel is Apache but an app with a dated architecture and no SDK; Xprite is GPL; Aseprite is EULA; Lospec is GPL and dead.
- **Embedding is usually an afterthought.** Filerobot/TUI are heavy React/fabric/Konva bundles; Photopea is an external proprietary service; Pintura is commercial and photo-oriented.
- **Mobile/tablet is weak across open-source editors.** Piskel has documented iPad/Safari and pen issues; Pixelorama has tablet/pen and touch issues; Aseprite is desktop-only.
- **Export trust is a recurring failure.** Broken GIF export, extra PNG bytes, wrong channel order, save errors — artists abandon tools over one corrupted export.
- **Undo memory and large-canvas performance** are unsolved in several open-source tools; this is a chance to design for a byte budget from day one.
- **Interop is fragmented.** `.piskel`/`.lpe`/`.pxo` are silos; `.aseprite` + PNG + sprite-sheet JSON is the pragmatic bridge.

### Shortcomings to avoid copying
- Canvas-per-layer plus full redraw on every pointer move.
- Full-document snapshots per stroke.
- Antialiased canvas primitives for pixel tools.
- Account/community features baked into the editor core.
- Desktop-only hit targets and hover-only affordances.
- Feature sprawl (tilemaps, 3D, audio, scripting) before the core drawing loop is stable.

---

## 7. Recommended v1 features

### Must ship
| Area | v1 scope |
|---|---|
| Canvas | New/open, resize/crop, 1–1024 px per side (hard cap), checkerboard, zoom 1×–32×, pan, pixel grid at high zoom |
| Layers | Add/delete/duplicate/reorder, rename, visibility, lock, opacity; one active layer; no groups in v1 |
| Frames | Add/delete/duplicate/reorder, FPS, playback, onion skin (prev/next, configurable) |
| Tools | Pencil, eraser, bucket (contiguous + global), line, rectangle, ellipse, eyedropper, move layer, rectangular select, pan, zoom |
| Color | Foreground/background, palette (fixed + custom), recent colors, alpha; indexed mode deferred |
| Undo | Byte-budgeted command history; tile patches; coalesce a stroke into one step; undo/redo for pixels, structure and selection |
| Rendering | Single canvas2d compositor: start with full recomposite at most once per animation frame, then add dirty rectangles only if measured budgets miss; offscreen 1× composite, `imageSmoothingEnabled = false`, devicePixelRatio-aware |
| Input | Pointer Events + pointer capture + coalesced events; mouse/pen/touch; right-click erase; space-drag pan; wheel zoom |
| Files | PNG import/export; `.aseprite` **read**; PNG sprite-sheet export + JSON metadata; clipboard copy/paste; drag-and-drop; IndexedDB autosave/recovery |
| Embed | `<pixel-editor>` custom element with Shadow DOM; ESM library entry plus optional IIFE; explicit idempotent `definePixelEditor()` and lazy `loadEditor()`; attributes for `src`, `width`, `height`, `readonly`, `theme`; methods `open()`, `export()`, `undo()`, `redo()`; events `ready`, `change`, `save`, `error`; no global CSS |
| Quality | Keyboard shortcuts, focus states, reduced-motion, touch targets ≥ 44 px; golden-image tests for flood fill/lines/ellipse; Playwright pointer tests; import/export round-trip tests; undo memory tests |

### Should ship (v1.x)
- Lasso + magic wand, selection transform, copy/paste across frames/layers.
- GIF export and APNG import/export.
- Indexed palette mode with palette cycling.
- Symmetry (X/Y), pixel-perfect stroke option, custom brush sizes/shapes.
- Layer groups, frame tags, per-frame duration.
- `.aseprite` **write** (or at least round-trip-safe subset).
- Themes, i18n scaffolding, read-only viewer mode.
- Optional plugin/host adapter API (not a runtime plugin marketplace).

### Deliberately exclude from v1
- Tilemap/tileset editor, tile references, auto-tiling.
- 3D layers, audio tracks, video editing.
- Scripting runtime, extension marketplace, custom shader/filter pipeline.
- PSD, native desktop packaging, cloud sync/accounts/collaboration.
- Brush dynamics/velocity/MyPaint-style engines, animation curves.
- Full Aseprite feature parity; social/community features.

---

## 8. Bottom line

The winning v1 is not “Aseprite in a browser.” It is a **small, fast, local-first, MIT-licensed pixel editor that embeds like a video player**: typed-array document model, a measured canvas2d compositor, byte-budgeted patch undo, correct pointer/stylus input, trustworthy PNG/`.aseprite` interop, and a Shadow-DOM web component with a tiny, documented API. Tilemaps, 3D, scripting and social features are explicitly later.

---

## 9. Sources for closed products and SDK docs

- GraphicsGale official product page: <https://graphicsgale.com/us/>
- Pro Motion NG official product page: <https://www.cosmigo.com/promotion/>
- Pyxel Edit features/changelog: <https://pyxeledit.com/features.php>, <https://pyxeledit.com/etc/changelog.php>
- Pixilart features: <https://www.pixilart.com/features>
- Photopea API spec: <https://www.photopea.com/api/>; live messaging: <https://www.photopea.com/api/live>
- Pintura v8 docs: <https://pqina.nl/pintura/docs/v8/>; JS install: <https://pqina.nl/pintura/docs/v8/installation/javascript/>
- Uppy Image Editor: <https://uppy.io/docs/image-editor/>
- Issue evidence: Piskel <https://github.com/piskelapp/piskel/issues>, Pixelorama <https://github.com/Orama-Interactive/Pixelorama/issues>, Aseprite <https://github.com/aseprite/aseprite/issues> (issue numbers cited inline).

---

## 10. Red-team notes — how a new minimalist editor typically fails

Evidence is from open issues/source read during this review; issue links are the public trackers for the named products.

1. **Undo eats the tab.** Full snapshots per stroke (redux-undo, xprite-editor’s `Frames` clone) or unbounded history grow until the browser OOMs. Evidence: Pixelorama exposes `max_undo_steps` and Xprite added a `maxBytes` budget; Piskel caps history at 500 states. **Mitigation:** byte-budgeted patch commands, stroke coalescing, explicit “history full” behavior, memory tests at 1024².
2. **The grid overlay is the performance bug.** Per-pixel grid drawing on every frame tanks large canvases. Evidence: Pixelorama #415 “Bad performance on large canvases when the grid is enabled”, #85 “High CPU Usage”. **Mitigation:** draw the grid as a cached pattern/shader or only above a zoom threshold; never one DOM node per pixel.
3. **Pointer/stylus handling is treated as mouse input.** Ghosting, lag, pressure loss, pen-on-canvas jumps and touch scrolling break the core loop. Evidence: Pixelorama #418 “Cursor ghosting/flickering”, #1133 pen press makes canvas jump, #1273 tablet issue; Piskel #719 Surface pen, #557 Safari lag. **Mitigation:** Pointer Events, `setPointerCapture`, `getCoalescedEvents`, `touch-action: none` only on canvas, pressure optional, test on real tablets.
4. **Export/save is almost right.** A single extra byte, broken GIF, wrong channel order or failed save destroys trust. Evidence: Piskel #1201 PNG extra `00` bytes, #1277 reversed hex colors, #1197 offline PNG fallback; Pixelorama #1595 “Cannot export as gif”, #460 “File Failed to Save: Error code 12”. **Mitigation:** byte-level golden tests, round-trip decode, explicit error UI, atomic writes where possible, no silent fallback.
5. **Selection and fill disagree with the pixels.** Selection bounds/indicators diverge from actual mask; fill respects selection inconsistently or fills the wrong frame. Evidence: Piskel #1127 selection size inaccurate, #1234 multi-frame bucket fill; Pixelorama #639 flood fill issue, #1035 rect select doesn’t affect image. **Mitigation:** one mask representation, property tests comparing mask bounds to selected pixels, fill tests with holes/anti-aliased edges/selection.
6. **Saving is tied to the network or a single storage API.** Users lose work when online saves are disabled, storage is cleared, or quota is hit. Evidence: Piskel #1139 “Saving disabled, all online saves cleared”; IndexedDB/localStorage limits are well known. **Mitigation:** local-first IndexedDB + File System Access where available, autosave versions, export reminder, recovery on reopen.
7. **Mobile/tablet is a second-class citizen.** iPad/Safari and touch layouts are discovered late. Evidence: Piskel #1138 iPad/Chrome-on-iPad warning, #557 Safari lag; Pixelorama tablet/touch issues above. **Mitigation:** responsive layout from day one, touch gesture spec, test matrix including iPad Safari and Android Chrome.
8. **Feature sprawl outruns the core.** Tilemaps, 3D, audio, scripting and timeline complexity land before drawing/undo/export are solid. Evidence: Pixelorama now carries 3D/tile/audio cel types and a large timeline; Aseprite’s tilemap request has 100+ comments; Pyxel Edit is tile-first by design. **Mitigation:** freeze v1 scope, ship a boringly reliable core, add tilemaps only with a dedicated design spike.
9. **Embedding breaks the host page.** Global CSS, fixed-position modals, `window` access at import time, large React/fabric bundles, SSR crashes and iframe sizing make integration painful. Evidence: Filerobot/TUI bundle React/fabric/Konva and expose container APIs; Photopea needs an iframe + postMessage bridge. **Mitigation:** Shadow DOM, no globals, lazy ESM entry, SSR-safe import, explicit width/height contract, CSP-friendly (no eval), framework-agnostic events.
10. **License/provenance contamination.** Copying GPL/Aseprite code, fonts, icons or palettes into an MIT product creates a permanent compliance problem. Evidence: Aseprite EULA, GPL forks, and mixed-license assets in UI repos. **Mitigation:** clean-room implementation from specs/public algorithm descriptions; dependency license gate in CI; separate asset license inventory.
