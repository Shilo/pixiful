# Red-team review — built editor vs. research, design and API contract

**Date:** 2026-11-22  
**Role:** independent research/review (red team). No product source was modified; this file is the only change.  
**Snapshot:** commit `111721a` (2026-11-22). The working tree advanced several times during this review; the a11y pass `1284fd3`, the engineering fixes `bad84de`, and the input fix `111721a` landed mid-review. Line numbers refer to `111721a` at the time of writing. Re-run the review after the next batch of fixes.  
**Inputs:** `docs/research/competitive-analysis.md`, `docs/research/ux-research.md`, `docs/design/workspace-layout.md`, `PRODUCT.md`, `.impeccable/surfaces/src-ui-workspace-ts.md`, `README.md`, `docs/architecture/public-api.md`, `docs/guides/embedding.md`, `src/ui/*`, `src/index.ts`, `src/element.ts`, `src/types.ts`, `src/editor/editor.ts`, `src/core/*`, `app/*`, `examples/*`, `test/*`, `docs/performance/*`, all ten `docs/testing/screenshots/*.png`.  
**Evidence standard:** code line numbers are from this snapshot; interaction claims marked “[repro]” were reproduced in Chromium against the built app with Playwright (temporary script outside the repo). Screenshot names refer to `docs/testing/screenshots/`.

## Verdict

The engine is in better shape than most first releases: typed pixel buffers, 32×32 copy-on-write undo patches (`src/core/document.ts:531-…`), dirty-rect compositing (`src/ui/viewport.ts:210-243`), pointer capture and coalesced events (`src/ui/viewport.ts:537-593`), a versioned project format with hardened parsing (`src/core/project.ts:60-…`), Shadow DOM isolation, lazy mount, MIT provenance, and a new axe-based a11y suite. The product shell also improved during the review: there is now a README, an embedding guide, an API reference, and a first accessibility pass.

The problems are now concentrated at the seams: **the Save/Export hierarchy still misleads first-time users**, **several shortcuts collide with browser keys**, and **the embed contract still reports success on load failure and permits silent data loss**. Two P0s were found and fixed during this review (the 1×1 selection trap in `bad84de`, the Space/Enter hijack in `111721a`); no P0 remains in `111721a`.

---

## 1. Earlier red-team list: what is mitigated?

