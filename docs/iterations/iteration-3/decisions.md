# Iteration 3: triage decisions

Inputs: [design.md](design.md) (9 MUST / 11 NICE), [qa.md](qa.md) (11 / 10), [engineering.md](engineering.md) (12 / 3), [orchestrator.md](orchestrator.md) (2 / 2), [research.md](research.md) (added when it lands). Overlapping findings are merged below. **Adopt** means it is built in this iteration.

## A. Data safety (all adopted)

| # | Decision | Source |
|---|---|---|
| A1 | Save completion marks a revision clean only if the same document is still open. The standalone file handle and recovery are scoped the same way. | eng 1 |
| A2 | `exportImage`, `getProject` and autosave read a snapshot and never place a floating paste or move. Placement happens only on Done, Enter or a user-initiated Save. `info().dirty` uses the editor's combined dirty state. | eng 2 |
| A3 | Standalone recovery is reworked: a document-scoped writer, a debounce of at most 250 ms, a flush when the page is hidden, IndexedDB writes resolved on `oncomplete`, a visible "Local recovery unavailable" warning, and title changes notified. | eng 3 |
| A4 | The standalone save picker opens synchronously inside the click, via a new `onSaveStart` hook, so the user-activation window is never lost. | eng 9 |

## B. Layout: one measured system (all adopted)

| # | Decision | Source |
|---|---|---|
| B1 | Fit reserves the edges actually occupied by visible groups, classified by position. It refits whenever any group changes size while the view is still fitted, and uses fractional zoom below the smallest level only when fitting. | eng 4, qa 8 |
| B2 | On short hosts the rail becomes two columns, so no tool is hidden behind an invisible scroll. | design 3, qa 2 |
| B3 | Compact (≤ 640 px): the colour well moves into the trailing bar, so the 7-tool dock fits at 44 px down to 320 px wide. The Pixel-perfect and Filled toggles become icon toggles on compact layouts. | design 2, qa 3, eng 10 |
| B4 | The timeline spans the space between the rail and the right edge (centred, with a maximum width). The zoom capsule hides while Animate is open. The separate mini-preview is removed, since Play already previews on the artboard. | eng 5, qa 4 |
| B5 | Popovers are measured without the entry transform and re-placed on resize or rotation, with one scrolling body. | design 4, eng 11 |
| B6 | The host's 320×320 minimum is removed, so the editor never paints outside a host box. | qa 1 |
| B7 | Safe-area insets: the standalone app sets `safe-area` on the element, and the floating groups respect `env(safe-area-inset-*)`. | qa 9 |
| B8 | Coarse-pointer targets are at least 44 px for colour targets, palette actions, the hue and alpha tracks, sliders and the duration field. The Export dialog reflows at ≤ 375 px. | qa 10, 11 |

## C. Performance (all adopted)

| # | Decision | Source |
|---|---|---|
| C1 | Changing the active frame no longer invalidates thumbnails. Frame tiles are patched in place. Playback runs on `performance.now()` deadlines and skips overdue frames. | eng 6 |
| C2 | Thumbnails are sampled directly to 64×64 instead of composited at full size. Thumbnails no longer stay blank after `open()`. | eng 7, qa 6 |
| C3 | A live-memory budget (512 MiB of cel buffers): an operation that would exceed it is refused before allocating, with a size-specific message. Tiled shared storage is deferred to a later iteration. | eng 7 |
| C4 | GIF encoding moves to an inline module worker, with progress, Cancel and a main-thread fallback. Export options are validated. This meets ADR-0007's revisit condition (1.8–3.5 s measured). | eng 8 |

## D. Input parity (adopted)

| # | Decision | Source |
|---|---|---|
| D1 | A keyboard crosshair on the canvas: arrow keys move it (Shift for 8 px steps) and Enter applies the pencil, fill or eyedropper, or places shape endpoints. Esc cancels. | eng 10 |
| D2 | Move earlier and Move later for frames; layer reordering stays in the layer menu. | eng 10 |
| D3 | Steppers and segmented controls keep focus when their value changes. Menus set `aria-expanded` and close on Tab. | eng 11 |

## E. Visual (adopted unless noted)

| # | Decision | Source |
|---|---|---|
| E1 | The dark checkerboard is lightened to `#5e5e63`/`#56565b` so default ink and thumbnails read. This **overrules** iteration 2's "darker, calmer" note: contrast evidence (1.4:1 against 2.9:1) wins. | design 1 |
| E2 | Light theme: a stronger swatch ring. Auto-light gets the full set of light tokens. Tertiary text never carries content. | design 5, orch 1–2, eng 15, qa 7 |
| E3 | The standalone app follows the system theme (`auto`). | design 6 |
| E4 | Document menu: icons on every row, Undo next to Redo, no duplicate project download in the standalone app, and no keyboard hints on touch devices. | design 7 |
| E5 | The selected layer row uses a tinted fill, not solid blue, so it doesn't compete with the active tool and the primary action. | design 8 |
| E6 | The shortcuts dialog is wide enough for two columns and opens scrolled to the top. | design 9 |
| E7 | Forced colours (Windows Contrast themes): colour controls keep their real colours, and selected states use system Highlight outlines. | qa 5 |
| E8 | Leftover hard-coded colours from iteration 1 are tokenised. | orch 4 |

## F. API (adopted)

| # | Decision | Source |
|---|---|---|
| F1 | If the initial `image` or `project` fails to load, `ready` rejects with a typed error, the element dispatches `error`, `createPixelEditor` rejects and removes its element, and `editImage` rejects and closes. A cancelled mount settles its readiness. Typed event map added. | eng 12 |

## Deferred to the next iteration's team

These NICE items get fresh eyes next round:
- examples runnable straight from local routes (eng 13) and clipboard and GIF-import wording (eng 14);
- larger touch type, a first-run hint, delaying the chrome fade, radius-scale cleanup, a reserved slot for the unsaved dot, Export dialog alignment, the well's active state, removing the zoom bar on phones, the Fit glyph (design NICE);
- the remaining QA NICE items.
