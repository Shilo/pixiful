# Live UX research: browser pixel editors

Hands-on pass over live web pixel editors to ground layout and interaction decisions for our canvas-first editor/library. Screenshots live in `docs/research/screenshots/` (JPEG q70).

## Method

- **Date:** 2026-11-22.
- **Harness:** Playwright (Chromium headless shell 159) driven from Node scripts in `research-cache/livetest/` (git-ignored). Desktop viewport 1440x900 at DPR 1. Mobile pass at 390x844 with an iPhone UA, `isMobile`, `hasTouch`.
- **Script per product:** load, screenshot the initial state, close intro dialogs (no consent banners appeared), create or confirm a new document, draw 2–3 mouse-drag strokes, switch to fill or eraser, zoom (wheel / buttons), add a layer, Ctrl+Z / Ctrl+Y, open the colour picker, open the export UI (nothing downloaded), then screenshot.
- **Metrics:**
  - *Canvas share* = the drawing viewport rect (where you can pan and draw) / 1,296,000 px². *Art share* = the on-screen size of the document itself at the default zoom. Both come from DOM `getBoundingClientRect` where possible, otherwise from the screenshot.
  - *Visible controls* = outermost visible interactive elements (button, input, select, a, [title], [onclick], tool items) in the viewport on first load, counted in the DOM. This is an approximation: it over-counts title-bearing elements and under-counts canvas-drawn UI.
- **Not tested:**
  - **Pixilart** (`/draw`) returned 403 behind a Cloudflare "Just a moment..." challenge to automation. We skipped it rather than bypass it.
  - PixelStudio.app and sprite.ink are parked domains.
  - Gribble, Pixlove and Baipix had no reachable web editor that we found.
  - Pixelorama (Godot/WebGL) was tested on desktop only. It needed `--use-angle=swiftshader` and about 50 s to boot headless.
- **Tested (7):** Piskel, Lospec Pixel Editor (apps.lospec.com), Pixelorama web 1.2.4 (itch.io HTML build), PixelPaint (pixelpaint.net), make8bitart.com, Pixel Art Maker (pixelartmaker.com), PIXA.PICS.

## Summary table (desktop 1440x900, first usable state)

| Product | Canvas viewport share | Art share at default zoom | Default doc | Visible controls at start | Wheel does | Layers visible at start | Timeline visible at start |
|---|---|---|---|---|---|---|---|
| Piskel | 51% (775x850; ads take the right 180 px) | 37% (32x32 fit ~21.5x) | 32x32 | 52 | zoom to cursor | yes (panel) | yes (frame strip, left) |
| Lospec Pixel Editor | 78% (1186x852) | **4%** (32x32 at 7x = 226 px) | splash chooser | 31 | zoom (tiny steps) | yes (right column) | n/a (no animation) |
| Pixelorama web | 44% (946x602) | 28% (64x64 at 942%) | 64x64 | ~100 (estimated from screenshot; Godot canvas UI) | zoom to cursor | yes (bottom) | yes (bottom, merged with layers) |
| PixelPaint | 64% (1114x745) | 35% (32x32 pixel preset) | **1920x1080 paint canvas** | 129 | scroll / pan | yes (right dock) | collapsed bar |
| make8bitart | ~96% (full-bleed; one floating panel ~4%) | n/a (infinite page = canvas) | infinite | **1** (+4 expanders) | page scroll | no layers | no |
| Pixel Art Maker | ~96% (50 px toolbar) | n/a (4000x4000 page) | page | 14 | page scroll | no | no |
| PIXA.PICS | 58% (896x836) | 37% | 192x96 | 26 | zoom | tabbed | no |

Pattern: canvas share runs from 44% (Pixelorama) to 96% (the toys), and serious editors sit at 44–64%. Only Lospec reaches about 78% while still offering layers, because it uses a 48 px tool rail and a 206 px right column with no option panels. Its default zoom wastes that space, though.

## Per product

### Piskel (piskelapp.com) — `piskel-01-initial.jpg` … `piskel-06-shortcuts.jpg`, `piskel-m-mobile.jpg`

