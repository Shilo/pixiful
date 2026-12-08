# Releasing Pixiful

## Versions and release builds

The [CI workflow](../../.github/workflows/ci.yml) checks pull requests and is reused by the [release and Pages workflow](../../.github/workflows/pages.yml). Every push to `main` runs the checks. A release needs a new commit that changed what ships: the editor and app sources, their build config, the package files (including the README and licences) and the two workflows. Docs-only changes do not create a version. A push can still release earlier changes on `main` that have not shipped. A push with several commits gets one release, numbered by its tip. Pull requests and manual runs on other branches only run the checks, and a new run cancels a superseded one on the same branch.

**Versioning is automatic, as in PixelDoll.** The version is the number of commits that changed what ships, written as major.minor.patch: patch 0–99, minor 0–9, major unbounded, so commit 1,234 is `1.2.34`. Nobody edits a version: `package.json` keeps `0.0.0` in the source, and the workflow stamps the counted version into the release. The list of shipped paths is `releaseInputs` in [`scripts/release-plan.mjs`](../../scripts/release-plan.mjs). Only ever add paths to it, because removing one lowers the count. The count needs the full git history, so the workflow checks out with `fetch-depth: 0`.

CI builds both outputs with the chosen version, then runs the browser suites in parallel. The workflow saves `dist/` and the versioned package files in a new commit whose only parent is the tested source commit. The immutable `vX.Y.Z` tag points to that snapshot, and `main` stays free of build output. npm treats either `prepare` or `build` as a Git-install build trigger, so the snapshot omits both and ships ready to install. To rebuild a tag checkout, run `npm run build:lib` and `npm run build:app` after installing dependencies. Main → Help and the `pixifulVersion` export use the version stamped into the build. Source builds with full Git history show the counted version with a `-dev` suffix. Shallow clones and GitHub source archives show `dev` with the source commit's short SHA. Builds without revision metadata show `dev`.

**Tags are automatic; GitHub Releases are weekly.** Every shipped push that passes the checks gets a `vX.Y.Z` tag and a Pages deploy. Tags notify nobody. The [Release workflow](../../.github/workflows/release.yml) runs every Friday at 15:17 UTC. It publishes a GitHub Release for the newest tag that is live on Pages and newer than the last Release; with nothing new it does nothing. Notes are built from commit subjects since the previous Release, grouped as New (`feat`), Improved (`perf`), Fixed (`fix`) and Other changes; a revert drops itself and the commit it undoes. No API keys are used. To release now, run **Actions → Release → Run workflow** (tick *dry run* to preview the notes). Release numbers skip the versions in between; that is expected. GitHub disables a scheduled workflow after 60 days without repository activity. The schedule lives in its own file so deploys keep working; re-enable **Release** in the Actions tab if that happens.

Main runs queue through deployment. If a newer source has already shipped, a late run for an ancestor verifies the source without publishing or rolling back the site. If a run stops after the tag is pushed, rerun its failed jobs or dispatch the workflow on the same `main` revision while it is current. It reuses the existing tag and resumes deploying. Keep published tags fixed. A new Pages deploy can be retried independently while its artifact is available. If GitHub refuses a tag for an older source that changed workflow files, run the workflow for the current `main` revision.

## Verifying a push to main

