# Known issues and future work

This page lists what was knowingly left, with the reason, so the next person can pick it up. It was last re-judged item by item in iteration 6 (2026-11-30); what that pass closed is listed at the end. Decisions and evidence are in `docs/iterations/iteration-*/decisions.md`. Planned and deferred work is on the [task board](https://github.com/users/Shilo/projects/9).

## Not verified on real hardware

Everything below was exercised only in Playwright emulation on Windows (Chromium, Firefox, and Playwright's WebKit build).

- **Safari on macOS and iOS / iPadOS.** WebKit-on-Windows is close but not identical (for example `requestAnimationFrame` throttling and pointer-event details).
- **Apple Pencil and Windows Ink.** Pen tip, eraser end, hover preview and palm rejection were driven with synthetic, standards-shaped pointer events. Pressure and tilt are ignored by design.
- **Trackpad pinch in Safari.** The wheel heuristic (ctrl-wheel zooms) is correct in Chromium and Firefox; Safari gesture events were not tested.
- **Screen readers.** Roles, names and live-region messages were checked in the accessibility tree; no NVDA, JAWS, VoiceOver or TalkBack session was run.
- **Firefox touch.** Touch emulation is limited in Playwright Firefox; touch was tested in Chromium and WebKit.

## Known limitations

| Area | Limitation | Why it was left |
|---|---|---|
| Playback | 1024² × 8 layers × 64 frames can skip frames during playback, worst in WebKit. Composited frames are cached (up to 64 MiB), which covers typical sprite sizes. | A real fix pre-composites in a worker; too large for the final iteration. |
| Memory | Documents are dense: each layer × frame is a full buffer. Projects over the 512 MiB budget are refused with a clear `MemoryBudgetError`. | Sparse copy-on-write tiles are an architecture change. |
| Strict CSP | Browsers without constructable stylesheets fall back to a `<style>` element, which needs `style-src 'unsafe-inline'`. GIF encoding off the main thread needs `worker-src blob:`; without it encoding runs on the main thread. | All target browsers support constructable stylesheets. |
| Very large screens | On ultrawide and 4K displays the chrome sits at the far corners; there is no UI-scale option. | Works correctly; a density option is polish. |
| Help on touch | Tooltips need a hover or keyboard focus. Touch has the plain labels in the Options popover and the shortcuts sheet, but no long-press help on icon buttons. | A long press on a tool would compete with drawing gestures; needs a design of its own. |
| Very small embeds | When the controls and artwork cannot share the host box, enabled panels can use a launcher or a scrollable controls dock. | The available CSS pixels limit how many full-size controls fit at once. |
| Touch undo gesture | The two-finger and three-finger taps were tested with synthetic touches in Chromium only. | Needs real devices (see above). |
| AI off and bundlers | With AI off, a bundler (Vite, webpack) still copies the editor's AI interface files (`ai-*.js` chunks, about 51 KiB gzip, no provider addresses) into the host's build output. Nothing requests them, but a service worker that precaches every built file downloads them. | Keeping them out needs the host to hand the AI interface in through `ai`, an API change made only if a host needs it. Exclude `ai-*.js` from precache lists. |
| AI: PixelLab Best results | Small Best (Pixel art Pro) images can come back as several separate pieces (a head, a hand) instead of one sprite; each shows as its own result to page through. | The provider returns them that way; Pixiful shows what came back rather than guessing how to join them. |

## Host controller (added after iteration 5)

Covered by unit, end-to-end and integration tests in emulation only. See [host-controller.md](../architecture/host-controller.md) §7.

| Area | Limitation | Why it was left |
|---|---|---|
| Linked cels | One source shown in several frames (mirrored or repeated cels) is not modelled; equal images are separate cels. | The host adapter can write the same bytes to several addresses in one `transaction`. |
| As worn editing | A host display (`setDisplay`) is read-only; painting needs the source view. | A writable composite needs hit testing through the host's compositor. Deferred until a consumer needs it. |
| Working-set size | Cels are full document-size buffers; a whole-character projection must be bounded by the host before `load`. | Sparse storage is an architecture change (see Memory above). |
| Durable history | Undo history, draft records and tokens are session-local; reloading restores saved pixels and drafts only. | Persistence and conflict handling are the host's. |
| Tooltip after a policy change | If a policy change hides a tool button while the pointer rests on it, its tooltip stays until the pointer moves. | Needs a policy change mid-hover; harmless and self-correcting. |
| Host tool keys | A host tool can claim keys only while the canvas has focus. | Global shortcut ownership would conflict with the host page. |

## Deferred polish (design)

- Corner radii are not fully concentric in a few nested controls.
- The layer opacity knob sits close to the sheet edge on touch.
- On wide-but-short embeds the rail sits 8 px under the options capsule.
- Motion uses fixed curves with a small overshoot, not interruptible springs.

## Future features (not defects)

Selection add/subtract; image and selection scaling; palette lock and recent colors; dither and outline tools; frame tags and sprite-sheet JSON; sprite-sheet import and tiled preview; touch paths for grid and rulers; a fingers-navigate-only mode once a pen is seen; a "welcome back" notice when recovery restores a drawing; a UI-scale option for very large screens.

**Rejected:** Lospec (or any) network palette import. The editor makes no network requests of its own; AI requests go only to a provider the user or host configured, and only when the user asks.

## Deliberate behavior

- Export stays filled blue after undoing back to an empty canvas (R11).
- There is no element-level onion-skin option for drop-in embeds; the host controller has one.

## Tooling

- Node 25 is outside Vitest's declared engine range: npm warns, and the tests pass.
- Test servers never reuse a running server. Concurrent runs in two checkouts need `PE_TEST_PORT_BASE` (see [playwright.config.ts](../../playwright.config.ts)).
- The Firefox 512 MiB budget test in `iteration3.spec.ts` is sensitive to machine load.
- `scripts/review-shots.mjs` needs the dev server on port 5173.
- Screenshots are not kept in the repository. Tests still write them locally; past ones remain in the git history. The design mockups under `mockups/` stay.

## Closed in iteration 6

| Item | How |
|---|---|
| Compact options bar showed unlabelled icons | Options open in a popover with a label and one explanation line each. |
| Embed API could not set mirror, pixel-perfect, fill mode or filled shapes | `setToolOptions()`; `getState()` reports the same keys. |
| Help was native `title` tooltips | Custom tooltips with name, shortcut and one plain line; no `title` attributes remain on controls. |
| "Filled" reused the bucket glyph | Its own icon (a solid square). |
| Color well swatches overlapped too much | The well was redrawn for the palette bar. |
| DESIGN.md had drifted | Rewritten from `src/ui/styles.ts`. |
| Undo and redo rows did not name the action | They do (menu rows and tooltips). |
| The browser tab did not show the document title | It does, with a dot for unsaved work. |
| Pixel-perfect had no explanation | "Clean lines", with one line that explains it. |