| # | Failure mode | Status | Evidence | What remains |
|---|---|---|---|---|
| 1 | Undo eats the tab | **Partial** | 32×32 tile patches + before/after (`src/core/document.ts:531-…`); 2,000 entries and 128 MB default (`src/core/history.ts:33-36`; `src/ui/workspace.ts:98`); test `test/unit/document.test.ts:166-171` | Published budget is **32 MiB** (`docs/performance/performance-budget.md:12`) while the API reference and code say **128 MB**. Eviction is silent (no event/notice). The new hardening clears history on a single over-budget operation (`src/core/history.ts:80-85`); keep that and add the notice. |
| 2 | Grid overlay is the perf bug | **Mitigated** | Canvas grid, viewport-culled, gated at ~4.5 CSS px/pixel (`src/ui/viewport.ts:312-321`); no DOM-per-pixel | No regression test at 1024²; checkerboard still loops per 8 px cell (`src/ui/viewport.ts:296-305`), but bounded. |
| 3 | Pointer/stylus treated as mouse | **Partial** | `setPointerCapture` (`src/ui/viewport.ts:540`), coalesced events (`src/ui/viewport.ts:591-593`), `touch-action:none` (`src/ui/styles.ts:213`), pinch zoom/pan (`src/ui/viewport.ts:541-580`) | Pressure/tilt and pen barrel/eraser are ignored: `PointerInput` has no pressure (`src/editor/editor.ts:38-46`), and non-0/2 buttons are dropped (`src/ui/viewport.ts:563`). Map pen eraser to erase and either use pressure optionally or state “pressure ignored”. |
| 4 | Export/save is “almost right” | **Partial** | GIF has reference-decoder round-trip, large-image and quantisation tests; project round-trip tests (`test/unit/io.test.ts:39-83`); save errors surface (`src/ui/workspace.ts:1421-1423`) | **PNG still has no byte/golden test**; it is delegated to `canvas.toBlob`/`convertToBlob` (`src/io/browser.ts:57-68`). No sprite-sheet JSON, no `.aseprite`, and “Copy image” ignores the selected GIF/sheet format (`src/ui/workspace.ts:1294-1297`). |
| 5 | Selection and fill disagree | **Mitigated** | Fill takes `selection.mask` (`src/editor/editor.ts:303-312`), tested (`test/unit/editor.test.ts:79-87`); one mask representation; a click with Select now clears instead of leaving a 1×1 block (`src/editor/editor.ts:410-421`) | Residual P2: the brush cursor still previews paint outside a selection or on a locked/hidden layer (`src/ui/viewport.ts:373-395`; `src/editor/editor.ts:283-293`). Gate the preview on selection/`canPaint()`. |
| 6 | Save tied to network/single storage | **Partial** | IndexedDB autosave + `beforeunload` in the standalone shell (`app/autosave.ts`, `app/main.ts:41-49,71-73`); reload test (`test/e2e/editor.spec.ts:154-161`) | No “Restored autosave from …” notice, no quota/storage-failure surface; library autosave is host-owned (now documented). Clearing autosave after a download the browser blocks remains an unhandled edge (`app/main.ts:31-34,47-49`). |
| 7 | Mobile/tablet is second class | **Partial** | Responsive shell at 390 px (`10-mobile-390.png`, `09-compact-560x440.png`); pinch zoom/pan; no horizontal scroll | Touch targets are 28/32 px and palette chips 20 px (`src/ui/styles.ts:125,135,263`), below the 44 px research target and the promised 32 px. No mobile interaction test beyond a screenshot (`test/e2e/screens.spec.ts:136-141`). One-finger pan is undiscoverable: no Hand tool in the rail, only two-finger drag/pinch. |
| 8 | Feature sprawl outruns the core | **Mitigated** | v1 scope holds: 7 tools, no tilemaps/3D/scripting; timeline only after a second frame (`src/ui/workspace.ts:460`) | Good. Resist adding panels before the core loop and embed contract are fixed. |
| 9 | Embedding breaks the host page | **Mitigated** (residual caveats) | Shadow DOM, no global CSS, lazy dynamic import, SSR-safe base class, no eval (`src/element.ts`; `src/index.ts`); host-isolation e2e (`test/integration/hosts.spec.ts:90-101`); now documented in `docs/guides/embedding.md` | CSP needs `style-src 'unsafe-inline'` for the injected stylesheet (documented); `editImage` still uses `window.confirm`. Neither breaks the host page, but both are integrator-visible caveats. |
| 10 | License/provenance contamination | **Mitigated** | MIT package, clean-room policy and per-project audit (`docs/research/license-audit.md`); locally authored icons | Add the promised CI license gate and asset manifest before publication. |