1. Identify the **CI, release and Pages** run for the exact pushed commit. Wait for the verification jobs and inspect the failed job logs if a check fails.
2. If the run is expected to publish a version, check that the tag points to the build snapshot for that source commit and that its **github-pages** deployment succeeded. When the workflow skips publishing, verify CI and record the skip.
3. Open [pixiful.app](https://pixiful.app/) in a fresh browser session so an existing service worker or open editor cannot keep you on an older build. Check the version under **Main → Help** against the tag. Open the editor and exercise the affected workflow with a disposable drawing. Report the commit, CI result, and the version and workflow verified on Pages.
4. If the push changed AI code (`src/ai/`, `src/ui/ai/`, `app/ai-storage.ts`), and before each weekly GitHub Release, run the [keyed AI smoke test](#keyed-ai-smoke-test) on the live site and report it with the rest.

### Keyed AI smoke test

The automated suites mock every provider, and the opt-in `npm run test:live` runs in Node, which does not enforce CORS. Only a real browser on the real origin proves that each provider still accepts requests from `pixiful.app`. OpenAI's browser CORS support has regressed twice before, so do not skip it. It takes about a minute per provider and costs a few cents.

For each built-in provider (PixelLab, OpenAI, Gemini) that you hold a key for:

1. In the fresh session from step 3, open **Main menu › AI › AI providers**, choose the provider, paste your key and press **Check and save**. Expect a ready status (PixelLab also shows the remaining credit), then save it **without** "Remember on this device".
2. On a new 32 × 32 drawing, generate one image from a short prompt (for example "a red apple"). Accept the first-send notice, then expect a result that you can keep as one new layer and remove with Undo.
3. Draw something, select a box around part of it and generate again. Expect only the box to change.
4. In the browser's developer tools, confirm that the request went straight to the provider's origin, that no request URL contains the key, and that the console shows no CORS errors.
5. Open **Main menu › AI › AI providers** and press **Remove**.

Record each provider as passed, failed (with the error code shown) or skipped (no key). A CORS failure shows as "Couldn't reach {provider}" with a CORS error in the console; treat it as a release blocker for that provider and note it in [known-issues.md](known-issues.md). Never paste a key into an issue, a log or a screenshot.

## Installing and updating Pixiful

To pin a version, substitute a version tag for `vX.Y.Z` and commit the resulting dependency manifest and lockfile.

```sh
npm install github:Shilo/pixiful#vX.Y.Z
```

To update to the newest version, resolve its exact tag first (use `releases/latest` instead for the newest announced Release). With the GitHub CLI in a POSIX shell:

```sh
tag=$(gh api --paginate repos/Shilo/pixiful/tags --jq '.[].name' | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n 1)
npm install "github:Shilo/pixiful#$tag"
```

Hosts that automatically follow Pixiful releases can resolve the highest version tag once per build and use its exact snapshot in every build and test job. Hosts that intentionally test upstream development can use `npm install github:Shilo/pixiful#main`. Commit `package.json` and `package-lock.json`, and use `npm ci` for repeatable builds. The manifest names `main` and npm records the resolved Git commit SHA in the lockfile. Run `npm update pixiful` to move the lock forward, test the host and commit the refreshed lockfile.

Source refs run `prepare` to build the library when `dist/` is missing. Allow time for installing development dependencies and compiling TypeScript. Vite requires Node.js 20.19+ on the 20.x line, or 22.12+. The Pixiful workflow tests on Node.js 24.22.1, which also supports its development and test tools. npm 11.21 can warn about install scripts that are outside `allowScripts`. After reviewing the source, approve `pixiful` with `npm install-scripts approve pixiful` if your install policy requires it. With pnpm 10, allow Pixiful in `onlyBuiltDependencies` in `pnpm-workspace.yaml`, or use `pnpm approve-builds` when prompted. Yarn Berry chooses how to pack Git dependencies from the target lockfile and uses `prepack` as its native packaging hook. Prefer a release tag with Yarn Berry, or verify the source-ref install in your own toolchain.

For a page without a bundler, use the full pinned URL `https://cdn.jsdelivr.net/gh/Shilo/pixiful@vX.Y.Z/dist/index.js`. The editor loads its chunks relative to that URL, and the GIF encoder carries its own inline worker. Use exact tags so CDN caches always point to one immutable set of files.

## GitHub Pages setup

1. Verify `pixiful.app` on the owner's GitHub account and configure the apex domain DNS for GitHub Pages. Use the records from [GitHub's custom-domain instructions](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).
2. In `Shilo/pixiful`, open **Settings → Pages**. Choose **GitHub Actions** as the source, set the custom domain to `pixiful.app`, and enforce HTTPS after GitHub issues the certificate.
3. Push and merge the workflow, or dispatch **CI, release and Pages** from `main` after it lands. It uses GitHub's built-in token. If a tag ruleset applies, allow the workflow to create `vX.Y.Z` tags. After the first release, check that the tag and release appear, the domain opens, and npm and jsDelivr can retrieve that tag.

The workflow deploys the exact tested `dist-app/` artifact after the library release job succeeds. The relative build paths also support Pages project URLs and other static subpaths.

## Offline use and updates

Open the standalone app over HTTPS. On a browser that offers installation, use its install or add-to-home-screen command, or **Install Pixiful as an app** in the Document menu (shown when the browser offers it). The app caches its HTML, icons and executable files, including lazy editor and GIF code, once the first download finishes. Installed in a Chromium browser, Pixiful also opens `.pixiful` (and older `.pxproj`), PNG, GIF, JPEG and WebP files from the system ("Open with"). The standalone updater runs only in a top-level window. Hosts manage offline support and updates for embedded editors.

**How a new version arrives** (`app/pwa-worker.js`). The app looks for a new version at launch, when it comes back to the foreground, when it reconnects and every hour; the browser also checks on every page load. Each version has its own cache. The new service worker downloads every file and checks its SHA-256 hash, so a partial or mixed deployment never activates and the previous version stays in use. Once every file matches, it takes over at once, without waiting for windows to close. From then on, a refresh or a new window loads the new version.

**Open windows keep working.** A window that was already open keeps running its own version. The worker keeps that version's cache while any open window may still run it, so its lazy code (the GIF encoder, for example) still loads after the server has dropped those files, even several versions later. Each window's page reports which version it runs. A window whose page never reported, such as one from before this rule, could run any older version, so while one is open no old cache is deleted. A version's cache is deleted once no open window runs it.

**When an open window reloads into the new version** (`app/pwa.ts`). Only when nothing would be lost:

1. **Before the editor starts**, if a new version is still waiting. Nothing is open yet.
2. **By itself, while the app is untouched**: nobody has clicked, typed, scrolled, dropped, pasted or opened a file since it launched, and the tab is hidden or was opened under 10 seconds ago.
3. **When you choose Update now** in the notice "Version 0.0.84 ready" (the version comes from the new worker). **Later** hides the notice until the next version.

Cases 2 and 3 stop editing, store the open drawing in IndexedDB recovery (even one already saved to a file) and read the stored copy back to confirm it matches. Just before reloading they take and confirm a second backup, and a file save that finishes meanwhile leaves that record in place. If any backup fails, nothing reloads, editing resumes and the notice says why. The drawing comes back on the canvas, while undo history and the remembered save location reset. Recovery keeps committed pixels, so a paste or move that has not been placed yet is not kept. An update never reloads by itself twice within a minute.

**Tabs stuck on v0.0.82 or older.** Those versions told people to close every Pixiful window, and their worker waited for that. Their page code cannot ask for anything, so the new worker frees them by itself: the first refresh after the new version is deployed still shows the old page, while the browser downloads and activates the new version; the next refresh opens the new version. Save first: those old pages reload without the backup described above.

## Publishing to npm (later)

**Owner decision (2026-12-03):** install from GitHub release tags for now. Register on npm only when there is a reason: outside developers start embedding Pixiful, someone asks for `npm install pixiful`, or someone else registers a similar name. The [board](https://github.com/users/Shilo/projects/9) tracks it as "Register Pixiful on the npm registry" in Later.

What npm adds over GitHub installs:
- Search on npmjs.com.
- Version ranges, so `npm update`, `npm outdated`, Dependabot and Renovate see new versions.
- The CDN URLs `unpkg.com/pixiful` and `cdn.jsdelivr.net/npm/pixiful`.
- Holding the short name. `pixiful` was free on 2026-12-03; if someone else takes it, the fallback is `@shilo/pixiful`.

Steps:
1. Create an npm account with two-factor authentication, then run `npm view pixiful` to confirm the name is still free.
2. In `package.json`, remove `"private": true`.
3. Add the publish step to the release workflow, using npm trusted publishing (GitHub OIDC), so no token is stored.
4. Publish from the same tag the GitHub release uses, so both carry the same version.
5. Swap the GitHub install lines for `npm install pixiful` in the README, the embedding guide, `public-api.md` and the examples. Keep the GitHub form as an alternative.

**Not GitHub Packages.** Its npm registry needs a token even for public packages, and it forces the scoped name `@shilo/pixiful`.
