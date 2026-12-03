# To do

Open work after the iteration 6 merge, agreed between the two maintainer sessions and the owner on 2026-11-30. Ranked; the top item comes first. Smaller known limits, with their reasons, are in [known issues](known-issues.md).

## 1. Rename the repository directory (product and package renamed to Pixiful)

**Name chosen (owner, 2026-12-03): Pixiful.** It is a working name until the trademark clearance steps are done. The research, spelling rules and feature-naming rules are in [naming](naming.md).

**Done on 2026-12-03:**
- **Product name:** the README title, the app's `<title>`, tab text and web manifest, the save-dialog file type ("Pixiful project"), PRODUCT.md, DESIGN.md, `.impeccable/design.json` and the current docs.
- **Package:** `pixiful` (unscoped), replacing `@pixeldoll/editor`. This covers `package.json`, the lockfile, every example's imports and `package.json`, `scripts/integration.mjs` (tarball `pixiful.tgz`), the README, `public-api.md`, `embedding.md` and ADR 0006.

The package is installed from GitHub, not the npm registry; see §2.

**Kept on purpose:**
- The default tag became `<pixiful-editor>` and the tokens `--pixiful-*` (owner, 2026-12-03). The exported function and type names stay descriptive; see [naming](naming.md) §1.
- The project file format (`pixel-editor-project`, `.pxproj`) and the autosave database name (`pixel-editor`) stay, so existing files and local recovery keep working.
- The embedded dialog's default label "Pixel editor" stays generic, because the editor is a guest in host apps ([naming](naming.md) §4 rule 7).
- "PixelDoll" (capitalised) is a separate host app that embeds this editor, not the old codename. Its mentions and the `pixeldoll-fixes` tests stay.
- Dated records in `docs/iterations/` and `docs/handoffs/` keep the names used at the time.

**Still to do:**
- **Repository directory:** `pixeldoll-image-editor` on disk. Watch the paths that other sessions and handoffs use: the PixelDoll handoffs, `docs/handoffs/`, worktrees under `.claude/worktrees/`, and the user's Claude memory folder for this project.

Licence (MIT) and `private: true` stay as they are until the owner decides on publishing.

## 2. Register Pixiful on the npm registry (later, not now)

**Owner decision (2026-12-03):** install from GitHub release tags for now. Register on npm only when there is a reason.

See [releasing](releasing.md) for versioned GitHub builds, Pages setup and lockfile updates. The remaining launch task is to configure Pages and the custom domain in GitHub.

**Do it when any of these happens:**
- Outside developers start embedding Pixiful.
- Someone asks for `npm install pixiful`.
- Someone else registers a similar name.

**What npm adds over GitHub installs:**
- Search on npmjs.com.
- Version ranges, so `npm update`, `npm outdated`, Dependabot and Renovate see new versions.
- The CDN URLs `unpkg.com/pixiful` and `cdn.jsdelivr.net/npm/pixiful`.
- Holding the short name. `pixiful` was free on 2026-12-03; if someone else takes it, the fallback is `@shilo/pixiful`.

**Steps:**
1. Create an npm account with two-factor authentication, then run `npm view pixiful` to confirm the name is still free.
2. In `package.json`, remove `"private": true`.
3. Add the publish step to the release workflow, using npm trusted publishing (GitHub OIDC), so no token is stored.
4. Publish from the same tag the GitHub release uses, so both carry the same version.
5. Swap the GitHub install lines for `npm install pixiful` in the README, the embedding guide, `public-api.md` and the examples. Keep the GitHub form as an alternative.

**Not GitHub Packages.** Its npm registry needs a token even for public packages, and it forces the scoped name `@shilo/pixiful`.

## 3. PixelDoll re-verification: handed to the PixelDoll session

