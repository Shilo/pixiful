# Iteration 4: triage and decisions

**Inputs:**

| Report | MUST | NICE |
|---|---|---|
| [design.md](design.md) | 14 | 9 |
| [engineering.md](engineering.md) | 10 | 3 |
| [qa.md](qa.md) | 10 | 12 |
| [research.md](research.md) | see the research section | |

Overlapping findings are merged. **Adopted** means built in this iteration, with a regression test where it can be automated.

## A. Data safety and correctness

| # | Decision | Source |
|---|---|---|
| A1 | **Adopted.** Each recovery record carries the edit sequence it was taken at. Save captures the sequence in `onSaveStart`, and clears recovery only when the stored record is no newer than that. Edits made during a save reschedule a recovery write. A newer recovery revision can no longer be erased by a slower save. | eng 1 |
| A2 | **Adopted.** Closing the export dialog by any route (Cancel, Escape, close) aborts its work, and Download checks the signal before saving. GIF flattening yields every 12 ms and checks the signal. The primary action is disabled while its work is pending, and an abort is not shown as an error. | eng 2, design 21 |
| A3 | **Adopted.** Pixel-perfect counts how many retained stamps cover each destination pixel, including mirror images and revisits. An elbow pixel goes back to its original value only when that count reaches zero. This fixes strokes that cross the symmetry axis, and the per-move scan of the whole trail is gone. | eng 3 |
| A4 | **Adopted.** Pen input:<br>• Palm rejection: while a pen draws, touch contacts are ignored, and a pen landing takes over from a resting palm.<br>• Pinch starts only from two touch pointers, and no stroke or pan starts while more than one pointer is down (no three-finger ink).<br>• One-finger Fill and Eyedropper taps wait for pointer-up, so a second finger can still claim a pinch.<br>• QA's "fingers navigate once a pen is seen" mode is **deferred**: it needs a visible setting, and the reported defect (palm wipes the stroke) is fixed without it. | eng 4, QA 5, 6 |
| A5 | **Adopted in part.** During playback the onion skin is suppressed, and each composited frame is cached (bounded at 64 MiB) until any edit or structural change. Only one canvas listener stops playback, and it is removed on every stop.<br>**Rejected for this iteration:** sparse 64×64 copy-on-write tiles. That is an architecture change with high risk late in the loop. Dense 1024² × 8 × 64 projects (2 GiB) stay refused by the documented 512 MiB budget with a clear `ProjectFormatError`. Recorded as future work. | eng 5 |
| A6 | **Adopted.** One layout helper, `sheetColumns`, is shared by the dialog, the scale limits and the encoder. A sheet is one row when that fits the browser limits at 1×, otherwise a near-square grid. The dialog shows the grid and says when a sheet cannot be exported as one image. | eng 9 |
| A7 | **Adopted.** Keyboard selection: Select joins the canvas crosshair. A rectangle takes Enter to anchor, the arrow keys to size it and Enter to finish; the wand takes one Enter. The result is announced. | eng 10 |

## B. Embed API

| # | Decision | Source |
|---|---|---|
| B1 | **Adopted.** `setTool`, `setColor` and `setBrushSize` throw `InvalidStateError` before `ready`. They reject an unknown colour target and any brush size that is not a whole number from 1 to 64 (`RangeError`). `ImageLoadError`, `ProjectFormatError`, `MemoryBudgetError`, `ToolId` and `EditorState` are exported from the main entry. The errors live in a tiny dependency-free module, so the entry stays small. | eng 7 |
| B2 | **Adopted.** Removing the element before its initial load finishes always rejects `ready` with an `AbortError`. A transient blank document is not preserved across a re-insert. | eng 8 |

## C. Layout on every device

| # | Decision | Source |
|---|---|---|
| C1 | **Root cause found and fixed** (WebKit rotation flake). `ResizeObserver` resized the canvas, which clears it, and only requested a frame. The product showed a blank frame on every resize, and the test read stale geometry. Now:<br>• The viewport repaints in the same callback.<br>• `data-view` carries the backing size.<br>• `settle()` waits for geometry drawn at the current size, and different from the pre-rotation view.<br>• The device suite now runs with **retries: 0**. | QA 1, eng 6 |
| C2 | **Adopted.** Export keeps its word down to 641 px wide, and becomes the share glyph in a 44 px circle below that. It is never an empty disc. | design 1, QA 2 |
| C3 | **Adopted.** Options:<br>• Toggles never wrap.<br>• On compact hosts the options use icons, tighter gaps and tighter separators.<br>• Instead of wrapping (the `ctx-wrap` rule is deleted), the options collapse into an **Options** button with a popover. This happens when they would still overflow, or when the artwork would be squeezed under 112 px on any host. On wide hosts the button sits at the top centre, and on compact hosts it sits above the dock.<br>• A measurement bug that made the collapse oscillate is fixed. | design 2, 13, QA 7, 8 |
| C4 | **Adopted.** Short hosts:<br>• The Layers list always shows at least one full row.<br>• The opacity row hides under 420 px of height (opacity stays in Layer actions).<br>• The zoom capsule hides under 360 px of height and on coarse-pointer phones; pinch, the wheel and Document › Fit remain.<br>QA's per-corner fit search is **deferred**. | QA 3, 7, design 15 |
| C5 | **Adopted.** WebKit dialogs taller than the host now clamp and scroll (`grid-template-rows: minmax(0, 1fr)`), and every dialog's actions row is sticky. | QA 4 |
| C6 | **Adopted.** On compact hosts the colour popover is a bottom sheet with a grabber. The palette's add button moved to the title row, so the swatch grid has no hollow column. | design 10 |
| C7 | **Adopted.** The zoom capsule is the same height as the bars, and the options capsule keeps the full 12 px gutter from its neighbours (`ctx-below` at less than 12 px). | design 14 |