**Net:** 5 mitigated, 5 partial, 0 unaddressed. The most expensive remaining risks are keyboard operability (new), export trust (#4), and the embed contract (#1/#9).

**One adjacent risk the ten-item list misses: large-document compositing.** The budget proves 256×256×8 layers at 3–8 ms, but the recorded full 1024×1024×8 composite is **48.9 ms (Chromium), 87 ms (Firefox), 111 ms (WebKit)** (`docs/performance/results-*.json`) against a 4 ms 256² target, while the UI accepts **4096×4096** (`src/ui/workspace.ts:1238-1245`, `MAX_SIZE` at `src/core/document.ts:32`). A full recomposite happens on open, layer visibility changes and resize, not on each stroke, but 2048²/4096² documents will visibly stall on those actions (a 4096² cel is 64 MB). `PRODUCT.md:32` promises “up to ~2048² must stay usable”. Add a 1024/2048 perf gate and either tile/offscreen-cache compositing or document a practical cap with a warning in the New/Canvas-size dialogs. **P1.**

---

## 2. UX — first-time use, conventions, discoverability

### Fixed during review

Two P0-level traps were found and are now fixed:
- **Selection:** a no-drag click with Select used to leave an invisible 1×1 mask that blocked painting. `src/editor/editor.ts:410-421` now clears the selection on release; verified in the current tree.
- **Keyboard activation:** Space used to switch to Hand and Enter used to toggle playback before the focused control could act. `src/ui/workspace.ts:340-342` now returns early for focused buttons/menu items/options; the earlier Playwright reproduction no longer applies.

### P1

**U3. “Save” saves a project file; “Export” produces the PNG users actually want — the visual hierarchy is inverted.**  
Evidence: standalone `onSave` writes `.pxproj` (`app/main.ts:47-49`); the primary filled button is Save, Export is a secondary outline button (`01-first-run.png`); the doc menu calls Save “Save project” / “Download project file” (`src/ui/workspace.ts:1129-1130`), while PNG/GIF live in Export (`:1316-1346`). A first-time pixel artist clicks the prominent Save and gets a JSON project rather than an image they can use elsewhere.  
**Recommendation:** make Export the primary action and label Save “Save project”; or make Save write PNG by default and offer project save as a secondary choice. At minimum, after Save show a persistent “Download PNG” affordance.

**U4. Several advertised shortcuts collide with browser-reserved keys, and some features have no menu fallback.**  
Evidence: shortcut sheet (`07-shortcuts.png`, `src/ui/workspace.ts:1357-1364`) advertises `Ctrl/⌘N` New (`:358`), `Ctrl/⌘⇧I` Invert (`:361`), `F3` Onion skin and `F7` Layers (`:426-427`). `Ctrl/⌘N` opens a new browser window and cannot be intercepted; Firefox uses `F3` for find-next and `F7` for caret browsing. `Ctrl+Shift+I` opens DevTools on Windows/Linux Chromium and Firefox; on macOS the code switches to `⌘⇧I`, so the chord is at least inconsistent. Invert has **no toolbar/menu item** (`src/ui/workspace.ts:616-630` exposes flip/rotate/crop/clear/deselect only).  
**Recommendation:** audit shortcuts against browser-reserved lists; move Invert into the selection action row and give every shortcut a discoverable menu path. Prefer chords the browser does not own for New/Onion/Layers.

**U5. The layers drawer is hidden on first run despite the design contract, so the layer model is nearly undiscoverable.**  
Evidence: `docs/design/workspace-layout.md:65` says the drawer is “open by default ≥1100px wide”; code opens it only once a second layer exists (`src/ui/workspace.ts:475`). `01-first-run.png` at 1440×900 shows no drawer and no “Layers (1)” text; the only clue is a 28 px icon with a tooltip. First-timers are unlikely to add a layer, so they never see the control that opens the drawer.  
**Recommendation:** open the drawer by default at ≥1100 px (per the contract) or add a persistent “Layers (1)” text affordance in the top bar / colour key. Keep the collapse button.

**U6. The file picker and README advertise GIF import, but a GIF opens as one static frame.**  
Evidence: `openFromPicker` accepts `image/gif` (`src/ui/workspace.ts:1387-1389`); `decodeImage` uses one `createImageBitmap` (`src/io/browser.ts:29-54`), so only the first frame is imported, silently. The README lists “open PNG, GIF, JPEG, WebP”. Users importing an animated GIF reasonably expect frames.  
**Recommendation:** decode all GIF frames into frames/layers, or remove GIF from the import filter/README and state “PNG/JPEG/WebP (first frame for GIF)” in the UI.

**U7. v1 contract gaps against the feature matrix.** Everything in `PRODUCT.md`’s capability list exists, but the research “must ship” list still has gaps:

| Contract item | State | Evidence |
|---|---|---|
| `.aseprite` **read** | Missing | no decoder in `src/`; export is PNG/GIF/project only (`src/ui/workspace.ts:1459-1469`) |
| Sprite-sheet **JSON metadata** | Missing | layout is computed then discarded (`src/core/export.ts:19-33`; `src/ui/workspace.ts:1465`) |
| Selection in undo/redo | Missing | selection is plain state, not a command (`src/editor/editor.ts:502-521`); README says “every action” is undoable |
| “Recent colours” | Missing | palette-from-image is a manual menu item (`src/ui/workspace.ts:1162-1167`), not a live recent strip |
| `readonly` embed mode | Missing | not in `PixelEditorOptions` (`src/types.ts:24-54`) or the public API table |
| PNG export byte tests | Missing | PNG is canvas-encoded and untested (`src/io/browser.ts:57-68`; `test/unit/io.test.ts` covers project/GIF only) |

**Recommendation:** decide explicitly which are v1 vs v1.x; if `.aseprite` read and sheet JSON are v1 promises, they are release blockers. Add PNG round-trip tests now and document the rest as known limits.

### P2

- **Cursor preview lies outside a selection and on locked/hidden layers** (`src/ui/viewport.ts:373-395`; `src/editor/editor.ts:283-293`): it fills the brush footprint with the primary colour even though the stroke will be clipped or refused. Gate the preview on the selection and `canPaint()`.
- **Palette removal is Alt+click only**, with no confirmation or menu (`src/ui/workspace.ts:659-663`); the tooltip is the only hint. A first-timer who Alt-clicks trying to sample loses a colour (undoable, but surprising).
- **Focus mode (`F`)** hides all chrome and is only explained in the shortcut sheet (“Esc exits”, `:1357-1364`); a user can think the UI crashed. Show a transient “F or Esc to exit focus mode” notice.
- **Zoom readout** (2400%) is a menu but looks like static text (`01-first-run.png`); add a chevron or “fit” affordance.
- **“Copy image” in Export always copies the current frame** even when GIF/sheet is selected (`src/ui/workspace.ts:1343-1346`); label it “Copy current frame” or honour the format.
- **Colour picker Escape** does not close the picker while the hex field is focused because the input stops keydown propagation (`src/ui/colorpicker.ts:105`).
- **`copy()` notifies “Copied”** regardless of whether the clipboard write succeeded (`src/ui/workspace.ts:1537-1542`); use the boolean and show the existing error state.
- **Touch pan discoverability:** no Hand tool in the 7-tool rail (`src/ui/workspace.ts:26-34`); add a gesture hint on first touch or show Hand on coarse pointers.
- **First-run recovery:** autosave restores silently with no “Restored draft from 14:32” banner and no “Start new” (`app/main.ts:41-45`).
- **New-dialog presets:** only square presets (`16²…256²`, `src/ui/workspace.ts:1255`); no palette-preset tiles that the research found valuable.
- **Export defaults:** a multi-frame document defaults to GIF (`:1324`), so the fastest click may download a large animation when the user wanted a still. Default to PNG and remember the last choice.
- **No recent-colour strip:** add a small “used colours” row near the palette; it is the highest-value colour affordance in the research (`ux-research.md:252`).

---

## 3. API — what would trip up an integrator?

Public surface checked: `editImage`, `createPixelEditor`, `definePixelEditor`, `<pixel-editor>` attributes/events/methods, `SaveResult`, `ExportOptions`, plus the README/embedding/API docs added during the review.

| Pattern | Best-in-class | This build | Integrator trip-up |
|---|---|---|---|
| Lifecycle | Filerobot `render()`/`terminate()`; TUI `ImageEditor` | `createPixelEditor` + `element.remove()` | Docs now explain `remove()`; there is no explicit `destroy()` method name, and the guide’s “tears down on disconnect” relies on a microtask (`src/element.ts:66-74`). Usually fine; name it if you promise it. |
| Input types | Pintura accepts URL/File/Blob/ImageData/canvas/ImageBitmap | Same (`src/types.ts:4`) | Good. CORS failures can escape as raw `SecurityError` from `getImageData` (`src/io/browser.ts:48-54`) instead of `ImageLoadError`. |
| Errors | Filerobot `onClose(reason)`; Uppy cancel/error | `ready` resolves after an initial image fails; `error` only for chunk-load failure | **A7:** `await el.ready` says success after `ws.open()` handled an `ImageLoadError` and only showed a toast. No `onError`, no machine-readable code. |
| State changes | TUI stack events; Filerobot `onSave` + state | `ready`, `save`, `close`, `dirtychange`, `documentchange`; `onChange` option only | No event for edits; declarative users can observe document replacement and dirty flips but not each change. `onChange` fires on history changes (`src/ui/workspace.ts:261`), not every state change. |
| Save contract | Filerobot serializable design state | `SaveResult { png, gif, project, width, height, frames, layers, title }` | `gif` is now a **lazy function** (`src/types.ts:12-17`; `src/ui/workspace.ts:1487-1504`) but `public-api.md:106` still types it as `Blob` or `null`. No MIME/filename/format echo; `png` is only the current frame; every save still builds PNG + project. |
| Sizing | TUI `cssMaxWidth/Height`; container fills | `width`/`height` attributes only for a new blank document (`public-api.md:49`) | Changing them after connect does nothing; they are not in `observedAttributes` (`src/element.ts:14`). The docs are honest, but a host expecting them to resize a live editor will be surprised. |
| Theming | Pintura CSS/theme API | `theme` + `--pe-*` vars, now documented (`docs/guides/embedding.md`) | No `::part` surface; hosts can retheme tokens but cannot restyle individual controls. Acceptable for v1 if documented; add `part` hooks later. |
| i18n | Uppy `locale`; TUI language files | Hard-coded English, including ARIA labels | No localisation path for an embeddable library. Add a `strings`/`locale` option with a documented key map. |
| Read-only | Research v1.x | Absent | Hosts embedding previews cannot disable editing except with `chrome="none"`, which removes all UI. |

### P1 API findings

**A4. `chrome="none"` claims “drive it with the API”, but the API cannot drive the editor.**  
Evidence: `docs/architecture/public-api.md:52` and `src/types.ts:7` document `none = canvas only — drive it with the API`; styles hide all chrome (`src/ui/styles.ts:119-120`); the element exposes only `open/loadProject/newDocument/exportImage/getProject/save/markSaved/undo/redo/info` (`src/element.ts:119-174`). There is no `setTool`, `setColour`, `setPalette`, `setZoom`, `select`, `addLayer`, `addFrame`, or current-tool/colour state. A host can show a canvas but cannot make a pencil.  
**Recommendation:** either implement a minimal control API (`setTool`, `setColor`, `setZoom/fit`, `addLayer/addFrame`, a `change` event) or remove `chrome="none"` from v1 and document `minimal`. This is a product-contract mismatch.

**A5. Public `open()` and `newDocument()` silently discard unsaved work.**  
Evidence: `src/element.ts:172-184` forwards straight to `Workspace.open/newDocument`; those replace the document without `confirmDiscard` (`src/ui/workspace.ts:1377-1438`). Only the UI picker path checks (`:1392-1393`); the new API reference documents `open(source)` as “replaces the document” without warning that dirty work is lost (`public-api.md:62`). A host calling `el.open(blob)` on a file-change event can erase an edit.  
**Recommendation:** check `dirty` in the public methods and either reject with a typed error or require an explicit `{ discard: true }`; let hosts supply a confirmation callback instead of `window.confirm`.

**A6. The new docs are useful but contain contract drift and broken links.**  
Evidence: `SaveResult.gif` is a lazy `() => Promise<Blob>` (`src/types.ts:12-17`) while the API reference still says `gif: Blob | null` (`public-api.md:106`) and the embedding guide uses `result.gif` as a Blob (`docs/guides/embedding.md:133`). The guide says “the editor never makes network requests” (`embedding.md:124`), but opening a URL `src` performs `fetch` (`src/io/browser.ts:31-34`). The README links to `DESIGN.md`, `docs/design/design-system.md`, `docs/testing/test-results.md`, `docs/testing/accessibility.md` and `docs/project/known-issues.md`, none of which exist. `documentchange` is emitted (`src/element.ts:156-160`) but absent from the events table.  
**Recommendation:** make the docs the source of truth or generate the tables from the types; fix the missing links; add a docs-lint check for relative links plus a test that documented defaults/types match code. Integrators will trust a smaller accurate guide over a larger drifting one.

**A7. `editImage` and the element report success when the initial source failed.**  
Evidence: `connectedCallback` catches open errors, notifies, then resolves `ready` (`src/element.ts:88-96`); the docs promise `ready` means “initial document open” (`public-api.md:61`). `editImage` therefore shows a live blank 32×32 editor instead of rejecting when the supplied URL/Blob cannot be decoded. It also has no `onError`/cancel reason and uses `window.confirm` for the dirty close (`src/index.ts:89`).  
**Recommendation:** reject `ready`/the `editImage` promise (or expose a typed `onError` result) when the supplied source cannot be opened; never silently substitute a blank document. Add an `onBeforeClose`/`confirmClose` callback so hosts can replace the native prompt.

### P2 API polish
- `options` must be set before connect (now documented). `theme` changes after connect are ignored (`src/element.ts:121-126`), and the React wrapper freezes non-callback props (`examples/react/src/PixelEditor.tsx:15-27`).
- `save` is only wired when `save-label` is present and no `onSave` option is set (`src/element.ts:145-152`); `close` only when `closable` is present; `waitUntil` is opt-in, so forgetting it marks the document saved before an async upload finishes. Docs now explain this, but the coupling is still awkward.
- `SaveResult` uses `png`/`gif` names rather than a format-neutral `image`/`files`; the new lazy `gif` function is a breaking change from the documented Blob and forces every consumer to branch on “is it a function or null?”.
- `palette` silently drops invalid hex values (`src/ui/workspace.ts:97`); report them.
- `historyLimitMB` accepts 0/negative values; clamp and validate.
- `ExportOptions.scale` allows 1–64 in the API but the dialog slider stops at 16 (`src/ui/workspace.ts:1329`); align or document.
- The React wrapper hardcodes `height: 480` and ignores changes to `image`/`project`/`width`/`height`.

---

## 4. Accessibility

### Fixed during review

**Space/Enter now belong to the focused control** (`src/ui/workspace.ts:340-342`). The earlier P0 keyboard-activation bug found in this review is resolved; keep a regression test for Space/Enter on buttons, menu items and options (the current suite still lacks one).

### P1

**X2. Several text tokens still fail WCAG AA, including error and destructive text.**  
Computed from the current OKLCH tokens in `src/ui/styles.ts`:

| Pair | Ratio | Used by |
|---|---:|---|
| light `--pe-ink-3` on `--pe-shell` | **2.34:1** | hints, ruler labels, menu keyboard text (`styles.ts:61`, `:187`, `:339`, `src/ui/viewport.ts:419`) |
| light `--pe-ink-2` on `--pe-shell` | **3.20:1** | status text, labels (`styles.ts:60`) |
| dark `--pe-ink-3` on `--pe-raised` | **3.24:1** | menu shortcuts (`styles.ts:28`, `:339`) |
| dark `--pe-danger` on `--pe-raised` | **2.45:1** | dialog error text (`styles.ts:359`) |
| dark `--pe-danger-ink` on `--pe-danger` | **2.10:1** | destructive button hover (`styles.ts:141-142`) |
| light `--pe-danger` on `--pe-raised` | **2.09:1** | dialog error text |

All are 12 px (or 10 px) text, so 4.5:1 is required. The new axe suite covers the default workspace and open dialogs/menus, but not hover/destructive/error states or canvas-rendered ruler text, which is why these survive. **Recommendation:** darken light `--pe-ink-2/3`, lighten dark `--pe-ink-3` on raised surfaces, and pick a danger foreground/background pair ≥4.5:1. Add token-level contrast tests plus axe passes for the error and destructive states.

**X3. The canvas focus indicator is effectively invisible and the canvas is announced as an image.**  
Evidence: `.stage canvas:focus-visible { outline:none; box-shadow: inset 0 0 0 1px var(--pe-rule-strong) }` (`src/ui/styles.ts:216`) — a 1 px low-contrast rule on a busy bed; the canvas is `role="img"` with a static label (`src/ui/workspace.ts:157`). There is no focus ring, no caret, and no keyboard paint path (arrow keys only nudge a selection/move, `src/ui/workspace.ts:419-422`). WCAG 2.4.7/2.1.1.  
**Recommendation:** give the canvas a visible two-tone focus ring consistent with `--pe-focus`; announce document state/instructions via `aria-describedby`; and either add an arrow-key cursor + Space-to-paint mode or document pointer-only drawing as an explicit limitation.

**X4. Touch targets are below the product’s own promise.**  
Evidence: buttons 28 px, rail 32 px, palette chips 20 px (`src/ui/styles.ts:125,129,201,263`); `PRODUCT.md:62` promises ≥32 px and the research target is 44 px. At 390 px (`10-mobile-390.png`) these are the primary controls.  
**Recommendation:** 36–44 px hit areas on coarse pointers (`@media (pointer: coarse)`), keep the visual icon 16 px but enlarge padding; make palette chips 28 px hit targets.

### P2

**X5. The remaining a11y issues are state/announcement details, not widget structure.** The new commit fixed the palette/frame roving tabindex (`roving` at the end of `src/ui/workspace.ts`), the invalid layer listbox semantics, and the Tab trap (focus mode is now `F`). Still:
- `.notice` has `role="status"` and a separate `aria-live` div also receives the message (`src/ui/workspace.ts:158,237,1025-1032`) — duplicate announcements. Keep one.
- Layer/frame thumbnail canvases have no `aria-hidden` or label (`:707,844`); screen readers may announce meaningless canvases.
- Menu/popover triggers never set `aria-expanded`; the Layers disclosure uses `aria-pressed` instead (`:122,475`). Use `aria-expanded` + `aria-controls`.
- Colour picker `sv` has `role="slider"` but no min/max/now (`src/ui/colorpicker.ts:16`); hue/alpha do set values.
- No `prefers-contrast`/forced-colors handling; the yellow “current” state may disappear in Windows High Contrast.
- No `lang`/locale mechanism; all copy is English.
- The axe suite is a good start but only runs Chromium, default states, and desktop width. Add mobile/coarse-pointer passes, the error/destructive states, and a reduced-motion check (already present).

---

## 5. The single most important improvement in each category

1. **Red-team:** close failure mode #4 with byte-level golden tests for PNG (transparent, scaled, 1×, multi-layer), GIF and project round-trips, and make CI fail on drift. Export trust is the failure users never forgive, and PNG currently has no automated proof at all.
2. **UX:** make the output hierarchy match user intent: Export (PNG/GIF/sheet) should be the primary action, and Save should be labelled “Save project”; after Save, persist a “Download PNG” affordance. Perfection is not required, but the first click must produce a file other tools can open.
3. **API:** make the lifecycle honest and keep the docs true — reject `ready`/`editImage` when the initial source fails, guard `open()` against dirty data loss, and make the documented save contract and links match the code. Integrators can forgive a small API; they cannot debug a promise that reports success on failure.
4. **Accessibility:** fix the remaining contrast tokens and the canvas focus/keyboard path. Keyboard activation is already repaired in `111721a`; the next highest-value work is making the canvas visibly focused and ensuring the six failing token pairs pass AA.

---

## 10-line summary

1. No P0 remains as of `111721a`: the selection click trap (fixed in `bad84de`) and the Space/Enter hijack (fixed in `111721a`) were the two release blockers found by this review.
2. Both keyboard and selection fixes still need regression tests; the current Playwright suite does not pin either behaviour.
3. Red-team status: 5 mitigated, 5 partial; undo, pointer, export, storage and mobile retain concrete gaps.
4. **P1:** Save writes `.pxproj` while PNG lives under a secondary Export button; the visual hierarchy contradicts the product’s primary artifact.
5. **P1:** `Ctrl/⌘N`, `F3`, `F7` and `Ctrl/⌘⇧I` collide with browser/DevTools behaviour, and Invert has no menu fallback.
6. **P1:** the layers drawer is hidden on first run despite the ≥1100 px design contract; GIF import silently keeps only the first frame.
7. **P1 API:** `ready` resolves after an initial image failure; `open()`/`newDocument()` discard edits; `chrome="none"` cannot actually be driven by the API.
8. **P1 API:** the docs type `gif` as a Blob though code returns a lazy function, claim “no network requests” for URL opens, and link to five missing files.
9. **P1 a11y:** six text/danger token pairs measure 2.09–3.24:1, the canvas focus ring is a 1 px low-contrast rule, and touch targets are 20–32 px.
10. **First fix:** the Save/Export hierarchy and PNG/golden export tests; then the remaining a11y tokens, docs drift and embed lifecycle contract.
