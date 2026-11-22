# Iteration 5: QA and devices (final iteration)

Author: QA and devices (fresh eyes). Date: 2026-11-22. Port 4504. Build: `dist-app/` at HEAD `2b13411`.

## How it was tested

The throwaway scripts are in `research-cache/qa5/`.

| Script | What it covers |
|---|---|
| `matrix.mjs` | 21 new profiles × Chromium and WebKit: layout, popovers, dialogs, the Layers panel, target sizes, and reachability via `elementFromPoint` |
| `p2.mjs` | Short-host Layers before and after an injected fix; 280 px collisions; announcements; keyboard selection; transparency lock; same-frame repaint during resize (Chromium and WebKit); dialogs on touch and short hosts (both engines); the wheel and trackpad heuristics; forced colours; the compact Options popover |
| `p3.mjs`, `p4.mjs` | Re-checks of the announcements, the first Enter on the canvas, and the 280 px fix |
| `input.mjs` | CDP touch: pinch, two-finger pan, a staggered second finger, three fingers, pen with a palm, pen hover |
| `a11y.mjs` | axe (WCAG 2.2 AA plus best-practice) in light, dark and `prefers-contrast: more`; tab order; reduced motion; forced colours |
| `kbd.mjs` | Focus return from menus and dialogs |

**New profiles** (CSS px @ density):

| Group | Profiles |
|---|---|
| Embeds | 280×280 @2 (fine) and @3 (coarse); 1024×320 |
| Phones | 320×480 and 480×320; 393×852 and 852×393 @3; 360×780 @3 |
| Galaxy Fold | Folded 344×882 and 882×344 @2.625; open 882×1104 and 1104×882 |
| iPad | Split view 507×1024 and 694×768; iPad mini 744×1133; iPad Pro 1366×1024 |
| Desktop | 2560×1080 and 3440×1440 ultrawide; 1080×1920 portrait; 1280×800 @2; 1440×900 @3 |

I also ran the existing device suite, `test/devices/devices.spec.ts` (copied to `research-cache/qa5/devices.config.ts` because a teammate held port 4320). It ran in Chromium, WebKit and Firefox with **retries: 0**: 234 passed, 30 skipped, 0 flaky.

The Impeccable `adapt` playbook was run on `src/ui/workspace.ts`, analysis only. Its rule "Fixed widths with max-width constraints (don't stretch to 4K)" feeds finding 9. Its rules on 44 px touch targets and thumb reach are what the checks below measure.

Screenshots are in `shots/qa/` (11 images).

## Iteration-4 fixes: verified as holding

| Fix | Result | Evidence |
|---|---|---|
| A4 palm rejection | **Holds** | Pen stroke with a palm landing mid-stroke: 7 px painted, the same as pen only (`input.mjs`) |
| A4 three fingers, staggered pinch | **Holds** | 0 px painted, Undo stays disabled |
| Pinch and two-finger pan | **Holds** | Zoom 40→128, pan moves 160 px, 0 px painted |
| C1 same-frame resize repaint | **Holds** | A `ResizeObserver` registered after the editor's saw `data-view` match the new backing size on every resize: 6/6 in Chromium, 5/5 in WebKit (rotations, split view, 1024×320, 320×480). No blank frame. |
| C3 compact Options collapse | **Holds** | At 320×480 coarse, a 304×150 popover inside the box, all 5 controls 44×44. Phone widths of 360 and up show the bar. |
| C4 short-host Layers | **Does not hold**: see finding 1 | |
| C5 WebKit dialog clamping | **Holds** | At 800×200 and 280×280 in WebKit, the Export, New and Canvas size dialogs clamp to the box, scroll, keep the actions visible, and `.app.scrollTop` stays 0 |
| F2 44 px dialog targets | **Holds** | 0 controls under 44 px in Export, New or Canvas size at 390×844 and 280×280 coarse, in either engine |
| A7 keyboard selection | **Holds**, with a first-press gap (finding 3) | Arrow, Enter: "Start at 18, 18. Move and press Enter to finish." |
| E1 announcements | **Holds** for tools and undo/redo | "Eraser", "Pencil", "Undid Draw". Gaps are in findings 4–5. |
| F9 transparency lock | **Holds** | A row painted across transparent pixels stays at 0 alpha; the row across opaque pixels changes 20/20. The row says "Transparency locked". |
| Reduced motion and transparency | **Holds** | `--pe-dur: 0ms`, no running animations; the styles contain `prefers-reduced-transparency` |
| Device matrix | **Holds** at retries 0 | 21 new profiles: no float leaves the box, overlaps another or covers the art, and every coarse target is at least 44 px, **except at 280×280 coarse** (finding 2) |

