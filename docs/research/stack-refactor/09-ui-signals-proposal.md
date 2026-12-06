# UI signals: in-house core or vendored @preact/signals-core

6 December 2026. Design note for Phase 2 of the UI refactor. Nothing here is landed. It follows the [UI update audit](02-ui-update-model.md) and the [red-team challenge](07-challenge.md), and it uses what Phase 1 changed and measured. Phase 1 is on the `worktree-agent-a7da4ab12714185e9` branch.

## Summary

- **Do not land signals yet.** Phase 1 removed the costs that the audit and the challenge expected to dominate: layout passes per state change fell by 40–75 %, and a repeated choice no longer renders at all. What remains is the `render()` fan-out of attribute writes. That is a real but smaller cost, and it is now measurable on its own.
- **If signals are adopted, vendor `@preact/signals-core`** behind a thin `src/ui/reactive.ts` facade, and write only `Scope` and the DOM bindings in-house. It costs about 1 KiB gzip more than the in-house prototype, but it brings a mature propagation algorithm, equality cut-off and a test suite that the prototype does not have. Vendored code compiled into the bundle keeps hosts at zero runtime dependencies, with a notice in `THIRD_PARTY_NOTICES.md`.
- **The deciding benchmark** is the per-render mutation count and script time for B1 (tool switch), Bc (color change) and B4 (layer select) after a cheaper vanilla step (below). Adopt signals only if that step leaves the 02 §4.3 thresholds unmet.

## 1. What Phase 1 changed

| Change | Commit subject |
| --- | --- |
| Editor setters return early when nothing changes (`setPrimary`, `setSecondary`, `swapColors`, `updateSettings`, `setOnionSkin`; a select click emits once) | `perf(editor): skip state events for setters that change nothing` |
| `render()` lays out the chrome only when `layoutKey()` changes; every layout request is coalesced by `requestLayout()` into one pass per task | `perf(ui): lay out the chrome only when a layout input changes` |
| `h()` and `setTip()` write `data-tip` and `aria-description` together; the per-render `[data-tip]` scan is gone | `perf(ui): describe tooltips when they are set, not on every render` |
| Layer rows and frame tiles are keyed (`KeyedList`); thumbnails and focus survive add, delete and reorder | `perf(ui): keep layer rows and frame tiles keyed by identity` |
| `workspace.ts` split into feature modules by pure moves (5,184 → about 1,300 lines) | `refactor(ui): move …` commits |

### Measurements

Chromium headless on the shared workstation, production build, 1440 × 900. Per operation, averaged over 30–60 operations, with two animation frames between operations. Counts come from CDP `Performance.getMetrics` and a `MutationObserver` on the shadow root. Durations are noisy on this machine (other benchmarks were running), so the counts are the reliable signal.

| Scenario | Layouts per op, before → after | Style recalcs per op | DOM mutation records per op |
| --- | ---: | ---: | ---: |
| B1 tool switch by keyboard | 5.38 → 5.40 | 11.1 → 11.2 | 86 → 80 |
| Bc color change (quick swatch) | 5.08 → 3.05 | 21.8 → 17.7 | 109 → 88 |
| Bs same color again (a no-op) | 3.05 → 0.05 | 12.2 → 6.3 | 56 → 3 |
| B2 pencil stroke (down, 10 moves, up) | 4.17 → 2.23 | 20.5 → 16.6 | 96 → 72 |
| B4 select a layer (6 layers, panel open) | 4.90 → 2.95 | 12.9 → 9.0 | 61 → 37 |
| B5 step frames with `,` and `.` (9 frames) | 8.00 → 2.02 | 13.0 → 4.0 | 61 → 36 |

B1 does not change, because a tool switch really changes the options bar, which is a layout input. The layouts left in Bc and B4 are forced reads outside `layoutChrome`: the swatch "pop" animation restart (`void el.offsetWidth`), the swatch strip's scroll-into-view, and the layer reveal.

Bundle: the editor chunk went from 83.14 KiB to 84.08 KiB gzip with the Phase 1 behavior changes (layout key, keyed list, tooltip helper), then down to 83.72 KiB after the module split (module functions minify better than class members).

## 2. What remains

A mutation record breakdown after Phase 1 (one operation each, same harness; a `MutationObserver` records every attribute write, including one that sets the value it already had):

| Operation | Records | Largest sources |
| --- | ---: | --- |
| Color change (quick swatch) | 90 | 48 from the swatch strip's roving `aria-selected` and `tabindex`; 7 rail `aria-pressed`; then one or two each from the save button, status, title, frame list and stage |
| Tool switch (`e`) | 66 | 6 `data-docked` and 5 `.native-options` children from the options bar; 7 rail `aria-pressed`; the same one-per-render tail as above |
| Pencil stroke | 182 | the per-render tail repeated for each `state` event in the stroke (rail, options-bar docking, history buttons, save button) |

Most of the tail is the same value written again: the save button's `hidden`, `aria-busy`, `aria-label` and `aria-description`, the stage's `data-tool`, the well and frame list `aria-label`s, and the canvas `data-view`. They are written by `render()` whether or not their input changed.

Two kinds of cost are left in a render:

1. **Unconditional writes.** `render()` still rewrites the history buttons, the title, `aria-label`s, the rail's `aria-pressed` and `data-current`, `[data-requires]` visibility, the stage cursor and the panel actions on every `state` event. Most writes set the same value. Each one still queues a mutation record and can invalidate style.
2. **Recomputed keys.** `renderOptions`, `renderLayers` (`JSON.stringify(doc.layers)`), `renderFrames` (the tile array and its JSON) and `layoutKey()` build their inputs on every render to find out that nothing changed.

