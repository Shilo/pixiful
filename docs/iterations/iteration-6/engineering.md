# Iteration 6: core systems

What the maintainer pass found and changed in the engine, the input handling, the embed API and the test tooling. Each fixed defect has a regression test. A separate read-only bug hunt by a subagent is recorded in section C.

## A. Defects fixed

| # | Defect | Root cause and fix | Regression test |
|---|---|---|---|
| A1 | **Layer thumbnails went blank.** Selecting, hiding, locking or renaming a layer blanked every layer thumbnail until the next stroke. It was visible in the README's own screenshot. | Rebuilding the layer list creates new thumbnail canvases, but only layers marked as edited were repainted. A rebuild now marks every thumbnail stale. | `iteration6.spec.ts` "layer thumbnails survive…" |
| A2 | **Onion skin tinted the frame being drawn.** The neighbour frames were painted on top of the current frame at 32% and 18%, so colours on screen were not the real colours wherever frames differed. | The ghost is now drawn under the current frame: it shows through empty pixels only. This also made it safe to turn onion skin on by default (amended after the merge: the owner set it **off** by default; the under-the-frame drawing stands). | `iteration6.spec.ts` "onion skin starts off; turned on, it shows the previous frame and never tints…" |
| A3 | **The eyedropper could break the pencil.** Clicking an empty pixel set the drawing colour to fully transparent, so the pencil then drew nothing and gave no reason. | The eyedropper ignores fully transparent pixels. Translucent pixels are still picked. | `iteration6.test.ts` "eyedropper ignores an empty pixel" |
| A4 | **Narrow hosts with `chrome="minimal"` had no colour control.** On hosts 640 px wide or less the colour well moved into the top-right bar, which `minimal` hides. | The well now lives in the palette row, which `minimal` keeps. | `iteration6.spec.ts` 'chrome="minimal" keeps the colours in reach' |
| A5 | **Resting two fingers moved the view.** A pinch began panning on the first pointer event, so finger wobble shifted the view by a pixel or two and marked it as "adjusted by the user", which stops automatic refitting. | A pinch moves the view only after 8 px of travel or spread. This also lets a two-finger tap be a tap. | `iteration6.spec.ts` "a two-finger tap undoes…" (asserts the view is unchanged) |
| A6 | **A test run could pass against another checkout's build.** The end-to-end config reused any server already on its port. With a second checkout's server running, this branch's first run reported 66 passes for a build it never loaded. | Test servers are never reused, and `PE_TEST_PORT_BASE` moves every suite's port so two checkouts can test at once. | n/a (tooling) |

## B. Simplifications and small improvements

| # | Change | Why |
|---|---|---|
| B1 | The viewport reads the computed style once per frame instead of up to nine times. | One style lookup per token per frame was needless work on the draw path. |
| B2 | Corner marks around the artboard are gone (code and the `--pe-mark` token). | With bright paper and a shadow the marks only added "pro tool" furniture. |
| B3 | The unused `.switch` stylesheet block and the icon-only compact options rules are gone; compact hosts have one options path (the popover). | Less CSS and fewer measured layout states. |
| B4 | `setToolOptions()` on the element: `mirrorX`, `mirrorY`, `pixelPerfect`, `fillMode`, `shapeFilled`, `brushShape`. `getState()` reports the same keys. Every key is validated before anything changes. | Closes the known gap for hosts that drive the editor with `chrome="none"`. |
| B5 | The standalone app sets the browser tab title to the drawing's name, with a dot while it has unsaved changes. | A known "future" item that costs a few lines. |
| B6 | A popover closes when the control it belongs to leaves the screen (for example when the tool changes while More options is open). | Otherwise it stayed open with no owner. |

## C. Independent bug hunt

A subagent (Claude Opus 5.5, read-only) hunted for defects in the engine. It had to reproduce every bug it reported. As a baseline it ran 3,000 random 40-action sessions (strokes, shapes, fill, selection, move, transforms, clipboard, layers, frames, resize, crop, undo and redo): undoing everything always returned to the start and redoing everything always came back. The history core holds. The defects were in sequences the random sessions did not reach.

The maintainer reproduced each fix with a unit test that fails on the old code (13 of the new tests fail on the previous `editor.ts`, `document.ts` and `project.ts`).