- **First run:** You land directly in an editable 32x32 doc, with no dialog. The title bar shows "New Piskel" and gains `*` once you make a change. A yellow "Create Sprite" CTA sits top-right, and a vertical ad column takes about 180 px of the right edge.
- **Layout:**
  - Left edge: frame strip (96 px thumbnails plus "Add new frame").
  - Next to it: a 2-column tool grid of 17 tools, with a row of 4 pen-size chips above it and primary/secondary swatches below.
  - Center: the canvas.
  - Right: a stacked column with an animated preview plus FPS slider, then Layers, Transform and Palettes panels.
  - Far right: an icon rail for settings, resize, save, export and import. Each icon opens a slide-out drawer (`piskel-05-export.jpg`).
- **Zoom/pan:** The wheel zooms around the cursor and the zoom factor shows bottom-right (`x21.56`, then `x32.85`). While zoomed, the preview shows a yellow viewport rectangle (`piskel-03-zoomed-erased.jpg`), which works as a minimap. You pan with the hand tool or Shift+arrows.
- **Shortcuts (from the `?` cheatsheet):**
  - Single-letter tools: P, V (mirror), B, A, E, L, R, C, M, Z, S, H, U, T (dither), O.
  - Pen size with `[` and `]`. Zoom with `0`, `+` and `-`.
  - Frames: N new, Shift+N duplicate, Up/Down to switch.
  - Colours: X swap, D reset, `1`–`9` pick a palette colour, `<` and `>` cycle.
  - Alt+G grid, Alt+O onion skin.
  - Ctrl+Z/Y both worked.
  - The keyboard icon in the bottom-left opens a full cheatsheet overlay (`piskel-06-shortcuts.jpg`), which is a delight.
- **Layers:**
  - A compact panel: one row of 6 icon buttons (+, up, down, rename, merge, delete) above a plain list.
  - The new layer goes on top and becomes active (`piskel-04-layer-frame-colorpicker.jpg`).
  - Rows have no thumbnails. Per-layer opacity is behind the `α` glyph.
- **Animation:** Frames are a vertical strip on the left. The live preview with FPS slider sits top-right and is always on, which is great for sprites.
- **Colour:**
  - Primary/secondary swatches. Clicking one opens a small HSV popover with hex input and a transparent option (`piskel-04`).
  - The "Current colors" palette auto-collects the colours you have used, and initially shows "No color in this palette…".
- **Export:** A right drawer with tabs GIF / PNG / Zip / Others, a scale slider and resolution fields. It's clean: one click opens it, a second click downloads.
- **Friction:**
  - Ads eat about 12% of the width.
  - Bucket fill on an empty doc with the same colour silently filled everything black, and the strokes vanished (`piskel-02-drawn-fill.jpg`). There's no fill tolerance or contiguous hint.
  - Mobile: with a Safari UA it shows a blocking "browser not supported" modal, and the desktop layout overflows (`piskel-m-mobile.jpg`).
- **Delights:**
  - Zero-step start.
  - The always-on animated preview, which doubles as a minimap.
  - Discoverable cheatsheet.
  - Pen-size chips beat a numeric field.

### Lospec Pixel Editor (apps.lospec.com/pixel-editor) — `lospec-01-splash.jpg` … `lospec-05-export-dialog.jpg`, `lospec-m-mobile.jpg`

- **First run:**
  - The lospec.com page now says the editor "is no longer being developed". It is GPL-3.0 now.
  - The app opens to a splash with a custom size + palette form, 10 quickstart tiles (Gameboy, C64, PICO-8, 16–512 px) and a changelog column. It's a good preset concept but adds a mandatory step (`lospec-01-splash.jpg`).
  - The "Basic / Advanced mode" toggle is buried in the footer.
- **Layout:**
  - Menubar (File/Edit/View/Layer/Selection/Editor/Help) with "Tool size" at the right.
  - A 48 px left rail of 11 icon-only tools. Size +/- flyouts appear next to the active brush or eraser.
  - A 206 px right column split into palette (top) and layers (bottom).
  - No status bar (`lospec-02-new-doc.jpg`).
- **Zoom/pan:**
  - The new 32x32 doc opens at **226 px square, about 4% of the screen**, which is a poor default.
  - Three wheel ticks only got it to 322 px, so steps are about 12%.
  - "Zoom in/out" text buttons sit oddly in the palette header.
  - Space+drag pans.
