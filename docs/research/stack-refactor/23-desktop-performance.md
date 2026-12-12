# Desktop performance review

The baseline is local main at `01a143f72bafa9532dfb00b6a043b5ef3ec62b92`. It merges the preceding masked Move work with per-drawing recovery. The merge resolved one conflict in the autosave benchmark. The combined harness observes both storage formats and verifies real recovery and codec replies. A desktop smoke run passed one trial each against `497c8e8` and `01a143f7`.

The frozen app and library contain 389 files, built with Node 24.22.1. The SHA-256 manifest is `bench/browser/builds/baseline-01a143f7.sha256`. Run logs and JSON are under `test-results/performance-round-3/` in the same worktree. All runs used a Windows 11 desktop with an i7-13700K and 32 GiB RAM, one timed browser run at a time. Brush measurements used the RTX 3070 Ti through ANGLE/D3D11 where noted. Mobile hardware, physical input-to-display latency, and live AI services were outside this round.

## Review coverage

Six GPT-6.2 Sol reviewers at Medium reasoning split the first source pass. Their scopes overlapped on the raster path, renderer, playback, recovery, startup, and host contracts. Fresh reviewers then challenged the individual prototypes, fixture assertions, and fixes for concrete compatibility issues.

| Area | Evidence and disposition |
| --- | --- |
| Raster, input and history | Kept packed RGBA, exact tile history, real coalesced pointer samples, and host preview staging. Removed repeated brush geometry work and the zero-data copy for a fresh cel. Existing-cel capture still copies 31.64 MiB at 3840 × 2160. Sparse capture requires a before-write contract and tests for committed reads, refusal and snapshots. |
| Selection, composite and backends | Existing scalar and packed selection loops, occlusion and tile caching, bottom-to-top blending, and first-paint GPU promotion remain the controls. The next large stalls to isolate are masked Move's translated-mask allocation, dirty-area union on distant moves, and synchronous onion misses or renderer handoffs. The earlier synthetic reflected Move test checks exact placement and history, but its trajectory exercises only one side of the clamp. |
| Animation, workspace and layout | Indexed frame lookup for long hosted clips. The timeline still walks the DOM to mark the active occurrence, and a playback cache hit can still copy a whole surface. The current workspace already batches state changes and reuses keyed children. Source review identified thumbnail batches, live color-picker layout reads, and panel resize as distinct cases for future traces. |
| Recovery, import and export | Current recovery transactions check compact fenced metadata and store the full drawing. The two recovery reproductions in report 22 refer to the previous storage design. Unchanged-cel encode reuse, preview of large drafts, and eager standalone Save encodes are plausible opportunities. Retained snapshot copies and extra work before the next stroke need measurement before caching. The existing exact image decoders, compression limits, and file contracts stayed in place. |
| Host integration and AI | Reduced native rectangle copies and local attachment resizing. Reviewed PixelDoll's actual range selection, reflected composition, and save paths against Pixiful's controller. Benchmarks used the controller and generated assets. The actual Studio session with this package and provider-specific latency remain unverified. Prompt, preview ordering, payload formats, and host write policies stayed in place. |
| Startup, CSS, workers and distribution | Retained the measured no-framework DOM path, Vite/Rolldown split, async mount, lazy catalogs and AI, and offline inventory verification. Locale fetch overlap and mostly-unchanged PWA upgrades need top-level navigation benchmarks. The existing iframe benchmark bypasses service-worker installation and control. |

## Desktop measurements

All times are milliseconds. Each comparison interleaved the frozen baseline, candidate, and a second arm of the identical baseline. Intervals are clustered bootstrap 95% confidence intervals for the candidate-to-baseline median ratio. P95 is reported separately from significance of the median. The benchmarks isolate specific stages of interaction.

| Chromium workload | Baseline median / p95 | Candidate median / p95 | Identical baseline median / p95 | Median ratio and interval |
| --- | ---: | ---: | ---: | ---: |
| HD pencil, 32 px, pointermove dispatch | 3.99 / 8.78 | 1.44 / 4.97 | 4.03 / 9.00 | 0.361 [0.353, 0.370] |
| First pencil pointer-down, new 4K cel | 22.91 / 27.67 | 0.677 / 1.01 | 22.55 / 27.18 | 0.030 [0.024, 0.033] |
| Full-width HD host cel read | 5.59 / 6.87 | 3.10 / 3.70 | 5.61 / 6.71 | 0.554 [0.536, 0.632] |
| Half-width HD native host rectangle | 2.70 / 3.25 | 1.54 / 1.85 | 2.94 / 4.31 | 0.571 [0.510, 0.604] |
| Hosted playback sequence, 512 frames and 1,024 positions | 1.22 / 2.33 | 0.047 / 0.069 | 1.20 / 1.36 | 0.038 [0.035, 0.040] |
| Fit a 3072 × 1536 block-scaled AI attachment | 23.67 / 35.67 | 16.69 / 19.87 | 23.33 / 27.53 | 0.705 [0.645, 0.753] |
| Wand selection of a 32 × 32 spot in a 4K cel | 24.58 / 27.29 | 11.62 / 14.41 | 24.33 / 26.89 | 0.473 [0.460, 0.499] |