## D. Craft and first run

| # | Decision | Source |
|---|---|---|
| D1 | **Adopted.** With the pixel grid showing, checkerboard cells snap to whole pixels (no plaid). The grid colour is the `--pe-grid` token, lighter in the light theme. | design 3 |
| D2 | **Adopted.** One "on" style for binary toggles (fill background with an accent glyph) and one for selection in a set (segmented). The export scale presets are a segmented control. | design 4 |
| D3 | **Adopted.** The unsaved dot's slot is always reserved, so Undo never moves. | design 5 |
| D4 | **Adopted.** The chrome dims only for strokes longer than about 350 ms, so single clicks never flicker it. Under reduced motion there is no transition. | design 6 |
| D5 | **Adopted.** Menus never show a leading, trailing or doubled separator. "Show/Hide timeline" pairs with "Show/Hide layers". | design 7 |
| D6 | **Adopted.** The shortcuts sheet uses the wide two-column dialog with a sticky **Done**. Redo is listed as ⌘⇧Z everywhere. | design 8 |
| D7 | **Adopted.** Export dialog: no slider; scale is 1×, 2×, 4×, 8× or Custom (a number field appears only for Custom). A Size row shows the output dimensions, and the actions align with the body. | design 9 |
| D8 | **Adopted.** On touch, the hue and opacity tracks have 44 px hit areas. | design 11 |
| D9 | **Adopted.** The first-run cue is a quiet caption under the artboard ("Draw anywhere · drop an image to open it"), hidden when there is no room for it. The insets are cached, not measured on every frame. | design 12, QA teammate note |
| D10 | **Adopted.** The colour well uses round swatches and has an active state while its popover is open. Swatches are 44 px on touch. A layer's sub-line appears only when it says something (opacity below 100 %, Hidden, Locked). Export uses the share glyph in both the bar and the menu. | design 17 (part), 18, 19 (part), QA 14 |

## E. Accessibility

| # | Decision | Source |
|---|---|---|
| E1 | **Adopted.** Tool changes, undo and redo (with the history label) are announced. | QA 9 |
| E2 | **Adopted.** The canvas is `role="application"` with `aria-roledescription="drawing canvas"`. Its label states the size and the crosshair keys, and it is kept current. | QA 10 |

## Deferred, with reasons

- **Merging the mirror toggles into one Symmetry control** (design 16): there is room on phones after C3, and it is a behaviour change that needs its own design pass.
- **Custom tooltips** (design 20): a new component with timing rules on touch; native `title` remains for now.
- **Two- and three-finger tap for undo and redo** (design 21): needs careful conflict handling with pinch.
- **Radius-scale cleanup** (design 22), **dock width parity** (design 23), the **toolbar arrow-key model** (QA 11) and **forced-colours button borders** (QA 13).
- **The pen eraser end** (QA 19) and **Safari gesture events** (QA 20).
- **Sparse copy-on-write tiles** (A5).
- **Per-corner fit search** (C4).

## F. Research and red team (DeepSeek)

Two of its findings (Pixel-perfect off the bar at 320–360 px, and the blank Export disc) were measured on the previous build, and C2–C3 already fix them.

| # | Decision | Source |
|---|---|---|
| F1 | **Adopted.** The mirror glyphs were swapped relative to their axes. "Mirror left and right" now shows the vertical axis. | research 1 |
| F2 | **Adopted.** Dialog controls on touch are 44 px (the presets, the segmented scale and the anchor grid), overriding the later base rules. | research 3 |
| F3 | **Adopted.** Touch help: the Document menu keeps a "Gestures & shortcuts" row on coarse pointers, and the sheet opens with a Touch group (pinch, two-finger pan, second finger cancels, the pen draws and the palm is ignored). | research 4 |
| F4 | **Adopted.** The colour well sits on a plate, with less overlap and an outlined secondary, so white on white reads as two colours. | research 5 |
| F5 | **Adopted.** The phone colour sheet drops its decorative grabber, gains a **Done** button, and the picker has side padding so the knobs never clip. | research 6, design 11 |
| F6 | **Rejected for now.** Moving every advanced option off the phone bar: after C3 the bar fits at 360 px, and it collapses into the labelled Options popover where it does not fit. | research 7 |
| F7 | **Rejected.** Lospec import over the network: the editor makes no network requests of its own (privacy, host CSP, offline). Lospec palettes download as `.hex`, which the palette menu already loads. | research 8 |
| F8 | **Adopted.** `setTool` accepts `line`, `rect`, `ellipse` and `wand` as aliases (typed as `ToolAlias`). | research 9 |
| F9 | **Adopted.** **Transparency lock** per layer (Layer actions › Lock transparency):<br>• Painting, shapes and fill change only pixels that are already non-transparent; the eraser still erases.<br>• The layer row says "Transparency locked".<br>• It is saved in the project as an additive field. | research 10 |
| F10 | **Adopted (design 17).** Duplicate moved from the Layers header into Layer actions. | design 17 |

Deferred research NICEs (tooltips, the 4K density option, title-bar document name, alignment of the New dialog) join the deferred list above.