- **Shortcuts (Help dialog):**
  - B/1 pencil, R eraser, U rect, L line, F/2 fill, E/3 eyedropper, P/M/4 pan, M rect-select.
  - Alt+click eyedropper, Space+drag pan, wheel zoom.
  - Ctrl+Z / Ctrl+Y / Ctrl+Alt+Z.
  - Conflicts: M is both pan and select, and the letters are non-standard (B is pencil, E is eyedropper).
- **Layers:**
  - Big 50 px rows with thumbnails. Lock and eye toggles sit stacked inside the row, and "+ Add layer" is a full-width row under the list.
  - The new layer appears *below* Layer 0 in the list, which is ambiguous ordering (`lospec-04-layer-colorpicker.jpg`).
  - Right-click on a row gives rename/duplicate/delete/merge/flatten.
- **Animation:** none.
- **Colour:**
  - The palette is the primary colour UI, a grid of swatches. A new doc gets **2 random colours**.
  - Right-clicking a swatch opens an "Edit palette" modal with RGB/HSV/HSL sliders, hex, a gradient field and harmony presets (Mono/Analogous/Complementary/Triad/…). The modal opened at #808080 instead of the clicked swatch's colour.
- **Export:** File > Export opens a single modal with a filename field (`pixel-32x32.png`) and an Export button (`lospec-05-export-dialog.jpg`). It's minimal, with no scale or format options.
- **Mobile:** It renders the desktop layout. The page is 415 px wide in a 390 px viewport, so it scrolls sideways, and a 32x32 doc is 226 px (`lospec-m-mobile.jpg`).
- **Delights:**
  - Calm, low-chrome dark UI with the highest canvas share among serious editors.
  - Console/retro preset tiles.
  - The palette-first colour model.

### Pixelorama web 1.2.4 (Godot) — `pixelorama-01-initial.jpg` … `pixelorama-05-file-menu.jpg`

- **First run:** A splash modal with an art carousel, New/Open, sponsor/patron credits and "Don't show again". Behind it, an untitled 64x64 doc is already open. The New dialog (`pixelorama-02-new-dialog.jpg`) has templates, width/height with a ratio lock, portrait/landscape toggles, fill colour, colour mode (RGBA/indexed) and a recent list.
- **Layout (desktop-IDE style):**
  - Menubar, plus a status strip with rotation, zoom %, doc size, cursor coords and "Current frame".
  - A 24-tool vertical rail at the left.
  - Document tabs and rulers.
  - Canvas.
  - Bottom dock: layer buttons, blend mode, opacity, layer rows × frame cels grid, and playback controls with FPS.
  - Right dock: global tool toggles (mirror, pixel-perfect…), Color Picker / Reference Images tabs, **two side-by-side tool-option panels (Pencil = left button, Eraser = right button)**, and a Palettes / Layer FX tab.
- **Zoom/pan:** The wheel zooms to the cursor in fast steps (942% to 1628% in 3 ticks, `pixelorama-04-zoom-layer.jpg`). The zoom % is editable in the top bar. Rulers update.
- **Shortcuts:** The standard Ctrl set is shown in menus (Ctrl+N/O/S, Ctrl+E export, Ctrl+Shift+E export as). **Left and right mouse buttons are bound to two independent tools.** Right-drag erased immediately without a tool switch (`pixelorama-03-drawn.jpg`). Ctrl+Z restored the erase.
- **Layers/animation:**
  - Layers and timeline are one grid: rows are layers, columns are frames, each cel has a thumbnail.
  - Add layer is the first icon in the bottom-left. The tooltip "(Insert) Create a new layer" teaches the shortcut.
  - Onion skin, loop and FPS sit in the same bar. This is the most powerful model, but it costs about 25% of the height permanently.
- **Colour:** A large HSV square with a hue bar, primary/secondary swatches with a swap arrow, and hex. "Color options" expands. Palettes sit in a separate bottom-right panel that starts empty.
- **Export:** The File menu has Export (Ctrl+E) and Export as… (Ctrl+Shift+E) (`pixelorama-05-file-menu.jpg`).
- **Friction:**
  - About 100 visible controls and 44% canvas share.
  - Tiny 14 px icons with no labels.
  - Two splash/modal layers before drawing.
  - Slow WebGL boot.
- **Delights:**
  - The left/right-button tool pair.
  - "Backup saved" toast shown on-canvas.
  - Cel grid.
  - Pixel-perfect toggle.

