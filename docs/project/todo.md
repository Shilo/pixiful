# To do

Open work after the iteration 6 merge, agreed between the two maintainer sessions and the owner on 2026-11-30. Ranked; the top item comes first. Smaller known limits, with their reasons, are in [known issues](known-issues.md).

## 1. Rename the product, the package and the repository directory

**Owner decision pending: the owner will choose the name.**

"pixeldoll" is a temporary codename. The new name will not be based on it. If the package needs an author or company scope, it is the owner's name, for example `@shilo/<name>`. Check that the name and scope are free on npm first.

When the name is chosen, change:
- **Product name:** the README title, the standalone app's title and tab text ("Pixel Editor"), `<title>` in `app/index.html`, PRODUCT.md, DESIGN.md and the docs that say "pixeldoll" or "Pixel Editor".
- **Package:** `name` in `package.json` (now `@pixeldoll/editor`); every import in `examples/`, `scripts/integration.mjs` (the tarball is renamed to `pixeldoll-editor.tgz`), `test/integration/`, the examples' `package.json` files, the README, `docs/architecture/public-api.md` and `docs/guides/embedding.md`.
- **Repository directory:** `pixeldoll-image-editor` on disk. Watch the paths that other sessions and handoffs use: the PixelDoll handoffs, `docs/handoffs/`, worktrees under `.claude/worktrees/`, and the user's Claude memory folder for this project.
- **Default element tag** `pixel-editor` and token prefix `--pe-`: keep them unless the owner wants them renamed. Both are public API.

Licence (MIT) and `private: true` stay as they are until the owner decides on publishing.

## 2. Re-verify PixelDoll against current `main`

The Studio dogfood and PixelDoll's stock build guard passed on the `847fe89` tarball. Since then `main` has gained iteration 6 and the follow-ups. Pack `main` and run the dogfood and the build guard again before PixelDoll builds on it.

Changes a host or a dogfood script can notice:
- **Labels:** "Export…" is "Export"; zoom reads "20×", not "2000%"; Pixel-perfect is "Clean lines"; Ellipse is "Oval"; dialogs are "New drawing" and "Shortcuts and gestures"; Primary and Secondary are "Main colour" and "Second colour".
- **No native `title` attributes.** Read `aria-label` or `aria-description` instead.
- **Undo and Redo appear only after the first edit.**
- **`getState()` has more keys:** `pixelPerfect`, `fillMode`, `shapeFilled`, `brushShape`, and the controller's `onionSkin`.
- **The palette bar shows in every chrome mode except `none`**, so the paper can fit one zoom step smaller.
- **`--pe-mark` is gone.**
- **Undo during a stroke** cancels only that stroke.
- **Onion skin is off by default.** The new `onion-skin` controller event reports toggles.
- **New option `documentMenuItems`** adds host rows to the Document menu (additive).
- **Strict CSP:** without constructable stylesheets the editor needs `style-src 'unsafe-inline'`; the GIF worker needs `worker-src blob:`.

Worth adding: a device-matrix profile with `closable` and a host Save button. That is likely PixelDoll's configuration, and no test uses `closable` today. The iteration 6 session checked Save + Close on its branch tip (not on `main`), at 6 to 10 sizes per case: with and without rulers, a 256-colour palette and the timeline. It found no overlap or clipping. Two observations: a 256-colour palette makes the swatch strip a long scroll (7,680 px), and at 280×280 with the timeline open the artwork fits at 1×.

## 3. Real devices and assistive technology

Never done; everything so far is browser emulation.
- **Apple:** Safari on macOS and iOS, and an Apple Pencil.
- **A real phone**, for the touch gestures:
  - the two- and three-finger tap thresholds: fingers land within 180 ms, lift within 400 ms, and a pinch needs 8 px of travel;
  - the three touch fixes made without a reproduction: a pinch ending a pan, the pen's temporary eraser after a failed stroke start, and a lost pointer capture.
- **Trackpad pinch** in Safari, and touch in Firefox.
- **Popover scroll shadows** on iOS Safari (`background-attachment: local`).
- **A screen reader**, for `aria-description` (ARIA 1.3).

Multi-touch is tested in Chromium only.

## 4. Smaller follow-ups

**Docs:**
- Older design docs and `.impeccable/design.json` describe the iteration 2 layout.

**Small behaviour:**
- Copy on an empty layer says "Copied layer".
- No notice tells the user when a drawing is restored from recovery at start-up.
- Export stays filled blue after undoing back to an empty canvas (deliberate, R11).
- A flip or rotate that overhangs the canvas edge stays floating until Done, Enter or a tool change. Check it inside a PixelDoll session.

**Unverified risks:**
- A suspected race: a recovery record can survive a save that places a floating paste and takes longer than 250 ms. Not reproduced.
- `describeTips()` runs on every render over all tooltips. Never measured.
- Right-to-left pages were never tested with the measured layout (`layoutChrome`).
- GIF colour reduction is slow above 255 colours at very large sizes.
- The `ctx-icons` options-bar path is now rarely exercised.

**Code housekeeping:**
- Unused icons in `src/ui/icons.ts`. The hand-added `filled` icon would be lost if the icon script regenerates the file.
- No element-level onion-skin option for drop-in embeds (deliberate; the controller has one).

**Measurement:**
- The performance suite was last re-run in Chromium only.
- `npm run size` no longer fails the gate (soft targets). Record the three sizes at each release or pack so growth stays visible.

## 5. Tooling

- Node 25 is outside Vitest's declared engine range (npm warns; tests pass).
- Test servers no longer reuse a running server. Concurrent runs in two checkouts need `PE_TEST_PORT_BASE`.
- The Firefox 512 MiB budget test in `iteration3.spec.ts` is sensitive to machine load.
- `scripts/review-shots.mjs` needs the dev server on port 5173.

## 6. Housekeeping

- **Iteration 6 branch and worktree:** the branch `claude/fable-5-2-review-49d374` is deleted (fully merged). Its worktree (`.claude/worktrees/fable-5-2-review-49d374`) is removed when the iteration 6 session is archived.
- **Screenshots are no longer kept in the repository.** Tests still write them locally; past ones remain in the git history. The design mockups under `mockups/` stay.

## Done (for reference)

- Iteration 6 merged; onion skin off by default; the palette respects the policy; the settle order is fixed; the collapsed dock keeps a tool.
- Size budgets are soft targets (owner decision).
- Light paper in the dark theme: confirmed by the owner.
- "Recover previous drawing" in the standalone app's Document menu. It swaps the current drawing and the previous one, so it can be swapped back.