Both are what fine-grained signals remove: a binding writes only when its value changes, and a computed recomputes only when a dependency changed. But both are also addressable without a reactive core: a `write-if-different` helper for the unconditional writes, and splitting `render()` by event kind (colors, history, tool, structure) for the keys.

## 3. Options

### A. In-house core (02's prototype)

`signal`, `computed`, `effect`, `batch`, `untracked` and `Scope`: 772 B gzip, or 1,170 B with the DOM bindings, measured as standalone files in 02.

- Smallest, and shaped exactly for this code.
- The prototype has no equality cut-off during propagation, no ordering tests beyond a diamond, and `Set`-based dependency tracking. 02 §3.2 lists those as production work. The project would own the glitch-freedom guarantee.

### B. Vendored `@preact/signals-core`

Version 1.14.5 is 2,168 B gzip (Bundlephobia, as cited in 07). MIT licensed.

- Mature push-pull propagation with version numbers and an equality cut-off, `batch`, `untracked`, `computed`, and an `effect` that returns its disposer. Used in production well beyond Preact.
- **Scheduling differs from what Pixiful needs.** Effects run synchronously when the outermost `batch` ends, or at once for a write outside a batch. The workspace renders in a microtask today, and e2e tests depend on that timing. The bridge must bump its version signals from a microtask (as `queueRender()` does now), not from inside the editor's event emission. Otherwise every editor event would run DOM effects synchronously, including during pointer moves.
- Vendor it as `src/ui/vendor/signals-core.ts` (pinned version, license header kept as a legal comment, which both Vite configs already emit at the end of the chunk), with an entry in `THIRD_PARTY_NOTICES.md`. Nothing appears in `package.json` `dependencies`, so hosts still install nothing.
- Expose it only through `src/ui/reactive.ts` (`signal`, `computed`, `effect`, `batch`, `untracked`, `Scope`), so the in-house core and the vendored one stay swappable.

### C. Vanilla next step, no signals

- A `write(el, key, value)` helper (and `toggleClass`, `setAttr`) that writes only when the value differs, applied to the unconditional writes in `render()`.
- `render()` split by event: colors (`renderColors` only), history (buttons and title), tool (rail, options, cursor), structure (layers, frames, panels). The editor event already says which kind of change happened in most cases; a `state` payload naming the kind would make it explicit.
- No new primitive and no bytes worth mentioning. It keeps the manual dependency lists (the memo keys) that 02 §1.5 links to stale-UI bugs.

### Comparison

| | A. In-house | B. Vendored signals-core | C. Vanilla next step |
| --- | --- | --- | --- |
| Gzip added (core + bindings) | ~1.2 KiB | ~2.2 KiB + ~0.4 KiB bindings | ~0.1 KiB |
| Propagation correctness | Ours to prove | Proven upstream | Not applicable |
| Equality cut-off | To be written | Built in | Per call site |
| Fits the microtask render timing | Built that way | Needs a microtask bridge | Unchanged |
| Removes hand-written memo keys | Yes | Yes | No |
| Two update models during migration | Yes | Yes | No |
| Zero runtime dependencies for hosts | Yes | Yes (vendored, with notice) | Yes |

## 4. What Phase 1 taught

- **Layout must stay outside the reactive graph.** The layout pass reads geometry between writes. In any design, effects write DOM and never read layout; layout runs from `requestLayout()` with its key, which would become a `computed`. The coalescing scheduler from Phase 1 is the piece a signals design plugs into.
- **The keyed reconciler already exists.** `KeyedList` is the `list()` binding without signals. A signals `list()` would wrap it and give each row a `Scope`, not replace it.
- **Equality at the source matters more than in the graph.** The largest single win was the early return in the editor's setters, because a no-op never reaches the UI. A signals bridge built on the payload-free `state` event still marks every selector dirty on each event. Typed `state` payloads would help any design.
- **The workspace instance is the seam.** Tests and hosts reach behavior through the workspace (the layout-pass test counts `workspace.layoutChrome`). Module functions that take the workspace keep that seam. Effects created inside modules need a root `Scope` per workspace, disposed in `destroy()`.

## 5. Recommendation and decision rule

1. Do option C first for the leaf regions: the history buttons and title, the rail, the colors, `[data-requires]` and the panel actions. Measure B1, Bc, B4 and B5 again with the same harness.
2. Adopt signals only if, after step 1, the 02 §4.3 thresholds are still missed: per-event script time for B1 and Bc down by less than 30 % from the Phase 1 numbers, or mutation records per event down by less than 50 %.
3. If adopted, use option B: vendor `@preact/signals-core`, add `Scope` and the bindings in-house behind `reactive.ts`, bridge editor events through a microtask, and migrate one region per commit with the DOM, classes and ARIA unchanged. Budget: at most +2.6 KiB gzip on the editor chunk, and time to first input (B7) within +5 %.
4. Whichever is chosen, record it as an ADR that amends ADR-0002.

## Sources

- [02 UI update model](02-ui-update-model.md) (prototype sizes, thresholds, benchmark scenarios)
- [07 Challenge](07-challenge.md) (signals-core 1.14.5 gzip size from Bundlephobia, R4 and R5)
- `@preact/signals-core` API and scheduling: [core README](https://github.com/preactjs/signals/blob/main/packages/core/README.md)
- Phase 1 measurements: a local Playwright harness (CDP `Performance.getMetrics` and a shadow-root `MutationObserver`), not committed. Its scenarios match 02 §4.1 B1, B2, B4 and B5.
