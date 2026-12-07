# Load paths: startup, image open, project save and load, autosave

6 December 2026. This records the measured startup and file paths. It covers cold start, embedding, image import and paste, project files, Aseprite files, and IndexedDB autosave. It lists what changed, what didn't help and what is left. It uses the harness from [04](04-benchmark-methodology.md).

## Method

- **Harness.** `bench/browser/run.mjs` interleaves the before and after builds in randomized rounds. It reports clustered bootstrap CIs of the median ratio and a Holm-adjusted Mann-Whitney test on per-round medians. See [04](04-benchmark-methodology.md) for the method.
- **Before build.** "Before" is a frozen copy of the library and app built from `52a81fd`, kept in `bench/browser/builds/before/` and `before-app/` (gitignored). "After" is the current `npm run build`. Variants pick a build with `?lib=` or `?app=`.
- **Network.** New option `--network reference` emulates the budget's reference connection through CDP: 10 Mbit/s down, 2 Mbit/s up, 80 ms RTT, cache disabled. It also serves text responses gzip-compressed (level 9), as Pages does. Every load scenario uses it.
- **CPU.** CDP throttle at 1x, 4x and 6x. 4x and 6x stand in for mid-range and low-end phones. Setup runs unthrottled where a scenario says so (`unthrottledSetup`), so only the timed work is slowed.
- **Machine.** Chromium 159 headless, i7-13700K, Windows 11, viewport 1280 × 800 at DPR 1, SwiftShader WebGL (Canvas 2D renderer). The machine was shared: host CPU was 35–55% busy during the campaign. Read ratios and CIs, not absolute times.
- **Rerun.** `bash bench/browser/load-suite.sh` runs the whole campaign, one process at a time, into `bench/results/load/`. `node bench/browser/load-report.mjs bench/results/load/*.json` builds the table below.

Scenarios (`bench/browser/scenarios/load-*.mjs`, variants in `bench/browser/variants/load/`):

| Scenario | Timed span |
| --- | --- |
| `load-app-cold` | Standalone app in a fresh same-origin iframe (empty module map, no cache, no service worker): navigation start until a 256² document is displayed and a scripted pencil dot is committed. This is the budget's time to interactive. |
| `load-mount-cold` | Host page already loaded: `document.createElement("pixiful-editor")` with a fresh module map until the same pencil dot is committed. Covers the loader, the editor chunk and their imports. |
| `load-open-image` | The editor's own file-open path for PNG, JPEG, WebP and GIF at 256², 1920 × 1080 and 3840 × 2160, until the new document is presented (`viewport.source.busy` clear). |
| `load-paste` | Paste of a 4K PNG through the editor's clipboard path, until presented. |
| `load-project` | `.pxproj` save (document to Blob) and load (file to presented document) at 512² × 4 layers, HD × 4, 4K × 1 and 4K × 8 (1 trial per round at 4K × 8). |
| `load-autosave` | App autosave of a 4K, 1-layer document after one edit. `latency` is edit to IndexedDB commit. `gap` is the longest frame interval while it runs, with a pencil stroke animating. Long Animation Frames are attributed from the top window. |
| `load-aseprite` | `.aseprite` open and save at HD × 4 layers. |

**About the verdicts.** Project, autosave and Aseprite runs use 5 rounds. With 5 per-round medians on each side, the smallest two-sided Mann-Whitney p is about 0.012. Holm's adjustment across the 6–8 comparisons in one run lifts that above 0.05. Those rows therefore say "no significant difference" even with 5 of 5 rounds faster and a CI far below 1. For them, read the clustered CI of the ratio. Rows with 10 rounds (startup) or fewer comparisons per run do get the "faster" verdict.

## What changed

1. **Native base64** (`src/core/codec.ts`). `Uint8Array.prototype.toBase64` and `Uint8Array.fromBase64` where available (Chromium 140+, Firefox 133+, Safari 18.2+). Otherwise a table-based encoder with 12-bit pair lookups and a `TextDecoder`, and `atob` for decoding. The old per-byte `String.fromCharCode` loop took about 400 ms per 4K cel; native takes about 6 ms. Decoding keeps the forgiving rules of `atob` the old decoder used (ASCII whitespace ignored, padding optional) and rejects anything else.
2. **Sliced compression that yields.** `pipeBytes` writes `CompressionStream` and `DecompressionStream` input in 256 KiB slices. It yields to the event loop every 8 ms through a `MessageChannel` task, and collects the output into one exact-size buffer. `scheduler.yield()` was tried first and dropped: its continuations run ahead of rendering, so autosave still produced frames of about 100 ms. Project cels now compress and inflate concurrently, and results are written in order. Aseprite `deflate` uses the same helper.
3. **`projectToBlob`.** Save and autosave build the file as a Blob from parts: the JSON head, base64 slices of 768 KiB (a multiple of 3, so slices join without padding), and the tail. This avoids one giant string and a 68 ms Blob copy at 4K. The output is byte-identical to `projectToJSON`, which a unit test asserts.
4. **Worker pool for large cels** (`src/core/codec-pool.ts`, `codec.worker.ts`). Cels of 1 MiB or more compress and inflate on up to `min(4, cores − 1)` workers. Workers are created lazily from an inline module, and the pool is a lazy chunk (1.65 KiB gzip). They stop after 5 s idle. If a worker can't start (for example under a strict CSP without `worker-src blob:`) or fails, the pool marks itself broken and the main-thread path runs instead. Errors map to the same `ProjectFormatError` messages.
5. **Parallel startup fetches.** The app's `index.html` now gets `modulepreload` links for the editor chunk and its imports (`app/preload-build.ts`), so they load together with the entry. In the library build, `loadEditorChunk()` starts `core.js` and the project chunk alongside `mount.js`, which removes two levels of the import waterfall. Lib and app builds tell the two cases apart through the `__PIXIFUL_LIB__` define.

