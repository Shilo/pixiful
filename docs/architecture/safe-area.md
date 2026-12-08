# Fitted safe area and artwork placement

How Fit chooses where the artwork goes and how big it is: the safe-area search, how the canvas is scaled and positioned in it, why it works this way, and what to watch when changing it. The code is `findSafeArea`, `fitScale` and `positionInArea` in `src/ui/fit.ts`, called from `ViewModel.applyFit` in `src/ui/render/view-model.ts` (behind the `Viewport` façade). The room it works in is measured by `measureRoom` in `src/ui/layout.ts`.

## Design goals

In priority order:

1. **Never under the controls.** Fitted artwork never overlaps a panel, bar or button group that reserves space, and stays inside the stage gutter.
2. **Centered in the window.** The artwork aims for the stage center (the middle of the whole window or host box), not the middle of whatever empty space happens to be biggest. Bars above and below the center must not push it into a taller gap to their left or right when it fits between them.
3. **As large as the center allows.** Among placements that keep it centered, the artwork is as large as possible. It gives up size only for a real gain in centering.
4. **Stable.** A panel that moves or grows without reaching the artwork leaves it alone. A small change in panel geometry never throws the artwork across the window.
5. **Clamped, not pushed away.** When a panel takes part of the space around the center, the artwork stays as near the center as the space allows and stops against that panel ("clamps"), rather than jumping to a far edge.
6. **Works for any panel layout.** The rules see panels only as rectangles, so new panels, edges, docking positions and host chrome need no changes here.
7. **Every aspect ratio.** Very thin and very wide documents (1×64, 128×4) follow the same rules as square ones and must not escape into narrow gaps at the edges.

## The pipeline

1. **Measure the room** (CSS px). The workspace collects the bounding boxes of the visible floating groups (bars including end bars such as Close, rail, palette, Zoom, docked panels, launcher chips, the overflow dock). It pads each by `--pixiful-panel-gap` (8 px). Surfaces marked `data-artwork-overlay` are skipped: they may cover the artwork. The bounds are the stage inset by `--pixiful-gap` (12 px) plus the host's safe-area insets (`--pixiful-safe-*`, display cutouts).
2. **Convert to device px.** `ViewModel.room()` multiplies by the device pixel ratio, rounds the bounds inward and the obstacles outward (so rounding can never make them touch), and applies ruler insets. All later math is in device pixels.
3. **Choose the safe area.** `findSafeArea(room, target)`, where the target is the document size, the stage center, an optional whole-pixel `snap`, and `minimum` = `MIN_ART` (48 CSS px) × dpr. It returns one rectangle (`Box`).
4. **Scale.** `fitScale(area, w, h)` is the largest scale that fits both axes. Exact Fit uses it as is (fractional, drawn with nearest-neighbor). "Fit to whole pixels" floors it when at least 1× fits.
5. **Position.** `positionInArea(area, w × zoom, h × zoom, stageCenter)` puts the artwork's center as close to the stage center as the area allows, independently on each axis, at a whole device pixel inside the area.
6. **Draw.** The viewport stores the zoom and origin; nothing else moves the artwork until the next fit or a user zoom/pan.

If `findSafeArea` returns null (the room is fully covered), the artwork is centered on the stage at the smallest zoom level.

## Choosing the safe area

`findSafeArea` with a target does four things.

### 1. List the maximal empty rectangles

The x-coordinates of the bounds and every obstacle edge define spans. For each span, the free vertical intervals between the obstacles crossing it are candidate rectangles. Only **maximal** rectangles are kept, meaning no side can move outward without hitting an obstacle or the bounds.

*Why maximal only:* a part of a larger empty rectangle fits smaller artwork at a spot set by unrelated panel edges. Letting those parts compete made the result depend on panels far from the artwork (a panel appearing elsewhere could change the choice) and made mirrored layouts disagree.

The work is roughly O(n³) in the number of obstacles, and it does not depend on the window's pixel count. Layouts have a few dozen obstacles at most.

### 2. Decide which rectangles are usable

Let `best` be the largest fit anywhere. A rectangle is **usable** when its fit's longest side:

- is at least `MIN_SHARE` (0.5) of `best`, **or** at least `MIN_ROOM_SHARE` (0.25) of the room's shorter side; and
- is at least `minimum` (48 CSS px), unless nothing in the room fits that large.

