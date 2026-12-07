# UI update layer: write-if-changed and per-event renders (09 option C)

6 December 2026. Implements decision D3 of [08](08-decision.md): the vanilla next step from [09](09-ui-signals-proposal.md) (option C), measured against the integration build it started from and the frozen `ca0823c` baseline of [06](06-ui-benchmarks.md), and evaluated against the signals thresholds of [02](02-ui-update-model.md) §4.3 as restated in 09 §5.

## Summary

- **Done, with no DOM, class or ARIA output change:** write-only-when-changed helpers in `src/ui/dom.ts`, used by every render path; `state` events that name what changed; and a render queue that renders only the parts the task's events can affect, still in one microtask.
- **Mutation records fell 85–95% on every state event except a tool switch:** color change 84 → 10, layer select 35 → 4, layer visibility 39 → 8, frame step 37 → 6, pencil stroke 38 → 5, host status 12 → 6. A tool switch went 105 → 57; what is left there is the layout pass, which really moves the chrome.
- **Script time per event fell 20–45%** for color change (−36%), frame step (−43%), layer select (−28%), layer visibility (−20 to −25%) and host status (−17%), at 1x and 4x. Option C alone did not change a tool switch (−3%, not significant): its time is the layout pass.
- **A layout regression since `ca0823c` was found and fixed.** Every layout pass toggled `data-zen-measure` on the app (zen mode), which invalidated the style of the whole chrome twice per pass and tripled style time (1.7 → 4.9 ms per tool switch). The attribute is now set only in zen mode. A tool switch is 50% faster than the integration build (3.6 → 1.8 ms) and faster than `ca0823c` again; first input after mount is 38% faster.
- **Signals are not warranted.** The thresholds are met for every scenario where the update layer is the cost. Where they are missed (tool switch mutation records, −46%), the remainder is layout-pass churn that a reactive graph would not touch, because layout stays outside it (09 §4). Keep option C; revisit only with the conditions at the end.

## What changed

| Commit | Change |
| --- | --- |
| `feat(ui): add write-only-when-changed DOM helpers` | `setAttr`, `toggleAttr`, `toggleClass`, `setText`, `setProp`, `setData`, `setStyle` in `src/ui/dom.ts`. Each compares with the node's current value (no cache to go stale) and returns whether it wrote. `describeTip` uses `setAttr`. |
| `feat(editor): name what changed in state events` | `EditorEvents.state` carries a `StateChange` (`document`, `structure`, `layer-properties`, `palette`, `history`, `tool`, `settings`, `colors`, `layer`, `frame`, `clip`, `onion`, `stroke`, `selection`). Advisory and backward compatible: the host controller and hosts emit `state` with no payload, which means "anything", and listeners that ignore the payload (the controller, the viewport) are unchanged. |
| `perf(ui): write panel values only when they change` | Status bar, Save button, host chrome controls, colors (the swatch strip and the popover grid write `aria-selected` and `tabindex` only on the swatches that change), picker, layers (rows, opacity), frames, panel actions, panel shortcuts and side panel visibility, menus that stay open, tooltips and zen handles. The tool options glyph is redrawn only when the tool's icon changes. |
| `perf(ui): render only the parts an editor event can change` | `src/ui/render-plan.ts` maps each `StateChange` to the parts it can affect (`tool`, `options`, `colors`, `layers`, `frames`, `status`). `queueRender(parts)` ORs the parts of every request in the task; one microtask renders the union. The chrome (history buttons, title, Save, Export, `[data-requires]`, panel actions and visibility, layout key check) always runs. `history` and `dirty` events ask for the chrome. `render()` itself writes through the helpers. |
| `perf(ui): measure zen layout only in zen mode` | `layoutChrome` sets `data-zen-measure` only while zen mode is on. |
| `test(bench): ...` | Scenarios `ui-color-change`, `ui-same-color`, `ui-layer-select`; `ui-mutations.mjs` (mutation breakdown); `ui-cpu-profile.mjs` (V8 profile by source position plus CDP layout and style counts); `ui-report` names frozen builds. |

The mapping, in one place:

| Change | Parts rendered (the chrome always) |
| --- | --- |
| none (hosts, controller), `document`, `structure` | all |
| `tool` | tool, options |
| `settings`, `selection`, `stroke` | options |
| `colors`, `palette` | colors |
| `layer`, `layer-properties` | layers |
| `frame`, `clip` | frames |
| `history`, `onion` | chrome only |