### PixelPaint (pixelpaint.net) — `pixelpaint-01-initial.jpg` … `pixelpaint-06-file-menu.jpg`, `pixelpaint-m-mobile.jpg`

- **First run:**
  - A general paint app. It opens on a white 1920x1080 canvas with a 24 px soft round brush, which is not pixel art.
  - File > New offers presets including "Pixel art 32/64/128" and a "Pixel art (hard pixels, Pixel Pencil, crisp zoom)" checkbox (`pixelpaint-02-new-dialog.jpg`).
  - After creating a pixel doc, a toast offers "Use the Pixel Art workspace" (`pixelpaint-03-pixel-32-new.jpg`).
- **Layout:**
  - Menubar with 10 menus and a Draw/Notes mode switch.
  - A contextual tool-options bar, which changes per tool. In pencil mode it shows pixel-perfect, dither, "erase on right-click", pixel grid and an "Alt-click picks a colour" hint inline.
  - An 18-tool left rail.
  - A right dock of collapsible panels (Color, Layers, Brushes) with a tab strip of about 12 more panels.
  - A collapsed "Animation · 1 frame" bar.
  - A status bar with zoom slider, rotation, size, a PIXEL badge, cursor coords, undo memory and autosave time.
- **Zoom/pan:** **The wheel pans/scrolls instead of zooming**, and 3 ticks pushed the canvas off-screen (`pixelpaint-04-drawn-zoomed.jpg`). Zoom lives on the status-bar slider.
- **Mode leakage:** Pressing `E` in the pixel doc selected a "Soft Eraser 80px", an anti-aliased brush in a hard-pixel doc. The default colour #1b1d23 is nearly invisible on the dark checkerboard, so we could not visually confirm our strokes.
- **Layers:**
  - A standard panel with blend mode, opacity, rows with thumbnails and a "100% · Normal" subtitle.
  - The footer has 6 actions.
  - The new layer goes on top and becomes active.
- **Animation:** Expanding the bar docks a full timeline (play, frame ms, direction, onion, tags, frames × layers grid, Export) and shrinks the canvas by about 120 px (`pixelpaint-05-layer-timeline.jpg`).
- **Colour:** A Square/Wheel picker, hex, a default 20-swatch palette, "Recent" (colours you paint with), and load/save palette.
- **Export:** The File menu has 8 export targets: PNG, PNG at size, sprite sheet, JPG, PSD, ORA and **.aseprite** (`pixelpaint-06-file-menu.jpg`).
- **Mobile (best of the set):**
  - A true responsive layout: a floating top pill (close, brush, grid, colour, layers, duplicate, undo, redo, menu) and a floating left pill (4 tools plus vertical Size/Opacity sliders), with the canvas full-bleed behind them (`pixelpaint-m-mobile.jpg`).
  - Only 15 controls on mobile, against 129 on desktop.
- **Delights:**
  - The contextual options bar teaches modifiers inline.
  - Autosave timestamp in the status bar.
  - Mobile floating pills.
  - A mascot.
- **Friction:** Wheel ≠ zoom, a non-pixel default, and 129 controls.

### make8bitart.com — `make8bitart-01-drawn-panels-open.jpg`, `make8bitart-m-mobile.jpg`

- **First run:** The whole viewport *is* the canvas, with a checkerboard. One small floating, draggable panel has 4 collapsed sections (what is this? / canvas-brush tools / export-save / color tools). There is **1 visible control.** You can draw instantly.
- **Expanding sections:** Each section becomes its own draggable floating window with a close button: instruments (pencil, fill), cut/copy/paste, undo/redo, new canvas, brush size, export (full page / selection to PNG, local store), and colour (hex, eyedropper, 6 swatches, a pixelated spectrum grid, history/custom palettes tab). Windows overlap the art, which is the trade-off.
- **Brush:** Default brush size 15 (screen px per art pixel). There is no zoom: pixel size is the brush size.
- **Mobile:** Same thing, full-bleed. It works but the panel covers a third of the width.
- **Delights:** Instant start and a playful identity. "Export selection" is a neat idea.
- **Friction:** No layers, no zoom, and floating windows pile up over the work.

### Pixel Art Maker (pixelartmaker.com) — `pixelartmaker-01-drawn-fill-colorpicker.jpg`, `pixelartmaker-02-toolbar-collapsed.jpg`, `pixelartmaker-m-mobile.jpg`