The file formats are unchanged. Old projects load: a fixture written by the before build is in `test/fixtures/project/v1-before-codec.pxproj` and tested. The version rules and every error message are unchanged.

## Results: startup (time to interactive)

Medians in ms with 95% CIs, before → after. Budget: ≤1,500 ms p95 cold at the reference connection.

| Path | CPU | Before median | After median | After p95 | Ratio [95% CI] |
| --- | ---: | ---: | ---: | ---: | --- |
| App cold start to first pencil input | 1x | 444 | 350 | 379 | 0.79 [0.78, 0.80] faster |
| | 4x | 590 | 506 | 629 | 0.86 [0.78, 0.92] faster |
| | 6x | 747 | 626 | 799 | 0.84 [0.81, 0.91] faster |
| Embedded element mount to first pencil input | 1x | 548 | 448 | 465 | 0.82 [0.81, 0.83] faster |
| | 4x | 712 | 604 | 687 | 0.85 [0.82, 0.88] faster |
| | 6x | 870 | 761 | 962 | 0.87 [0.83, 0.94] faster |

Request waterfalls at the reference connection, 1x:

- **App before:** the entry chunk finished at 116–221 ms. Only then did the mount chunk and its imports start, finishing at 236–437 ms.
- **App after:** all chunks are requested together and finish at 106–315 ms.
- **Library before:** four request levels: `index.js`, then `version.js` and `errors`, then `mount`, then `core.js` and the project chunk.
- **Library after:** `core.js` and the project chunk load in parallel with `mount`. The `version` and `errors` level remains (see "Left").

Every startup p95 is well inside the 1,500 ms budget, at 6x too (799 ms app, 962 ms mount). The improvement is round trips, not bytes. The loader grew by 46 B gzip (2.90 of 3.00 KiB).

## Results: images and paste

Image open and paste showed no significant difference, as expected, because those paths weren't changed. Removing a pixel copy in `decodeImage` was tried and gave no measurable win, so it was reverted. Where the time goes:

- Decode (`createImageBitmap` plus `getImageData`) takes about 100 ms at 4K and 1x.
- The rest is the render track's time-sliced full recomposite that presents the new document. That code is owned by the render refactor, not this work.

One cell was flagged "slower": PNG at 1080 and 6x, 1.07 [1.02, 1.13], 0 of 5 rounds faster. A 10-round rerun on its own did not reproduce it: 0.99 [0.87, 1.11], 7 of 10 rounds faster, so it is treated as drift.

| Open (median ms, after) | 256² 1x | HD 1x | 4K 1x | 4K 4x |
| --- | ---: | ---: | ---: | ---: |
| PNG | 19.1 | 60.4 | 237 | 665 |
| JPEG | 20.0 | 38.0 | 130 | 500 |
| WebP | 19.9 | 75.5 | 265 | 938 |
| GIF | 19.2 | 34.9 | 111 | 475 |

Paste 4K PNG: 306 ms at 1x, 1.80 s at 4x and 1.99 s at 6x (no significant difference from before).

## Results: project save and load

Median before → after, with the ratio and its clustered 95% CI. In every row, every round was faster.

| Document | Op | 1x | 4x | 6x |
| --- | --- | --- | --- | --- |
| 512² × 4 | save | 127 → 25.9 ms (0.20 [0.20, 0.22]) | 558 → 66.5 ms (0.12 [0.12, 0.12]) | |
| | load | 36.1 → 24.9 ms (0.69 [0.68, 0.72]) | 218 → 139 ms (0.64 [0.59, 0.68]) | |
| HD × 4 | save | 990 → 198 ms (0.20 [0.17, 0.20]) | 7.79 → 0.41 s (0.05 [0.05, 0.06]) | 8.76 → 0.70 s (0.08 [0.08, 0.08]) |
| | load | 269 → 162 ms (0.60 [0.55, 0.65]) | 1.49 → 0.66 s (0.44 [0.40, 0.52]) | 2.12 → 1.37 s (0.64 [0.40, 0.96]) |
| 4K × 1 | save | 919 → 529 ms (0.58 [0.56, 0.59]) | 7.74 → 0.77 s (0.10 [0.10, 0.11]) | 10.6 → 1.65 s (0.16 [0.16, 0.18]) |
| | load | 239 → 165 ms (0.69 [0.66, 0.71]) | 1.52 → 0.55 s (0.36 [0.35, 0.39]) | 1.93 → 1.40 s (0.73 [0.59, 0.80]) |
| 4K × 8 | save | 9.96 → 1.39 s (0.14 [0.14, 0.28]) | | |
| | load | 3.09 → 1.97 s (0.64 [0.49, 0.75]) | 13.4 → 5.80 s (0.43 [0.38, 0.53]) | |

A 4K cel used to cost about 480 ms to deflate, about 400 ms for base64, and a 68 ms Blob copy. Native base64 takes the base64 cost to about 6 ms. The pool spreads the deflate across cores, and `projectToBlob` removes the copy. Throttling slows the main thread but not the workers' wall time as much, so the gains grow at 4x and 6x. A 4K × 1 save stays at about 0.5 s at 1x because one cel is one deflate job. Splitting one cel's deflate across workers would change the stream format, so it wasn't done.