*Why:* a rectangle around the center can be a sliver, such as a 10 px band between two bars. Fitting the artwork in it would make it tiny when a large space exists a little to the side. The half-of-best rule catches slivers. The quarter-of-the-room rule keeps a good centered fit from being rejected just because a very tall gap exists beside it: in a 1920×400 window, bars over the middle leave a 192 px band through the center while the space beside them is 400 px tall. 192 is under half of 400, but it is clearly not a sliver. The 48 px minimum matches the docking planner's `MIN_ART`, which tries to guarantee at least that much artwork.

### 3. Prefer the rectangles around the center

The candidates are the usable rectangles that **contain the stage center**. This is what "the safe area grows from the center" means. Panels bound the area only where they actually are around the center. A rectangle that does not contain the center joins the candidates only if its artwork would land **nearer the center than in any rectangle that does**. This lets a band ending just short of the center win when it is both larger and more centered, and never lets a bigger gap farther out win.

Among the candidates, the winner has the lowest cost:

```
cost = distance from the artwork's center to the stage center
     + CENTER_PER_PIXEL (10) × pixels of longest side given up versus the largest candidate
```

So a smaller fit wins only by landing more than 10 px nearer the center for every pixel of size it gives up. A centered fit that is 1 px smaller beats one pinned 30 px to the side, while a fit that is 100 px smaller cannot win for a 50 px gain. The distance is measured on the unrounded, clamped placement, so mirrored layouts rank the same. Exact ties go to the larger fit, then the larger area.

*Why a continuous cost:* earlier versions only let fits within 0.5% of the largest compete on centering. That created a cliff: a panel moving 1 px could change which fits were "near", and the artwork jumped 460 px. With one smooth cost, small geometry changes produce small moves.

### 4. Fallback: nothing usable contains the center

This happens when a panel covers the center, or the space around it is a sliver. All usable rectangles then compete with a lighter size weight:

```
cost = distance + FALLBACK_PER_PIXEL (0.25) × pixels given up
```

One pixel nearer is worth four pixels of size, so the artwork hugs the panel that covers the center rather than moving to a far edge or into a taller gap between the top bars.

### Without a target

`findSafeArea(room)` (no target) returns the largest-area empty rectangle, with ties going to the one nearest the room's middle. Only the docking planner uses it, to check that a layout leaves at least `MIN_ART` of artwork. That check only needs to know that some room exists, not where Fit will put the artwork.

## Scaling and positioning

- **Exact Fit:** `zoom = fitScale(area)`, usually fractional. The artwork fills the limiting axis of the area.
- **Fit to whole pixels:** the `snap` function floors the scale (when ≥ 1). The search ranks candidates by their snapped scale, so two areas that snap to the same scale tie on size and compete on centering alone.
- **Position:** `positionInArea` takes the ideal origin (stage center minus half the artwork) and clamps it into the area on each axis, using whole device pixels so render-time rounding never crosses the safe edge. The artwork is therefore exactly centered whenever the area allows it, and otherwise pressed against the area edge nearest the center.
- **Re-centering a zoomed view** (Rulers toggled while the user has zoomed or panned): `ViewModel.center()` keeps the user's zoom and uses `place()` to find the nearest free position to the stage center for that size. It does not reuse the Fit area, which was chosen for a larger size and could be off to one side.

## When it runs

- **Fit** (the `0` key, the Fit button, opening or creating a document, the Canvas size dialog) always recomputes.
- **Refit** runs when a group's membership, size or position changes, when the stage is resized, and when undo or redo changes the canvas size. It skips the work when the room, stage size and document size are unchanged from the last fit.
- **Once the user zooms or pans**, the view is theirs: refit does nothing, and only re-centering (above) or an explicit Fit moves the artwork.
- Embedded editors with persistent timeline controls keep the artwork in place during ordinary edits while it still clears the chrome (`Workspace.refitChrome`).

## Constants

All are in `src/ui/fit.ts`.

| Constant | Value | Raising it | Lowering it |
|---|---|---|---|
| `MIN_SHARE` | 0.5 | Rejects more centered fits as slivers; the artwork leaves the center more often to be larger. | Accepts smaller centered fits; tiny bands through the center start to win. |
| `MIN_ROOM_SHARE` | 0.25 | Fewer centered fits are rescued when a much taller gap exists beside them. | Rescues thinner bands; at about 0.24 a 48 px band in a 200 px window counts. |
| `MIN_ART` | 48 CSS px | Shared with the docking planner, which collapses panels sooner. | Allows smaller artwork before panels collapse. |
| `CENTER_PER_PIXEL` | 10 | Favors size; the artwork stays pinned beside panels more often. | Favors centering; the artwork shrinks to center more often. |
| `FALLBACK_PER_PIXEL` | 0.25 | When the center is covered, prefers larger gaps farther away. | Prefers small spots right beside the covering panel. |

