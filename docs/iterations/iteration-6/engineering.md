# Iteration 6: core systems

What the maintainer pass found and changed in the engine, the input handling, the embed API and the test tooling. Each fixed defect has a regression test. A separate read-only bug hunt by a subagent is recorded in section C.

## A. Defects fixed

| # | Defect | Root cause and fix | Regression test |
|---|---|---|---|
| A1 | **Layer thumbnails went blank.** Selecting, hiding, locking or renaming a layer blanked every layer thumbnail until the next stroke. It was visible in the README's own screenshot. | Rebuilding the layer list creates new thumbnail canvases, but only layers marked as edited were repainted. A rebuild now marks every thumbnail stale. | `iteration6.spec.ts` "layer thumbnails survive…" |
| A2 | **Onion skin tinted the frame being drawn.** The neighbour frames were painted on top of the current frame at 32% and 18%, so colours on screen were not the real colours wherever frames differed. | The ghost is now drawn under the current frame: it shows through empty pixels only. This also made it safe to turn onion skin on by default. | `iteration6.spec.ts` "onion skin is on for a new frame and never tints…" |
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

See the section below; it is filled in from the subagent's report and the maintainer's decision on each finding.