## Results: IndexedDB autosave of a 4K project

| Metric | CPU | Before median | After median | After p95 | Ratio [95% CI] |
| --- | ---: | ---: | ---: | ---: | --- |
| Longest frame gap while autosaving | 1x | 1.71 s | 104 ms | 116 ms | 0.06 [0.06, 0.06] faster |
| | 4x | 6.22 s | 277 ms | 393 ms | 0.04 [0.03, 0.05] faster |
| | 6x | 12.3 s | 588 ms | 701 ms | 0.05 [0.03, 0.07] faster |
| Edit to IndexedDB commit | 1x | 2.65 s | 2.39 s | 4.22 s | 0.90 [0.77, 1.32] no significant difference |
| | 4x | 9.12 s | 3.04 s | 5.97 s | 0.33 [0.26, 0.49] faster |
| | 6x | 8.93 s | 2.01 s | 3.70 s | 0.23 [0.13, 0.31] faster |

Before, autosave froze input for the whole serialization: 1.7 s at 1x and 12 s at 6x for a 37 MB record. Now it yields to rendering throughout.

The longest remaining frame is the `IDBRequest.onsuccess` handler in `app/autosave.ts`, about 100 ms at 1x. That handler reads the stored 37 MB record (structured-clone deserialization) to detect conflicts with other tabs, then structured-clones the new 37 MB string in `put`.

Latency at 1x is noisy (p95 4.2 s) because of the pool's GC churn on a shared machine. At 4x and 6x the pool's off-main-thread deflate dominates and latency falls 3–4x.

## Results: Aseprite at HD × 4

| Op | CPU | Before | After | Ratio [95% CI] |
| --- | ---: | ---: | ---: | --- |
| open | 1x | 257 ms | 248 ms | 0.96 [0.80, 1.00] |
| | 4x | 1.76 s | 1.71 s | 0.97 [0.91, 1.07] |
| save | 1x | 544 ms | 549 ms | 1.01 [0.85, 1.05] |
| | 4x | 4.04 s | 4.04 s | 1.00 [0.60, 1.08] |

The Aseprite results show no difference. Aseprite cels are zlib streams, compressed one at a time on the main thread. The sliced `deflate` keeps the frame rate up but not the total time. Routing Aseprite through the pool would cut the save time the way it did for projects.

## Tried and dropped

- **Copy removal in `decodeImage`:** no measurable difference; reverted.
- **`scheduler.yield()` for slicing:** starved rendering (frames of about 100 ms during autosave); replaced by a `MessageChannel` task.
- **Storing the autosave record as a Blob in IndexedDB.** This would remove the 37 MB string clone, but an older app version in another tab reads `project` as a string. During the multi-tab update window that tab could drop or overwrite the recovery record. It needs an owner decision and a record-format migration.

## Left

- **Autosave `onsuccess` frame (about 100 ms at 4K):** the conflict check reads the whole previous record. A small metadata record next to it would avoid the read, but every app version that writes the record would have to keep it in sync. This should be done together with the Blob record above.
- **Library startup:** `version.js` and `errors` still form one import level before `mount`. Folding them into the loader would cost loader bytes (the loader is at 2.90 of 3.00 KiB).
- **Image open and paste:** after decoding, the time is in the render track's recomposite. That is for the render refactor.
- **Aseprite save:** route cel deflate through the codec pool.
- **Other browsers and devices:** Firefox, WebKit and real phones were not benchmarked. The e2e suites cover their correctness (pool, fallback and formats).

## Full results

Every row of the campaign (`bench/results/load/*.md` has the per-run reports, with the outlier share, MDE, CDP counters and machine load).