---

## Ranked findings (by user impact)

### 1. MUST: on every host 420 px tall or less, the Layers panel spills its rows over the Options button and the dock

This affects phone landscape, Galaxy Fold folded landscape, wide-but-short embeds and small embeds.

**Evidence** (`p2.mjs` A; `shots/qa/chromium-phone-480x320-panels.png`, `A-layers-852x393-before.png`, `chromium-embed-280x280-panels.png`).

The panel's content is taller than its box (`scrollHeight − clientHeight`) at every profile tested. The layer row and the Opacity row are painted outside the panel's rounded rectangle, on top of the Options button and the dock:

| Host | Panel box (px) | Content overflow |
|---|---|---|
| 480×320 | 80–178 | **77 px** |
| 280×280 | 68–154 | **65 px** |
| 1024×320 | | 19 px |
| 852×393 (393×852 phone in landscape) | | 6 px |

The matrix also reports that the second layer cannot be reached on 480×320, 852×393, 882×344 and 1024×320. At 280×280, **every tool is unreachable** while the panel is open.

**Cause 1: a cascade-order bug.** In `src/ui/styles.ts`, line 356 hides the opacity row, and line 357 re-shows it:

```css
@container pe (max-height: 420px) { .layer-props { display: none; } }   /* line 356 */
.layer-props { flex: none; display: flex; … }                            /* line 357 wins: same specificity, later */
```

`@container` adds no specificity, so the later rule wins ([MDN, Introduction to the CSS cascade](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_cascade/Cascade), read 2026-11-22). The measured `display` of `.layer-props` at 480×320 is `flex`. Iteration 4's C4 therefore never took effect.