At 32 px, Chromium per-frame work median/p95 fell from 4.47/9.76 to 2.02/5.93 ms. The identical arm measured 4.51/9.96 ms. Callback intervals stayed near 16.6/18.0 ms across all arms. The 1 px and 4 px dispatch comparisons found no significant change. The fresh-cel timer includes synthetic event construction and synchronous pointer-down dispatch. The fixture checks the mark and undo separately. The first 4K session measured 16.12/18.57 versus 0.620/0.938 ms. A middle session had a drifting identical control. The table uses the 16-round repeat with both baseline arms in agreement.

An intermediate half-width host read had a drifting identical arm. Its median ratio was 1.16 [1.04, 1.21], with adjusted p of 0.0608. The table uses the final one-lookup guard comparison, where the candidate beat the primary baseline in every round at both widths. The guarded playback replay restored equivalence for the 16-frame case. Playback p95 is the percentile of batch averages for sequence construction. The 512-frame identical arm's p95 ratio was 0.586 [0.413, 0.991], so the median is the relevant result. The photo resize comparison after restoring the averaging loop remains inconclusive, with a median ratio of 0.808 [0.634, 1.06].

The first Wand prototype raised the solid-case p95 by about 4%. The final dense scan was equivalent, with a median ratio of 1.00 [0.997, 1.01] and p95 of 128.3 ms in both arms. The spot and solid fixtures both check every public mask byte outside timing.

| HD pencil, 32 px dispatch | Baseline median / p95 | Candidate median / p95 | Identical baseline median / p95 | Median ratio and interval |
| --- | ---: | ---: | ---: | ---: |
| Chromium with hardware acceleration, 4× CPU throttle | 18.62 / 31.43 | 7.37 / 22.35 | 19.48 / 31.88 | 0.396 [0.351, 0.479] |
| Firefox on Windows | 7.00 / 10.28 | 3.98 / 6.75 | 6.77 / 10.50 | 0.569 [0.520, 0.615] |
| Playwright WebKit on Windows | 6.82 / 10.31 | 3.62 / 5.39 | 7.08 / 13.89 | 0.531 [0.526, 0.539] |

The mirrored 32 px pencil and eraser comparisons verified the reflected stroke landmarks and undo. Neither had a significant median difference. The pencil tail had a wide interval and the identical arm's tail also moved.

The host paste experiment used `33bc8e4f` as its immediate comparator to isolate the fit checks from the earlier changes. The fixture starts with an allocated cel and compares every packed pixel through placement and undo. It measures synchronous paste setup and placement separately from drawing.

| Hosted paste, 1920 × 1080 | Baseline median / p95 | Candidate median / p95 | Identical baseline median / p95 | Median ratio and interval |
| --- | ---: | ---: | ---: | ---: |
| Paste setup inside the native boundary | 19.73 / 25.34 | 5.69 / 9.12 | 19.19 / 29.51 | 0.289 [0.253, 0.303] |
| Explicit placement | 13.02 / 15.52 | 4.38 / 6.08 | 13.62 / 17.56 | 0.336 [0.300, 0.372] |

Both 16 × 16 paste controls found no significant median change.

## Merged recovery trace

On `01a143f7`, six pencil edits 375 ms apart on four HD cels took 774 ms median and 810 ms p95 from the last edit to its committed recovery acknowledgement in four desktop Chromium runs. The final revision waited 252–254 ms for debounce, spent 309–336 ms in project serialization, and took 175–203 ms from recovery-worker send to reply. Snapshot capture was under 0.1 ms. The overlapping codec jobs spanned 201–238 ms, and project assembly after the last codec result took 96–109 ms. Inside the recovery worker, Blob conversion took 37–45 ms and the transaction took 136–157 ms.

Only revision 6 reached IndexedDB in these trials. Five to six capture attempts submitted 158–190 MiB of raw cel input to workers, including 127–158 MiB for results discarded before storage. This measures the current per-drawing recovery baseline and identifies work to target in an abortable serialization experiment. It provides no speedup estimate for a cache or cancellation strategy.

## Review follow-up