| Scenario | Parameters | CPU | n | Before median ms [95% CI] | Before p95 | After median ms [95% CI] | After p95 | After/before [95% CI] | Rounds faster | Verdict |
|---|---|---:|---:|---|---|---|---|---|---:|---|
| app-cold | - | 1x | 30 | 444 [440, 450] | 481 [454, 487] | 350 [346, 354] | 379 [360, 385] | 0.79 [0.78, 0.80] | 10/10 | faster |
| app-cold | - | 4x | 30 | 590 [583, 601] | 678 [619, 699] | 506 [480, 531] | 629 [558, 668] | 0.86 [0.78, 0.92] | 9/10 | faster |
| app-cold | - | 6x | 30 | 747 [717, 761] | 895 [808, 1.05 s] | 626 [606, 655] | 799 [694, 981] | 0.84 [0.81, 0.91] | 9/10 | faster |
| aseprite | op=open, res=1080, layers=4 | 1x | 15 | 257 [254, 275] | 330 [275, 375] | 248 [230, 256] | 270 [253, 292] | 0.96 [0.80, 1.00] | 5/5 | no significant difference |
| aseprite | op=open, res=1080, layers=4 | 4x | 15 | 1.76 s [1.56 s, 1.94 s] | 2.07 s [1.94 s, 2.23 s] | 1.71 s [1.60 s, 1.90 s] | 2.07 s [1.87 s, 2.19 s] | 0.97 [0.91, 1.07] | 3/5 | no significant difference |
| aseprite | op=save, res=1080, layers=4 | 1x | 15 | 544 [521, 660] | 685 [588, 714] | 549 [526, 569] | 604 [568, 643] | 1.01 [0.85, 1.05] | 1/5 | no significant difference |
| aseprite | op=save, res=1080, layers=4 | 4x | 15 | 4.04 s [3.90 s, 4.28 s] | 4.48 s [4.26 s, 4.75 s] | 4.04 s [3.63 s, 4.33 s] | 4.75 s [4.33 s, 5.04 s] | 1.00 [0.60, 1.08] | 3/5 | no significant difference |
| autosave | res=2160, layers=1, metric=gap | 1x | 15 | 1.71 s [1.64 s, 1.78 s] | 2.21 s [1.85 s, 2.23 s] | 104 [101, 114] | 116 [113, 119] | 0.06 [0.06, 0.06] | 5/5 | faster |
| autosave | res=2160, layers=1, metric=gap | 4x | 15 | 6.22 s [5.36 s, 6.72 s] | 8.17 s [6.74 s, 8.80 s] | 277 [206, 334] | 393 [317, 402] | 0.04 [0.03, 0.05] | 5/5 | faster |
| autosave | res=2160, layers=1, metric=gap | 6x | 15 | 12.30 s [7.34 s, 13.09 s] | 13.68 s [12.92 s, 13.89 s] | 588 [329, 648] | 701 [630, 763] | 0.05 [0.03, 0.07] | 5/5 | faster |
| autosave | res=2160, layers=1, metric=latency | 1x | 15 | 2.65 s [2.57 s, 2.73 s] | 2.92 s [2.73 s, 3.06 s] | 2.39 s [1.98 s, 3.55 s] | 4.22 s [3.52 s, 4.57 s] | 0.90 [0.77, 1.32] | 2/5 | no significant difference |
| autosave | res=2160, layers=1, metric=latency | 4x | 15 | 9.12 s [8.40 s, 9.55 s] | 9.88 s [9.53 s, 9.89 s] | 3.04 s [2.67 s, 4.40 s] | 5.97 s [4.21 s, 5.98 s] | 0.33 [0.26, 0.49] | 5/5 | faster |
| autosave | res=2160, layers=1, metric=latency | 6x | 15 | 8.93 s [7.90 s, 9.91 s] | 16.11 s [11.34 s, 16.18 s] | 2.01 s [1.91 s, 2.65 s] | 3.70 s [2.41 s, 4.21 s] | 0.23 [0.13, 0.31] | 5/5 | faster |
| mount-cold | size=256 | 1x | 30 | 548 [539, 553] | 577 [560, 643] | 448 [445, 451] | 465 [457, 473] | 0.82 [0.81, 0.83] | 10/10 | faster |
| mount-cold | size=256 | 4x | 30 | 712 [689, 755] | 839 [795, 924] | 604 [593, 622] | 687 [675, 736] | 0.85 [0.82, 0.88] | 10/10 | faster |
| mount-cold | size=256 | 6x | 30 | 870 [838, 909] | 1.01 s [972, 1.11 s] | 761 [741, 822] | 962 [836, 975] | 0.87 [0.83, 0.94] | 9/10 | faster |
| open-image | format=gif, res=1080 | 1x | 15 | 34.8 [32.5, 41.1] | 56.2 [41.0, 73.7] | 34.9 [31.9, 36.5] | 45.7 [36.5, 50.5] | 1.00 [0.82, 1.08] | 3/5 | no significant difference |
| open-image | format=gif, res=2160 | 1x | 15 | 110 [108, 116] | 118 [115, 118] | 111 [109, 116] | 127 [115, 129] | 1.01 [0.99, 1.06] | 2/5 | no significant difference |
| open-image | format=gif, res=2160 | 4x | 15 | 504 [480, 571] | 649 [572, 753] | 475 [448, 496] | 534 [492, 547] | 0.94 [0.79, 0.99] | 4/5 | no significant difference |
| open-image | format=gif, res=256 | 1x | 15 | 19.6 [19.3, 19.9] | 20.9 [19.9, 21.3] | 19.2 [18.9, 19.6] | 20.5 [19.4, 20.5] | 0.98 [0.97, 0.99] | 5/5 | no significant difference |
| open-image | format=jpeg, res=1080 | 1x | 15 | 36.9 [35.5, 40.0] | 47.2 [39.3, 56.8] | 38.0 [36.0, 40.8] | 57.0 [42.6, 67.7] | 1.03 [0.96, 1.15] | 2/5 | no significant difference |
| open-image | format=jpeg, res=2160 | 1x | 15 | 128 [124, 138] | 143 [135, 144] | 130 [126, 136] | 150 [134, 161] | 1.01 [0.96, 1.05] | 2/5 | no significant difference |
| open-image | format=jpeg, res=2160 | 4x | 15 | 515 [467, 555] | 594 [556, 624] | 500 [486, 540] | 554 [523, 577] | 0.97 [0.91, 1.10] | 4/5 | no significant difference |
| open-image | format=jpeg, res=256 | 1x | 15 | 19.1 [18.6, 19.4] | 20.4 [19.3, 21.5] | 20.0 [19.5, 21.5] | 23.8 [21.0, 24.2] | 1.05 [1.02, 1.15] | 1/5 | no significant difference |
| open-image | format=png, res=1080 | 1x | 15 | 64.7 [62.0, 75.7] | 89.3 [72.4, 90.2] | 60.4 [59.1, 67.9] | 78.1 [66.4, 84.2] | 0.93 [0.79, 1.10] | 4/5 | no significant difference |
| open-image | format=png, res=1080 | 4x | 15 | 204 [191, 222] | 232 [222, 238] | 215 [205, 228] | 246 [229, 259] | 1.05 [0.94, 1.19] | 1/5 | no significant difference |
| open-image | format=png, res=1080 | 6x | 15 | 297 [289, 304] | 328 [307, 335] | 320 [309, 335] | 340 [332, 341] | 1.07 [1.02, 1.13] | 0/5 | slower |
| open-image | format=png, res=2160 | 1x | 15 | 221 [206, 235] | 259 [237, 277] | 237 [218, 248] | 271 [251, 279] | 1.07 [0.98, 1.22] | 1/5 | no significant difference |
| open-image | format=png, res=2160 | 4x | 15 | 674 [653, 810] | 1.06 s [810, 1.12 s] | 665 [637, 717] | 962 [711, 1.03 s] | 0.99 [0.90, 1.07] | 3/5 | no significant difference |
| open-image | format=png, res=2160 | 6x | 15 | 1.46 s [1.11 s, 1.87 s] | 2.09 s [1.77 s, 2.27 s] | 1.44 s [1.22 s, 1.80 s] | 2.05 s [1.81 s, 2.19 s] | 0.98 [0.84, 1.40] | 2/5 | no significant difference |
| open-image | format=png, res=256 | 1x | 15 | 19.2 [18.8, 19.4] | 20.4 [19.4, 21.5] | 19.1 [18.8, 19.8] | 21.2 [19.9, 21.6] | 1.00 [0.98, 1.01] | 3/5 | equivalent |
| open-image | format=png, res=256 | 4x | 15 | 48.9 [40.5, 53.2] | 59.8 [53.4, 61.8] | 40.0 [37.6, 45.4] | 111 [46.5, 143] | 0.82 [0.75, 1.04] | 3/5 | no significant difference |
| open-image | format=png, res=256 | 6x | 15 | 67.3 [63.2, 73.6] | 96.5 [73.4, 101] | 65.7 [54.9, 67.6] | 93.7 [69.3, 95.6] | 0.98 [0.77, 1.23] | 4/5 | no significant difference |
| open-image | format=webp, res=1080 | 1x | 15 | 73.1 [72.2, 77.4] | 81.7 [76.4, 83.6] | 75.5 [72.7, 81.1] | 95.6 [81.2, 98.0] | 1.03 [0.99, 1.12] | 2/5 | no significant difference |
| open-image | format=webp, res=2160 | 1x | 15 | 267 [259, 270] | 280 [272, 287] | 265 [262, 272] | 278 [272, 279] | 0.99 [0.98, 1.02] | 3/5 | equivalent |
| open-image | format=webp, res=2160 | 4x | 15 | 1.08 s [741, 1.38 s] | 1.58 s [1.32 s, 1.64 s] | 938 [697, 1.25 s] | 1.38 s [1.24 s, 1.49 s] | 0.87 [0.74, 1.27] | 4/5 | no significant difference |
| open-image | format=webp, res=256 | 1x | 15 | 19.2 [18.7, 20.1] | 20.6 [20.0, 21.2] | 19.9 [19.0, 20.0] | 20.3 [20.0, 20.5] | 1.04 [0.98, 1.05] | 2/5 | no significant difference |
| paste | res=2160, format=png | 1x | 15 | 304 [296, 315] | 342 [318, 360] | 306 [296, 315] | 329 [317, 339] | 1.01 [0.97, 1.03] | 4/5 | equivalent |
| paste | res=2160, format=png | 4x | 15 | 1.71 s [1.13 s, 1.97 s] | 2.24 s [1.97 s, 2.26 s] | 1.80 s [1.10 s, 1.90 s] | 2.71 s [1.91 s, 2.85 s] | 1.05 [0.95, 1.11] | 2/5 | no significant difference |
| paste | res=2160, format=png | 6x | 15 | 1.81 s [1.78 s, 2.18 s] | 4.52 s [2.07 s, 8.61 s] | 1.99 s [1.87 s, 2.42 s] | 6.64 s [2.71 s, 8.69 s] | 1.10 [0.92, 1.34] | 2/5 | no significant difference |
| project | op=load, doc=1080x4 | 1x | 10 | 269 [263, 289] | 307 [279, 319] | 162 [156, 185] | 191 [175, 193] | 0.60 [0.55, 0.65] | 5/5 | no significant difference |
| project | op=load, doc=1080x4 | 4x | 10 | 1.49 s [1.43 s, 1.86 s] | 1.96 s [1.72 s, 2.02 s] | 661 [634, 762] | 799 [711, 826] | 0.44 [0.40, 0.52] | 5/5 | no significant difference |
| project | op=load, doc=1080x4 | 6x | 10 | 2.12 s [1.63 s, 2.73 s] | 3.16 s [2.34 s, 3.31 s] | 1.37 s [1.02 s, 1.62 s] | 1.84 s [1.50 s, 1.85 s] | 0.64 [0.40, 0.96] | 4/5 | faster |
| project | op=load, doc=2160x1 | 1x | 10 | 239 [227, 248] | 251 [247, 252] | 165 [158, 170] | 175 [169, 180] | 0.69 [0.66, 0.71] | 5/5 | no significant difference |
| project | op=load, doc=2160x1 | 4x | 10 | 1.52 s [1.18 s, 1.83 s] | 1.87 s [1.64 s, 1.89 s] | 549 [539, 575] | 625 [562, 650] | 0.36 [0.35, 0.39] | 5/5 | no significant difference |
| project | op=load, doc=2160x1 | 6x | 10 | 1.93 s [1.79 s, 2.25 s] | 2.59 s [1.98 s, 2.65 s] | 1.40 s [1.03 s, 1.71 s] | 1.97 s [1.50 s, 2.00 s] | 0.73 [0.59, 0.80] | 5/5 | faster |
| project | op=load, doc=2160x8 | 1x | 5 | 3.09 s [3.07 s, 3.16 s] | 3.15 s [3.08 s, 3.16 s] | 1.97 s [1.51 s, 2.36 s] | 2.29 s [1.91 s, 2.36 s] | 0.64 [0.49, 0.75] | 5/5 | faster |
| project | op=load, doc=2160x8 | 4x | 5 | 13.40 s [10.95 s, 14.88 s] | 14.67 s [13.25 s, 14.88 s] | 5.80 s [5.68 s, 5.93 s] | 5.91 s [5.78 s, 5.93 s] | 0.43 [0.38, 0.53] | 5/5 | faster |
| project | op=load, doc=512x4 | 1x | 10 | 36.1 [34.6, 36.5] | 36.7 [36.3, 36.9] | 24.9 [24.4, 25.8] | 26.5 [25.4, 27.0] | 0.69 [0.68, 0.72] | 5/5 | no significant difference |
| project | op=load, doc=512x4 | 4x | 10 | 218 [201, 226] | 233 [224, 237] | 139 [130, 144] | 150 [142, 154] | 0.64 [0.59, 0.68] | 5/5 | no significant difference |
| project | op=save, doc=1080x4 | 1x | 10 | 990 [950, 1.06 s] | 1.25 s [1.00 s, 1.30 s] | 198 [186, 202] | 223 [200, 236] | 0.20 [0.17, 0.20] | 5/5 | no significant difference |
| project | op=save, doc=1080x4 | 4x | 10 | 7.79 s [7.28 s, 8.04 s] | 8.22 s [7.98 s, 8.29 s] | 410 [383, 429] | 446 [418, 459] | 0.05 [0.05, 0.06] | 5/5 | no significant difference |
| project | op=save, doc=1080x4 | 6x | 10 | 8.76 s [8.36 s, 9.23 s] | 9.71 s [8.89 s, 10.09 s] | 703 [660, 732] | 1.51 s [722, 2.13 s] | 0.08 [0.08, 0.08] | 5/5 | faster |
| project | op=save, doc=2160x1 | 1x | 10 | 919 [914, 940] | 998 [932, 1.03 s] | 529 [524, 542] | 564 [533, 577] | 0.58 [0.56, 0.59] | 5/5 | no significant difference |
| project | op=save, doc=2160x1 | 4x | 10 | 7.74 s [7.42 s, 7.84 s] | 7.97 s [7.78 s, 8.06 s] | 765 [755, 828] | 892 [771, 911] | 0.10 [0.10, 0.11] | 5/5 | no significant difference |
| project | op=save, doc=2160x1 | 6x | 10 | 10.60 s [10.09 s, 10.97 s] | 11.69 s [10.67 s, 12.02 s] | 1.65 s [1.03 s, 3.17 s] | 4.02 s [2.55 s, 4.22 s] | 0.16 [0.16, 0.18] | 5/5 | faster |
| project | op=save, doc=2160x8 | 1x | 5 | 9.96 s [7.59 s, 10.84 s] | 10.68 s [9.59 s, 10.84 s] | 1.39 s [1.34 s, 2.86 s] | 2.85 s [1.38 s, 2.86 s] | 0.14 [0.14, 0.28] | 5/5 | faster |
| project | op=save, doc=512x4 | 1x | 10 | 127 [126, 129] | 130 [128, 131] | 25.9 [25.3, 29.2] | 29.9 [27.2, 30.2] | 0.20 [0.20, 0.22] | 5/5 | no significant difference |
| project | op=save, doc=512x4 | 4x | 10 | 558 [546, 575] | 590 [566, 594] | 66.5 [62.9, 73.3] | 75.9 [68.0, 76.9] | 0.12 [0.12, 0.12] | 5/5 | no significant difference |

