# Iteration 5 — research and red team (final iteration)

**Role:** research / red team · **Port:** 4503 · **Date:** 2026-11-22.
**Build audited:** `HEAD f62f82b` (`fix(it5)`, committed 13:19; source last written 13:14), clean source tree; served `dist-app` built **13:14:43**, library `/lib/` rebuilt at the same time.
**Why that matters:** while this audit was running, the team wrote and committed the iteration-5 fix set (`f62f82b`) between 13:05 and 13:19. Three earlier findings — `label-3` helper contrast, the export “over maximum” message, and `shapeKind`/`selectMode` in `getState()` — were fixed by those changes and are **not** repeated. Every remaining finding was re-verified against the `f62f82b` tree/build; screenshot references below point at `docs/iterations/iteration-5/shots/research/cur-*.png` (current tree, captured just before the commit) and `r5-*.png` (re-verified current unless marked).
**Method:** online sources accessed 2026-11-22 (dates in Sources); Playwright 1.65 / Chromium at DPR 1–3; mouse, touch and synthetic pen events; a host-page CSP harness; Impeccable dual-agent critique (Assessment A design review + Assessment B detector/browser evidence) plus this red-team pass.
**Limits:** no physical iPad/Apple Pencil, no screen reader (QA owns axe/VoiceOver), no artist interviews. Pencil hover is simulated with `pointerType:"pen"` events; CSP is tested in Chromium only. Online competitor data is public marketing/issue-tracker material, not hands-on trials.

---

## Verdict

The Studio direction is right and the desktop editor is now genuinely good: canvas-first composition, one blue, quiet chrome, a rich colour popover, real touch re-composition, and unusually careful data safety. The remaining damage is no longer in the look. It is concentrated in **four places**:

1. **The smallest screens lose the words that make the editor learnable** — the active tool name, the mirror/pixel-perfect labels, the unsaved dot, and the Primary/Secondary colour labels.
2. **A few controls become unreachable or lie about what they do** — opacity on short hosts, “New frame” that copies, a scale field that displays 32 while exporting 16, “Clear selection” that deletes pixels.
3. **First-run help fails at the most common laptop size** — no cue at 1280×800/1024×768, and the phone cue says “drop an image”.
4. **The embed contract has three hard failures** — a strict CSP unstyles the component (to a 33,554,432 px box), the documented `name` attribute updates `info.title` but not the visible title, and `chrome="minimal"` hides the tool options.

Everything else below is either cheap craft or future capability. The app is not far from “excellent”; it is mostly small fixes (1–20 lines, with two focused afternoons: the compact Options bar and the phone colour sheet) away from “no one bounces for a silly reason”.

---

## What is already strong — do not redo it

Verified on the 13:13 build, in addition to the iteration-4 “known good” list:

- **Composition.** At 1440×900 the chrome occupies five small capsules around a 640 px artboard, with 12 px insets, 0.5 px hairlines, one accent, and tabular numerals. The matte around the artboard is optically balanced: measured gutters are **367 px left / 367 px right** at 1440 (rail excluded) and **303/303** at 852×393. My first suspicion that the artboard was off-centre was wrong: the fit centres it in the *visible matte*, which is the right call.
- **The colour popover.** Primary/secondary targets, 24 palette swatches with rings, HSV field, hue/alpha strips, hex, pin, Done. It is the product’s signature and it earns it (`cur-02-colours-1440.png`, `cur-14-dark-1440.png`).
- **Responsive re-composition, not scaling.** Bottom dock, 2-column rail at 900×400, labelled Options pill at 320, compact 4-control timeline at 393, 44 px coarse targets.
- **Data safety.** Document-scoped recovery with sequence numbers, abortable export, typed load errors, memory budget, stale-write protection; the 13:13 changes tightened save/recovery further.
- **Input.** Palm rejection, pen takes over from a resting palm, two-touch-only pinch, pen eraser end, no three-finger ink, right-click secondary colour, Alt picker, space pan, `[`/`]` size, `X` swap.
- **Accessibility baseline.** 0 controls without an accessible name (24–64 per screen), 10/10 sampled focus rings, canvas `role=application` with an accurate label, dialogs `aria-modal`, live announcements, reduced motion/transparency/forced-colours blocks.
- **No console errors** in any Chromium run; QA’s 26-profile device matrix covers all three engines as of the latest build.


---

## What pixel artists need in 2026 — and where we stand

“2026 norm” is what current free/paid editors advertise, not a wish to clone them. Sources in §Sources.

| Capability | Ours (13:13) | 2026 norm / evidence | Verdict |
|---|---|---|---|
| Pencil, eraser, fill, picker, line/rect/ellipse, select, move, hand | Yes | Aseprite, Pixelorama, Piskel, Pixquare | Strong |
| Alpha lock / lock transparency | Yes (Layer actions) | Aseprite’s #2 open request **#459, 65 👍**, still updated 2026-10-27; Pixquare advertises it | Strong (fixed in it4) |
| Symmetry / mirror | Yes, glyphs now correct | Aseprite, Pixelorama, Pixquare | Right feature, **unlabelled on touch** |
| Pixel-perfect 1 px strokes | Yes, on by default | Aseprite defaults its freehand algorithm off and exposes it per tool | Right feature, **jargon/default need a sentence** |
| Palette from image, `.hex`, `.gpl` | Yes | Aseprite, Pixelorama | Strong |
| Lospec palette import | No (network refused; privacy) | Pixquare headlines “Colour palette from Lospec”; Lospec’s own editor is **discontinued** | Missing table stake; offer offline paste (§NICE 6) |
| Palette lock / snap-to-palette | No | Gribble “palette lock”; Pixel Artistry “lock your brush to your active palette”; Aseprite palette utilities #1499 | Missing discipline feature |
| Recent colours | No | SpritePilot keeps 16; every iPad editor | Missing convenience |
| **Image scale / resample** | **No** — “Canvas size” explicitly says “Pixels are never scaled.” | Aseprite *Sprite > Sprite Size*; every peer has a resize-image path | **Biggest missing editing capability** (NICE 5) |
| **Selection scale / free transform** | Flip, rotate 90°, crop, move — **no scale** | Sprite Lab: selections “moved, scaled, rotated and flipped”; Aseprite transform | **Big pro gap** (NICE 5) |
| **Add / subtract selection** | No — new rectangle replaces; Shift/Alt do nothing in Select | Aseprite convention: Shift adds, Alt subtracts | **Cheap pro-credibility win** (NICE 4) |
| Dithering (pattern brush / gradient) | No (manual 1 px only) | Resprite “dithering patterns”; Gribble “dither gradient”; Simple Pixel Art Editor “dither” tip | Missing time-saver (NICE 7) |
| Auto-outline / outline tool | No | Aseprite community *Auto-outline layer setting* (2026-08-11); Gribble “outline”; Tessarium | NICE / future |
| Frame tags | No | Aseprite, Pixquare, Simple Pixel Art Editor, Gribble | NICE (organisation, not correctness) |
| Sprite-sheet columns + JSON metadata | Sheet only, columns automatic, no JSON | Simple Pixel Art Editor: Godot/Tiled export; Sprite Lab: sheet + Aseprite JSON; game-dev checklists | NICE 8 |
| Sprite-sheet **import** / frame splitting | No | Sprite Lab imports sheets and splits frames (or Aseprite JSON) | Migration blocker for Piskel/Sprite Lab users (NICE 9) |
| Tiled preview | No | Pixaki, Pixquare, Aseprite | NICE for tiles |
| Indexed colour mode | No | Aseprite “indexed color first-class”; Pixquare “indexed color” | Out of scope (deliberate) |
| Reference layer, linked cels, tilemaps, timelapse | No | Aseprite #1321 / #977; Pixquare; Gribble | Out of scope (deliberate) |
| Touch-portrait support | Yes, real | Piskel is marked **Abandoned** on Lospec and its docs still recommend a desktop browser in landscape | Differentiator |
| Work never lost | Yes, recovery + project | Pixilart “Lost my progress” threads; Piskel “Undo re-toggles preview” bugs | Strong, **under-signalled on phones** |