- The first brush prototype reused the footprint but showed inconclusive timing. The revised path skips building one-element mirror arrays when symmetry is off. Runtime tool options are still read at each input sample. The replay prebuilds synthetic events and verifies centerline and off-center pixels plus undo. Timings from the earlier event-construction boundary cannot be compared directly.
- The first native-read prototype added a bulk row copy to `PixelBuffer.read()`. Review reproduced detached-buffer and typed-array species differences. The revised version keeps that method, captures the method once, and uses the native method's detached result directly when the byte count matches. Regression tests cover padding, a getter-backed rectangle, replaced methods and accessors, committed versus live data, and hidden RGB.
- A host can override the core allocation check or cel accessor. The fresh zero before-image is gated on the native methods. An override continues through the original packed copy.
- The first clip prototype slowed the 16-frame control and could reorder occurrences in an Array subclass. Direct lookup is retained for short clips and when the public data shape requires it. The index is rebuilt from current frames for longer plain clips. A targeted test checks occurrence order, duration overrides, and duration changes through undo.
- The first AI picture experiment replaced clamped array assignment as well as the source copies. Its synthetic photo median regressed from 36.59 to 43.83 ms. The averaging loop was restored. The two exact picture fixtures use 6 × 6 source blocks and keep the alpha and channel rounding check outside the timer.
- The sparse Wand scan retains every byte of the public mask. A custom clone, typed-array subclass, or replaced slice accessor stays on the full scan. Tests preserve sentinel-valued pixels, disconnected matches, and slice accessors that replace or remove themselves.
- Hosted paste skips the alpha scan only when the rectangle proves the answer. The offset-native test checks partial alpha, hidden RGB in transparent padding, exact placement and undo, and refusal of visible overhang.

## Verification

The production app and library were built at `8a9c634b`, stamped `0.5.34-dev`. Type checking and locale checks passed, with 1,504 unit tests passing and 17 skipped. An earlier unit run hit a task scheduling assertion in the unchanged codec-pool test. It passed in the focused baseline run, the focused candidate run, and the final full candidate run.

All 389 frozen build files matched their SHA-256 manifest. The nine public JavaScript entry points exposed the same names as the merged baseline. The size check passed its hard constraints. Editor gzip size moved from 119.09 to 119.33 KiB, and first interaction moved from 145.08 to 145.77 KiB. Both remain above their existing soft targets. The AI picture code remains lazy.

The focused desktop Chromium, Firefox, and WebKit run recorded 138 passes, 46 skips, and five timeouts during page or controller startup. Four passed on the first targeted retry. The remaining WebKit rotation case timed out inside controller startup again and then passed in isolation against both the frozen baseline and the production candidate. Every focused feature assertion eventually passed. The intermittent startup timeouts remain unexplained.

The full desktop matrix ran 628 cases per engine. It excluded named phone and tablet profiles and retained desktop tests that synthesize touch input.

| Engine | First run passed | Skipped | Passed on retry |
| --- | ---: | ---: | ---: |
| Chromium | 613 | 15 | 0 |
| Firefox | 378 | 247 | 3 |
| WebKit on Windows | 386 | 241 | 1 |

Firefox timed out in two setup or menu steps. Both passed a focused retry. A simulated-touch Zen mode case timed out waiting for the tool rail to hide. WebKit reported a recovery-worker access-control error during the renderer teardown case. The Zen mode and teardown cases each passed three isolated repetitions on the frozen baseline and three on the candidate. Neither issue reproduced in those runs. The original traces and retries are retained.

The renderer checks covered exact pixel mapping in Canvas 2D and hardware WebGL 2 at three DPRs, translucent blending and context restore in WebGL 2, and three explicit WebGPU cases in desktop Edge. WebGPU passed straight-alpha blending, screen parity with WebGL 2, and device loss and return.

All 24 fresh package integration cases passed in Chromium, Firefox, and WebKit. The runner packed the verified production library and installed that tarball into the browser examples. The Node entry-point and distributed source-map checks passed.

All 15 browser performance checks passed across the same engines. They cover startup, core workload timings, an eight-layer stroke, hosted Move key repeat, and the retained history budget after 500 strokes and undo/redo. Their JSON outputs are retained with the round's logs.

The controlled Chromium cold-start replay measured first input in a blank app iframe on the reference network. Across ten interleaved rounds, median and p95 were 440.4 and 449.8 ms for the frozen build, 442.3 and 452.8 ms for the candidate, and 437.1 and 455.3 ms for the identical baseline. The candidate median ratio was 1.00 [0.989, 1.03]. Both comparisons met the runner's 3% equivalence criterion. Top-level startup with PWA control or a saved draft needs a separate timed fixture.

## Evidence still needed

The source review covers the major production subsystems. Some hypotheses still await a desktop trace or a production-host fixture. Track cancellation of stale recovery serialization, slow first input on already allocated cels, warm masked Move tails, actual PixelDoll rendering, and long-session CPU and GPU memory beyond retained history. The second source pass identified the hosted filmstrip as a candidate because a thumbnail batch requests full-sized host renders, including during a pending debounce near teardown. A source review also identified a baseline renderer handoff case where a cached playback frame and the retained CPU composite differ. A targeted GPU loss case between playback ticks is still needed.
