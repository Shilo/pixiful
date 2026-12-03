# Releasing Pixiful

## Versions and release builds

The [CI workflow](../../.github/workflows/ci.yml) checks pull requests and is reused by the [release and Pages workflow](../../.github/workflows/pages.yml). Every push to `main` runs the checks. A release needs a new commit that changed what ships: the editor and app sources, their build config, the package files (including the README and licences) and the two workflows. A docs-only push releases nothing. A push with several commits gets one release, numbered by its tip. Pull requests and manual runs on other branches only run the checks, and a new run cancels a superseded one on the same branch.

**Versioning is automatic, as in PixelDoll.** The version is the number of commits that changed what ships, written as major.minor.patch: patch 0–99, minor 0–9, major unbounded, so commit 1,234 is `1.2.34`. Nobody edits a version: `package.json` keeps `0.0.0` in the source, and the workflow stamps the counted version into the release. The list of shipped paths is `releaseInputs` in [`scripts/release-plan.mjs`](../../scripts/release-plan.mjs). Only ever add paths to it, because removing one lowers the count. The count needs the full git history, so the workflow checks out with `fetch-depth: 0`.

CI builds both outputs with the chosen version, then runs the browser suites in parallel. The workflow saves `dist/` and the versioned package files in a new commit whose only parent is the tested source commit. The immutable `vX.Y.Z` tag points to that snapshot, and `main` stays free of build output. npm treats either `prepare` or `build` as a Git-install build trigger, so the snapshot omits both and ships ready to install. To rebuild a tag checkout, run `npm run build:lib` and `npm run build:app` after installing dependencies. The Document menu shows the release version on Pages. Other builds show the version they would get with a `-dev` suffix, or `dev` in a shallow clone.

**Tags are automatic; GitHub Releases are weekly.** Every shipped push that passes the checks gets a `vX.Y.Z` tag and a Pages deploy. Tags notify nobody. The [Release workflow](../../.github/workflows/release.yml) runs every Friday at 15:17 UTC. It publishes a GitHub Release for the newest tag that is live on Pages and newer than the last Release; with nothing new it does nothing. Notes are built from commit subjects since the previous Release, grouped as New (`feat`), Improved (`perf`), Fixed (`fix`) and Other changes; a revert drops itself and the commit it undoes. No API keys are used. To release now, run **Actions → Release → Run workflow** (tick *dry run* to preview the notes). Release numbers skip the versions in between; that is expected. GitHub disables a scheduled workflow after 60 days without repository activity. The schedule lives in its own file so deploys keep working; re-enable **Release** in the Actions tab if that happens.

Main runs queue through deployment. If a newer source has already shipped, a late run for an ancestor verifies the source without publishing or rolling back the site. If a run stops after the tag is pushed, rerun its failed jobs or dispatch the workflow on the same `main` revision while it is current. It reuses the existing tag and resumes deploying. Keep published tags fixed. A new Pages deploy can be retried independently while its artifact is available. If GitHub refuses a tag for an older source that changed workflow files, run the workflow for the current `main` revision.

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

For a first-party host that tracks upstream source, such as PixelDoll, use `npm install github:Shilo/pixiful#main`. Commit `package.json` and `package-lock.json`, and use `npm ci` for repeatable builds. The manifest names `main` and npm records the resolved Git commit SHA in the lockfile. Run `npm update pixiful` to move the lock forward, test the host and commit the refreshed lockfile. Automation that follows upstream per run can resolve `main` once and install `github:Shilo/pixiful#<sha>` in every job for that run.

Source refs run `prepare` to build the library when `dist/` is missing. Allow time for installing development dependencies and compiling TypeScript. Vite requires Node.js 20.19+ on the 20.x line, or 22.12+. The Pixiful workflow tests on Node.js 24.22.1, which also supports its development and test tools. npm 11.21 can warn about install scripts that are outside `allowScripts`. After reviewing the source, approve `pixiful` with `npm install-scripts approve pixiful` if your install policy requires it. With pnpm 10, allow Pixiful in `onlyBuiltDependencies` in `pnpm-workspace.yaml`, or use `pnpm approve-builds` when prompted. Yarn Berry chooses how to pack Git dependencies from the target lockfile and uses `prepack` as its native packaging hook. Prefer a release tag with Yarn Berry, or verify the source-ref install in your own toolchain.

For a page without a bundler, use the full pinned URL `https://cdn.jsdelivr.net/gh/Shilo/pixiful@vX.Y.Z/dist/index.js`. The editor loads its chunks relative to that URL, and the GIF encoder carries its own inline worker. Use exact tags so CDN caches always point to one immutable set of files.

## GitHub Pages setup

1. Verify `pixiful.app` on the owner's GitHub account and configure the apex domain DNS for GitHub Pages. Use the records from [GitHub's custom-domain instructions](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).
2. In `Shilo/pixiful`, open **Settings → Pages**. Choose **GitHub Actions** as the source, set the custom domain to `pixiful.app`, and enforce HTTPS after GitHub issues the certificate.
3. Push and merge the workflow, or dispatch **CI, release and Pages** from `main` after it lands. It uses GitHub's built-in token. If a tag ruleset applies, allow the workflow to create `vX.Y.Z` tags. After the first release, check that the tag and release appear, the domain opens, and npm and jsDelivr can retrieve that tag.

The workflow deploys the exact tested `dist-app/` artifact after the library release job succeeds. The relative build paths also support Pages project URLs and other static subpaths.

## Offline use and updates

Open the standalone app over HTTPS. On a browser that offers installation, use its install or add-to-home-screen command. The app caches its HTML, icons and executable files, including lazy editor and GIF code, once the first download finishes. The service worker checks file hashes during installation so a partial deployment leaves the previous version available. Host pages that embed the library manage their own offline support.

When an update is ready, Pixiful shows **Update now** and **Later**. A refresh alone keeps the old version. Update now stops editing, stores the open drawing in IndexedDB recovery, even one already saved to a file, and reads the stored copy back to confirm it matches. Only then does the new version activate. Before reloading, it takes and confirms a second backup, and a file save that finishes meanwhile leaves that record in place. If any backup fails, nothing reloads, editing resumes, and the notice asks you to save first. The drawing comes back on the canvas, while undo history and the remembered save location reset. Recovery keeps committed pixels, so a paste or move that has not been placed yet is not kept. If other Pixiful tabs or installed windows are open, it asks you to close them first, because activating the new version removes the files the old tabs still load and recovery holds only one drawing. Later hides the notice, and the update then applies after every Pixiful tab and window closes. A build without Update now still needs all its windows closed once.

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