**Add next (ranked):** image scale → additive selection → palette lock/recent → frame tags/sheet JSON → dither. **Do not add:** filters, text, AI, custom brushes, reference images, tilemap layers, accounts, cloud, timelapse, multi-language. Each is real in a competitor and each breaks “fewer, better” at this size.

---

## What embed SDK users want — and where we stand

The open queues are about **control of the surface and trust**, not features. Filerobot’s most-reacted asks are *Control tools that are shown* (#317), *Is it possible to add new custom tabs and tools?* (#270), *Change Layout* (#289); Pintura exposes `willRenderToolbar`, `removeNode`, `updateNode`, `setPlugins`, and `overlayEditor` deliberately disables the main menu/crop presets for in-place editing. TUI Image Editor is archived (last npm release 2022; repo archived 2026-09-02). A 2026 SDK comparison measured **195–331 KB gzip** for TUI/Filerobot/Pintura and **0.30–0.83 s** to first canvas; ours is **≈2.3 KB + ≈38 KB** and opens far faster.

| Embed need | Ours | Evidence / gap |
|---|---|---|
| Tiny, lazy, framework-free, Shadow DOM | **Yes** | 2.3 KB entry + 38 KB chunk, zero deps |
| Host-owned storage + save lifecycle | **Yes** | `onSave`, `waitUntil`, `getProject`, `markSaved`, typed `dirty` |
| Drive a custom chrome | **Partial** | `getState` now includes `shapeKind`/`selectMode`; `setTool` aliases work; **no setters for mirror, pixel-perfect, fill mode, shape-filled** |
| Control which tools/layout appear | **No** | Only `chrome` modes `full`, `minimal`, `none`; Filerobot #317/#270/#289, Pintura `setPlugins` |
| Strict CSP without `unsafe-inline` | **No — breaks** | A `<style>` element is injected; `style-src 'self'` blocks it and the element expands to 33,554,432 px (§MUST 11) |
| Document title updates from `name` | **No** | `info.title` becomes “Two”, the bar/aria stays “One” (§MUST 12) |
| Pixel-exact output, 1× default | **Yes** | Export default 1×, nearest neighbour |
| Scaled output up to 64× | API yes; **UI caps at 16 and displays mismatched values** | §MUST 7 |
| Runtime theme, tokens, `--pe-*` | **Yes** | Verified light/dark/auto; 94–95% opaque surfaces |
| Docs match code | **No** | `public-api.md` `getState`, `ExportOptions.columns`; `embedding.md` “No workers” and CSP; README 1–16 vs API 64 |
| Runnable examples | **No** | `examples/static-site/` expects `./vendor/pixel-editor/index.js`; opening it from `/examples/` 404s the module |

**One API bug worth more than a feature:** `name` after ready updates `info.title` only. A host that renames a sprite (or binds a reactive title) sees a split brain between the host value and the editor chrome. Fix it before adding any new option.

---

## Apple pro-app conventions we still miss

Checked against Apple’s current HIG: *Undo and Redo* (© 2026), *Apple Pencil and Scribble* (hover guidance added 2022-11-03; page change log 2024-05-07), and the component pages summarised in `docs/research/apple-design-research.md` (2025-09-09 to 2025-12-16), plus macOS 27 “Golden Gate”.

| Convention | Ours | Fix / note |
|---|---|---|
| Undo/redo menu labels identify the result | Button `title` does; the **Document menu rows still say just “Undo”/“Redo”**, and the `aria-label` is static | HIG: “you can modify the menu item labels to identify the result… Undo Typing or Redo Bold.” Use `doc.history.undoLabel` (§NICE 12) |
| Show the result of undo/redo | The canvas changes; no flash/highlight | Acceptable for a canvas; the history label is the cheap part |
| Every toolbar command also exists in a menu | Mirror, pixel-perfect, fill mode, shape kind, selection mode have no menu item | On touch, **no visible labels at all**; §MUST 1 is the practical fix |
| Tooltips carry name + shortcut; touch gets a long-press equivalent | Native `title` only; **0 `role="tooltip"` after 1.2 s hover**, nothing on touch | §NICE 3 |
| Sheets have a title, a visible exit, modal semantics | Shortcuts sheet has all; colour sheet has **Done** but no title and loses “Primary” on compact | §MUST 3 |
| Popovers regular width, sheets compact | Colour picker switches ✓; but the phone sheet covers almost the whole canvas | §MUST 3 |
| Hover preview for Apple Pencil, not as an action | Preview works for pen and mouse; **it does not clear when a pen leaves** | §MUST 13 (one line) |
| Do not place controls where either hand obscures them | Rail left, options bottom, colour top-right; left/right handed both reachable | Holds |
| One prominent action, trailing | Export is the one filled action; Save (host) is the other primary only when configured | Holds |
| Document, not app, is the tab title | `document.title` never set | §NICE 14 |
| Golden Gate favours docked edge-to-edge sidebars, less rounding | We float everything (owner-pinned Studio) | Keep; the owner’s direction wins |
| 44 pt targets, 28 px visual controls | Buttons are 44 on coarse; **hue/alpha are 28 px visual with an 8 px pseudo-extension**, not a full 44 px box | §NICE 20 |

---

## Impeccable critique (dual-agent)

**Method:** dual-agent — Assessment A (design review subagent) + Assessment B (detector/browser subagent); synthesis and red-team by this role. No interview round (owner brief is autonomous).

**Design specificity verdict.** The *interaction* is authored (named tool capsule, colour well, frame strip, checker/crop marks); the *visual identity* is an Apple-pro quotation by instruction. Remove the name and a competitor could adopt the chrome unchanged. That is the brief, not a failure — but the only pixel-art signature is the checkerboard and crop marks. Keep the Studio world; do not add “brand” decoration.

**Nielsen heuristics (A, adapted for Operate):**

| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of status | 3 | No unsaved dot on phones; 38 px thumbnails cannot show 1 px art |
| 2 | Match system / real world | 3 | “16²”, “Same colour” ×2, “Second colour”, “Clear”, “Pixel-perfect” |
| 3 | User control & freedom | 3 | Phone colour sheet hides the artwork; Document menu covers the tool rail |
| 4 | Consistency & standards | 2 | “Animate” vs “Timeline”; two “on” styles; docs drift |
| 5 | Error prevention | 3 | “Clear selection” deletes pixels; “New frame” copies |
| 6 | Recognition over recall | 2 | Tool name hidden ≤640; 3 unlabelled icons; no tooltips; opacity hidden |
| 7 | Flexibility & efficiency | 3 | Great shortcuts; no additive selection/scale; no tool subset |
| 8 | Aesthetic & minimalist | 3 | Excellent, but menu/rail, moon well, clipped help |
| 9 | Error recovery | 3 | Typed errors, notices, recovery — no history labels |
| 10 | Help & documentation | 2 | Shortcuts sheet clipped at 1366×768; no tooltips |
| **Total** | | **27/40** | Top of “Acceptable”, one point from “Good”; every 2 is a naming/help/touch failure, not visual craft |

**Detector (Assessment B):** `impeccable detect --json src/ui` → exit 0, 15 advisories, 2 rules: 8 `design-system-radius` (11/15/18/22/12/5/6/24 px) and 7 `design-system-color` (`#f00…#f0f`, `#ccc`). All 7 colours are the picker’s **data** (hue/alpha gradients), not chrome; most radii are capsule/thumb geometry. Nothing here justifies a code change; add the three gradient rules to `.impeccable` ignores if the detector is kept.

**Cognitive load (checked):** the New dialog presents two fields, seven presets, a background select and two actions with no selected preset; the Document menu is **12 rows**; Layer actions 7; Export 5 scale + 3 actions. The phone options bar is **5 icon controls** with no tool name. These are the decision points that fail the ≤4 working-memory rule.

---

## Ranked findings

Every MUST is safe to ship now unless stated. “Current” means the 13:13 build.

### MUST 1 — The phone options bar hides the tool name and labels three advanced controls

**Evidence.** At 393×852 the options capsule contains only `− 1 px + | mirrorX mirrorY | pixel-perfect`; `.bar.ctx .tool-name` is `display:none` (`styles.ts:578`), the toggle labels are hidden (`styles.ts:570–571`), and there are **0 `role="tooltip"` nodes**. The Pixel-perfect control is a 44 px grey circle with a blue arc, no text (`cur-06-phone-first-run.png`, `cur-07-phone-dirty.png`). At 320 the Options popover is the fallback, but it still shows **“Pencil / 1 px” plus five icon-only buttons** (`cur-12-320-options.png`): the mirror pair are `class="icon"` with aria-only labels (`workspace.ts:811–816`), and the global `.app.ctx-icons button.toggle .label-text` rule (`styles.ts:570`) strips “Pixel-perfect” from the popover too. This is iteration-4 MUST 7, still not adopted (decision C3 collapses only on overlap).
**Why it matters.** The goal says the first five minutes must work without instructions. On the primary phone size the only words in the tool bar are “1 px”; a first-timer cannot name the active tool or the three advanced icons, and there is no tooltip path. (All five have accessible names; the problem is visible recognition, not screen readers.)
**Fix.**
- At `@container pe (max-width: 640px)` and `(pointer: coarse)`, **hide the mirror pair and Pixel-perfect from the bar**; keep `name(...)` and the size stepper.
- Put a 44 px **Options** button inside `.bar.ctx` (or move the existing `.options-more` into the bar) so the bar reads `Pencil · − 1 px + · Options`. The existing `openOptionsPopover()` already builds the full set; do not duplicate it.
- Render the popover with a `labelled` variant: `fillOptions(box, true)`; mirror rows get text “Mirror left–right”, “Mirror top–bottom”; Pixel-perfect gets a caption “Removes doubled corner pixels”. Add `data-advanced` to the three controls and scope the icon-only rule to `.bar.ctx` only: `.app.ctx-icons .bar.ctx button.toggle .label-text { display: none; }`.
- At 320 keep the existing full collapse; the same labelled popover serves it. Extend the device matrix to assert that every visible non-rail control on a coarse pointer has either visible text or a custom tooltip.
**Acceptance:** at 393 and 360 the bar shows “Pencil” (or Eraser/Fill/…), the size, and “Options”; opening Options shows six labelled rows; no control is icon-only without a name.

### MUST 2 — The first-run cue is missing at 1280×800 and 1024×768, and tells phone users to “drop an image”

**Evidence.** `.stage[data-art-room="low"] .start-hint { display:none }` (`styles.ts:257`). Measured `display:none` at **1280×800, 1024×768 and 900×700**; `block` at 1366×768, 1440×900 and 393×852 (`cur-03-1280-no-hint.png`). At 1280×800 the 640 px artboard leaves only 28 px below it, so the 12 px caption is hidden. At 393 the caption reads **“Draw anywhere · drop an image to open it”** (`cur-06-phone-first-run.png`) — drag-and-drop does not exist on touch.
**Why it matters.** 1280×800 is the logical size of a MacBook Air 13" and a very common embed; the only instruction disappears exactly there. On a phone the only instruction is impossible.
**Fix.**
- When `room < 40`, do **not** hide the hint; place it **on** the empty artboard’s lower edge with a small solid plate so it never competes for layout:
  ```css
  .stage[data-art-room="low"] .start-hint {
    display: block;
    top: calc(var(--pe-art-bottom) - 34px);
    padding: 3px 10px;
    border-radius: 999px;
    background: var(--pe-surface-solid);
    box-shadow: var(--pe-shadow);
    color: var(--pe-label-2);
    z-index: 2;
  }
  ```
  It already hides permanently on the first mark (`workspace.ts:475–487`), so it cannot cover art.
- Set the copy by input type and chrome: `matchMedia("(pointer: coarse)")` → **“Draw anywhere · Open… adds an image”**; `chrome !== "full"` → **“Draw anywhere”** (no menu to point at). Keep the desktop drop copy only when `chrome="full"` and a fine pointer.
- Add a device-matrix assertion that `.start-hint` is visible on a blank document at 1280×800, 1024×768, 393×852 and 320×560.

### MUST 3 — The phone colour sheet covers the artwork it exists to change, and loses the Primary/Secondary label

**Evidence.** At 393×852 the colour panel is **369×596 at y=244**, while the artboard is y≈222–563: only ~21 px of the artwork remains visible (`cur-08-phone-colours.png`; measured `box:[12,244,369,596]`). The latest compact rule hides `.targets .which` (`styles.ts:591`), so the sheet reads **“Done / Palette”** only — no “Primary”, no “Colour” title (`r5-47-phone-colours-current.png`). The two targets are distinguishable only by the blue selection ring.
**Why it matters.** Colour is the second action in the first five minutes; picking a colour while blind to the sprite defeats “the artwork is the interface”. Hiding “Primary” removes the only word that explains the two circles.
**Fix.**
- Cap the compact sheet at **60% of the host height** (`max-height: 60%`) and keep `.colors-body { overflow:auto; overscroll-behavior:contain; }`; at 393×852 this leaves ~110 px of artwork. Alternatively refit the artboard into the space above the sheet when it opens (remember and restore zoom/pan) — more code, better feel.
- Shorten the spectrum on compact to `96px` (the `@container pe (max-height:520px)` rule already does this; add width) and keep the palette, hue/alpha and hex above the fold.
- Restore the label at ≥360: change the hide rule to `@container pe (max-width: 340px) { .pop:has(.colors) .targets .which { display:none; } }`. At 393 there is 345 px of width: 44+44 targets + 44 swap + 44 Done + ~50 label = 226 px, so it fits. Add a **“Colour”** heading (13 px/600) as the first row if space allows; otherwise “Primary” serves as the title.
- Do not remove the Done button; it works and returns focus to the well (13:13 fix).

### MUST 4 — Layer opacity is unreachable on short hosts

**Evidence.** At 900×400, 1000×360, 393×393 and 320×320, `.layer-props` computes `display:none` (`styles.ts:360`, `@container pe (max-height:420px)`). The Layers panel is only **106 px tall at 900×400** and 118 px at 320×320, with one row; the hidden row still exists in the DOM (`input[type=range][aria-label="Layer opacity"]`) but has zero box. `openLayerMenu` (`workspace.ts:1734`) has no opacity item (`cur-13-900x400-layers.png`).
**Why it matters.** The goal says nothing becomes unreachable. A 900×400 embed is a documented size; a 320×320 embed is the minimum. A layer’s opacity is a basic layer property, and the row’s sub-line no longer shows 100%.
**Fix.** The guaranteed path is a new **“Opacity…”** row in Layer actions (`workspace.ts:1734`), opening a small dialog with the same `input[type=range]` and a value; it works at every size and needs no panel height. Additionally, remove the `max-height:420px` hide rule so the props row appears whenever the panel can fit it (at 900×400 that is 106→146 px, still inside the host); for a 320×320 host whose panel max-height is 122 px, keep the menu row as the fallback rather than clipping the list. Add a device-matrix assertion that the opacity control is reachable at every profile (either the row is visible or the menu row exists).

### MUST 5 — The shortcuts sheet loses the whole File section at 1366×768

**Evidence.** At 1366×768 the dialog is **744 px tall**, the sheet is 761 px, the last row’s bottom is **806 px**, the sticky Done bar starts at **690 px**: `clipped:true`; the “File” heading is visible at the bottom of the left column with **no New/Open/Save/Export rows** (`cur-17-shortcuts-1366.png`). At 1440×900 it fits (last row bottom 806 < actions 822). On a phone the sheet is **1583 px in one column** and needs a long scroll.
**Why it matters.** Help is the only place gestures/shortcuts are documented on touch and the only place a desktop user can discover the full key map. A permanently obscured section is worse than no section.
**Fix.** Add bottom padding equal to the sticky bar + gap: `.sheet { padding-bottom: 64px; }` (the actions are 65 px). Ensure the dialog body scrolls: it already has `overflow:auto`; add `scroll-padding-bottom: 72px` and `overscroll-behavior: contain`. Optionally cap the wide dialog at `max-height: calc(100% - 48px)` so it never ends flush with the viewport. Reduce height on desktop by hiding the “Touch” group when `(any-pointer:coarse)` is false (the code already does this at `workspace.ts:2083`; verify on the current build). Do not add a third column; two columns + scroll is enough.

### MUST 6 — “New frame” creates a copy; there is no blank frame

**Evidence.** The timeline `+` is `iconBtn("plus", "New frame", tip("New frame (copy of current)"), () => addFrame(true))` (`workspace.ts:258`), and `Alt+N` also calls `addFrame(true)` (`workspace.ts:605`). Drove it on the current build: frame 2’s thumbnail is byte-identical to frame 1 (`canvas:254` both; `cur-15-new-frame-copy.png`). The Frame actions menu has no “Duplicate frame”/“New empty frame” (`workspace.ts:1734–1746`).
**Why it matters.** A first-timer taps “New frame”, sees an identical frame, and cannot tell whether anything happened; then erases the old pose to draw the new one. Aseprite’s “New Frame” is blank and “Duplicate Frame” is the copy. This is a first-five-minutes animation failure.
**Fix.** Make the `+` and `Alt+N` add a **blank** frame: `addFrame(false)`, keep the aria-label “New frame”. Add **“Duplicate frame”** to the Frame actions menu calling `addFrame(true)` (and optionally `Shift+Alt+N`). Update the shortcut sheet’s “New frame” row only if the shortcut changes. Add a unit test asserting the new frame’s composite is empty when `duplicate=false` and identical when `true`.

### MUST 7 — Export scale is capped at 16 and the field can display a value the export does not use

**Evidence.** `const max = Math.max(1, Math.min(16, maxExportScale(...)))` (`workspace.ts:2002`). Typing `32` into Custom on a 32×32 document leaves the field at **32**, marks `aria-invalid=true`, and the output says **“512 × 512 px · up to 16× for this image”** — i.e. it will export 16× while the field says 32 (`r5-46-export-32-current.png`). The API accepts 1–64 and `maxExportScale` returns 64 for a 32×32 PNG; the UI’s 16 cap is arbitrary. A 16×16 icon cannot be exported at 32× (512 px) from the standalone UI.
**Why it matters.** Pixel-exact export is a core promise. A field that lies about the output is a trust bug; the 16 cap blocks a normal icon/avatar workflow.
**Fix.**
- Use `Math.min(64, maxExportScale(...))` for the Custom max; keep the 1×/2×/4×/8× presets.
- On `input`, do not clamp mid-typing; on `change`/blur, clamp to `[1, max]` and write the clamped value back. While the field is over max, set `aria-invalid="true"`, show the “up to N×” message, and **disable Download** (keep Copy disabled too) until valid. The output must always show the value that will be exported.
- Update `README.md` (“1–16×” → “1–64×”) and `public-api.md` if needed. Add an export test that types an over-max value and asserts the disabled state and the clamped output.

### MUST 8 — Misleading labels, including a destructive action called “Clear”

**Evidence.** `cur-09-phone-new.png` shows presets **`16², 24², 32², 48², 64², 128², 256²`** (`workspace.ts:1921`): `16²` mathematically equals 256, while the preset sets 16×16; no preset is shown selected though 32 matches the fields. The New dialog’s background option is **“Second colour”** (`workspace.ts:1922`); the Fill mode and Select mode both say **“Same colour”** (`workspace.ts:886, 916`); the selection trash’s accessible name is **“Clear selection (Delete)”** (`workspace.ts:930`) but it deletes pixels (Deselect is a separate close button). The shortcut sheet repeats “Same-colour select”, “Second colour” and **“Clear”** (`workspace.ts:2077–2078`).
**Why it matters.** `16²` is the first size a beginner sees; “Clear selection” is a destructive command a screen-reader user may read as “deselect”. The two “Same colour” modes mean different things (fill vs select) and both are ambiguous.
**Fix (one string pass, no layout):**
- `16²` → **“16 × 16”**, etc.; set `aria-pressed`/selected style on the preset matching the current W/H; consider keeping 16/32/64/128 and letting the fields cover 24/48/256 (NICE 15).
- “Second colour” → **“Secondary colour”** everywhere (New background, shortcut sheet, Eyedropper hint “Right-click picks the secondary colour”; hide the hint on coarse because there is no right-click).
- Fill “Same colour” → **“All matching”** (title already says “Fill every pixel of that colour”); Select “Same colour” → **“By colour”**; shortcut sheet “Same-colour select” → **“Select by colour”**.
- Selection trash `aria-label` → **“Delete pixels in selection (Delete)”**; shortcut sheet “Clear” → **“Delete pixels”**.
- “New sprite” / “Canvas size” / “document” / “image”: define “canvas” as the surface and “document” as the file in one place; do not use “image” for the document in UI copy.

### MUST 9 — The phone has no unsaved indicator

**Evidence.** After a real touch tap the document is `dirty:true`, the `aria-label` says “Document: Untitled (unsaved changes)”, but `.doc-btn .dot` computes `display:none` and `0 px` (`cur-07-phone-dirty.png`; `styles.ts:618` hides `.name`, `.dot` and `.dot[hidden]` below 440 px). The desktop dot is a 7 px label-3 dot; the phone shows only a file glyph + chevron.
**Why it matters.** A first-timer on a phone has no persistent evidence that the work is unsaved; closing prompts, but the state is invisible while working. The goal names “no lost work” and “visibility of system status”.
**Fix.** At ≤440 px, keep the slot but show a small badge between the glyph and the chevron: `.doc-btn { position:relative; } .doc-btn .dot { display:block !important; position:absolute; top:4px; right:24px; width:6px; height:6px; margin:0; visibility:hidden; } .doc-btn .dot:not([hidden]) { visibility:visible; }`; remove `.dot` from the `display:none !important` list. (If the button is narrower than 54 px, move `e.dirtyDot` inside the `.doc-glyph` span in `workspace.ts:143` and position it on the glyph instead.) Keep the aria-label. Add a device assertion: after one stroke, the dot is visible at 393 and 320.

### MUST 10 — The Document menu covers the tool rail on desktop

**Evidence.** At 1280×800 the menu is **x=26..246, y=63..467**; the rail is **x=12..66, y=208..592**; they overlap by 40×259 px and hide the pencil/eraser/fill/eyedropper tools (`cur-04-menu-rail-1280.png`). At 1440 the same 220 px menu overlaps the rail from y=208; only shape/select/move peek out. The menu is placed by `place()` at `workspace.ts:1404` (`left = clamp(r.left, 8, vw - width - 8)`).
**Why it matters.** Opening the app menu hides the primary tool column; the user must close the menu to see the tools. It reads as a popover collision, not a deliberate overlay. Apple menus may overlay a sidebar, but here the menu is narrower than the space beside it.
**Fix.** In `place()` for `placement !== "beside"`, if the app is non-compact and the pop would intersect the left rail, shift it right of the rail: `left = Math.max(left, rail.getBoundingClientRect().right - box.left + 8)`. At 1280 this moves the menu to x=74 and keeps all tools visible; at 393 the rail is a bottom dock, so gate on `this.app.clientWidth > 640` (or `!this.els.rail.matches(".rail-2col")`). Alternatively use `placement:"beside"` for the Document menu on non-compact hosts, but the below+shift keeps the menu under its button.

### MUST 11 — A strict CSP unstyles the whole component (and stretches it to 33 million px)

**Evidence.** With a host page served under `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; worker-src 'none'`, the shadow root still receives a `<style>` element, `root.styleSheets.length = 0`, computed background is transparent, and the `<pixel-editor>` box is **480×33,554,432** (`r5-29-embed-csp-strict.png`; console: “Applying inline style violates… style-src 'self'”). The embedding guide admits this as a known issue but requires `style-src 'unsafe-inline'` (`docs/guides/embedding.md:129`).
**Why it matters.** Enterprise/health/finance hosts commonly forbid `unsafe-inline`; an embeddable editor that requires it will be rejected at review. The 33 million px box also breaks the host layout, not just the editor.
**Fix.** Replace the injected `<style>` with a constructable stylesheet in `Workspace` (`workspace.ts:134, 269`):
```ts
let style: Node;
try {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(STYLES);
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  style = document.createComment("styles");
} catch {
  style = h("style", {}, STYLES); // old browser fallback
}
root.append(style, this.app);
```
`CSSStyleSheet.replaceSync` + `adoptedStyleSheets` are supported in current Chrome/Edge/Safari 16.4+/Firefox 101+, which the rest of the CSS already requires (`:has`, container queries). Add `:host { display:block; contain: layout; }` as a defensive belt so a stylesheet failure can never explode the host layout (do not use `contain: size`, which would collapse an auto-height host). Update `embedding.md` §CSP: no `style-src 'unsafe-inline'`; `worker-src blob:` is optional for GIF (the encoder falls back to the main thread), and `img-src blob: data:` is still needed. Test with the CSP harness in `research-cache/research/csp-test.mjs`.

### MUST 12 — Two embed contract bugs: `chrome="minimal"` hides the tool options, and `name` never repaints

**Evidence.**
- `chrome="minimal"` yields **1 visible float** (the rail) and `options: display:none` in the 480×400 embed (`r5-28-embed-minimal-480x400.png`; CSS `styles.ts:553`: `.app[data-chrome="minimal"] .bar { display:none }`). The options capsule *is* a `.bar`. A host that chooses minimal cannot reach mirror, pixel-perfect, fill mode or shape kind; the API has no setters for them (`EditorState` now reads `shapeKind`/`selectMode`, but there is no `setShapeKind`/`setMirror`). The guide says minimal is “no top bar”, which is not what happens.
- `el.setAttribute("name","Two")` after ready: `info.title` becomes **“Two”**, while `.doc-btn .name` and the aria-label stay **“One”** even after a theme change (`element.ts:156`; `research-cache/research/attr-test.mjs` output). The attribute is in `observedAttributes` and documented as the document title.
**Why it matters.** Both are silent contract violations. A host following the docs gets an editor with missing options or a stale title; the “drive it with the API” promise for `chrome="none"` is only partly true.
**Fix.**
- Minimal: keep the options capsule and hide only the document/panel bars: `.app[data-chrome="minimal"] .bar:not(.ctx) { display:none; }`. Update `embedding.md`/`public-api.md` to say minimal = canvas + tools + tool options + zoom. If the owner wants the stricter meaning, add an explicit `tools`/`settings` API and document the limitation; do not leave it ambiguous.
- `name`: add `Workspace.setTitle(title: string)` that sets `this.title`, `this.queueRender()` (and `this.opts.onChange?.()` only if renames should count as edits), then call it from `attributeChangedCallback`: `if (name === "name") this.ws.setTitle(value ?? "Untitled");`. Add an e2e test asserting bar text and `info.title` both change.
- Add a **`setSettings(partial)`** or explicit `setMirror({x,y})`, `setPixelPerfect(boolean)`, `setFillMode`, `setShape({kind,filled})` for `chrome="none"` hosts (NICE 13 if time).

### MUST 13 — The Apple Pencil hover preview stays on screen after the pen leaves

**Evidence.** Dispatch a `pointermove` with `pointerType:"pen"` over the canvas, then `pointerleave`; the 1 px preview square remains at the last cell. `r5-31-pen-hover.png` and `r5-32-pen-leave.png` are identical at the preview (13,13). Code: `on("pointerleave", (e) => { if (e.pointerType === "mouse" && this.drawingPointer === null) this.editor.setHover(null); })` (`viewport.ts:843`).
**Why it matters.** HIG *Apple Pencil and Scribble* says hover should help people predict the mark; a ghost mark that follows the pen out of the canvas is the opposite. It is also the kind of bug iPad artists notice immediately. The fix is one condition.
**Fix.** Clear hover for every pointer type when not drawing: `if (this.drawingPointer === null) this.editor.setHover(null);`. Add a Playwright test dispatching pen move + leave and asserting the canvas pixel at the last cell returns to the checker (or expose `data-hover`/a test hook). This also clears the preview after a touch stroke/eraser at the last cell.

---

### NICE 1 — The colour well still reads as a moon, not two colours

**Evidence.** `.well` is 40×40; `.a`/`.b` are **20×20**, at `left:6/top:7` and `right:6/bottom:7`, so they overlap **12 of 20 px (60%)**; measured `overlap:12` at 1440 (`cur-01-first-run-1440.png`, `r5-23-dark-first-run.png`, crop `r5-crop-well-dark.png`). In light the white secondary is a narrow crescent on white; in dark it is a white crescent. This is iteration-4 F4’s “less overlap” intent not fully landed.
**Fix.** 18 px swatches with 4 px overlap: `.well .a,.well .b { width:18px; height:18px; } .well .a { left:4px; top:7px; } .well .b { right:4px; bottom:7px; }` and make the secondary ring 1 px (`outline: 1px solid var(--pe-separator)`). Compact/rail variant: 15 px swatches at `left/right:3px`, `top/bottom:calc(50% - 7px)`; the well is 32×32 there. Check at 1× and 2×: each swatch should read as a full colour, not a shadow.

### NICE 2 — “Copy image” wraps to two lines on a 393 phone export dialog

**Evidence.** At 393 the actions row is Cancel 74 + **“Copy image” 102 × 32 with a two-line label** + Download (`cur-10-phone-export.png`). The label fits neither the button nor the row.
**Fix.** Use **“Copy”** everywhere (or “Copy frame” only when there are multiple frames), with `aria-label="Copy image to clipboard"`; keep Cancel/Download unchanged. This also reduces the action row to two text buttons + one primary, closer to the HIG.

### NICE 3 — No custom tooltips anywhere; native `title` is the only help

**Evidence.** 38 `title` attributes, **0 `role="tooltip"` after 1.2 s hover**, and on touch no title at all (Assessment B; `cur-06`). The rail, zoom, timeline transport, mirror pair and layer actions are icon-only. The goals name tooltips explicitly; the HIG asks for name + shortcut and a touch equivalent.
**Fix.** A 40-line primitive: show a `role="tooltip"` bubble at 12 px/500 on `--pe-surface-solid`, 6 px radius, 500 ms auto-hide, after 300 ms on `(hover:hover)`; content = label + right-aligned `<kbd>` from the same table as the shortcut sheet. On coarse, bind `pointerdown` + 500 ms hold, cancel on move > 6 px. Apply to `.rail button`, `.zoombar button`, `.timeline button`, `.layer button.icon`, `.panel header button`. Remove the raw `title` attributes once the custom tooltip exists (they double-show on desktop). If MUST 1 lands, the critical advanced controls already have text; this is the remaining polish.

### NICE 4 — Selection cannot be added to or subtracted from

**Evidence.** `Selection.rect()` always replaces; `pointerDown` passes `shift` to the wand as “global” but the rectangle path ignores it; `Selection` has no union/subtract (`core/selection.ts`). Aseprite/Photoshop convention is Shift-add, Alt-subtract. The `Select` capsule only offers Rectangle / Same colour.
**Fix.** Add `Selection.union(other)`/`subtract(other)` (mask OR/AND-NOT via `fromMask`); in `Editor.pointerDown` for the select tool, when `input.shift`/`input.alt` and a selection exists, combine instead of replace; announce “Added to selection / Subtracted from selection” and keep the marching ants. This is ~50 lines and makes the selection tool feel professional. Add a Playwright test: rect A, Shift-rect B, selection area = union.

### NICE 5 — No image scale and no selection scale (the largest pro gap)

**Evidence.** `Canvas size` says **“Pixels are never scaled.”** (`workspace.ts:1971`); `doc.resize` only crops/extends; `Editor.transform` supports only flipH/flipV/rotate `editor.ts:747`. `scaleNearest` already exists (`core/selection.ts:122`) but is unused by the editor. Aseprite has *Sprite > Sprite Size*; Sprite Lab advertises selections “moved, scaled, rotated and flipped”.
**Fix (future, but the highest-value feature left).** Add `PixelDocument.scale(w,h)` that runs `scaleNearest` over every cel, updates document dimensions, clears selection/floating, and commits **one** history command. Add Document ▸ **Image size…** (under Canvas size) with Width/Height and a caption “Resamples pixels with nearest neighbour”; warn when scaling down. For a selection, add **Scale…** to the Select options: lift to floating, `scaleNearest` by a factor 0.25–8, keep the floating Done/Cancel flow. Test 16→64→16 and undo/redo. This is too large for the last iteration unless the engine work is already done; record it as the next milestone’s first feature.

### NICE 6 — Palette lock, recent colours, and an offline Lospec path

**Evidence.** No palette lock (`Palette` menu: load/save/colours used/default); no recent strip; the Lospec endpoint is CORS-open but the editor deliberately makes no network requests (iteration-4 F7). Competitors: Gribble “palette lock”, Pixel Artistry “lock your brush to your active palette”, Pixquare “Colour palette from Lospec”.
**Fix.** Palette menu ▸ checkable **“Lock to palette”**; on primary/secondary commit, snap to the nearest palette entry (CIE76 in sRGB), show a small lock beside “Palette”; keep editing swatches free. Add a **Recent** row of the last 8 committed colours above the grid (20 px swatches on a fill-2 plate). For Lospec, add **“Paste colours…”** accepting a hex list or a Lospec `.hex` export (no network); keep the `.hex`/`.gpl` file path.

### NICE 7 — No dither brush (and no outline tool)

**Evidence.** Only square/round tips (`workspace.ts:840–846`). Resprite advertises “dithering patterns”; Gribble “dither gradient”; Simple Pixel Art Editor has a “dither” tip; Aseprite community *Auto-outline layer setting* (2026-08-11).
**Fix.** When `size ≥ 2`, add a third tip **Dither** to the Tip segmented control: a 2×2 checker footprint, painted at the current primary; no new panel, one extra segment. For outline, a **Layer actions ▸ Outline…** with 1 px and a colour (primary/secondary) that expands the layer’s opaque silhouette; if that is too large, defer.

### NICE 8 — Frame tags and sprite-sheet columns/JSON

**Evidence.** Frames have duration but no tags; Export has PNG/GIF/sheet but no columns control and no metadata. Simple Pixel Art Editor exports Godot/Tiled; Sprite Lab exports a sheet + Aseprite JSON; game-dev checklists ask for both. Aseprite’s tags are a headline animation feature.
**Fix.** Add optional frame tags (name, from, to, direction) to the project format and a compact tag row in the timeline; export tags in the JSON. In the Export dialog, when format is sprite sheet, add a **Columns** stepper (1…frames, default `sheetColumns`) and a **Metadata (.json)** checkbox that downloads `{ image, frameWidth, frameHeight, columns, frames:[{index,duration,tag}] }` next to the PNG. Keep the one-screen dialog by putting them on the Size row’s spare column.

### NICE 9 — No sprite-sheet import or tiled preview

**Evidence.** `open()` decodes a single image into one layer; no sheet slicing. Sprite Lab imports sheets and splits frames; Pixaki/Pixquare/Aseprite have tiled preview. Piskel users migrating need both.
**Fix.** Import dialog: if the image is wider/taller than the requested frame size, offer **“Split into frames”** with columns/rows, frame size, and whether to read an Aseprite JSON alongside. Tiled preview: a View toggle that draws a 3×3 repeat of the artboard at 35% opacity around it (canvas draw only, no DOM), off by default. Both are future work; do not add UI until sheet import ships.

### NICE 10 — The 320 dock breaks the 12 px rhythm

**Evidence.** At 320×560 the rail is **314 px wide at x=3** (`cur-11-320.png`); every other group is 12 px from the edge. At 360 it is 314 at x=23. The cause is `@container pe (max-width:360px)` which switches the rail to `left:var(--pe-safe-l); right:var(--pe-safe-r)` with a 4 px max-width (it4 NICE 2). At **280** the new single-tool dock (`tools-collapsed`) does this correctly: rail 50×50 at x=12, one tool + Options; that pattern is the fix.
**Fix.** Keep the 12 px inset and wrap 4+3 with 42–44 px tools, or split into two capsules (drawing / selection + colour). At 320, 7×40 + 12 padding = 292 < 296, so 40 px tools fit with the rhythm; 40 px is still above the 24 px WCAG minimum and close to Apple’s 44 (use 44 for the first row and 40 for the second if needed). Add a device assertion `rail.x >= 11.5`.

### NICE 11 — Grid, rulers, actual size and focus mode have no touch path

**Evidence.** The View menu is anchored to the zoom capsule, which is hidden on coarse pointers under 640 px (`styles.ts:613`). Grid/rulers/actual size/focus mode have no Document menu row and no on-screen control; only keyboard shortcuts. Onion skin is reachable via Frame actions, so the animation case is covered.
**Fix.** Add a **View** section to the Document menu on coarse pointers: “Show pixel grid”, “Show rulers”, “Actual size”, “Focus mode”. Two rows are enough; the menu is already long, so group them after “Fit to window”. Announce the grid/ruler state.

### NICE 12 — Undo/redo rows do not say what they will undo

**Evidence.** The button `title` updates from `history.undoLabel` (`workspace.ts:741`), but the Document menu rows are static “Undo”/“Redo” (`workspace.ts:1507–1508`) and the buttons’ `aria-label` is static “Undo”/“Redo”. HIG *Undo and Redo*: “you can modify the menu item labels to identify the result… Undo Typing or Redo Bold.”
**Fix.** Build the rows from `doc.history.undoLabel`/`redoLabel` (`Undo ${label}` / `Redo ${label}`), and update the buttons’ `aria-label` in `render()` (keep the visible icon-only button). Use the same labels in the live announcement. This is a two-string change with real error-recovery value.

### NICE 13 — No tool subset, no programmatic zoom, no scaled save

**Evidence.** `PixelEditorOptions` has `chrome`, `saveButton`, `projectDownload`; no `tools`. Filerobot’s #317/#270/#289 and Pintura’s `setPlugins`/`removeNode` show that hosts want to control the surface. `element.ts` exposes `setTool/setColor/setBrushSize` but no `setZoom/fit`; `SaveResult.png` is always 1×.
**Fix.** Add `tools?: ToolId[]` (default all): render only those rail buttons, ignore their shortcuts, and keep `setTool` working for hidden tools (or throw a typed error — document it). Add `setZoom(z)`/`fit()` and an optional `saveScale` (1–64) passed to `exportImage` in the save path. Keep the API surface small: one options object, three methods, typed errors, docs + tests. This is NICE for the last iteration; a `tools` option is the single most-requested embed control in the market.

### NICE 14 — The tab title never carries the document

**Evidence.** `document.title` is never set in `src/` or `app/main.ts`; the tab is always “Pixel Editor”. A pro with several sprites in tabs cannot tell them apart. HIG: the document, not the app, is the title.
**Fix.** In `app/main.ts`, set `document.title = \`${title}${dirty ? " — Edited" : ""} · Pixel Editor\`` on `ready`, `documentchange`, `dirtychange` and rename. Leave the embed alone (the host owns its tab). This is five lines.

### NICE 15 — The New dialog has 7 presets and no selected state

**Evidence.** `cur-09-phone-new.png`: 7 chips (5+2 ragged), none marked selected though 32 matches the fields; the title says “New sprite”, the fields say “Size”, and the background adds a third decision. The HIG working-memory rule and A’s cognitive-load check both flag it.
**Fix.** Keep **16/32/64/128** as four presets (the fields cover 24/48/256), mark the one matching the current W/H with `aria-pressed` and the selected style, and put the presets in a full-width row. This removes three chips and the ragged second row. The `16²` label fix is MUST 8.

### NICE 16 — Pixel-perfect is on by default and explained nowhere

**Evidence.** On by default (`settings.pixelPerfect`), unlabelled at ≤640, and its only explanation is the name. Aseprite defaults its freehand algorithm off and exposes it per tool; a beginner can change line quality without knowing why. It4 NICE 4 still stands.
**Fix.** Either default it off (Aseprite parity) or keep it on for 1 px only and put a one-line caption in the Options popover: “Pixel-perfect — removes doubled corner pixels.” Add `aria-describedby`. Do not add a separate help page.

### NICE 17 — No 4K/UI-scale escape hatch

**Evidence.** At 3840×2160 DPR 1 the chrome is 13 px/32 px (Aseprite’s most persistent complaint; community request for 125/150% scaling, 2026-03-05). The app scales with CSS pixels, so it is legible but small.
**Fix.** Add `--pe-ui-scale: 1` and derive `--pe-ctl`, `--pe-tool`, type sizes and insets from it; set `1.25` under `@container pe (min-width:3000px) and (pointer:fine)`; document it in `embedding.md`. Verify the three top groups and the compact dock at 1.25 (they grow ~25%; the measured layout should shed buttons as it already does).

### NICE 18 — One name for the animation panel

**Evidence.** The bar says **Animate**, the Document menu says **Show/Hide timeline**, the shortcut sheet says **Animation**; A’s consistency score is 2 partly for this. The film-strip glyph saves it, but a first-timer translates three nouns.
**Fix.** Pick one. “Timeline” is the standard noun and matches the icon; “Animate” is friendlier. Recommendation: bar **Animate**, menu **Show animation / Hide animation**, sheet **Animation** (verb + noun consistent), or switch all three to **Timeline**. Do it in one string pass.

### NICE 19 — Hue/alpha are 28 px visual targets, not the promised 44 px boxes

**Evidence.** At 393 `.hue`/`.alpha` are 332×28; the 44 px target is an `::before { inset:-8px 0 }` pseudo-element, and the alpha’s top pseudo overlaps the hue’s bottom (`styles.ts:153–155`; measured `top6:hue`, `bottom6:alpha`). It is usable but not the 44 px box iteration-4 D8 promised.
**Fix.** Make the strips 44 px tall on coarse (keep the 28 px visual track inside a 44 px row with padding), or add 8 px of gap between them so each target has a full 44 px band. Keep the 24 px knob. Add a target-size assertion that includes pseudo-element hit areas, not just the visible box.

### NICE 20 — Docs and examples drift from the code

**Evidence.** `public-api.md:72` lists `getState()` as `{tool, primary, secondary, brushSize, mirrorX, mirrorY}` — the code now also returns `shapeKind` and `selectMode` (`types.ts:76–82`). `types.ts` says `ExportOptions.columns` defaults to “all frames in one row”, while `sheetColumns` uses a near-square grid. `README.md:18` says “1-16x” while the API accepts 64. `README.md:17` says “load/save .hex and GIMP .gpl” but only `.hex` is saved. `embedding.md:129` says “no workers” and requires `style-src 'unsafe-inline'` (both need changing with MUST 11). `examples/static-site/` expects a copied `vendor/pixel-editor/` folder and 404s when opened from `/examples/`.
**Fix.** One docs pass: `getState` shape, columns default, export range, palette save wording, CSP (no unsafe-inline; optional `worker-src blob:`), `minimal` semantics, `name` after ready. Add a tiny `examples/static-site/vendor` note or a `serve` script so the no-build example runs from the repo root; the integration suite already tests the copied form.

---

## Proposed removals (simplicity first)

1. **Remove the mirror pair and Pixel-perfect from the compact tool bar.** They move into the labelled Options popover (−3 controls at ≤640; restores the tool name). MUST 1.
2. **Remove the third “Copy image” action from the export action row on compact.** Shorten to “Copy” (or move it beside File name) so the row is Cancel + Copy + Download with no wrap. NICE 2.
3. **Remove three of the seven New presets** (keep 16/32/64/128) and add a selected state; the fields cover the rest. NICE 15.
4. **Remove the instructional Eyedropper hint** (“Right-click picks the second colour”), especially on touch where it is impossible; put it in the tooltip/help. MUST 8.
5. **Remove the duplicated “Animate/Timeline” noun**; one name in bar, menu and sheet. NICE 18.
6. **Remove the `max-height:420px` opacity hide rule** and add an **“Opacity…”** row to Layer actions as the guaranteed path, rather than adding a second opacity slider to the panel. MUST 4.
7. **Do not add this round:** filters, text, AI, reference images, tilemap layers, custom brushes, accounts, cloud, timelapse, multi-language, a second theme. Each is real in a competitor and each breaks “fewer, better” at this size.

---

## Red-team of iteration 3 and 4 decisions

| Decision | Verdict on the 13:13 build | Evidence |
|---|---|---|
| **it3 B3** colour well moves to the trailing bar on compact | **Holds functionally, but the well is 770 px from the pencil and still a moon** | `cur-06`, `cur-01`; overlap 12/20 |
| **it3 C3** options collapse only when they overflow | **Rejected.** It fits, but at 393/360 the tool name and labels are gone; fitting ≠ understandable | `styles.ts:578`, `cur-06`, `cur-12` |
| **it3 B2** 2-column rail on short hosts | **Holds**; 900×400 is clean and the matte gutters are symmetric | `cur-13` |
| **it3 E5** selected layer uses a tint, not solid blue | **Holds**; both themes use `rgba(10,132,255,.22)`. `DESIGN.md:172` still says deep blue — doc drift | measured; `r5-33` |
| **it4 C6** phone colour popover becomes a bottom sheet | **Holds as a sheet, but it covers ~94% of the artwork and loses “Primary”** | `cur-08`, `r5-47` |
| **it4 F4** colour well less overlap, outlined secondary | **Partially regressed**: 20 px swatches still overlap 12 px; the outline is 0.5 px | `styles.ts:305–310` |
| **it4 F6** keep advanced options on the phone bar (rejected in it4) | **Re-raise.** The bar fits but is unreadable; move them to the labelled Options popover | `cur-06`, `cur-12` |
| **it4 D9** quiet first-run cue under the artboard | **Fails at 1280×800/1024×768** (`display:none`) and says “drop” on touch | `cur-03`, `cur-06` |
| **it4 D2** one “on” style (fill + accent glyph) | **Partially.** The selected tool is blue fill + white; Pixel-perfect is grey fill + blue, which reads disabled. Consider `accent-tint` + `accent` for binary toggles, or a switch | `cur-06` |
| **it4** shortcuts sheet fits and is two columns | **Fails at 1366×768**; File section hidden behind Done | `cur-17-shortcuts-1366.png` |
| **it4** export scale presets + Cancel | **Holds at 1×/2×/4×/8×; the 16 cap and the typed/clamped mismatch are new defects** | `r5-46` |
| **it4** alpha lock | **Holds** | `src/editor`, Layer actions |
| **it4 F7** no network Lospec import | **Holds (privacy); add offline paste** | §NICE 6 |
| **it4** native `title` is enough | **Rejected for touch**: 0 tooltips on coarse, three icon-only advanced controls | Assessment B, `cur-06` |
| **it4** mirror glyphs swapped | **Holds** (cropped icons show vertical axis on “left and right”) | `r5-crop-ctx.png` |
| **it4** `setTool` aliases | **Holds**; `getState` now exposes shapeKind/selectMode | `api-test.mjs` |
| **it4** “no image scale” / “no selection scale” | **Still missing**; the largest capability gap | `Canvas size` copy; `editor.ts:747` |
| **it4** 320 min removed | **Holds**; the 320 dock is 3 px from the edge | `cur-11` |
| **it4** phone colour sheet Done | **Holds**, focus returns to the well | `workspace.ts:1601–1604` |
| **it4** touch help (Gestures & shortcuts) | **Holds**; Touch group appears on coarse | Document menu |

**A note on a false alarm.** I initially measured the artboard as 33 px right of centre at every desktop size and planned a MUST. Measuring the visible matte instead of the host shows **symmetric gutters** (367/367 at 1440, 303/303 at 852×393, 26/26 at 393): the fit is centring in the area the chrome leaves, which is correct for a floating studio. Do not “fix” it to host-centred; that would make the matte asymmetric.

---

## Future work (not this iteration)

These are real competitor features. Each is recorded with a reason, not silently dropped.

1. **Image scale + selection scale** — biggest pro gap; needs engine work across layers/frames and one history command (NICE 5).
2. **Additive/subtractive selection** — cheap (~50 lines), high pro credibility (NICE 4).
3. **Palette lock + recent colours + offline Lospec paste** — small, high workflow value (NICE 6).
4. **Frame tags, sheet columns/JSON, sheet import** — game-asset basics (NICE 8–9).
5. **Dither tip + outline** — time savers; one segment/one menu row (NICE 7).
6. **Tiled preview** — tileset workflow (NICE 9).
7. **Tool subset API, programmatic zoom, scaled save** — embed control (NICE 13).
8. **4K UI scale** — accessibility/comfort on dense displays (NICE 17).
9. **Aseprite/PSD import** — deliberately excluded by PRODUCT; revisit only if the audience asks.

---

## Sources

All accessed **2026-11-22** unless a publication/update date is given.

**Pixel-art practice and competitors**
- the-pixel.art, *The Best Pixel Art Editors in 2026* (updated **2026-11-15**): Aseprite default, “indexed color first-class”, frame tags, Piskel “gentlest on-ramp” — https://the-pixel.art/articles/best-pixel-art-editors/
- Lospec, *Pixel Art Editors* directory (live; Piskel marked **Abandoned**; Simple Pixel Art Editor, Sprite Lab, Gribble, Resprite entries): https://lospec.com/software/medium:pixel-art/category:editors
  - Lospec Pixel Editor: “no longer in development” — https://lospec.com/software/lospec-pixel-editor
  - Lospec palette API (JSON/CSV, CORS-open): https://lospec.com/palettes/api
- iTechGuides, *Pixquare review* (updated **2026-10**): indexed colour, tilemaps, reference layers, linked cels, tags, sheet layouts — https://itechguides.com/products/pixquare/review
- Pixquare features/testimonials — https://pixquare.art/ ; https://pixquare.art/testomonials
- Procreate Handbook, *Transform / Interpolation* (Nearest Neighbor): https://help.procreate.com/procreate/handbook/transform/transform-interpolate
- r/ProCreate, *Pixel Art and Exporting Files Help* / *Using Procreate for pixel art* (nearest neighbour, grid, export struggles): https://www.reddit.com/r/ProCreate/comments/1m2d2zl/pixel_art_and_exporting_files_help/ ; https://www.reddit.com/r/ProCreate/comments/1906o6l/using_procreate_for_pixel_art/
- Pixilart forum, *Lost my progress* (autosave/save trust): https://www.pixilart.com/forum/discussions/lost-my-progress-8360
- Piskel (site and README; “best used in a desktop browser and in landscape”): https://www.piskelapp.com/
- Aseprite GitHub issues, open, sorted by reactions (API, accessed 2026-11-22): **#977 Tilemap editor 192 👍**, **#459 Mask Layers + Transparent Pixel Lock 65 👍 (updated 2026-10-27)**, #720 Isometric 45, #70 Audio 28, #3448 Wayland 26, #1437 Free distort 24, #721 Slice 22, #246 APNG 22, #1320 Draw on playback 21, #1321 Reference layer 18, #2524 Grid spacing 18, #175 Brush shapes 18, #1403 Extensions 17, #1499 Palette utilities 17 — https://github.com/aseprite/aseprite/issues
- Aseprite Community, *Features* (order=votes): *Auto-outline layer setting* (2026-08-11), *Collapse Tags* (2026-07-15), *125% or 150% Screen/UI Scaling* (2026-03-05), *Easy Palette Groups* (2025-06-29), *Layer mask* (2026-08-19), *Linked cels* (2026-03-01) — https://community.aseprite.org/c/features/7?order=votes
- Pixelorama issues, open (API): *Snap broken* #1062, *reference image UX* #1408 (2025-12-23), *mirrored selection* #1215, *copy-paste to other programs* #759 — https://github.com/Orama-Interactive/Pixelorama/issues
- Piskel issues, open (API): *modernization* #1246 (2026-04-04), *hide individual layers* #1181 (2025-05-26), *iPad Safari unsupported* #1138, *no transparency options* #1301 (2026-10-22) — https://github.com/piskelapp/piskel/issues

**Embed SDKs**
- Filerobot open issues (API): *Control tools that are shown* #317, *custom tabs and tools* #270, *Change Layout* #289, *Initial scaling/quality* #454 — https://github.com/scaleflex/filerobot-image-editor/issues
- Pintura Image Editor v8 docs: `willRenderToolbar`, `createNode`/`appendNode`/`removeNode`/`updateNode`, `setPlugins`, `overlayEditor` limits (crop only; menu/presets disabled) — https://pqina.nl/pintura/docs/v8/api/exports ; https://pqina.nl/pintura/docs/v8/customization/add-components
- Orshot, *Image Editor SDKs Compared* (published 2026-01-15, updated **2026-10-10**): 195–331 KB gzip, 0.30–0.83 s first canvas, TUI archived — https://orshot.com/blog/image-editor-sdk
- TUI Image Editor (archived): https://github.com/nhn/tui.image-editor

**Apple / platform**
- HIG *Undo and Redo* (copyright 2026; “modify the menu item labels to identify the result… Undo Typing or Redo Bold”): https://developer.apple.com/design/human-interface-guidelines/undo-and-redo
- HIG *Apple Pencil and Scribble* (hover guidance; change log 2024-05-07, hover 2022-11-03): https://developer.apple.com/design/human-interface-guidelines/apple-pencil-and-scribble
- HIG *Toolbars*, *Popovers*, *Buttons*, *Accessibility*, *Typography*, *Color*, *Materials* (2025-09-09 to 2025-12-16 summaries in `docs/research/apple-design-research.md` §2): https://developer.apple.com/design/human-interface-guidelines/toolbars
- Apple, *What’s new* (Apple Pencil hover addition) — https://developer.apple.com/design/whats-new
- MacRumors, *All the Liquid Glass Changes in macOS Golden Gate* (2026-06-09): more opaque glass, edge-to-edge sidebars, less rounding — https://www.macrumors.com/2026/06/09/macos-golden-gate-liquid-glass/
- WCAG 2.2 *Target Size (Minimum)* 2.5.8 (24 px) and *Contrast (Minimum)* 1.4.3 (4.5:1): https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html ; https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html

**Tooling**
- Playwright 1.65 / Chromium 159 (DPR 1–3); scripts under `research-cache/research/` (`measure`, `interactions`, `reverify`, `export-now`, `csp-test`, `attr-test`, `hover-test`, `short-layers`, `frame-copy`, `canonical`).
- Impeccable detector (`detect --json src/ui`) and dual-agent critique; screenshots under `docs/iterations/iteration-5/shots/research/`.

---

## Summary

1. Audited `HEAD 2d368b1` + working tree on the **13:13** build; three earlier findings were already fixed by concurrent changes and removed. All remaining findings re-verified.
2. **MUST 1:** at 393 the options bar has no tool name and three icon-only advanced controls; the 320 Options popover is also icon-only. Move the advanced three into a labelled Options popover.
3. **MUST 2/3/9:** the first-run cue is missing at **1280×800/1024×768** and says “drop” on touch; the phone colour sheet hides 94% of the art and loses “Primary”; the phone has no unsaved dot.
4. **MUST 4/5/6:** opacity is unreachable on short hosts; the shortcuts sheet hides the File section at 1366×768; “New frame” silently duplicates.
5. **MUST 7/8:** the export field can display 32 while exporting 16 and caps at 16×; “16²”, “Second colour”, two “Same colour”s and “Clear selection” mislabel the first five minutes.
6. **MUST 10/11/12/13:** the Document menu covers the tool rail; a strict CSP unstyles the component to 33,554,432 px; `chrome="minimal"` hides the tool options; the `name` attribute never repaints; the Pencil hover preview never clears.
7. **NICE:** moon-shaped colour well, “Copy image” wrap, no tooltips, no additive selection, no image/selection scale, no palette lock/recent, no dither, no tags/sheet JSON/import, 320 dock rhythm, no touch View menu, no undo history labels, no tool subset, no tab title, docs drift.
8. **Holds:** the matte is optically centred (367/367 gutters) — do not “fix” it; two-column rail, tinted layer row, alpha lock, mirror glyphs, touch help, Done sheet, 44 px buttons, focus rings, console-clean.
9. **Future (largest first):** image scale, additive selection, palette lock/recent, frame tags/sheet JSON/import, dither/outline, tiled preview, tool subset API, 4K UI scale.
10. **Score:** Impeccable 27/40 (top of Acceptable); every 2 is naming/help/touch, not visual craft. The desktop is close to excellent; the phone is one labelled Options popover and one shorter colour sheet away from it.

