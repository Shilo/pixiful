# UI update model: audit and options

6 December 2026. Research input for the stack refactor, covering how the workspace UI renders and updates. It recommends an approach and the benchmarks that should decide it. No source was changed. Line references are to `src/ui/workspace.ts` at `ca0823c` unless another file is named.

## Summary

- **Recommendation:** keep the vanilla custom element and the `h()` helper. Add a small in-house reactive core (`signal`, `computed`, `effect`, `batch`, `untracked`, plus a disposal `Scope`) with a handful of DOM binding helpers. Split `workspace.ts` into feature modules that own their state and bindings. A working prototype of the primitive and bindings measures **772 B gzip** for the core and **1,170 B gzip** with the bindings, as standalone files (see [Sizes](#sizes)).
- **What it fixes:** today every `state` event runs a full `render()`. That pass rewrites dozens of attributes, scans every `[data-tip]` element and then runs the measured `layoutChrome()` pass, whether or not anything visible changed. Fine-grained derivations with equality checks would limit DOM writes to values that actually changed, and gate the expensive layout pass on layout-relevant inputs.
- **What it does not fix:** most fix commits are in measured layout (docking, fitting, toast placement, collapsing classes). That is measure, mutate, measure logic. No template or reactivity library removes it. It needs its own module, explicit inputs and a single rAF scheduler.
- **Rejected for now:** Lit and lit-html (size, and the template model does not help measured layout), Preact (size and a VDOM, with no gain for this UI), Solid and Svelte (a compiler toolchain inside a zero-dependency library), the TC39 Signals polyfill (the README says not to use it in production), uhtml (SSR still a work in progress, single maintainer). `@preact/signals-core` is the only serious external alternative to the in-house core. It is the fallback if the in-house primitive grows bugs.
- **Budget context:** at HEAD, `npm run build:lib` then `npm run size` reports the editor chunk at **83.14 KiB gzip against a 65 KiB target (+18.14 KiB)**, with first interaction at **103.71 KiB against 84 KiB**. Any UI library is added on top of an already over-budget chunk, so roughly 1 KiB is affordable and roughly 5 KiB is not.

## 1. Audit of the current model

### 1.1 How rendering is triggered and scoped

| Trigger | Path | Scope |
| --- | --- | --- |
| Editor `state` (tool, colors, selection, history, layers, frames, host tool, stroke start and end) | `bind()` 1271 → `queueRender()` 1688 → microtask → `render()` 1707 | **Everything**: history buttons, title, export, `[data-requires]` scan, panel actions, Save, rail buttons, stage cursor, `renderOptions`, `renderColors`, `renderLayers`, `renderFrames`, `renderStatus`, panel auto-open, `syncPanels`, `describeTips` |
| `render()` itself | queues `restoreFocus` (1708) and **`layoutChrome()` + optional `refitChrome()`** (1712–1717) as microtasks | Full measured layout pass unless a stroke is in progress |
| `overlay` | `renderCoords()` 1323 | Coordinates label |
| `dirty` | sets `dirtyDot.hidden` directly (1356), which `render()` sets again (1739) | Duplicated write path |
| `pixels`, `frame`, `document` | `markThumbs` / `queueThumbs` → `setTimeout(50)` → `drawThumbs()` 2632–2712 | Thumbnail canvases |
| `display` | direct `classList.toggle` on every frame tile (1345–1350) | Playback marker |
| Host chrome | `setHostChrome()` 1918 calls `queueRender()` and also `renderOptions()` directly | Partial |
| Viewport `onViewChange` | `renderStatus()` 217 | Zoom labels, may queue `layoutChrome()` (1823) |
| ResizeObserver, MutationObserver, transitionend | `observeChrome()` 239–327, which coalesces into one rAF | `layoutChrome()` + `refitChrome()` |
| Open popovers | `optionsPopRefresh` (1998, 3587–3621) and `colorsRefresh` (2149, 3532), pushed from `render()` | Popover contents |

Skipping is done with hand-made memo keys: `lastOptionsKey` (1981, `JSON.stringify` of the tool, its settings and flags), `lastPaletteKey` (2138), `quickKey` (2158), `lastLayersKey` (2235), `lastLayerPropertiesKey` (2368, `JSON.stringify(doc.layers)` on every render), `lastFramesKey` (2572, which builds the whole tile array first), the popover `paletteKey` and `nativeKey` (3422, 3586), and `fittedChromeKey` (592). Each key encodes, by hand, the dependencies of one region. A missing input in a key gives a stale UI. An extra input gives a rebuild that drops focus and child state. Both failure modes appear in the history below.

`layoutChrome()` is called from 8 sites, `refitChrome()` from 8 and `queueRender()` from 8. `layoutChrome()` can run more than once per state change: from `render()`, from `renderStatus()` when Fit appears (1823), from `renderCoords()` when rulers toggle (1837), from `queuePanelLayout()` (2716), and from the observer frame.

### 1.2 Manual DOM mutation sites (grep counts)

Counted per line with `grep -cE` over `src/ui/*.ts`:

| Pattern | workspace.ts | rest of `src/ui` |
| --- | ---: | ---: |
| `.hidden =` | 60 | 7 |
| `.disabled =` | 17 | 4 |
| `classList.toggle/add/remove` | 52 | 6 |
| `setAttribute(` | 51 | 18 |
| `removeAttribute` / `toggleAttribute` | 12 | 3 |
| `.textContent =` | 28 | 4 |
| `.innerHTML =` | 6 | 1 |
| `dataset.x =` | 27 | 3 |
| `style.setProperty` / `removeProperty` / `style.x =` | 68 | 10 |
| `replaceChildren` / `clear(` / `.append(` / `.remove()` | 74 | 19 |
| **Imperative mutation lines (sum)** | **≈395** | **≈75** |
| `h("…")` element creation | 194 | 40 |
| `addEventListener` | 70 | 23 |
| `queueMicrotask` | 16 | 1 (element.ts) |
| `requestAnimationFrame` | 3 | 1 (viewport) |
| Layout reads (`getBoundingClientRect`, `offset*`, `client*`, `scrollWidth`, `getComputedStyle`) | **115** | 27 |
| `.focus(` | **55** | 13 |

These numbers are lines, not unique bindings. They show the shape of the problem: about 400 write sites, and more than 100 layout reads interleaved with them.

### 1.3 Duplicated patterns

1. **Memo key, then rebuild, then restore focus.** `fillOptions` (2018–2025, finds the old control again by `aria-label`), `renderLayers` (2239–2243, by `data-key`), `renderFrames` (2592–2593), `renderQuick` (2161–2180, by `data-hex`), the color popover `buildSwatches` (3424), and `openOptionsPopover.refresh` (3587–3618, by focusable index). There are six hand-written variants of "rebuild a list and keep focus on the equivalent item".
2. **Write only if different.** `if (x.textContent !== t) x.textContent = t` appears in `renderLayers` (2282–2298), `setHostChrome` (1959–1960), `describeTips` (1801), `updateOpacityReadout` (2423) and `syncQuickFade` (1220). Elsewhere the same kinds of value are written unconditionally (`render()` 1737–1747 rewrites `dataset.tip`, `aria-label` and `textContent` every time).
3. **Derived getters scattered as booleans.** `drawerOpen`, `framesOpen`, `timelineAvailable`, `timelineShown`, `focusMode` (which reads a CSS class, 1232), `saveShown` and `canOpenExport` are recomputed at every call. Some state is stored in the DOM itself: `focusMode` is `app.classList.contains("focus-mode")`.
4. **Equivalent of a computed with a sync.** `createPanelAction` (`src/ui/panel-action.ts`) already takes `allowed()` and `disabled()` getters and exposes `sync()`, which `render()` calls for every action (1756). `PanelRegistration.sync` (`src/ui/panels.ts`) does the same. These are effects written by hand.
5. **A keyed reconciler already exists.** `HostChromeControls.update` (`src/ui/host-chrome.ts:98–118`) keeps entries in a `Map` and updates them in place. Layers and frames use full rebuilds keyed on a JSON string instead.
6. **Forced reflow to restart a CSS animation.** `void el.offsetWidth` at 2143 and 2171, inside the render path.

### 1.4 Where state is derived

There is no single derivation layer. Editor state lives on `Editor` fields (`tool`, `settings`, `primary`, `selection`, `floating`, `stroking`, `hostTool`, `activeLayerId`) and on mutable document objects (`doc.layers` entries are mutated in place, `src/core/document.ts:11`). It is read directly inside `render*` methods. Workspace state lives in about 70 private fields (72 `private` field declarations) interleaved through the 5,184-line class (`hasArt`, `hasHistory`, `drawerTouched`, `framesDismissed`, `playing`, `saving`, `hostChrome`, `lastCounts`, `lastAnnouncedTool` and others). Accessibility announcements are derived by diffing counts in the `state` handler (1271–1285).

The editor's events are coarse. `state` is emitted from more than 25 sites in `src/editor/editor.ts` with no payload and **no equality check**. For example, `setPrimary` (533) emits `state` even when the color is unchanged. Any reactive design has to bridge from these coarse, payload-free events and from mutable document objects. It cannot assume immutable state.

### 1.5 Where bugs have clustered

`git log --oneline -- src/ui/workspace.ts` lists 104 commits since 22 November 2026, and 55 of them are `fix` commits. Classified by title (approximate; some commits span categories):

| Category | Approx. count | Examples |
| --- | ---: | --- |
| Measured layout, fit, docking, toast placement, collapse classes | ~19 | `96f7d8f` (layout inside a ResizeObserver callback caused a "loop completed" error), `4a610c9` (fitted artwork jumped when switching tools), `5669785`, `e57f1bf`, `500403b`, `35b7617`, `5d2ae30`, `3c54444`, `853d2a7`, `c1b803f`, `ed28243`, `042b6ab` |
| Stale or over-rebuilt DOM (list rebuilt, child state lost, missed repaint) | ~6 | `0e99600` (rebuilding layer rows left every thumbnail blank), `51601e5` (keep layer thumbnails mounted during property edits), `f744bbe` (active layer not revealed), `c2e9ccd` (tool preview not refreshed after keyboard zoom), `39b0452` (in-place frame selection), `f73494d` |
| Focus lost or misplaced after a re-render | ~6 | `84877f7` (panel focus across host updates), `20f257b` (focus when toggling controls), `96a90b2`, `4330a22`, `1284fd3`, `f62f82b` |
| Behavior, policy, host contract, copy | the rest | |

ADR-0002 recorded the engineering lead's dissent: "Manual DOM updates can grow into lifecycle and focus bugs". Its revisit trigger is "lifecycle/focus bugs recur". By this count they have recurred (about 12 focus or stale-DOM fixes). The larger cluster, however, is **measured layout**, and a rendering library would not have prevented those bugs.

### 1.6 Focus and lifecycle

- `restoreFocus()` (1700) puts focus back on the canvas when a render removed the focused element. It is queued on every render. In addition, each rebuild site restores focus locally (see 1.3), and `render()` moves focus away from Undo or Redo before disabling them (1727–1731).
- `layoutChrome()` saves and restores focus and four scroll offsets around its class reset (950–954, 1113–1126), because measurement temporarily un-collapses the chrome.
- Teardown uses a `disposers` array (199, 5059–5072). Element-level listeners created through `h()` are never removed. That is fine only because `destroy()` clears the whole root (5070).
- `element.ts` (130–147) defers teardown by a microtask so that moving the element in the DOM does not destroy it. On a real disconnect it **destroys the whole Workspace** and keeps only the document and title (`preserved`). Reinsertion builds a fresh Workspace, so tool settings, panel state and popovers reset. Any reactive layer must keep this contract: one root `Scope` per Workspace, disposed in `destroy()`.

### 1.7 Cost of a typical state change (reasoned from code, to be measured)

A tool change by keyboard (`B`) does the following:

1. `state` → microtask `render()`. Unconditional writes to about 20 properties. `querySelectorAll("[data-requires]")`, two `querySelectorAll` over the rail buttons, `JSON.stringify` keys for options, layers, `JSON.stringify(doc.layers)`, and the frames tile array plus its key. `renderOptions` rebuilds the native options bar (`clear(o)` then about 5–15 `h()` calls) because the tool is part of the key.
2. `describeTips()` (1796) runs `querySelectorAll("[data-tip]")` over the whole app, then `split` and `getAttribute` on every match. There are 24 `data-tip` literals in workspace.ts alone, but the live count is higher because of dynamic rows and tools; the benchmark should count them.
3. Microtask `layoutChrome()`. It removes about 15 layout classes and every `data-docked` and `data-launcher`, then measures. Each `hit()` iteration adds a class and calls `getBoundingClientRect()` (up to 5 forced style and layout passes, 994–997). Then `fitCtxInRow` (up to 2), `layoutPanels` (collision docking with `offsetWidth`/`offsetHeight` reads), `layoutFeedback` (`getComputedStyle` twice), and `syncQuickFade`. This is a **chain of forced synchronous layouts** run on every non-stroke state change, whether or not a layout input changed.
4. Possibly `refitChrome()` → `viewport.refit()`.

During strokes, pencil and eraser `pointerMove` emit only `pixels` (no `state`), so `render()` runs only at pointer down and up. **The picker is the exception.** A picker drag calls `setPrimary` on every move (`editor.ts:792` → 533), which emits `state` each time, even for the same color. Each move then runs the full `render()`, including `describeTips` and all the JSON keys. `layoutChrome` is skipped only because `stroking` is true (1713). Rect selection uses `setSelection(…, false)` and stays quiet. Shape preview should be checked.

Hypothesis to benchmark: steps 1–2 cost well under 1 ms on the reference desktop, and step 3 dominates (several forced layouts across a shadow tree of a few hundred elements, likely 1–5 ms, more on the i5-8250U reference laptop). If that holds, gating `layoutChrome` is worth more than any template library.

### 1.8 Top pain points

| # | Pain point | Where | Kind |
| --- | --- | --- | --- |
| 1 | One monolithic `render()` per `state` with no equality check upstream; every region recomputes its inputs | 1707–1790; `editor.ts` `state` emitters | Performance, maintainability |
| 2 | `layoutChrome()` (forced-layout chain) queued after every non-stroke render, regardless of whether layout inputs changed | 1712–1717, 934–1152 | Performance, stability (ResizeObserver loops, focus resets) |
| 3 | Hand-written memo keys encode dependencies; missed or extra keys cause stale UI or destructive rebuilds | 1981, 2138, 2235, 2368, 2572, 3422, 3586 | Stability |
| 4 | Full list rebuilds (layers, frames, swatches, options) with six bespoke focus-restore variants | 2236–2367, 2594–2627, 2163–2180, 2011–2124 | Stability (focus, thumbnails) |
| 5 | `describeTips()` scans the whole tree on every render | 1796–1804 | Performance |
| 6 | Picker drag runs a full render on every pointer move | `editor.ts:533`, `:792` | Performance |
| 7 | State stored in the DOM (`focusMode` from a class) and in about 70 interleaved private fields | 1232, 175–201 and throughout | Maintainability |
| 8 | Popover refresh hooks pushed from `render()` (`optionsPopRefresh`, `colorsRefresh`) | 1998, 2149 | Lifecycle (a forgotten null-out leaks a closure into a closed popover) |
| 9 | A 5,184-line class: build, layout, keys, rendering, dialogs, IO, recovery and host API in one file | whole file | Maintainability |

## 2. Options

### Sizes

Sizes are min+gzip unless noted. Bundlephobia's API returned HTTP 429 on every attempt during this research, so library sizes come from official claims or from local measurement as marked.

| Option | Runtime added (gzip) | Source |
| --- | ---: | --- |
| (a) Vanilla restructure | 0 | |
| (b) In-house signals core | **0.77 KB** | Measured: prototype `signal/computed/effect/batch/untracked/Scope`, Rolldown `--minify`, `gzip -9`, 1,635 B raw / 772 B gzip |
| (b) + DOM bindings (text, attr, prop, class, style, keyed list) | **1.17 KB** | Measured: same prototype, 2,660 B raw / 1,170 B gzip. Inside the editor chunk the marginal cost is likely lower because gzip shares context. Measure with `npm run size`. |
| (c) TC39 `signal-polyfill` | not measured | README: "Do not use this in production." Proposal is Stage 1. [proposal](https://github.com/tc39/proposal-signals), [polyfill](https://github.com/proposal-signals/signal-polyfill) |
| (d) `@preact/signals-core` | ~1.6–1.9 KB (**unverified**) | 1.6 kB is Preact's launch claim for the integration ([blog](https://preactjs.com/blog/introducing-signals/)). A third-party listing gave 1.9 KB for 1.14.x and could not be rechecked (the site now returns 410). API per the [core README](https://github.com/preactjs/signals/blob/main/packages/core/README.md). |
| (e) Lit (LitElement + lit-html) | ~5 KB | Official: "around 5 KB (minified and compressed)" ([lit.dev/docs](https://lit.dev/docs/)). ADR-0002 recorded ≈6 KB. |
| (e) lit-html alone | ~3 KB (**unverified for 3.x**) | Older Lit blog figure, "a bit over 3 kB". Standalone use is documented ([templates overview](https://lit.dev/docs/templates/overview/)). |
| (f) uhtml | not stated by the project (**unverified**) | README calls it "micro" and gives no figure. Signals are based on alien-signals. SSR is "a work in progress". [uhtml](https://github.com/WebReflection/uhtml) |
| (g) Solid | ~7 KB for `solid-js` + `solid-js/web` (**unverified**, from memory) | The site gives no figure ([solidjs.com](https://www.solidjs.com/)). Needs a JSX compiler (babel-preset-solid). |
| (g) Svelte 5 | baseline runtime of several KB (**unverified**) | Compiled custom elements are created and destroyed "on the next tick" and are unsuitable for SSR ([docs](https://svelte.dev/docs/svelte/custom-elements)). Needs the Svelte compiler in the build. |
| (h) Preact | **4.65 KB** (+1.54 KB for hooks) | Measured: Preact 10.29.0 from the local npm cache. `dist/preact.module.js` is 11,470 B raw / 4,757 B gzip; `hooks.module.js` is 3,719 / 1,572 B. Official claim: "3kB" ([preactjs.com](https://preactjs.com/)). |

### Comparison

| | (a) Vanilla modules | (b) In-house signals + bindings | (c) TC39 polyfill | (d) Preact signals-core | (e) Lit / lit-html | (f) uhtml | (g) Solid / Svelte 5 | (h) Preact |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Gzip added | 0 | ~1.2 KB | ? (preview) | ~1.6–1.9 KB | 3–5 KB | ? | ~3–7+ KB plus compiler | 4.7–6.2 KB |
| Update granularity | Manual | Per binding (one DOM property) | Per signal, no scheduler | Per signal | Per template part, re-evaluated per render of the template | Per part or signal | Per binding (compiled) | Per component (VDOM diff) |
| Runtime cost per change | Whatever we write | O(subscribers); no diff | Similar | Similar, mature | Template re-run plus part compares | Similar to lit-html | Lowest | VDOM diff of the subtree |
| Shadow DOM / `adoptedStyleSheets` | Already used (`adoptStyles` 5091) | Unaffected | Unaffected | Unaffected | `render()` into the shadow root works; LitElement uses adopted sheets. Coexists with existing styles. | Works | Svelte CE wraps the component (next-tick lifecycle); Solid via `solid-element` | Renders into any container |
| SSR safety (import without DOM) | Yes | Yes (no DOM at import) | Yes | Yes | lit-html imports safely; SSR is a separate package | SSR is work in progress | Svelte CE "not suited" to SSR | Yes |
| Embedding (host sees a library?) | No | No | No | No (bundled) | No, if bundled; but a second Lit copy on a Lit host is duplicated | No | No (bundled) | No (bundled); conflicts with nothing |
| Zero-dependency rule (ADR-0001) | Kept | Kept | Broken, and unstable | Broken (small MIT dependency) | Broken (BSD-3) | Broken (ISC) | Broken, plus toolchain | Broken (MIT) |
| Testing impact | None | Unit-test the primitive in Vitest; e2e unchanged | Same | Same | e2e unchanged if DOM and ARIA are identical; template tests | Same | Compiler in Vitest and Vite | Component tests |
| Migration cost for 5k lines | Medium (move code) | Medium: incremental, region by region, same DOM | Same as (b), with API churn risk | Same as (b) | High: every region rewritten as templates; focus and measured layout still manual | High | Very high: rewrite in a new language | Very high: rewrite as components |
| Helps measured layout (largest bug cluster)? | Only through structure | Only by gating on computed layout inputs | No | No | No | No | No | No |

Notes on specific options:

- **(a) Vanilla restructure alone** removes the 5,184-line problem, but keeps the hand-written memo keys and the full `render()` fan-out. It is a prerequisite for every other option, not an alternative to them.
- **(c) The TC39 polyfill** is excluded by its own README. Its shape (`Signal.State`, `Signal.Computed`, `Signal.subtle.Watcher`) is worth mirroring so a later swap is mechanical. The README notes that library authors are "expected to implement their own schedulers".
- **(d) `@preact/signals-core`** is mature, glitch-free and has an `effect` that returns a disposer, `batch` and `untracked`. It costs about 0.5–1 KB more than the in-house core and breaks ADR-0001. It is the right fallback if the in-house primitive needs more than about 150 lines or develops ordering bugs.
- **(e) Lit** is the most credible framework option, and the earlier research named it the first alternative. But its value is declarative templates. Pixiful's hard parts are measured layout, focus restoration and imperative canvas and observer code, and `html```` templates do not address any of them. lit-html's model is to re-run the template and compare parts, so a monolithic `render()` would remain, only cheaper. At 3–5 KB on a chunk that is already 18 KiB over budget, it does not pay for itself.
- **(f) uhtml** is small and fast, but it is a single-maintainer project in the middle of a v5 rewrite, and its SSR is a work in progress. It is too much risk for a library others embed.
- **(g) Solid or Svelte 5** would give the best update granularity, but they bring a compiler into a library whose build is otherwise Vite plus `tsc`. A rewrite would be needed, and Svelte's custom-element wrapper has a next-tick lifecycle that conflicts with the current deferred-teardown and `preserved` semantics in `element.ts`.
- **(h) Preact** brings a VDOM diff per component. It is a poor fit for a UI that is mostly fixed chrome with a few lists, plus measured layout that reads the DOM between writes.

## 3. Recommendation and migration plan

### 3.1 Decision

Adopt **(a) + (b)**:

- Split `workspace.ts` into feature modules.
- Add `src/ui/reactive.ts`, a fine-grained signals core of about 120 lines with an API close to the TC39 proposal and to `@preact/signals-core`, and `src/ui/bind.ts`, the DOM bindings.
- Keep `h()`, plain DOM, the custom element, `adoptedStyleSheets` and the public API unchanged.
- Make measured layout a separate, explicitly scheduled subsystem whose inputs are computed signals.

Hosts see no change: nothing new is exported, the bundle grows by about 1 KB, and the lightweight, low-level and bare constraint holds.

Record this as an ADR that amends ADR-0002. It keeps vanilla, but the claim that a reactive layer is not needed is no longer true.

### 3.2 Primitive API sketch

```ts
// src/ui/reactive.ts — no DOM access; safe to import anywhere (SSR, workers, Vitest/node).
export interface ReadSignal<T> { (): T; peek(): T }             // call = tracked read
export interface Signal<T> extends ReadSignal<T> { set(v: T): void; update(f: (v: T) => T): void }

export function signal<T>(initial: T, equals?: (a: T, b: T) => boolean): Signal<T>;   // default Object.is
export function computed<T>(fn: () => T, equals?: (a: T, b: T) => boolean): ReadSignal<T>; // lazy, cached
export function effect(fn: () => void | (() => void)): () => void;  // runs now, then on change; returns dispose
export function batch<T>(fn: () => T): T;        // defer effect flush until the outermost batch ends
export function untracked<T>(fn: () => T): T;    // read without subscribing
export function flush(): void;                   // run pending effects synchronously (tests, pre-measure)

/** Ownership: every effect created while a scope is current is disposed with it. */
export class Scope {
  add(dispose: () => void): () => void;
  dispose(): void;                               // reverse order; idempotent
}
export function inScope<T>(scope: Scope, fn: () => T): T;
```

Semantics:

- **Push dirty, pull values.** A write marks subscribers dirty and queues effects. Computeds recompute lazily when read, so a diamond (A → B, A → C, effect reads B and C) runs the effect once with consistent values. The prototype passes this test: two writes plus a batch gave 3 runs with `[[2,2],[6,4],[10,6]]`.
- **One microtask flush**, the same tick the current `queueRender()` uses. Effects never run synchronously inside an editor event handler, so ordering with the existing microtask chain stays the same.
- **A loop guard**, for example 100 iterations, throws in development so that an effect writing its own source is caught by tests.
- **Production additions beyond the prototype:**
  - Equality cut-off for computeds during propagation, so that an unchanged computed does not wake its effects. This adds about 20 lines; the prototype relies on the bindings' write-if-different instead.
  - Dependency arrays instead of `Set` if profiling shows allocation pressure.

DOM bindings (`src/ui/bind.ts`). Each returns a disposer and registers with the current `Scope`. Each writes only when the value differs:

```ts
type Val<T> = T | (() => T);
export function text(node: Node, v: Val<string>): () => void;
export function attr(el: Element, name: string, v: Val<string | boolean | null>): () => void; // null/false removes
export function prop<E extends object, K extends keyof E>(el: E, key: K, v: Val<E[K]>): () => void; // hidden, disabled, value…
export function cls(el: Element, name: string, v: Val<boolean>): () => void;
export function css(el: HTMLElement, name: `--${string}` | string, v: Val<string | null>): () => void;
export function tipOf(el: HTMLElement, v: Val<string>): () => void; // sets data-tip AND aria-description: replaces describeTips()
/** Keyed list: reuses nodes by key, moves them, gives each row its own Scope and item signal, keeps focus by identity. */
export function list<T>(parent: Element, items: () => readonly T[], key: (t: T) => string,
  row: (item: ReadSignal<T>, key: string) => Node): () => void;
/** Event listener whose removal is owned by the current scope (complements h()'s on* attributes). */
export function on<K extends keyof HTMLElementEventMap>(el: EventTarget, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions): () => void;
```

The `list` helper fixes the focus-loss and lost-thumbnail cluster structurally. Rows keep their identity, so the focused button and the row's thumbnail canvas are never recreated. All six focus-restore variants and `layerRowUpdates` (2205) go away.

Example, the layer row caption that is now in `renderLayers`:

```ts
list(els.layerList, () => [...layersSig()].reverse(), (l) => l.id, (layer, id) => {
  const caption = h("span", { class: "sub" });
  text(caption, () => layerCaption(layer()));
  cls(li, "hidden-layer", () => !layer().visible);
  cls(li, "selected", () => activeLayerId() === id);
  attr(select, "aria-current", () => activeLayerId() === id ? "true" : null);
  tipOf(select, () => tip(layer().name, undefined, selectDetails()));
  return li;
});
```

### 3.3 Mapping editor events onto signals

The editor stays event-based and UI-agnostic (the `src/editor` boundary in architecture.md: no DOM). Signals live in the UI layer only. A single adapter, `src/ui/state.ts`, owns the bridge:

```ts
export function editorSignals(ed: Editor, scope: Scope) {
  // Coarse "version" sources. Mutable document objects are never put in signals directly.
  const stateV = signal(0), docV = signal(ed.doc), historyV = signal(0), dirty = signal(ed.dirty), hover = signal(ed.hover);
  scope.add(ed.events.on("state", () => stateV.update((n) => n + 1)));
  scope.add(ed.events.on("document", (d) => batch(() => { docV.set(d); stateV.update((n) => n + 1); })));
  scope.add(ed.events.on("history", () => historyV.update((n) => n + 1)));
  scope.add(ed.events.on("dirty", (d) => dirty.set(d)));
  scope.add(ed.events.on("overlay", () => hover.set(ed.hover)));
  // Fine-grained selectors with equality: these are what bindings read.
  const sel = <T>(f: () => T, eq?: (a: T, b: T) => boolean) => computed(() => (stateV(), docV(), f()), eq);
  return {
    tool: sel(() => ed.tool), primary: sel(() => ed.primary), secondary: sel(() => ed.secondary),
    settings: sel(() => ({ ...ed.settings }), shallowEqual),
    canUndo: sel(() => ed.doc.history.canUndo || !!ed.floating), canRedo: sel(() => ed.doc.history.canRedo),
    undoLabel: sel(() => ed.doc.history.undoLabel), stroking: sel(() => ed.stroking),
    layers: sel(() => ed.doc.layers.map((l) => ({ ...l })), layersEqual),  // snapshot: the doc mutates in place
    activeLayerId: sel(() => ed.activeLayerId), dirty, hover, /* … */
  };
}
```

How this behaves:

- A `state` event bumps one counter. Every selector becomes dirty, but **only selectors whose value changed wake their effects**. A picker drag over the same color does nothing, and over a new color it updates two swatch variables and one `aria-label`.
- No change to `src/editor` is required. A later, optional step can add typed payloads, such as `state: { keys: Set<"tool" | "colors" | …> }`, so selectors can skip work. That is an optimization, not a prerequisite.
- `pixels` stays outside signals. It feeds the viewport (already rAF-batched, `viewport.ts:672`) and the thumbnail dirty sets (2652). Per-pixel events must not go through the reactive graph.
- Workspace-local state (`focusMode`, panel enabled flags, `hasArt`, `hasHistory`, `hostChrome`, `saving`) becomes plain `signal`s owned by the module that writes them. That removes the CSS-class-as-state pattern.

### 3.4 Batching, rAF and the canvas renderer

There are three clocks. Each kind of work stays on its own clock:

| Clock | Work | Why |
| --- | --- | --- |
| Synchronous | Editor model mutation and event emission | Unchanged |
| Microtask (signal flush) | DOM property, attribute and text writes; list reconciliation | Matches today's `queueRender` timing, so e2e expectations about when the DOM is updated hold. Batches all writes from one task before any rAF or paint. **Effects never read layout.** |
| rAF | (1) Viewport `draw()`, unchanged. (2) **One layout scheduler** for `layoutChrome` / `refitChrome` / `layoutFeedback` / panel docking, replacing the 8 ad hoc call sites. (3) Reveal-into-view scrolls. | Write-then-measure in one place per frame. Avoids the ResizeObserver loop bug class (`96f7d8f`). |

The layout scheduler is driven by an effect over a computed `layoutInputs` signal: tool-options content, Save label, panel visibility, focus mode, host chrome layout key, compact breakpoint, and so on, plus the existing observers. If `layoutInputs` is unchanged after a `state` event, **no measurement runs**. This is the single biggest expected performance win (pain point 2). While `stroking()` is true, the scheduler defers, as `refitPending` does today.

The thumbnail `setTimeout(50)` debounce stays as it is. It is deliberately slower than a frame.

### 3.5 Avoiding glitches and leaks

- **Ownership:** the Workspace constructor creates a root `Scope`. Each module, open popover, dialog and list row gets a child scope. `destroy()` disposes the root first, then runs the existing `disposers` and clears the root. Popover close disposes the popover scope, which replaces `optionsPopRefresh` and `colorsRefresh` (pain point 8).
- **Disconnect and re-insert:** `element.ts` behavior is unchanged. A move within the DOM never disposes anything (the microtask check at `element.ts:132`). A real disconnect destroys the Workspace and its scopes. Reconnecting builds new scopes over the preserved document. Effects hold no references to the element after disposal, because the editor `on()` disposers are registered in the scope. A regression test should assert that the editor's emitter has zero listeners after `destroy()`.
- **Glitches:** the pull-based computeds above. Effects never write signals they read (enforced by the loop guard). DOM reads (`activeElement`, `isConnected`) inside effects go through `untracked` and are kept out of reactive decisions where possible.
- **Focus:** keyed rows preserve identity. For controls that do get removed (a tool option that disappears), keep one `restoreFocus` safety net, run after the flush rather than after every render.
- **Ordering with `h()` handlers:** `h()`'s `on*` error capture (`dom.ts:13–21`) stays. Writes made inside handlers are batched automatically by the microtask flush. Wrap multi-write handlers in `batch()` only when they read derived values in between.

### 3.6 Proposed module split of `workspace.ts`

Targets are about 200–700 lines per file. Line ranges refer to the current file.

| New module | Moves from | Owns |
| --- | --- | --- |
| `ui/workspace.ts` (composition root, ~400) | 106–237, 4935–5072 (public API, `destroy`) | Construction, root `Scope`, public methods used by `element.ts` and the host controller |
| `ui/state.ts` (~150, new) | state handler 1271–1285, getters 182–186, 1225–1234 | `editorSignals`, workspace signals, announcements derived from them |
| `ui/layout/chrome-layout.ts` (~700) | 239–327, 596–1250 | Observers, the rAF layout scheduler, `layoutChrome`, `layoutPanels`, `layoutFeedback`, refit |
| `ui/chrome/topbar.ts` (~300) | 339–~420 build, 1707–1790 parts, 4790–4848 | Document button, history, Save and Export bindings |
| `ui/chrome/tool-options.ts` (~350) | 1846–2124, 3541–3626 | Options bar and popover (one builder, two densities) |
| `ui/chrome/colors.ts` (~400) | 2126–2199, 3344–3540 | Well, quick strip, color popover |
| `ui/panels/layers.ts` (~400) | 2201–2533, 3683–3780 | Keyed rows, opacity, rename, layer menu |
| `ui/panels/timeline.ts` (~350) | 2535–2712, 2761–2811, 3645–3712 | Frames list, thumbnails, playback |
| `ui/panels/registry.ts` (~150) | 575–595, 2714–2760, 3271–3310 | Panel registration and visibility |
| `ui/popover.ts` (~300) | 2836–3117 | Popover and menu placement, transient stack |
| `ui/keys.ts` (~250) | 1505–1682 | Keyboard routing |
| `ui/tips.ts` (~100) | 1436–1504, 1796–1804 | Tooltip display; `tipOf` replaces `describeTips` |
| `ui/dialogs/*.ts` (~900 total) | 3781–4527 | Dialog shell, New, Resize, Rename, Export, Shortcuts, Recovery (candidates for lazy loading later) |
| `ui/io.ts` (~250) | 4528–4734, 4848–4934 | Open, save, export, clipboard |
| `ui/host-tools.ts` (~200) | 1895–1970, 4747–4790, 5024 | Host chrome and host tools |

Each module exports a `mount(ctx)` function that takes a shared context (`{ editor, viewport, els, sig, scope, layout, announce, notify }`) and returns the elements it built. Using functions rather than subclasses keeps tree-shaking and minified names good.

### 3.7 Incremental migration (every step keeps all e2e tests green)

Each step is a separate commit with `npm run typecheck`, `npm test`, `npm run build:app`, the full e2e suite, and `npm run size`. The DOM structure, classes, ARIA and `data-*` attributes stay identical, because the 19 e2e spec files (about 238 tests) select on them. Only `test/e2e/fixtures/panel-probe.ts` constructs `Workspace` directly, and its constructor signature stays.

0. **Benchmarks first.** Add the perf spec from section 4 and record baselines on the current code.
1. **Pure moves.** Extract `popover.ts`, `dialogs/*`, `io.ts` and `keys.ts`, with no behavior change. This is the lowest risk and makes the next diffs reviewable.
2. **Add `reactive.ts` and `bind.ts`**, with Vitest unit tests: diamond, batch, dispose, nested scopes, loop guard and list reconcile under jsdom (or with a fake DOM). Nothing uses them yet. Check the size delta.
3. **Bridge.** Add `state.ts` with `editorSignals`. Bridge `render()` so it still runs, while new effects take over one region at a time.
4. **Leaf regions first,** deleting each one from `render()` as it moves:
   - history buttons and title (1722–1747)
   - well and quick strip (2132–2196)
   - zoom and status (1809–1844)
   - rail (1760–1774)
   - panel actions (`panel-action.ts` `sync` becomes an effect)
   - `[data-requires]`
5. **`tipOf` replaces `describeTips()`.** Every `data-tip` write goes through `tipOf`. Remove the whole-tree scan.
6. **Layers, then frames,** using `list()`. Delete `lastLayersKey`, `lastLayerPropertiesKey`, `layerRowUpdates`, `lastFramesKey` and their focus-restore code. The thumbnail tests in `iteration6.spec.ts` (from `0e99600` and `51601e5`) guard this step.
7. **Tool options** (bar and popover). This is the highest focus risk. The tests from `84877f7` and `20f257b` cover it.
8. **Layout scheduler.** Move `layoutChrome` to `chrome-layout.ts`, triggered by `layoutInputs` plus the observers. Remove the microtask `layoutChrome` calls from the render paths. Guarded by the `pixeldoll-fixes`, `panels` and `canvas-view` specs.
9. **Delete `render()`** once it is empty. Record the ADR.

Each step can be shipped alone. If a later step stalls, the codebase is still better than today.

### 3.8 Strongest counterarguments

1. **"It's in-house; a homemade reactive core is a bug farm."** Ordering and glitch bugs in signal libraries are real. Mitigations: keep the core under about 150 lines with exhaustive unit tests; mirror the `@preact/signals-core` API so it can replace the core within a day; switch if the core needs more than one ordering fix.
2. **"The big bug cluster is layout, and this doesn't fix it."** That is correct. The plan only isolates layout and gates it on inputs. Measured layout bugs will continue until layout itself is simplified, for example by moving more of it to CSS container queries and anchor positioning. That is a separate decision.
3. **"Lit is a known quantity, with docs and contributors who already know it."** That is true, and onboarding is a real cost of a bespoke layer. But Lit's value is templates, it costs 3–5 KB on a chunk that is already 18 KiB over budget, and a rewrite to templates touches every line with the same focus and layout work remaining. Lit stays the fallback if a future panel, such as a timeline with hundreds of cels, needs template-level ergonomics.
4. **"Two models during migration is worse than one."** During steps 3–8, both `render()` and effects exist. Keep that window short, migrate one region per commit, and never let the same DOM property have two writers.
5. **"Per-binding effects allocate more than one big render."** Several hundred effects, each with a closure and a dependency set, cost memory and some startup time. Measure startup (TTI) and heap before and after. The prototype uses `Set`s, and arrays may be needed.

## 4. Benchmarks needed to decide

Run on the production build (`npm run build:app` or `build:lib`). Use the existing perf config (`test/perf/playwright.config.ts`), a free `PE_TEST_PORT_BASE`, `--output <dir>` and `--reporter=list`. Record Chromium headless numbers on one workstation and repeat on the i5-8250U-class reference device per the [performance budget](../../performance/performance-budget.md).

### 4.1 Scenarios

| # | Scenario | Question it answers |
| --- | --- | --- |
| B1 | Tool switch by keyboard, 50× (`B`, `E`, `G`, …) | Cost of `render()` plus `layoutChrome()` per state change; share of forced layout |
| B2 | 100 isolated pencil strokes (down, 20 moves, up) on a 64×64 document with 8 layers and the Layers panel open | DOM writes and layouts per stroke (expect most at down and up) |
| B3 | Picker drag across 200 pixels of 2 colors | The per-move full render (pain point 6) |
| B4 | Toggle layer visibility, 50×, with 32 layers | Keyed update versus memo key and update closure; thumbnail repaint count |
| B5 | Switch frames with arrow keys, 100×, with 64 frames | Tile patching, reveal scroll, thumbnails |
| B6 | Host chrome update with a status text change only, 50× (PixelDoll pattern) | Must not lay out or refit |
| B7 | Mount → first pencil input (TTI), cold | Startup cost of creating effects |
| B8 | Mount/unmount loop, 50× (remove and re-add the element) | Leaks: listeners, detached nodes, heap growth |

### 4.2 Metrics and how to collect them in Playwright

```ts
// Chromium only (CDP). Per scenario, before and after:
const cdp = await page.context().newCDPSession(page);
await cdp.send("Performance.enable", { timeDomain: "timeTicks" });
const m0 = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
// … run scenario …
const m1 = /* same */;
// Deltas: LayoutCount, RecalcStyleCount, LayoutDuration, RecalcStyleDuration, ScriptDuration, TaskDuration,
// Nodes, JSEventListeners, JSHeapUsedSize.
```

- **Forced layouts and style recalcs per event:** the `LayoutCount` and `RecalcStyleCount` deltas divided by the event count (B1–B6). Tracing gives attribution: `await browser.startTracing(page, { categories: ["devtools.timeline", "disabled-by-default-devtools.timeline"] })` … `stopTracing()`. Then count `Layout` events whose stack contains `layoutChrome` or `getBoundingClientRect` (forced) versus rendering-pipeline layouts.
- **DOM writes per stroke or event:** count in-page with a `MutationObserver` on the shadow root (`subtree`, `attributes`, `childList`, `characterData`), using `observer.takeRecords().length` after each event. This counts actual attribute, text and child changes, and directly shows the redundant-write reduction.
- **Main-thread cost and jank:** a `PerformanceObserver` for `long-animation-frame` (`{ type: "long-animation-frame", buffered: true }`) collecting `duration`, `blockingDuration`, `styleAndLayoutStart` and `scripts[].sourceFunctionName`. Supported in Chromium; check that the entry type exists and skip otherwise. Also add `performance.mark` and `measure` around `render()` and `layoutChrome()` in a perf-only build flag, or use trace `FunctionCall` events.
- **Frame pacing:** reuse the existing rAF-interval collector in `test/perf/perf.spec.ts` (the Sustained Move pattern) for the p95 frame interval during B2 and B3.
- **Leaks (B8):** after N cycles, `HeapProfiler.collectGarbage`, then compare `Performance.getMetrics` `Nodes`, `JSEventListeners` and `JSHeapUsedSize` with cycle 1. Optionally, `DOMDebugger.getEventListeners` on `window` and `document` (blur, `matchMedia` and others) to confirm disposal.
- **Bundle:** `npm run size` deltas for each migration step (editor chunk and first interaction).

### 4.3 Decision thresholds (proposed)

- If B1 shows `layoutChrome` at 60% or more of per-event main-thread time, step 8 (the layout scheduler) goes first, before any binding work.
- Adopt the reactive core only if, after steps 4–6, B1 and B3 per-event script time drops by 30% or more, and DOM writes per event drop by 50% or more, with TTI (B7) within +5% and the size delta at 1.5 KiB or less.
- If the in-house core needs more than one post-landing ordering fix, swap it for `@preact/signals-core` behind the same API.

## Sources

- Lit size claim: https://lit.dev/docs/ ; standalone templates: https://lit.dev/docs/templates/overview/
- Preact size claim: https://preactjs.com/ ; Signals announcement (1.6 kB): https://preactjs.com/blog/introducing-signals/ ; signals-core API: https://github.com/preactjs/signals/blob/main/packages/core/README.md
- TC39 Signals (Stage 1): https://github.com/tc39/proposal-signals ; polyfill ("Do not use this in production"): https://github.com/proposal-signals/signal-polyfill
- uhtml (SSR work in progress, no size stated): https://github.com/WebReflection/uhtml
- Svelte custom elements: https://svelte.dev/docs/svelte/custom-elements
- Solid: https://www.solidjs.com/ (no size stated)
- Bundlephobia (`https://bundlephobia.com/api/size?package=…`) returned HTTP 429 throughout; rerun it to replace the unverified figures.
- Local measurements: Preact 10.29.0 from the local npm cache, gzip -9. Prototype signals bundled with the repo's Rolldown (`--minify`), gzip -9. Editor chunk from `npm run build:lib && node scripts/size-check.mjs` at `ca0823c`.