Every other workspace caller (`setTitle`, host chrome, host tools, dialogs, file I/O, the `document` event) still asks for everything. The status bar renders from the viewport's `onViewChange`, the `overlay` event and whole-document changes, as before.

## Method

Chromium headless (Playwright's build), 1440 × 900, DPR 1, the harness in `bench/browser/` (04, 06). Three builds interleaved in every run, 10 rounds for the 64 × 64 scenarios and 5 for HD:

- `integ`: the integration branch this work started from (`52a81fd`), the baseline of every ratio.
- `ca0823c`: the frozen pre-refactor build from 06.
- `ui-c`: this work (`cd39ddc`).
- `c-only` (attribution runs only): this work without the zen layout fix (`5f40b66`).

Builds are frozen in `bench/browser/builds/<name>/` (gitignored); the variant query `?lib=/bench/browser/builds/<name>/index.js` selects one. Script ms is the harness sample (dispatch plus microtasks); DOM writes are MutationObserver records on the shadow root per event (script window plus the two measured frames); layouts and style recalcs are CDP counts per event. HD runs use `--gpu hardware`. The workstation was shared with other agents (MDE ±4% to ±30% at 1x); only verdicts with a significant Holm-adjusted p and a CI excluding 1 are called faster or slower. Raw tables: `bench/results/ui-update/summary.md` (three-build runs), `bench/results/ui-attrib/summary.md` (attribution), `bench/results/ui-update/mutations-*.txt` (breakdowns).

```sh
export MSYS_NO_PATHCONV=1   # Git Bash only
npm run build:lib           # then copy dist/{index,core,version}.js and dist/chunks to bench/browser/builds/<name>/
for s in tool-switch color-change same-color pencil-stroke layer-select layer-visibility frame-step host-status first-input; do
  v=$(node -e "import('./bench/browser/scenarios/ui-$s.mjs').then(m=>console.log(m.default.variants[0]))")
  for t in 1 4; do
    node bench/browser/run.mjs --scenario ui-$s --cpu-throttle $t --out bench/results/ui-update --label default-${t}x \
      --variants "$v?lib=/bench/browser/builds/integ/index.js,$v?lib=/bench/browser/builds/ca0823c/index.js,$v?lib=/bench/browser/builds/ui-c/index.js"
  done
done
# HD: the same with hd-stroke hd-pan hd-zoom hd-layer-toggle hd-frame-step and --gpu hardware
node bench/browser/ui-report.mjs bench/results/ui-update/*.json
node bench/browser/ui-mutations.mjs --lib /bench/browser/builds/ui-c/index.js --ops 20
node bench/browser/ui-cpu-profile.mjs --lib /bench/browser/builds/ui-c/index.js --ops 200
```

## Results

### State events, 64 × 64 (ratios are against `integ`)

| Scenario | CPU | `ca0823c` script ms | `integ` script ms | `ui-c` script ms | `ui-c` / `integ` [95% CI] | DOM writes per event `ca0823c` / `integ` / `ui-c` | Layouts | Style recalcs |
| --- | ---: | ---: | ---: | ---: | --- | --- | --- | --- |
| B1 tool switch (8 layers) | 1x | 2.18 | 3.74 | 1.98 | **0.53** [0.49, 0.57] | 96 / 111 / 60 | 5.6 / 5.6 / 4.7 | 9.3 / 11.2 / 8.5 |
| | 4x | 22.5 | 39.9 | 20.4 | **0.51** [0.49, 0.55] | 96 / 111 / 60 | 5.6 / 5.6 / 4.7 | 10.1 / 13.0 / 9.1 |
| Bc color change (quick swatch) | 1x | 3.40 | 2.02 | 1.21 | **0.60** [0.52, 0.74] | 109 / 84 / 10 | 6 / 4 / 3 | 10.0 / 5.0 / 4.9 |
| | 4x | 24.8 | 8.26 | 5.45 | **0.66** [0.62, 0.72] | 109 / 84 / 10 | 6 / 4 / 3 | 10.0 / 5.0 / 4.7 |
| Bs same color again | 1x | 2.48 | 0.290 | 0.290 | 1.00 (n.s.) | 58 / 2 / 2 | 4 / 2 / 2 | 6.0 / 2.1 / 2.0 |
| | 4x | 10.3 | 1.03 | 1.02 | 1.00 (n.s.) | 58 / 2 / 2 | | |
| B2 pencil move (8 layers) | 1x | 0.150 | 0.165 | 0.165 | 1.00 (n.s.) | 1 / 0 / 0 | 0.09 / 0.09 / 0.07 | 0.37 / 0.39 / 0.35 |
| | 4x | 0.690 | 0.810 | 0.800 | 0.99 (n.s.) | | | |
| B2 pointer down (writes) | 1x | 0.87 ms | 0.70 ms | 0.51 ms | | 38 / 32 / 1 | | |
| B4s layer select (32 layers) | 1x | 2.03 | 0.375 | 0.270 | **0.72** [0.61, 0.84] | 60 / 35 / 4 | 3 / 1 / 0 | 5 / 1 / 1 |
| | 4x | 9.90 | 1.63 | 1.22 | **0.75** [0.68, 0.77] | 60 / 35 / 4 | | |
| B4 layer visibility (32 layers) | 1x | 2.70 | 0.697 | 0.520 | **0.75** [0.64, 0.84] | 92 / 35 / 5 | 3 / 1 / 1 | 5 / 1 / 1 |
| | 4x | 31.5 | 3.06 | 2.19 | **0.72** [0.60, 0.79] | 92 / 35 / 5 | | |
| B5 frame step (64 frames) | 1x | 1.95 | 0.900 | 0.495 | **0.55** [0.53, 0.58] | 63 / 37 / 6 | 8 / 2 / 1 | 11 / 2 / 1 |
| | 4x | 13.3 | 4.00 | 2.20 | **0.55** [0.50, 0.60] | 63 / 37 / 6 | | |
| B6 host status update | 1x | 0.735 | 0.813 | 0.672 | **0.83** [0.68, 0.96] | 12 / 12 / 6 | 1 / 1 / 1 | 4 / 4 / 4 |
| | 4x | 3.46 | 3.75 | 3.23 | **0.86** [0.81, 0.93] | 12 / 12 / 6 | | |
| B7 first input after mount (total ms) | 1x | 20.9 | 43.4 | 25.6 | **0.59** [0.48, 0.69] | | | |
| | 4x | 158 | 211 | 149 | **0.71** [0.65, 0.73] | | | |

Bold ratios are significant (Holm-adjusted). Script time is per event; for B2 per pointer move, which does not render (moves were already free of DOM writes; the stroke's renders are at pointer down and up). `ca0823c` is faster than `integ` on B1 and B7 because of the zen layout regression described below.

### Attribution (1x): option C alone, then the zen layout fix

| Scenario | `integ` | `c-only` (option C) | `ui-c` (C + zen fix) | DOM writes `integ` / `c-only` |
| --- | ---: | ---: | ---: | --- |
| B1 tool switch | 3.56 | 3.46 (0.97, n.s.) | 1.79 (**0.50**) | 111 / 64 |
| Bc color change | 1.20 | 0.780 (**0.65**) | 0.765 (**0.64**) | 84 / 10 |
| B4 layer visibility | 0.450 | 0.360 (**0.80**) | 0.340 (**0.76**) | 35 / 5 |
| B5 frame step | 0.855 | 0.490 (**0.57**) | 0.490 (**0.57**) | 37 / 6 |
| B7 first input | 42.9 | 35.7 (0.83, n.s.) | 26.7 (**0.62**) | |

Option C accounts for all of the gain on color, layer and frame events. The tool switch and first-input gains come from the zen layout fix.

### Where the remaining writes come from (`ui-mutations.mjs`, 20 operations each)

| Operation | `ca0823c` records (redundant) | `integ` | `ui-c` | What is left in `ui-c` |
| --- | --- | --- | --- | --- |
| Tool switch | 91 (47) | 105 (55) | 57 (15) | The layout pass: it clears `data-docked`, `data-dock-edge`, docking styles and density classes, measures, and sets them back (about 50 records that end where they started, counted per record), plus the options bar rebuild |
| Color change | 109 (84) | 84 (71) | 10 (0) | The two swatches whose selection moves (2 × `aria-selected`, 2 × `tabindex`), the pop animation restarts on the well and swatch, the well's colors and label |
| Same color | 58 (41) | 2 (0) | 2 (0) | The swatch's pop animation |
| Pencil stroke | 61 (43) | 38 (31) | 4.5 (0.8) | The unsaved dot, a layout pass when Undo first appears |
| Layer select (32) | 60 (41) | 35 (28) | 4 (0) | The two rows' `selected` class and `aria-current` |
| Layer toggle (32) | 94 (72) | 39 (29) | 7.7 (0.8) | The row's eye icon, label, tooltip and caption |
| Frame step (64) | 63 (38) | 37 (28) | 6 (0) | The two tiles' class, `aria-selected`, `tabindex` |
| Host status | 12 (6) | 12 (6) | 6 (0) | The toast's text and position |

### The zen layout regression

A CPU profile of 200 tool switches (`ui-cpu-profile.mjs`) put `layoutChrome` and the `getBoundingClientRect` calls inside it at 5.4 ms per event in `integ`, against 1.9 ms in `ca0823c`, with the same number of layouts (5.4 per event). CDP showed why: style recalculation took 4.9 ms per event in `integ` and 1.7 ms in `ca0823c`. Zen mode's layout pass sets `data-zen-measure` on the app at the start and removes it at the end, so zen rules can measure the groups as they are outside zen mode. An attribute change on the app invalidates the style of every element under it, twice per pass, even though the only rules that read the attribute also require `.zen-mode`. Setting it only in zen mode brought style recalculation to 1.5 ms per event. In zen mode the cost is unchanged; scoping those rules so the toggle invalidates less is possible follow-up work.

### HD (hardware GPU, 5 rounds)

| Scenario | CPU | `integ` script ms | `ui-c` script ms | Ratio | DOM writes `integ` / `ui-c` |
| --- | ---: | ---: | ---: | --- | --- |
| Pencil stroke, per move, 1080p and 2160p, 1 and 8 layers | 1x | 0.145–0.190 | 0.145–0.185 | 0.97–1.00 (n.s.) | 0.26 / 0.008 |
| | 4x | 0.605–0.760 | 0.625–0.765 | 0.95–1.03 (n.s.) | |
| Pan, per move | 1x, 4x | 0.075 / 0.205–0.250 | 0.075 / 0.205–0.235 | 1.00 (n.s.) | 1.5 / 1.5 |
| Zoom step | 1x, 4x | 0.15–0.82 | 0.14–1.00 | n.s. (MDE ±25–48%) | 9.3 / 8.3 |
| Layer visibility toggle, 8 layers, 1080p / 2160p | 1x | 0.435 / 0.582 | 0.310 / 0.470 | **0.71** / **0.81** | 35 / 5 |
| | 4x | 24.3 / 67.1 | 20.2 / 58.2 | n.s. (recomposite lands in the script window) | |
| Frame step, 4 frames, 1080p / 2160p | 1x | 0.710 / 0.690 | 0.365 / 0.380 | **0.51** / **0.55** | 35 / 6 |
| | 4x | 24.7 / 33.0 | 2.13 / 23.2 | 0.09 (1080p, MDE ±84%) / n.s. | |

Strokes and pans held 16.6 ms rAF intervals in every build and configuration (at most 2.6% of intervals over 25 ms at 4x, in both builds alike). HD frame work is the compositor's, unchanged by this work; the UI-side script of whole-document events fell as in the 64 × 64 runs.

## Against the signals thresholds

09 §5 rule 2: adopt signals only if, after option C, per-event script time for B1 and Bc fell by less than 30% from the Phase 1 numbers (the `integ` build), or mutation records per event fell by less than 50%.

| Measure | Threshold | Option C alone (`c-only`) | Shipped (`ui-c`) |
| --- | --- | --- | --- |
| Bc color change, script | −30% | **−35%** met | **−36% to −40%** met |
| B1 tool switch, script | −30% | −3% missed | **−47% to −50%** met |
| Records per event, Bc / B4 / B5 / B4s / B2 down | −50% | **−88% / −86% / −84% / −89% / −97%** met | same |
| Records per event, B1 | −50% | −42% missed | −46% missed |
| B7 first input | within +5% | −17% (n.s.) | **−29% to −41%** |
| Size | ≤ +1.5 KiB | | editor (mount) chunk +0.44 KiB gzip: 92.85 against 92.41 KiB for `integ` (gzip -9 of the `build:lib` chunk); `npm run size` reports the editor chunk at 93.11 KiB |

The two misses for option C alone are the tool switch, and both are layout: a tool switch really changes the options bar, which is a layout input, and the layout pass is 84% of its script time in `integ` (in the `profile=1` run, `layoutChrome` 3.68 ms and `render()` 0.39 ms of 4.39 ms per event; with option C, `render()` is 0.28 ms). Signals keep layout outside the reactive graph (09 §4), so they cannot remove that time or the layout pass's measure-and-restore records. The zen fix met the script threshold; the record threshold stays at −46% because the remaining 57 records are the layout pass. The `render()` work signals would replace is now about 0.3 ms on a tool switch and writes nothing it does not need to.

**Verdict: signals are not warranted.** Keep the vanilla update layer with option C. Revisit (option B, vendored `@preact/signals-core`, per 09 §5 rule 3) only if:

- a panel needs incremental updates the keyed lists and memo keys cannot give cheaply (for example a timeline with hundreds of cels), or
- stale-UI bugs appear from the manual mapping in `render-plan.ts` or the panels' memo keys (02 §1.5), more than once.

The next UI cost to attack is the layout pass itself on a tool switch (5 layouts and about 50 attribute writes per pass that end where they started), not the update model.

## Risks and how they are covered

- **A stale panel from a missing mapping.** A part reads editor state that a narrower `StateChange` can change without asking for that part. Mitigations: whole-document changes and every payload-free event render everything; the chrome, panel actions, panel visibility and the layout key run on every render; `render-plan.ts` documents the rule; `test/unit/render-plan.test.ts` checks the payload of each editor setter and the mapping. See Verification for the browser runs.
- **Helpers that compare with the DOM, not a cache,** cannot go stale when another path writes the same node (the layout pass and zen write some of the same attributes). The cost is one read per write; `setProp` is not used for `tabIndex`, whose getter reports a default.
- **Ordering and timing.** One queue and one microtask as before; the e2e tests that wait for a render in a microtask pass unchanged.

## Verification

- `npm run typecheck`, `npm test` (339 passed, 17 skipped; 15 new tests), `npm run build`.
- Chromium, full e2e suite on the production build: 289 passed.
- Firefox, the panels, toast, iteration6, menu-actions, a11y, zen-mode and host-clips specs: 73 passed, 12 skipped.
- WebKit, the same specs: 72 passed, 12 skipped, 1 failed: "layer rows and frame tiles keep their nodes, focus and thumbnails when others change" (`iteration6.spec.ts:291`; after a click on a layer row, Alt+Up does not move the row in WebKit). It fails the same way, 3 of 3, on the integration build before this work (`52a81fd`), so it is not caused by it.

## Follow-up: review fixes and the layout pass

6 December 2026, after a review of this work. Commits `c9c4c8f` to `5572dae` and the trim that follows them.

### Review fixes

| Finding | Fix | Guard |
| --- | --- | --- |
| Previous and Next frame were enabled again in the "No clip" state by any render without `Part.frames` (medium, a regression of this work): they are panel actions, whose `sync()` runs on every render, and the Animate part also wrote `disabled`. | The action is the only writer (`disabled: () => !!ed.clips && !ed.activeClip`); the Animate part writes Play alone. | `test/e2e/ui-update.spec.ts`: the No-clip test, and a seeded differential probe (seeds 1, 7, 42; 120 random editor actions each) that requires a full `render()` to leave the shadow DOM exactly as the narrowed render did. With the fix reverted, the probe fails on Previous and Next. |
| A keyboard nudge that lifted pixels emitted no `state` event, so the options bar kept the selection actions instead of Done (before this work too). | `nudge` emits `selection` when it lifts. | `test/unit/render-plan.test.ts` |
| A focused opacity slider or frame time field skips render writes, and nothing rendered it again on blur. | Blur queues `Part.layers` or `Part.frames`. | `ui-update.spec.ts` |
| `partsForChange` read `FOR_CHANGE[change]` through the prototype, so a payload named like an `Object` property returned a function. | `Object.hasOwn`. | `render-plan.test.ts` |
| WebKit `iteration6.spec.ts` layer row test: WebKit does not focus a button on click, so Alt+Up never reached the row. | The test focuses the row after the click. | WebKit run below |

The probe ignores what follows layout, the viewport or a timer rather than the render: positions and sizes in inline styles, the canvas, tooltips and toasts, `data-zen-*`, `data-art-room` and zoom values (one diff, under full-suite load, was a refit landing between the two snapshots). It also forces a layout pass after each step and requires docking to come out unchanged, which covers the skipped passes below.

### The layout pass on a tool switch

Before (`base` = `6eeb0c1`, this branch with the review fixes), `ui-mutations.mjs` counted 57.2 records per tool switch, and a profile showed why: the pass cleared `data-docked`, `data-dock-edge`, inline `max-height`, the measured app classes, Zoom's density and the palette Zoom button's position, measured, and set them back, and it ran about 1.8 times per switch, because the ResizeObserver saw the groups the first pass resized and asked for a second pass a frame later that measured the same chrome.

- **Echo passes are skipped.** At the end of a pass, `layoutSignature()` records the layout key and the classes, inline style, `data-artwork-overlay` and sizes of the app and every floating group. An observer pass that finds the same signature does nothing (an open panel popover always lays out). The pass is still run for anything that changed a group's size or the key.
- **A pass clears only what measuring needs.** Only the measured classes that are set are removed (`classList.remove` is a mutation even when it removes nothing); `data-docked` is cleared only on the groups whose docked size differs from their natural size (the rail, Colors, Animate, side panels), and Zoom keeps it until the pass places it (a first version also kept it on the panel launchers, whose docked width is the last dock width: a launcher whose label appeared or disappeared kept its old width; fixed, with `launcher-label-breakpoint.spec.ts` and `launcher-coarse-pointer.spec.ts`); the palette's Zoom button is taken out of the flow only when it is shown. Final values go through write-if-changed paths. The side panel lane (`data-dock-edge`) is set where it is decided and no longer cleared: zen mode reads it only for groups on screen.
- **Zen mode marks the side bars, not the app.** The two rules that show the bars' full content while measuring read `data-zen-measure` on `.bar.lead` and `.bar.trail` instead of `.app:not([data-zen-measure])`, and the pass marks only those two elements. An attribute on the app invalidated the style of the whole chrome twice per pass (see "The zen layout regression" above).
- **The panel separator always has a value.** The resize handle (role `separator`, focusable) got `aria-valuenow` only from the observer pass, a frame or more after the panel opened; an axe run in between found it without one, more often with a hardware GPU, where frames are later relative to the test. The handle now has the stylesheet's default range and width from creation, and each layout pass writes the measured ones in the task that shows the panel (`setAttr`, so an unchanged value writes nothing).

### Results

Chromium headless, 1440 × 900, the harness and method above, three builds interleaved over 10 rounds: `base` (`6eeb0c1`), `layout` (echo skip, cleared-only-what-is-needed and the separator, `27772d5`) and `final` (plus the zen scoping, `3245cf6`). The workstation was shared (MDE ±7% to ±59%). Script is the harness sample (dispatch plus microtasks), frame the work in the two frames after the event; both medians, ms per event. Raw tables: `bench/results/ui-layout/summary.md`; mutation breakdowns: `bench/results/ui-layout/mutations-{base,final}.txt`.

| Scenario | CPU | Script `base` → `final` (ratio) | Frame `base` → `final` | Records per event | Layouts per event | Style recalcs per event | LoAF per 100 events |
| --- | ---: | --- | --- | --- | --- | --- | --- |
| B1 tool switch (8 layers) | 1x | 1.50 → 1.72 (1.15, n.s.) | 3.11 → 2.23 | 60.1 → 26.7 | 4.70 → 3.00 | 8.45 → 3.05 | 0 → 0 |
| | 4x | 7.63 → 8.72 (1.14, n.s.) | 14.1 → 9.87 | 60.1 → 26.7 | 4.70 → 3.00 | 8.80 → 3.18 | 0.25 → 0.13 |
| B1z tool switch in zen mode | 1x | 4.38 → 3.11 (0.71, n.s., MDE ±59%) | 6.50 → 2.80 | 71.3 → 34.8 | 8.40 → 5.00 | 14.4 → 7.43 | 0 → 0 |
| | 4x | 34.4 → 22.6 (**0.66**) | 48.6 → 10.9 | 70.0 → 34.8 | 8.41 → 5.00 | 15.4 → 7.58 | 39 → 0.75 |
| B7 first input after mount (total) | 1x | 28.0 → 24.9 (0.89, n.s.) | 4.30 → 3.57 | | | | |
| | 4x | 128 → 118 (0.92, n.s.) | 23.7 → 21.9 | | | | |
| Bc color change (control) | 1x, 4x | 0.88 → 1.09, 3.68 → 3.61 (n.s.) | 2.65 → 3.02, 9.02 → 9.28 | 10 → 10 | 3 → 3 | 5.0 → 5.0 | 0 |

Attribution, from the `layout` build: the echo skip and the narrower clearing account for all of the non-zen change (layouts, style recalcs and records are identical in `layout` and `final`). In zen mode, `layout` already cut frame work (48.6 → 13.0 ms at 4x) but not script (34.4 → 34.0 ms); the zen scoping took script to 22.6 ms and long animation frames from 22 to 0.75 per 100 events.

A tool switch now does less work in total (script plus frame 4.61 → 3.95 ms at 1x, 21.7 → 18.6 ms at 4x) but slightly more of it in the script window (+0.2 ms at 1x, +1.1 ms at 4x, not significant): the one pass that remains pays a style recalc and layout the second pass used to pay in the next frame, and `layoutSignature()` adds about 0.16 ms (a `profile=1` run of `layout` with and without it: `layoutChrome` 2.67 → 2.83 ms in script, frame 6.44 → 4.09 ms).

Mutation records per operation (`ui-mutations.mjs`, 21 operations each): tool switch 57.2 (14.8 redundant) → 25.4 (0 redundant), pencil stroke 4.4 → 2.6, layer toggle (32) 7.6 → 5.8; color change, same color, layer select, frame step and host status unchanged. What a tool switch still writes: the options bar rebuild and the rail's pressed state (about 14), and `data-docked` and `max-height` on the rail, Colors and the Layers panel, cleared to measure their natural size and set back (8).

Size: the editor chunk is 0.20 KiB gzip larger than `base` (101,607 against 101,405 B). `npm run size` reports the first-interaction aggregate at 122.07 KiB, 0.07 KiB over its 122 KiB target (a warning; `--strict` fails it); `base` was 0.13 KiB under.

### Verification (follow-up)

- `npm run typecheck`, `npm test` (378 passed, 17 skipped), `npm run build`, `npm run size` (exit 0, the aggregate warning above).
- Chromium, full e2e suite on the production build: 308 passed, 1 failed: `large-document.spec.ts:87` (longest frame 167 ms against a 150 ms limit, under load); it passed 3 of 3 alone.
- Firefox, the panels, toast, iteration6, menu-actions, a11y, zen-mode, host-clips, canvas-view and ui-update specs: 110 passed, 12 skipped, 1 failed: `panels.spec.ts:33` timed out in a click on Layers; it passed 3 of 3 alone and 3 of 3 in a 4-worker run of the panels and zen-mode specs (81 passed).
- WebKit, the same specs: 111 passed, 12 skipped (including the iteration6 layer row test that failed before).

## Files

- Code: `src/ui/dom.ts`, `src/ui/render-plan.ts`, `src/editor/editor.ts` (`StateChange`), `src/ui/workspace.ts` (`queueRender`, `render`), the panel modules listed above, `src/ui/layout.ts` (zen measure, `layoutSignature`), `src/ui/side-panel.ts`.
- Tests: `test/unit/dom-write.test.ts`, `test/unit/render-plan.test.ts`, `test/e2e/ui-update.spec.ts`.
- Bench: `bench/browser/scenarios/ui-color-change.mjs`, `ui-same-color.mjs`, `ui-layer-select.mjs`, `ui-zen-tool-switch.mjs`; `bench/browser/variants/ui/color-change.mjs`, `layer-select.mjs`, `tool-switch.mjs` (`?zen=1`); `bench/browser/ui-mutations.mjs`, `bench/browser/ui-cpu-profile.mjs`; results in `bench/results/ui-update/`, `bench/results/ui-attrib/` and `bench/results/ui-layout/`.