- **Layout:**
  - A single 50 px left toolbar: collapse, select, pencil, line, fill, eraser, **a colour swatch that shows its hex as its label**, eyedropper, save, grid, a setup/size control, and undo.
  - The rest is a fixed-cell grid page (4000x4000 canvas).
  - A "Tip" toast advertises a generator.
- **Colour:** Clicking the swatch opens a compact HSV popover anchored to it.
- **Fill:** Fill flooded the whole page area.
- **Chrome:** The collapse chevron hides the entire toolbar to a tiny "PAM" tab (`pixelartmaker-02-toolbar-collapsed.jpg`), giving a true zero-chrome mode.
- **Friction:**
  - No zoom (the wheel scrolls the page) and no layers.
  - Below the fold, the page is SEO text.
- **Mobile:** The same toolbar, which fits fine at 390 px.

### PIXA.PICS — `pixapics-01-editor-after-intro.jpg`, `pixapics-02-drawn-zoomed.jpg`, `pixapics-m-mobile.jpg`

- **First run:** NFT/"lab" marketing landing, then the /pixel editor with a modal ("Latest artworks", a reduce-size slider, demo photos). The default 192x96 canvas is behind it.
- **Layout:**
  - A narrow left nav.
  - Canvas.
  - A 480 px right panel (33% of the width) with tabs Colors / Image / Layers / Tools / Select / Effects / Filters. It defaults to the **Image** tab (photo-to-pixel conversion, AI enhance, many upscale exporters), not drawing tools.
  - Zoom +/- and Undo/Redo float as small labels on the canvas corners. The undo count ("1 UNDO") is displayed on the button.
- **Mobile:** The tabs become a bottom tab bar, which is a reasonable pattern (`pixapics-m-mobile.jpg`).
- **Friction:**
  - The product is image-conversion-first.
  - A promotional intro.
  - An FPS/debug overlay is visible.
  - A user avatar photo in the panel.

## Cross-product patterns

**Converged on (treat as expected defaults):**

1. **Left vertical tool rail** in every serious editor (Piskel, Lospec, Pixelorama, PixelPaint, PAM). Icon-only, 40–48 px wide.
2. **Right column for colour + layers.** Colour sits above layers in Piskel, Lospec, Pixelorama and PixelPaint.
3. **Primary/secondary swatch pair** with an HSV square + hue bar + hex popover (Piskel, Pixelorama, PixelPaint, PAM). Palette swatches are a separate concept from the picker.
4. **Ctrl+Z / Ctrl+Y** worked everywhere tested. Single-letter tool keys exist everywhere, but **letters disagree**: E = eraser (Piskel, PixelPaint) or eyedropper (Lospec), B = bucket (Piskel) or pencil (Lospec).
5. **Wheel = zoom to cursor** in the pixel-native tools (Piskel, Pixelorama, Lospec). The general paint app (PixelPaint) and the toys use the wheel for scroll, which feels wrong for pixel work.
6. **New layer goes on top and becomes active** (Piskel, Pixelorama, PixelPaint). Lospec's list ordering was confusing.
7. **Export as a dedicated surface** (drawer or modal), never inline. PNG is the first-class format, with GIF/sheet next.

**Where they over-expose:**

- **Piskel:**
  - Transform panel (flip/rotate/clone/center) always visible.
  - 4 pen-size chips plus 17 tools.
  - 5 right-rail drawers.
  - The always-on preview is justified, the rest is not.
- **Pixelorama:**
  - Two full tool-option panels (left and right button).
  - Global mirror toggles.
  - Reference Images tab.
  - Layer FX.
  - Rulers, all at once. About 100 controls.
- **PixelPaint:** brush-engine options (flow, smoothing, stabiliser, symmetry), about 12 panel tabs, and 10 menus — paint-app baggage on a pixel doc.
- **PIXA.PICS:** effects and AI-upscale exporters promoted above drawing.

**What actually earned its space:**

- Piskel's animated preview.
- PixelPaint's contextual options bar.
- Pixelorama's right-button tool.
- PAM's swatch-shows-hex.
- make8bitart's instant full-bleed canvas.
- PixelPaint's mobile floating pills.

## Design implications for our editor