## Round 2: Aseprite saves, the autosave transaction, leaving the page, review fixes

7 December 2026. Same harness, machine and method as above. "Before" is now a frozen build of the branch as round 1 left it (`3c2cf46`), so every ratio below is the gain of round 2 alone. Each run interleaves 5 rounds × 3 trials. Per-run reports are in `bench/results/load/*-r2-*.md` and `*-r2b-*.md`.

### What changed

1. **Aseprite cels in the codec pool** (`src/io/aseprite/encode.ts`, `zlib.ts`). The worker gets a third op, `zlib` (`CompressionStream("deflate")`, the stream Aseprite stores). Before writing, the encoder starts every cel of 1 MiB or more on the pool, then writes the results in file order. A cel's bytes are built when a worker takes the job, so only as many copies exist as workers run. Where workers can't start, large cels deflate on the main thread one at a time. The file layout is unchanged: the Aseprite fixtures still save byte for byte, and new tests round-trip large cels through the pool and through the refused-worker path.
2. **Cheaper Aseprite planning.** `contentBounds` scans in from each edge and stops at the first pixel with alpha, so a full cel costs a row and a column, not 8.3 M pixels at 4K. The planning pass yields every 8 ms.
3. **Autosave transaction in a worker** (`app/recovery-writer.ts`, `app/recovery.worker.ts`). The page passes the project Blob from `getProject()` to a module worker. The worker reads the Blob as text and runs the same `storeAutosave` check and `put` as the page did. It keeps the text it last wrote, so the next comparison doesn't read the Blob again. The page no longer builds the 37 MB string (about 20 ms), deserializes the stored record (about 18 ms), compares the two (about 13 ms) or clones the new one into IndexedDB (about 25 ms). Those costs were measured in Chromium at 4K; Firefox and WebKit pay similar or larger ones. If the worker can't start or stops, the same store runs on the page. If a write was committed just before the worker stopped, the retry finds it and treats it as stored.
4. **Leaving the page stores pending edits.** On `visibilitychange` to hidden, `pagehide` and `freeze`, the app cancels the 250 ms debounce and starts the write at once. The handler doesn't wait for the write.
5. **Review fixes in the round-1 code** (`src/core/project.ts`, `codec-offload.ts`, `codec-pool.ts`):
   - `deserializeProject` used to start cel inflates before it had checked the later cels. A damaged cel followed by an invalid one left an unhandled rejection, which crashed Node. Now every cel is checked and base64-decoded first, results are taken in file order, and the first damaged cel decides the error, as before round 1.
   - Save and load run at most four cel jobs at once (`lanes` in `codec-offload.ts`), instead of one compression stream per cel. Jobs that haven't started are cancelled when one fails.
   - The writers copy the cels of a document the caller can still edit. The editor's own snapshots are marked and not copied again.
   - `projectToBlob` builds the JSON head and tail piece by piece instead of searching the stringified head.
   - The pool starts one worker and grows once that worker reports that it started. A CSP that refuses `blob:` workers therefore logs one violation and sends one report, not three. A reply that doesn't match its job, or can't be read, now settles that job on the main thread.