**Cause 2: the compact `max-height` formula is fixed.** In `styles.ts` line 574, `calc(100% − (gap×5 + ctl×2 + tool + 30px))` gives 98 px at 480×320. The header (56 px) plus one row (56 px `min-height`) does not fit, even though the dock starts at y=254 and leaves about 160 px. With the cascade fix injected, the overflow is still **16 px** at 480×320 and 280×280 (`A-layers-480x320-fixed.png`: the row's lower edge pokes out of the panel). At 1024×320 and 852×393 it drops to 0.

**Fix** (all three parts are small):

1. `styles.ts`: move line 356 below line 357 (or below line 359), and leave the rule itself unchanged.
2. `src/ui/workspace.ts`, `layoutChrome()`: next to the existing `if (compact && this.drawerOpen && this.framesOpen)` branch (about line 393), size the compact sheet from what is really below it:
   ```ts
   } else if (compact && this.drawerOpen) {
     const top = this.els.drawer.getBoundingClientRect().top;
     const below = [this.els.optionsMore, this.els.options, this.els.rail]
       .filter((el) => !el.hidden && el.offsetHeight)
       .map((el) => el.getBoundingClientRect().top);
     this.els.drawer.style.maxHeight = `${Math.max(112, Math.min(...below) - top - 8)}px`;
   } else this.els.drawer.style.removeProperty("max-height");
   ```
   112 px is the header plus one row, which is C4's promise. Where even that does not fit (280×280), the sheet overlaps the Options button, which is acceptable for a temporary sheet. It no longer overlaps the dock.
3. `styles.ts`, `.panel`: add `overflow: hidden;`. If anything still does not fit, it clips inside the rounded sheet and the list scrolls, instead of painting over the controls.

**Guard.** In `test/devices/devices.spec.ts`, in "layers and animation open", assert `panel.scrollHeight <= panel.clientHeight + 1` and that `.layer-props` is `display:none` when the host is 420 px tall or less. The suite passes today because it never checks the panel's own overflow.

### 2. MUST: in a 280×280 touch embed the top groups overlap and the artwork is shown below 1×

**Evidence** (`p2.mjs` B; `shots/qa/chromium-embed-280x280-touch.png`).

- **The top groups collide**, even with `.tightest` applied. `.bar.lead` spans x 12–126 (the Document button is 54 px with its chevron, plus Undo at 44). `.bar.trail` spans x 118–268 (Colours, Layers and Export at 44 each). They overlap by 8 px. The device matrix reports `bar lead overlaps bar trail`.
- **The artwork is fitted below 1×.** `data-view` is `388,247,2,3`, which is 0.67 CSS px per document pixel. A 32×32 sprite is drawn 21 px wide, so its pixels are not legible. The fit squeezes it into the 50 px between the top bars and the Options button.
- **The 7-tool dock wraps onto two rows** (94 px tall), as the deferred iteration-4 NICE 17 described.

**Fix.**

1. Add a fourth shedding step in `workspace.ts`, `layoutChrome()`, after line 362:
   ```ts
   if (hit(lead, trail)) app.classList.add("tiniest");
   ```
   Also add `"tiniest"` to the `classList.remove(…)` on line 317. In `styles.ts`, after line 525, add:
   ```css
   .app.tiniest .bar.trail button[aria-label="Layers"] { display: none; }
   ```
   Layers stays reachable as Document › Show layers (`workspace.ts` line 1466).

   Verified by injection (`p4.mjs`): lead 12–126, trail 149–268, a 23 px gap (`shots/qa/B-280x280-touch-hide-layers.png`).
2. Add a floor to `src/ui/viewport.ts`, `fit()`. Never fit below 1 CSS px per pixel just to avoid floating chrome. Re-fit ignoring the bottom inset first:
   ```ts
   if (z < this.dpr && this.lastInsets.bottom > 8) {
     const saved = this.getInsets;
     this.getInsets = () => ({ ...saved(), bottom: 8 });
     try { this.fit(); } finally { this.getInsets = saved; }
     return;
   }
   ```
   Place it just before `this.zoom = z`. The art may then sit partly under the translucent Options button, which is better than an illegible sprite. Pan and pinch still work.
3. The two-row dock is already deferred as "fold Move into Select". This build has no new evidence against that deferral. It matters only below about 300 px on touch.

### 3. NICE (keyboard): the first Enter on a focused canvas does nothing and says nothing

**Evidence** (`p4.mjs`). Focus the canvas, press Enter: the live region stays empty and nothing is drawn. The canvas label promises "Arrow keys move the crosshair, Enter applies the tool". The crosshair only appears after an arrow key (`workspace.ts` about line 615, which requires `this.kbdCursor`).

**Fix.** In the keydown handler, before the `ev.key === "Enter" && onCanvas && paintTool && this.kbdCursor` branch, add:
```ts
if (ev.key === "Enter" && onCanvas && paintTool && !this.kbdCursor && !ed.floating) {
  return handled(() => { const d = ed.doc; this.kbdCursor = true; const x = d.width >> 1, y = d.height >> 1;
    ed.setHover({ x, y }); this.announce(`Crosshair at ${x}, ${y}. Arrow keys move it, Enter applies the tool.`); });
}
```

### 4. NICE (screen readers): zoom, layer and frame changes and playback are not announced

**Evidence** (`p3.mjs`). After Ctrl+= and Shift+N, the live region still reads the previous message ("Undid Draw"). Iteration 4 adopted only the tool and undo/redo half of QA 9.

**Fix** (`workspace.ts`), all through the existing `this.announce`:

- **Zoom:** `` `Zoom ${Math.round(zoom * 100 / dpr)}%` ``, from the `+`, `-`, `0` and `1` handlers (lines 604–607) and the zoom buttons. Not on wheel or pinch, which would be noisy.
- **Layers:** "Layer added", "Layer deleted".
- **Frames:** "Frame N added".
- **Playback:** "Playing" and "Stopped", in `togglePlay`.

### 5. NICE (VoiceOver): an identical message is not re-announced

**Evidence.** Two undos in a row write "Undid Draw" twice. The DOM mutates, but Safari with VoiceOver is known to skip repeated identical live messages. WordPress hit this and works around it by appending a no-break space ([WordPress Trac #36853](https://core.trac.wordpress.org/ticket/36853) and [changeset 40479](https://core.trac.wordpress.org/changeset/40479); related [WebKit bug 222189](https://bugs.webkit.org/show_bug.cgi?id=222189); all read 2026-11-22). The same applies to "Applied at x, y" when Enter is pressed twice in one place.

**Fix** (`workspace.ts`, `announce()`, line 1072):
```ts
private announce(text: string): void {
  const prev = this.els.live.textContent ?? "";
  this.els.live.textContent = prev === text ? `${text} ` : text;
}
```

While there: the undo label "Draw" is generic. Use the tool name in the history label, so the announcement reads "Undid Pencil stroke" or "Undid Fill".

### 6. NICE (axe): the remaining violations are cheap to clear

**Evidence** (`a11y.mjs`, light, dark and `contrast: more`):

- `aria-allowed-role` (minor) ×1: `nav[role=toolbar]`. This is iteration-4 QA 12, still open.
- `region` (moderate, best-practice) ×4–5: in the standalone app, `.lead`, `.ctx` and `.trail` are not inside a landmark.
- `target-size` on `button[data-tool="select"]` while the Document menu is open: the menu covers it. This is a false positive; no action.

The Export and Shortcuts dialogs have no violations.

**Fix.**

1. In `workspace.ts`, build the rail with `h("div", { role: "toolbar", … })` instead of `h("nav", …)`.
2. In `app/index.html`, wrap `<pixel-editor>` in `<main>`. Embedders own their landmarks, so do not add one inside the component.

### 7. NICE (forced colours): Export loses its primary fill and the buttons have no boundaries

This is still open from iteration-4 QA 13.

**Evidence.** `shots/qa/I-forced-colours-dark.png`. "Export…" reads as plain text among the other buttons. Every `.float button` has `border: none`. The selected tool and the selected toggle keep a visible outline, so selection itself survives.

**Fix** (`styles.ts`, inside `@media (forced-colors: active)`):
```css
button.primary { forced-color-adjust: none; background: Highlight; color: HighlightText; }
input, select { border: 1px solid ButtonText; }
```

### 8. NICE (input): the wheel heuristic is correct, but trackpad pinch is unverified on real hardware

**Evidence** (`p2.mjs` H). An integer `deltaY` of 60 or more (a mouse notch) zooms. `deltaX` pans. Small Ctrl+wheel deltas (Chromium's trackpad pinch) accumulate before stepping a level: 10 events of −3 stepped 20→32. Two-finger scroll with fractional deltas pans (code path `viewport.ts` lines 833–846).

**Fix.** None. Real macOS Safari `gesture*` events and the pen eraser end stay deferred: there is no hardware here to verify them, so I cannot recommend shipping them blind in the last iteration.

### 9. NICE (ultrawide and 4K): the chrome sits at the far corners

**Evidence.** `shots/qa/chromium-uw-3440x1440.png`: Document is at x 12 and Export at x 3430, 3.4 m of eye travel apart on a 34" monitor. The artwork centre is offset 34 px right of the box centre by the rail inset, which is fine.

**Fix** (`styles.ts`, an Impeccable `adapt` "don't stretch to 4K" constraint):
```css
@container pe (min-width: 2200px) { .app { --pe-edge-l: max(12px, (100cqi - 2200px) / 2); --pe-edge-r: max(12px, (100cqi - 2200px) / 2); } }
```
This applies if the left edge uses `--pe-edge-l`. Otherwise use the same expression in the `left` of `.bar.lead` and `.rail`.

This is low risk, but it is the owner's taste call. It is the deferred iteration-4 NICE 21.

---

## Where nothing practical is left

- **Every other profile is clean.** Phones from 320 px, the Fold in both states, iPad split view (½ and landscape ⅔), iPad mini and Pro, the 1024×320 strip, 2560×1080, 3440×1440, 1080×1920, and 2× and 3× density all have no overlap, clipping, unreachable control or undersized touch target in the base state, in popovers or in dialogs, in Chromium and WebKit.
- **Rotation and resize are clean.** The same-frame repaint is proven, and the suite is stable at retries 0.
- **Pen, palm, three-finger and pinch behaviour is clean** in emulation. Real-device pen and palm behaviour on iPadOS 26 and Windows Ink was not testable here.
- **Not tested:** screen reader output (only the DOM live-region and ARIA level was checked) and Firefox touch.