## Pros and cons

Pros:

- It matches how people read the screen. The artwork stays in the middle, and panels clip the space only where they are.
- It works with any layout of rectangular obstacles, so new panels, edges and hosts need no changes here.
- It is deterministic and symmetric: mirrored layouts give mirrored results, apart from exact ties.
- It is stable. A panel that does not reach the artwork never moves it, and a 1 px change gives at most a small move.
- It is cheap: it depends on panel count, not pixel count.

Cons and accepted limits (also in [known issues](../project/known-issues.md)):

- **Thresholds can still jump.** The usability rules (half of the best, a quarter of the room, 48 px) are hard lines. Near one, a resize of a few pixels can switch between a small centered fit and a larger one beside a panel. Hysteresis would fix this but makes the result depend on history.
- **Asymmetric chrome leaves a small offset.** When the space around the center is lopsided (the tool rail is wider than the right margin), artwork that fills that width sits a few pixels off center, for example +26 px for 128×8 at 1920×951. Centering it exactly would cost 3–7% of its size.
- **Tiny windows.** In windows such as 320×200, very thin art can sit in a narrow gap between the top bars, because the only centered alternative is a sliver.
- **Side slides.** When Layers grows into the artwork's column, the artwork slides beside it at full size instead of shrinking under it. This is intended (see the e2e test "widening Layers leaves fitted artwork alone until it would overlap"), but it moves the artwork away from the center.
- **Rectangles only.** The artwork is placed in one empty rectangle. It never uses an L-shaped space, which is fine for rectangular artwork.

## Alternatives that were tried or rejected

- **Largest empty rectangle by area** (the original). It ignores the artwork's shape and the window center, so a tall sprite could land in a wide but short band.
- **Largest fit anywhere.** This picks the rectangle that fits the artwork biggest, wherever it is. It caused the regression this design fixes: with default panels at 1920×951, a 32×64 sprite went to a full-height strip at the far right, beside the palette, because that strip was slightly taller than the space between the top bars and the colors.
- **A near-fit window** (only fits within 0.5% or 2 CSS px of the largest compete on centering). This was replaced by the continuous cost because of the 1 px cliff described above.
- **A 1:1 fallback weight.** Thin art preferred the tall gap between the top bars over the band right beside the covering panel.
- **A higher usability floor (0.75), and tiered size rules.** Both sent thin art beside narrow panels far from the center.
- **Merging bars into full-width bands.** This removes the gaps between top bars, but it changes the room for every caller and hides real space.
- **Trimming the area symmetrically around the center.** This gives exact centering at a cost of several percent of size. It was rejected because clamping is the intended behavior.
- **A hard cap on how far the art may move per change.** This broke the guarantee that a panel which never reaches the artwork leaves it alone.

## Testing a change

- **Unit tests:** `test/unit/fit.test.ts`. The named cases pin each rule: the owner's 1920×951 sprite, bars over the middle, slivers, the usability rules, maximal rectangles, the fallback beside a covering panel, the 1 px cliff, mirrored layouts and whole pixels. The random-room tests compare every choice with a brute-force search over all maximal rectangles using the same cost. They also check that a new obstacle away from the artwork either leaves it alone or moves it nearer the center at the stated rate. After changing a rule, break it on purpose and confirm that a test fails.
- **End-to-end:** `test/e2e/canvas-view.spec.ts` covers fit padding, widening Layers, and undo or redo of a canvas resize. The device suites check the layout at phone, tablet and embed sizes.
- **Visual checks:** the most reliable review is to draw the room on a screenshot (bounds, padded obstacles, chosen area, artwork, stage center). Expose the room and area from `applyFit` temporarily, then step through window sizes, dprs, documents (square, 1×64, 64×1, 4×128, 160×90), panel states (Layers, Animate, Layers widened, rulers) and rotation. Remove the debug hook before committing.
- **Property sweeps:** for a rule change, generate thousands of random rooms. Check for overlaps, art outside the bounds, slivers, mirror symmetry, and large moves caused by 1 px panel changes. Compare against the previous build.
