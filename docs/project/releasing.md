# Releasing Pixiful

## Versions and release builds

The [CI workflow](../../.github/workflows/ci.yml) checks pull requests and is reused by the [release and Pages workflow](../../.github/workflows/pages.yml). All pushes to `main` run checks. A release requires changes in shipped inputs since the last release, including editor and app files, build config, package metadata, the package README and the license. Before the first release, pushes are compared with the previous tip. A push containing several commits gets one version for its tip. PRs and manual runs on other branches only run the checks. New non-main runs cancel superseded checks on the same ref.

The source `package.json` version declares the series. The first release starts at `0.1.0`. The workflow bumps the patch for each new release in that series. To start a minor or major series, maintainers change the source version and lockfile in one PR, for example `npm version 0.2.0 --no-git-tag-version`. Use patch zero in that PR. The automated patch counter is independent of the number of Git commits and can go past 99.

CI builds both outputs with the chosen version, then runs the browser suites in parallel. The workflow saves `dist/` and the versioned package files in a new commit whose only parent is the tested source commit. The immutable `vX.Y.Z` tag points to that snapshot, and `main` stays free of build output. npm treats either `prepare` or `build` as a Git-install build trigger, so the snapshot omits both and ships ready to install. To rebuild a tag checkout, run `npm run build:lib` and `npm run build:app` after installing dependencies. The GitHub Release uses commit subjects for notes. The Document menu shows the release version on Pages and a `-dev` suffix on development and PR builds.

Main runs queue through deployment. If a newer source has already shipped, a late run for an ancestor verifies the source without publishing or rolling back the site. If a run stops after the tag is pushed, rerun its failed jobs or dispatch the workflow on the same `main` revision while it is current. It reuses the existing tag and resumes publishing or deploying. Keep published tags fixed. A new Pages deploy can be retried independently while its artifact is available. If GitHub refuses a tag for an older source that changed workflow files, run the workflow for the current `main` revision.

## Installing and updating Pixiful

To pin a release, substitute a published version for `vX.Y.Z` and commit the resulting dependency manifest and lockfile.

```sh
npm install github:Shilo/pixiful#vX.Y.Z
```

To update to the latest published release, resolve the exact tag first. With the GitHub CLI in a POSIX shell:

```sh
tag=$(gh api repos/Shilo/pixiful/releases/latest --jq .tag_name)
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

When an update is ready, Pixiful asks you to save your work, close all its tabs and installed windows, then reopen it. The browser activates the update after the old version's tabs close, so they can keep loading their own cached files, even offline. Save an editable `.pxproj` file before closing if you need a copy you can open again. The update preserves IndexedDB recovery, and undo history is tied to the open editing session.