| # | Finding | Decision |
|---|---|---|
| C1 | **Redo during an open stroke corrupted pixels and history.** The redone step was written into the stroke in progress. | **Fixed.** Redo is ignored while a stroke is open. Undo during a stroke now takes back that stroke only (it used to cancel the stroke and also undo the step before it). Undo during a floating drag ends the drag. |
| C2 | **Rotating near the canvas edge destroyed pixels.** Every transform placed the block at once, so a rotated block that hung over the edge was cut, and four rotations did not return the original. A floating paste was also placed by any transform. | **Fixed.** A transformed block that hangs over the edge stays floating until it is placed; a paste that is floating stays floating. A transform that stays inside the canvas is still placed at once, as before. |
| C3 | **Saving during a stroke saved the unfinished stroke but marked the earlier revision as saved.** The file and the "unsaved" flag disagreed. | **Fixed.** The save reads committed pixels only. |
| C4 | **Releasing Alt in the middle of a drag left the eyedropper stuck.** | **Fixed.** A release during a drag is applied when the drag ends (also on cancel). |
| C5 | **Clicking with Move or the wand on an empty layer allocated memory outside the history**, and could throw a memory-budget error. | **Fixed.** Move, the wand and Copy read an empty layer without allocating. |
| C6 | **Two input-validation gaps.** `setFrameDuration(NaN)` stored NaN; a project whose layer name was not text threw a raw `TypeError`. | **Fixed.** |
| C7 | **A nudge made under a paint tool was lost when the tool changed** (reported as "fragile"; the maintainer found it also happens on a plain tool switch). | **Fixed.** While pixels are floating, the open edit belongs to them and is never cancelled as a stroke. |
| C8 | Cut with nothing selected copied the whole layer and removed nothing, with no message. | **Changed.** It does nothing and says "Select an area first, then cut it." |
| C9 | A shape previewed toward the previous shape's end point when Shift was pressed before the pointer moved. | **Fixed.** |
| C10 | Suspected, not reproduced: a one-finger pan was not ended when a second finger began a pinch; a pen's temporary eraser was not released if a stroke failed to start; a contact whose pointer capture was lost could stay registered and block the next stroke. | **Hardened** (small, local changes in `viewport.ts`). Not covered by a test: they need real multi-pointer hardware sequences. |

Found by the maintainer while writing a test for the new Undo button behaviour:

| # | Finding | Decision |
|---|---|---|
| C11 | **Keyboard shortcuts died after Undo disabled itself.** In Chromium and Firefox, clicking Undo until it became disabled left keyboard focus on a disabled button, which the browser then moved to the page. Ctrl+Z, Ctrl+Shift+Z and every other shortcut stopped until the next click in the editor. | **Fixed.** When a focused history button is about to be disabled, focus moves to the other history button, or to the canvas. Tested in three engines. |
| C12 | `fit()` reported the view change before it marked the view as fitted. | **Fixed** (found by the test for the Fit button). |

### Left, with reasons

| Finding | Why it was left |
|---|---|
| `removeLayer`, `duplicateLayer` and `addFrame(duplicate)` capture cel buffers before open edits are settled. | **Amended after the merge:** this was a real defect when a host preflight refused the settled edit (a refused paste could reach a duplicate, and an undone delete could restore an empty cel). Fixed in `e6a0e23`: these operations now capture on their first apply, after preflight and settle. |
| The autosave store writes a "previous" record that nothing reads. | It is a safety copy from iteration 3. Removing it or surfacing it is a product decision ("recover the drawing before this one"), listed as a proposal in the report. |
| A recovery record can survive a save when a floating paste is placed by that save and the save takes longer than 250 ms. | Suspected, not reproduced. The effect would be restoring the same drawing on next launch, not data loss. |
| GIF export of more than 255 colours is slow at very large sizes (3.75 s for a 1024 × 1024 frame of noise). | Pixel art rarely has more than 255 colours; export is cancellable and runs in a worker. |
| Nudging a full 2048 × 2048 selection costs about 40 ms a step; a mirrored shape preview costs about 6 ms a move at that size. | Typical documents are 16 to 512 px. |

## D. Fixes from the fresh-context review

The final review found one defect in this iteration's own new code and exposed two older ones. They are recorded with the review in [review.md](review.md): R1 (a second finger during a stroke also undid the previous stroke), R14 (a key typed straight after a dialog closed was lost) and R15 (a dialog opened from the keyboard returned focus to a stale click target).

## E. Known issues

`docs/project/known-issues.md` was re-judged item by item. It lists what this iteration closed and what remains.
