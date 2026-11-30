# Known issues and future work

The design-and-build loop stopped after iteration 5, at the owner's cap. This page lists what was knowingly left, with the reason, so the next person can pick it up. Decisions and evidence for each item are in `docs/iterations/iteration-*/decisions.md`.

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
| Compact options bar | On phones the options bar shows mirror and pixel-perfect as icons (each has an accessible name and title; the Options popover is labelled). Labelling the bar itself (`Pencil · size · Options`) was proposed. | Changes the compact layout everywhere; not re-verifiable across the device matrix within the cap. |
| Embed API | Mirror, pixel-perfect, fill mode and shape kind can be read (`getState()`) but not set from the API. | Needs a deliberate settings API. |
| Strict CSP | Browsers without constructable stylesheets fall back to a `<style>` element, which needs `style-src 'unsafe-inline'`. GIF encoding off the main thread needs `worker-src blob:`; without it encoding runs on the main thread. | All target browsers support constructable stylesheets. |
| Very large screens | On ultrawide and 4K displays the chrome sits at the far corners; there is no UI-scale option. | Works correctly; a density option is polish. |
| Help | Help is native `title` tooltips plus the shortcuts sheet; there are no custom tooltips or long-press help on touch. | Polish. |

## Host controller (added after iteration 5)

Covered by unit, end-to-end and integration tests in emulation only. See [host-controller.md](../architecture/host-controller.md) §6.

| Area | Limitation | Why it was left |
|---|---|---|
| Linked cels | One source shown in several frames (mirrored or repeated cels) is not modelled; equal images are separate cels. | The host adapter can write the same bytes to several addresses in one `transaction`. |
| As worn editing | A host display (`setDisplay`) is read-only; painting needs the source view. | A writable composite needs hit testing through the host's compositor. Deferred until a consumer needs it. |
| Working-set size | Cels are full document-size buffers; a whole-character projection must be bounded by the host before `load`. | Sparse storage is an architecture change (see Memory above). |
| Durable history | Undo history, draft records and tokens are session-local; reloading restores saved pixels and drafts only. | Persistence and conflict handling are the host's. |
| Host tool keys | A host tool can claim keys only while the canvas has focus. | Global shortcut ownership would conflict with the host page. |

## Deferred polish (design)

- The "Filled" toggle reuses the Fill tool's bucket glyph.
- Corner radii are not fully concentric in a few nested controls.
- The layer opacity knob sits close to the sheet edge on touch.
- On wide-but-short embeds the rail sits 8 px under the options capsule.
- The colour well swatches overlap more than intended.
- DESIGN.md tokens have drifted slightly from the shipped `--pe-*` values; `src/ui/styles.ts` is the source of truth.

## Future features (not defects)

Selection add/subtract; image and selection scaling; palette lock and recent colours; dither and outline tools; frame tags and sprite-sheet JSON; sprite-sheet import and tiled preview; touch paths for grid and rulers; undo/redo rows that name the action; the document title in the browser tab; an explanation of pixel-perfect; a fingers-navigate-only mode once a pen is seen.

**Rejected:** Lospec (or any) network palette import. The editor makes no network requests of its own.
