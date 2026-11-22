---
version: 1
slug: "src-ui-workspace-ts"
primary_target: "src/ui/workspace.ts"
related_targets: []
---

# Surface: editor workspace (standalone + embedded)

Mode: Operate. Audience: pixel artists (many first-timers) and the end users of host apps embedding the editor. Job: draw, recolour, layer and lightly animate small sprites; save back to the host or export PNG/GIF. Constraints: same UI embedded in an arbitrary host box (as small as ~480×400) and full-window standalone; Shadow DOM; system fonts only (no font payload in the library).

Grounded list, ordered by resonance (assignment landed on 7): 1 cross-stitch chart and floss key; 2 fuse-bead pegboard; 3 glazed tile wall (tilesets); 4 section-ruled graph notebook; 5 paint-chip fan deck; 6 mosaic tesserae; 7 weaving draft (threading, tie-up, treadling, drawdown).

Challenger verdicts (unattended run; owner instructed no questions, so the assigned direction was taken without a decision page):
- rw-manual-acetate-tab-board: declined. Kept: motion is stepped, never eased.
- digital-design-canon-monochrome-product-marketing: declined. Kept: every setting proves itself where the effect lands.
- pop-culture-shelf-streaming-title-card-wall: declined. Kept: what is not in focus quietly recedes.
- wayfinding-cartography-signage-terminal-yellow-wayfinding: declined. Kept: one colour reserved for exactly one meaning.
- rw-timetable-slide-rack: declined. Kept: one chrome type size; rank by weight and case.
- signals-instruments-split-flap-concourse: declined. Kept: readouts in fixed cells that never jitter.

## Direction contract

THESIS: A pixel editor read as a weaving draft: the artwork is the drawdown, and the chrome is the draft's notation around it (threading strip above, treadling strip beside, colour key below). It refuses the category default of a grey desktop app with icon bars on every edge and floating panels over the art.

OWN-WORLD: Indigo-dyed shell (deep indigo ground, indigo-tinted neutrals), a neutral mid-grey "loom bed" behind the canvas so colour judgement stays honest, weld-yellow reserved solely for "where you are now" (active tool, current cell, current frame), madder red only for destructive/error. Hairline rules, square corners at 2px, no shadows except one for popovers. One chrome size (12px system UI), rank by weight and small caps; numerals tabular in fixed cells.

STORY: The visitor sees the canvas first, recognises five tools and a colour, draws immediately, and finds layers, frames and export exactly where a draft keeps its notation.

FIRST VIEWPORT: Canvas centred on the loom bed, ~85% of viewport. Left: a 44px indigo tool rail (pencil, eraser, fill, picker, shapes, select, move). Top: 40px bar with document name, undo/redo, zoom readout, export. Bottom edge: colour key strip (fg/bg + palette chips). Right: a collapsible 220px layers drawer. Frames strip appears under the canvas only when a document has more than one frame or the user opens it.

FORM: weaving draft, position 7 of 7 on the ordered list; seed:3c443c784ed4bdcf. Signature move: the draft rulers. A thin threading strip along the canvas top and a treadling strip down its side mark the pointer's column and row in weld yellow and carry pixel coordinates, so alignment, symmetry and size read like counting threads. Raises: stepped motion (from acetate manual, steps() at 90-120ms, reduced-motion → instant); proof of effect (brush size and shape previewed as the cursor footprint on the canvas, from monochrome canon); recede in focus (chrome lowers contrast during an active stroke, from title-card wall); one colour one meaning (weld yellow = current only, from terminal wayfinding); one chrome size (from timetable rack); fixed-cell readouts (from split-flap).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