### Why the autosave check still reads the whole record

The suggested alternative was a small metadata record (session ID and edit sequence) next to "current", written in the same transaction, so the conflict check could read only the metadata. It isn't safe while a tab of an older build is open, for example during an update.

- **Old builds don't update the metadata.** An older build writes "current" with a plain `put` and never touches the metadata, so after its write the metadata describes a record that is no longer stored.
- **The staleness can't be detected cheaply.** IndexedDB has no partial read, no modification stamp and no value-free change counter. A key-only read (`getKey`, `count`, `openKeyCursor`) returns the same thing before and after that `put`. Only reading the full record shows the change.
- **An index or object store needs a version bump.** That would make older builds' `indexedDB.open("pixel-editor", 2)` fail with `VersionError`, so their recovery would stop.
- **Stale metadata loses work.** If an older tab had stored another drawing, the new tab would overwrite it without moving it to "previous". If the older tab had changed only this drawing's project, the conflict would go unseen.

Both cases are now e2e tests, "an older build's tab that…", and both pass because the full check still runs, only off the main thread.

### Results

| Path | CPU | Before | After | Ratio [95% CI] | Rounds faster |
| --- | ---: | ---: | ---: | --- | ---: |
| Aseprite save HD × 4, total | 1x | 531 ms | 163 ms | 0.31 [0.24, 0.31] | 5/5 |
| | 4x | 2.95 s | 261 ms | 0.09 [0.07, 0.11] | 5/5 |
| Aseprite save HD × 4, longest frame | 1x | 40.6 ms | 25.9 ms | 0.64 [0.57, 0.67] | 5/5 |
| | 4x | 192 ms | 72.0 ms | 0.38 [0.35, 0.53] | 5/5 |
| Aseprite save 4K × 4, total | 1x | 5.22 s | 741 ms | 0.14 [0.12, 0.17] | 5/5 |
| Aseprite save 4K × 4, longest frame | 1x | 217 ms | 86.5 ms | 0.40 [0.20, 0.56] | 5/5 |
| Autosave 4K, longest frame | 1x | 95.4 ms | 25.1 ms | 0.26 [0.23, 0.42] | 5/5 |
| | 4x | 193 ms | 45.0 ms | 0.23 [0.18, 0.24] | 5/5 |
| | 6x | 285 ms | 63.6 ms | 0.22 [0.20, 0.24] | 5/5 |
| Autosave 4K, edit to commit | 1x | 1.41 s | 1.41 s | 1.00 [0.79, 1.01] | 2/5 |
| | 4x | 1.38 s | 1.19 s | 0.86 [0.80, 0.88] | 5/5 |
| | 6x | 1.68 s | 1.39 s | 0.83 [0.74, 0.85] | 5/5 |