Not tracked here. The re-check of PixelDoll against current `main` (the Studio dogfood and PixelDoll's stock build guard) is with the PixelDoll session. Its brief is section 15 of `docs/handoffs/iteration-6-branch-handoff.md` (gitignored, in the main checkout). Its findings come back to this repository as new work.

## 4. Real devices and assistive technology

Never done; everything so far is browser emulation.
- **Apple:** Safari on macOS and iOS, and an Apple Pencil.
- **A real phone**, for the touch gestures:
  - the two- and three-finger tap thresholds: fingers land within 180 ms, lift within 400 ms, and a pinch needs 8 px of travel;
  - the three touch fixes made without a reproduction: a pinch ending a pan, the pen's temporary eraser after a failed stroke start, and a lost pointer capture.
- **Trackpad pinch** in Safari, and touch in Firefox.
- **Popover scroll shadows** on iOS Safari (`background-attachment: local`).
- **A screen reader**, for `aria-description` (ARIA 1.3).

Multi-touch is tested in Chromium only.

## 5. Smaller follow-ups

**Docs:**
- Older design docs and `.impeccable/design.json` describe the iteration 2 layout.

**Tests to add:**
- A device-matrix profile with `closable` and a host Save button. That is likely PixelDoll's configuration, and no test uses `closable` today. The iteration 6 session checked Save + Close by hand on its branch tip (not on `main`), at 6 to 10 sizes per case: with and without rulers, a 256-colour palette and the timeline. It found no overlap or clipping.

**Small behaviour:**
- Copy on an empty layer says "Copied layer".
- No notice tells the user when a drawing is restored from recovery at start-up.
- Export stays filled blue after undoing back to an empty canvas (deliberate, R11).
- A flip or rotate that overhangs the canvas edge stays floating until Done, Enter or a tool change. Check it inside a PixelDoll session.
- A 256-colour palette makes the swatch strip a long scroll (7,680 px).
- At 280×280 with the timeline open, the artwork fits at 1× (32 px wide).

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

## 6. Known design limits

Unchanged by iteration 6. Reasons and details are in [known issues](known-issues.md). They matter for PixelDoll later.
- **Dense cel storage.** Every layer of every frame is a full canvas buffer, within a 512 MiB budget. A host must bound its working set before `load` (for example the current clip or facing plus its context).
- **No linked or mirrored cels.** One source shown in several frames is not modelled; a host writes each address, in one `transaction` if needed.
- **The host display ("as worn") is read-only.** Painting happens in the source view.
- **Undo history is session-only.** Reloading restores saved pixels and draft records, not the history.
- **Playback can skip frames** on very large animations (1024² × 8 layers × 64 frames), worst in WebKit.
- **Strict CSP:** without constructable stylesheets the editor needs `style-src 'unsafe-inline'`; the GIF worker needs `worker-src blob:` (otherwise it encodes on the main thread).
- **A host tool's keys** work only while the canvas has focus.

## 7. Tooling

- Node 25 is outside Vitest's declared engine range (npm warns; tests pass).
- Test servers no longer reuse a running server. Concurrent runs in two checkouts need `PE_TEST_PORT_BASE`.
- The Firefox 512 MiB budget test in `iteration3.spec.ts` is sensitive to machine load.
- `scripts/review-shots.mjs` needs the dev server on port 5173.

## 8. Housekeeping

- **Iteration 6 branch and worktree:** the branch `claude/fable-5-2-review-49d374` is deleted (fully merged). Its worktree (`.claude/worktrees/fable-5-2-review-49d374`) is removed when the iteration 6 session is archived.
- **Screenshots are no longer kept in the repository.** Tests still write them locally; past ones remain in the git history. The design mockups under `mockups/` stay.

## Done (for reference)

- Iteration 6 merged; onion skin off by default; the palette respects the policy; the settle order is fixed; the collapsed dock keeps a tool.
- Size budgets are soft targets (owner decision).
- Light paper in the dark theme: confirmed by the owner.
- "Recover previous drawing" in the standalone app's Document menu. It swaps the current drawing and the previous one, so it can be swapped back.