1. **Start drawing with zero steps.** Open on a blank doc (default 32x32 or 64x64, overridable by the host app), zoomed to fit about 70% of the canvas viewport. Lospec's 4% default and Pixelorama's splash are the anti-patterns. A size/preset chooser belongs behind "New", using Lospec-style preset tiles (16/32/64/128, GB/PICO-8 palettes).
2. **Target ≥75% canvas share on desktop and ≤20 visible controls at start.** The Lospec shell (48 px rail plus a slim right column, no options panels) proves 78% is achievable with layers. Every always-visible control beyond the list below must justify itself.
3. **Permanently visible tools (rail):** pencil, eraser, fill, eyedropper, line, rectangle select, pan (8 at most). Shapes, lasso, magic wand, mirror, dither and move go in a flyout or "more" slot. Piskel shows 17 and Pixelorama 24, and nobody needed them for the first sketch.
4. **Wheel zooms to the cursor.** Use multiplicative steps of about 1.25–1.5x and snap to integer zoom levels for crisp pixels. Space/middle-drag pans, and trackpad pinch zooms. Show the zoom % in a status corner, and make clicking it reset to fit. Never let the wheel scroll the page (PixelPaint/PAM failure).
5. **Right mouse button = secondary action.** By default it erases or paints the secondary colour (Pixelorama's split, PixelPaint's "erase on right-click"). This removes most tool switching and costs no chrome.
6. **Colour: one swatch pair in the rail, picker on demand.** Clicking a swatch opens an anchored HSV square + hue + hex popover (Piskel/PAM). Keep a compact palette strip beside it with a "used colours" auto-palette (Piskel "Current colors", PixelPaint "Recent"). Number keys 1–9 select palette slots, X swaps, Alt+click picks. The default primary must contrast with the checkerboard (PixelPaint's #1b1d23-on-dark failure).
7. **Layers are a collapsible right panel, closed by default for single-layer docs.** Show a small "Layers (1)" affordance that expands. Rows get a thumbnail, eye and lock. New layers go above the active one and become active. Opacity and blend live in a row menu, not permanently.
8. **Timeline lives at the bottom and only appears once there is a second frame** (or on "Animate"), like PixelPaint's collapsed "Animation · 1 frame" bar. When open, use Pixelorama's layers × frames cel grid. Pair it with a small always-on looping preview (Piskel), which can double as the minimap when zoomed in.
9. **Contextual options bar instead of options panels.** One thin strip shows only the active tool's options (size, pixel-perfect, fill contiguous/tolerance) plus a one-line modifier hint like PixelPaint's "Alt-click picks a colour". It replaces Piskel's size chips and Pixelorama's double options docks.
10. **Fill must be predictable.** Default to contiguous fill. Give a visible flash or outline of the affected region, or a tolerance option. Filling an empty doc with the current colour (Piskel, PAM) looked like the art vanished. Undo of a fill must be one step.
11. **Pick tool shortcuts that match Aseprite/Piskel muscle memory** (B pencil, E eraser, G fill, I eyedropper, M select, H/Space pan, `[`/`]` size) and avoid Lospec-style conflicts. Ship a `?` cheatsheet overlay (Piskel), and show shortcuts in tooltips the way Pixelorama shows "(Insert)".
12. **Export is a single drawer or modal with PNG first.** Include an integer scale (1x–16x) with live output dimensions, then GIF/sprite sheet when there are frames. Piskel's drawer is the model. Lospec's filename-only dialog is too thin, and PIXA's 10 upscalers too many. As a library, also expose an `export()` API so hosts can hide this UI entirely.
13. **Mobile gets a separate layout, not a squeezed desktop.** Use a full-bleed canvas plus two floating pills: top for undo/redo, colour, layers and menu; side for 4–5 tools and a size slider (PixelPaint). Use a bottom tab bar for panels if needed (PIXA). Never show a desktop layout with horizontal scroll (Lospec) or a blocking "unsupported browser" modal (Piskel).
14. **Offer a zero-chrome mode.** Hide all UI to a tiny tab, as PAM's collapse chevron and make8bitart's full-bleed approach do. For an embeddable library this maps to a `chrome: 'none' | 'minimal' | 'full'` option, where hosts can render their own tools.
15. **Surface state quietly on the canvas edge:** zoom, doc size, cursor coords, autosave or "saved" status (Pixelorama's "Backup saved" toast, PixelPaint's autosave time). No splash screens, no promotional modals, and no debug/FPS overlays in production.