Every row is "faster" under the Holm-adjusted test except the autosave latency at 1x (no significant difference).

- **Aseprite at 4K.** The before median was 5.2 s with a wide CI (3.9–6.1 s), although the machine was quieter than in round 1. The remaining longest frame, about 85 ms, is a single long animation frame in the mount chunk: `doc.snapshot()`, which copies the 132 MB document before encoding. Encoding itself no longer produces a long frame. An earlier run in this round, with the pool but before the planning change, cut the time (HD 828 → 288 ms) but not the gap (HD 46 → 57 ms, 4K 148 → 201 ms, no significant difference): the bounds scan of all cels ran in one task.
- **Autosave.** Long animation frames during an autosave fell from 3 per sample to none at 1x. The longest frame left (about 25 ms at 1x) is the project serialization's own slices. Latency is dominated by the 4K cel's deflate in one worker (about 0.5 s, see the project table) plus the debounce, so it moves only under throttling, where the main-thread string work it removed counted more.

**Project save and load (regression check).** At 512² × 4, HD × 4 and 4K × 1, every ratio is between 0.93 and 1.11, and every CI includes 1 or lies within ±3%. The four-job limit costs nothing measurable. HD × 4 load showed a 1.11 point estimate in both runs ([1.04, 1.12], then [0.99, 1.12] after the pool's ready signal), at 1–2 of 5 rounds slower. It is within the run's MDE (±5–9%), so it is recorded rather than claimed.

**Many small cels** (the review's probe: 64² × 8 layers × 500 frames, Node, peak RSS while saving). Round 1 took +858–941 MB because it ran one stream per cel. With the four-job limit it takes +0–196 MB, against +74–258 MB before round 1. Save takes 0.76–0.92 s (2.1–4.5 s before round 1). Load is unchanged at about 0.6–0.7 s. RSS sampling is coarse, so read these as ranges.

### Tests added

- **Unit:**
  - no unhandled rejection for a damaged cel followed by four kinds of invalid cel
  - error precedence in file order
  - at most four live compression streams for 40 cels
  - a save that is edited after the call still writes the original pixels
  - `lanes` order, width and cancel
  - large Aseprite cels round-trip without workers
- **E2E, all three browsers:**
  - large Aseprite cels exact through the pool (3 `zlib` jobs counted) and with workers refused
  - a real `worker-src 'self'` CSP header: at most one violation (it was 3)
  - the autosave uses the worker and the page reads "current" 0 times
  - the two older-build writer cases
  - the autosave with workers refused
  - hidden, `pagehide` and `freeze` each store the record with the debounce disabled

### Left after round 2

- **Aseprite save:** the document snapshot taken before encoding (`file-io.ts`, about 85 ms at 4K × 4) is the longest frame left. Copy-on-write cels would remove it.
- **Autosave:**
  - After each write the page reads the "previous" record back to refresh the Document menu. That is a full deserialization when another drawing sits there.
  - The first write after startup or after recovering sends the project string the page already holds (about 8 ms to clone).
  - A tab closed while a write is running keeps the previous record. These are listed in [known issues](../../project/known-issues.md).
- **Library startup, image open and paste, other browsers and devices:** unchanged from round 1's list.

## Round 2 review fixes

7 December 2026. Fixes for the round-2 review of the IO paths. Nothing here was benchmarked: the load paths are re-measured separately. Each fix has a unit test that failed before it.

1. **A deadline for each compression job** (`src/core/codec-pool.ts`). A worker that stayed alive but never answered held its job forever. `getProject()` never settled, so every later autosave only queued, Ctrl+S hung and "Update now" left the editor inert on "Backing up your drawing…". Each job now has a deadline of 30 s plus 1 s per MiB of its input or output, whichever is larger (about 63 s for a 4K cel). When it passes, the worker is stopped and the pool is marked broken, as after a worker error. The job and the queue reject with `PoolUnavailable`, so the existing main-thread paths run them, rebuilding any input the worker took. Idle workers stop at once. The reviewer's Playwright probe (a codec worker that goes silent after the first autosave) now stores the next record and `getProject()` resolves. No separate watchdog was added around serialization in `app/recovery-writer.ts`: the pool deadline bounds the only wait that could hang, and the main-thread work after it always finishes. Test: `test/unit/codec-pool.test.ts`, with a scripted worker and a fake clock.
2. **Cels decoded in their lane** (`src/core/project.ts`). Load decoded every cel's base64 before the first inflate, so up to about 265 MB of decoded input was alive at 4K × 8. Each lane now decodes its own cel just before inflating it, so at most four decoded cels wait. The cheap checks (duplicates, encoding, data type) still run up front, in file order. The first damaged cel still decides the error, and a cel that fails to decode or inflate cancels the cels not yet started. Test: `test/unit/codec.test.ts`, which counts decoded cels whose inflate hasn't started, for 40 cels: 36 before, at most 4 after.
3. **A cel that isn't an object** (`src/core/project.ts`). A `null` or primitive cel whose missing layer and frame matched layers and frames without IDs threw a raw `TypeError`. It now rejects with `ProjectFormatError` ("damaged (missing data)"), as [public-api.md](../../architecture/public-api.md) promises. This predates round 2.
4. **Hardening.**
   - **Worker failures that aren't about the data** (`codec.worker.ts`, `codec-pool.ts`). The worker reported every failure as a data error, so running out of memory or a stream that couldn't be made surfaced as a damaged cel. Replies now carry a `data` flag. It is set only for a stream error (`TypeError`) or too much output while inflating. Every other failure, and a failed input copy or `postMessage` on the page, rejects with `PoolUnavailable`, so the main thread runs the job again. A misclassified data error costs only a retry that fails the same way. `pipeBytes` now allocates the exact-size output before it starts writing, so a failed allocation leaves no write waiting on an unread stream. Tests: `test/unit/codec-worker.test.ts` (the worker script in Node) and `codec-pool.test.ts`.
   - **The recovery worker's failed writes** (`app/recovery-writer.ts`). A worker reply that failed for any reason other than a conflict reported "Local recovery is unavailable". The same store now runs once on the page first, and a record the worker did commit is recognized there as stored.
   - **Restarting the recovery worker.** One missed deadline or worker error moved every later autosave to the page for the rest of the session. After the page stores a record, the next write now starts a fresh worker, up to three times per page load. A worker that couldn't be created (workers refused) isn't tried again, and a stopped worker's late events never stop its successor. Tests: `test/unit/recovery-writer.test.ts`.

The file formats, recovery records and messages are unchanged, so older builds and records stay compatible in both directions. The `data` flag is internal: the pool inlines its own worker, so both sides always come from the same build. The remaining trade-off, the wait before a silent worker is given up, is in [known issues](../../project/known-issues.md).
