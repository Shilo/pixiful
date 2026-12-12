# Windows and Pixel performance review, 12 December 2026

**Status — provisional.** The combined desktop build improved selection, drawing and long host clips. The Pixel disconnected after the intermediate build. See [the open checks](#release-decision) before using these results for a release.

The reference is **local main `aab63144e495eef4b3a53a5eade95767708ea672`**, 0.5.34-dev (A). The timed combined build D is **`63e1248035125c14cf37ec8236c3e7b2f645c846`**, 0.5.40-dev. The final build E is `089fed80c774330b33529e7e3d26ad27c38a2dbc`, 0.5.41-dev. E adds the recovery attention fix below. Intermediate C is `b00ba5f5` with selection and clip changes, before the drawing and thumbnail work. B and earlier prototypes are exploratory only. Both app and library were built with Node 24.22.1, the project lockfile and production Vite config. Each frozen pair contains 389 files in the ignored `bench/browser/builds/{A,D,E}` and `{A,D,E}-app` directories. The local raw archive is `test-results/round4/` including per-file SHA-256 manifests. The manifests themselves hash to `2859713dd133a74a5a102da6363446ac535b0e39e8b24033c0cda181045d6639` (A) and `3b4c39f4790451d4d59d37a99c1ab26838a4002ecd2815191237fc0fc8423031` (D) and `690c0eb8092171d934b8a870489d4caf4e0ac1f751bebf597d69ba389b02d9a6` (E).

## Decision rule and environment

- Windows 11 build 26300, i7-13700K, 32 GB, Balanced, RTX 3070 Ti driver 32.0.16.1088, 60 Hz, ANGLE D3D11. Headed Chromium 159.0.8154.6 for application comparisons. Installed Edge 159.0.4402.55 for the GPU crossover. Hardware preset allows WebGPU and ignores the blocklist. The foreground Edge journey used default launch flags.
- USB Pixel 8 Pro, Android 17, Chrome 158.0.8127.125, Mali-G715 via ANGLE OpenGL ES 3.2. USB power, adaptive refresh (60 and 120 Hz observed). Example GPU run started at 74%, 34.0 °C battery, thermal status 0. See the per-run preflight files and observed intervals. No fixed CPU clock or forced refresh. Runs were serialized. Other PC activity varied materially, especially during C. Every timed report retains CPU load and a calibration loop. A desktop CPU reading during a USB run measures the host.
- [Interleaved harness](../../../bench/browser/run.mjs) with a second identical A arm, random order, fresh pages unless specified. [Statistics](../../../bench/browser/stats.mjs) use 2,000 bootstrap resamples clustered by round at five or more rounds, two-sided Mann–Whitney on round medians with Holm correction, p < .05 and a 95% ratio interval excluding 1. I required an estimated median reduction of at least 10% and no significant A/A split for a material win. Unresolved differences are inconclusive, with equivalence reserved for an interval within ±3%. Small pilots set replay lengths. Timings below are **median / p95 milliseconds**, candidate-to-baseline ratio with 95% interval. Tail estimates are especially noisy. Each raw Markdown file has time and p95 ratio intervals, load, renderer, sample counts and outliers.
- The timed editor workloads dispatch synthetic browser events through production handlers. The separate [foreground journey](../../../bench/browser/foreground.mjs) opens a clean loopback origin, checks trusted browser events, and uses Playwright mouse on Windows and [CDP touch](https://chromedevtools.github.io/devtools-protocol/tot/Input/) on the actual phone. Pinch uses two contacts on both. Move commits with Enter. On the phone a two-finger tap while Move is active cancels another lift, then Hand permits two- and three-contact undo/redo. The journey checks all 1,024 native words and a rendered RGBA landmark after each change, compares stored project text and the matching head write ID, reloads under the service worker, reopens the project and checks the Wand mask. No screencast. These are automated inputs. No human or optical latency claim.
- Frame work ends in a MessageChannel task after a requestAnimationFrame callback. A Move trace marks draw submission and checks a displaced artwork pixel. A save trace waits for the transaction reply. None supplies a compositor presentation timestamp. [FrameTimeline](https://perfetto.dev/docs/data-sources/frametimeline) would address a different boundary. A gap above 25 ms misses a 60 Hz opportunity. This threshold understates misses at 120 Hz.

## Backend decision

**Keep automatic Canvas 2D first paint and deferred WebGL 2 promotion. Keep WebGPU explicit.** Both devices completed the explicit WebGPU foreground journey. The WebGPU device and pipeline can arrive after a stand-in has drawn. Compared with WebGL 2, this was slower to reach the requested renderer, with no reliable steady stroke advantage. This supports [ADR-0009](../../architecture/adr/0009-render-backends.md) on the tested hardware. See [WebGPU device, queue and canvas lifetimes](https://www.w3.org/TR/webgpu/) and [Chrome diagnostics](https://developer.chrome.com/docs/web-platform/webgpu/troubleshooting-tips).

The `gpu-desk` and `gpu-usb` crossover on C used the same production library in each arm. Each of seven rounds ran GL / GPU / identical GL in randomized order. One fully covered 1920×1080 layer, 12 px brush, 60 callbacks per operation, readback after the stroke, then an exact native undo. All 42 full post-stroke buffers had SHA-256 `07338b69142671abd287c38c5df0403d95ffefa4be70f0669d69613c478bd68b`. The remount destroys the shared GPU device but uses loaded modules. This is neither a cold navigation nor a blank-screen delay.

| Work | Desktop GL | Desktop GPU | Pixel GL | Pixel GPU |
| --- | ---: | ---: | ---: | ---: |
| First view, any renderer | 12.24 / 17.53 | 7.95 / 8.67 | 38.36 / 39.48 | 38.88 / 40.25 |
| Requested backend + next rAF | 16.58 / 18.86 | 66.32 / 76.58 | 39.23 / 40.33 | 104.26 / 121.45 |
| Stroke | .697 / 1.947 | .685 / 1.855 | 1.865 / 3.923 | 1.927 / 4.006 |
| Overlay | .325 / .998 | .280 / .785 | .978 / 2.180 | .995 / 2.094 |
| Pan | .278 / .855 | .245 / .786 | .813 / 1.476 | .775 / 1.470 |
| Zoom | .923 / 2.706 | .800 / 2.715 | 3.022 / 4.291 | 3.052 / 4.336 |

Requested-backend time increased by a factor of 4.00 [3.00, 4.09] on desktop and 2.66 [2.57, 2.72] on Pixel. Both adjusted p values were .026 across 12 auxiliary comparisons per device. Stroke ratios were .982 [.884, 1.082] and 1.034 [.976, 1.077]. One desktop WebGPU stroke gap exceeded 25 ms in 420 callbacks, zero exceeded 50 ms. Both GL controls and the Pixel arms had no gaps above 25 ms across these four operations. The old steady-stroke penalty did not reproduce conclusively. A switch to WebGPU would still need an end-to-end win that pays for the extra device and swap, including loss and recovery.

## Production changes and falsification

- [Selection](../../../src/core/selection.ts) writes the result mask as its visited set, eliminating a 4 MiB source clone per native 1024² Wand. Custom clone and slice paths retain sentinel semantics. An early run-marking prototype changed bounds on a three-by-three ring. Following flood-fill seed order and touching both drained endpoints preserves even the legacy x = −1 result. Rectangular inverse bounds come from edge strips, with scanned fallback for noninteger inputs. Large clockwise rotations write 32-row bands. The [differential check](../../../bench/browser/differential.mjs) compares 2,400 masks and bounds, 3,600 inversions, 25 full rotations across the cutoff and all nine entry point export lists. Unit tests also cover a fractional-dimension counterexample.
- [Drawing](../../../src/editor/editor.ts) resolves transparency lock once per staged sample, retaining per-pixel selection checks and original alpha. Symmetry streams the same coordinates in the same order without constructing arrays for each pixel in a filled shape or mirrored stamp. The layer may change between samples. Host staging, refusal, undo and pixel-perfect elbows still see the same edit boundary.
- [Rendering](../../../src/ui/render/frame-source.ts) reads the next and previous positions and their unwrapped onion neighbors directly. This removes construction of a complete frame-ID array on settled redraws. The existing group budget, order and duplicate checks remain. [Thumbnails](../../../src/ui/thumbnails.ts) skip clean filmstrips and avoid creating and uploading a blank bitmap for each unallocated source frame. Resetting its canvas clears any previous image. A host-supplied picture takes precedence. [Filmstrip](../../../src/ui/frames-panel.ts) indexes first positions and document numbers when at least 64 positions justify the pass and the document has at most four times as many frames. Rebuilding within the render avoids stale labels on locale or order changes.

## App and library measurements

The first table uses D. Synthetic dispatch times exclude the follow-up frame and verification. The filmstrip row includes the next task after the keyboard event. Running the 32-position control produced 1.180 / 2.592 and 1.197 / 2.762 ms, inconclusive. The two drawing fixtures compare post-stroke hashes and a full native undo on every replay. Runs use a fresh page and one trajectory per round to avoid repainting the same pixels.

| Desktop workflow | A | D | Median ratio [95% CI] | Elapsed time |
| --- | ---: | ---: | ---: | --- |
| 32 px pencil, HD × 4 layers, 4 samples per move | 1.135 / 4.855 | .838 / 2.840 | .738 [.693, .833] | 26% reduction |
| 1 px control, same path | .343 / .683 | .303 / .853 | .883 [.803, 1.040] | inconclusive |
| Filled rectangle drag, mirrored | 4.808 / 12.430 | 2.340 / 7.973 | .487 [.403, .594] | 51% reduction |
| 12 px eraser, mirrored | 1.420 / 4.015 | .783 / 1.630 | .551 [.458, .734] | 45% reduction |
| Step 1,024 clip positions | 8.578 / 9.883 | 1.667 / 4.813 | .194 [.182, .227] | 81% reduction |
| Solid Wand, 1024² | 13.572 / 16.778 | 8.172 / 11.964 | .602 [.327, .808] | 40% reduction |
| 32² Wand region in 1024² | 1.258 / 2.685 | .240 / .622 | .191 [.139, .218] | 81% reduction |
| Invert rectangle | 3.045 / 6.833 | .313 / .442 | .103 [.094, .137] | 90% reduction |
| Rotate and verify undo | 9.497 / 11.427 | 7.085 / 8.996 | .746 [.714, .799] | 25% reduction |
| Connected comb, core | 13.855 / 16.425 | 10.825 / 12.233 | .781 [.644, .857] | 22% reduction |
| Global stripes, core | 5.385 / 5.813 | 1.713 / 2.845 | .318 [.312, .324] | 68% reduction |

No significant A/A split in these rows. `D-draw-desk` and `D-tools-desk` have seven rounds of 24 or 12 rAF moves. A and D saw zero intervals over 25 ms in the 504 drawing intervals per arm. The second A saw four. `D-desk` has ten rounds × three trials, `D-comb-desk` eight × three, and `D-clip-desk` nine × six. The separate `D-thumbs-desk` diagnostic inspected every tile's first pixel after the batch and counted thumbnail putImageData calls. Three rounds each gave 1,024 → 0 for blank frames and 1,024 → 1,024 for populated frames. The latter control still pays the full initial upload cost.

### Final Windows production build

These are independent repeats on E, with the recovery guard in place. A is always the same frozen main build. Each row also ran a second A with no significant median split. Times are median / p95 in ms. The last two columns compare E to the first A.

| Workflow | A | E | A repeat | Median ratio [95% CI] | Elapsed time |
| --- | ---: | ---: | ---: | ---: | --- |
| 32 px pencil | 4.140 / 5.920 | 2.938 / 4.627 | 4.180 / 5.752 | .710 [.678, .757] | 29% reduction |
| Solid Wand | 13.610 / 14.665 | 7.220 / 10.285 | 13.535 / 14.650 | .530 [.499, .609] | 47% reduction |
| Invert | 3.185 / 7.140 | .345 / .605 | 3.495 / 6.275 | .108 [.093, .122] | 89% reduction |
| Step 1,024 positions | 8.643 / 10.576 | 1.585 / 2.929 | 8.445 / 9.921 | .183 [.173, .208] | 82% reduction |
| Step 32 positions | 1.165 / 3.325 | 1.210 / 3.587 | 1.192 / 3.072 | 1.039 [.754, 1.309] | inconclusive |

- `E-command-desk` ran seven rounds × three trials. `E-clip-desk` ran eight × five. The long clip's median through the frame task barely moved (16.54 → 16.49 ms), despite the shorter time through the next task. The single-pass E survey included a 97.18 ms pencil gap and a 25.08 ms Move gap. The first matching Move submission took 16.72 ms. Playback had no gaps above 25 ms in 72 intervals.
- The seven-round fresh-page brush repeat (3.965 → 2.800 ms) and ten-round warmed repeat (3.885 → 2.638 ms) were inconclusive after adjustment. I fixed a separate 20-round sample for `E-wide-confirm`, one stroke per fresh page, four samples per move and 480 intervals per arm. Wide-pencil p95 ratio was .781 [.709, .832]. Work through the frame task fell from 5.00 / 7.84 to 3.99 / 7.26 ms. The two A arms each had one gap over 25 ms, E had zero. Baseline times varied sharply between D and E sessions. Compare within a session. The experiment does not isolate the cause of the shift.
- The warmed 1 px control (.265 / .486 → .235 / .476 ms), mirrored rectangle (6.198 / 12.138 → 3.858 / 10.078) and eraser (3.117 / 4.530 → 1.708 / 2.840) were inconclusive on E. The [drag probe](../../../bench/browser/variants/ui/hd-stroke.mjs) separately counted calls in one full stroke including callbacks. The wide pencil made 1,573,920 → 125 layer lookups (repeat A 1,573,916). The mirrored filled rectangle made 4,594,352 → 18 lookups and 2,297,174 → 0 point lists. Mirrored 12 px pencil and eraser each made 442,660 lookups and 221,328 point lists on A. They made 17 and 4 lookups respectively and zero point lists on E. All four matched the corresponding native hashes across arms and restored the entire cel on undo. Wrapping these methods changes their cost, so `E-calls` and `E-wide-calls` contribute no timings.

### Public host API and checks for slowdowns

The [clip replacement workload](../../../bench/browser/variants/ui/clip-step.mjs) alternates the active clip's name using `controller.setClips()` with an alternate at every occurrence. It checks frame IDs, alternates, accessible names, selection and tab order after the update. All times are ms. `E-sdk-desk` used nine rounds × five trials.

- **1,024 positions.** Time through the next task fell 63%, from 17.500 / 19.578 to 6.495 / 11.582, ratio .371 [.365, .390]. The second A was 17.665 / 19.703. Time through the frame task fell from 20.225 / 31.847 to 16.250 / 19.823. The synchronous API call alone was inconclusive at 2.285 / 2.868 → 2.250 / 2.509. The main saving occurs in the scheduled panel update. The controller still validates primary and alternate IDs individually. A membership snapshot would need to preserve rejection details and handle changes during validation.
- **32 positions.** The first sample was inconclusive at 3.660 / 5.207 → 3.945 / 6.583. In `E-sdk-small` (14 × eight), elapsed time increased 20%, 4.038 / 5.739 → 4.833 / 6.545, ratio 1.197 [1.084, 1.344]. The synchronous call also rose .115 → .140. Time through the frame task was unchanged at 16.395 → 16.388. Below 64 positions the code bypasses the new index. Reversing the comparison and using both frozen paths in `rev-sdk` (E/A/E, 14 × eight) gave 2.985 / 6.429, 3.198 / 5.846 and 2.750 / 6.130, inconclusive.
- **Matched paths.** `matched-sdk` compared frozen A/E/A with ten rounds × six trials. For 32 positions it measured 3.205 / 5.353 → 3.292 / 6.187, ratio 1.027 [.716, 1.387]. For 1,024 positions it measured 17.567 / 25.616 → 6.647 / 11.038, ratio .378 [.311, .384]. The long-clip gain repeated. The small-clip slowdown remains unresolved. For this comparison specify `?lib=/bench/browser/builds/E/index.js` on the middle variant and use seed 121. Separate runs changed load, seed and path, so they cannot identify a single cause.

### Physical phone, intermediate build

The phone completed the following fresh-page crossover on C. The rotation point estimate increased 6.7%, so do not assume the desktop win transfers. The second A measured 15.155 ms for rotation. Its variation is comparable to the change. The 32-position control was inconclusive at 1.647 / 2.567 vs 1.623 / 2.663 ms.

| Pixel workflow | A | C | Median ratio [95% CI] | Elapsed time |
| --- | ---: | ---: | ---: | --- |
| Solid Wand | 13.988 / 24.700 | 5.060 / 5.598 | .362 [.355, .374] | 64% reduction |
| 32² Wand region | 2.350 / 3.361 | .587 / .999 | .250 [.220, .280] | 75% reduction |
| Invert | 4.155 / 5.264 | .703 / 1.008 | .169 [.154, .183] | 83% reduction |
| Rotate | 16.740 / 21.984 | 17.855 / 24.009 | 1.067 [.984, 1.140] | inconclusive |
| Connected comb, core | 24.537 / 41.213 | 16.313 / 24.822 | .665 [.637, .729] | 34% reduction |
| Global stripes, core | 9.722 / 15.029 | 3.423 / 5.081 | .352 [.336, .365] | 65% reduction |
| Step 1,024 clip positions | 20.363 / 27.464 | 5.427 / 168.943 | .267 [.244, .287] | 73% median reduction, unresolved tail |

`C-usb`, `C-comb-usb`, `C-clip-usb` use the desktop sample counts. The repeated A clip p95 was 150.505 ms. Earlier B runs also saw stalls between 150 and 550 ms, including in A. The C/A tail ratio interval [.78, 20.50] excludes neither a regression nor a gain. The fixture starts while a 50 ms thumbnail timer can be pending. C had the lookup index but still painted every empty canvas. D removes those uploads. Rendering populated thumbnails in slices would change when the strip becomes complete and needs replacement, focus and cancellation tests.

## Coverage and remaining limits

[Inventory](../../../bench/browser/inventory.mjs) indexes 164 source, app, script and Vite configuration files. The D desktop diagnostic produced 4,476 function and callback entries and 2,422 distinct in-project signature locations with callers in `profile-D/inventory.json`. Each file records imports, call names, matched tasks and attributed self samples. The TypeScript 6 compiler API in a separate offline tools folder resolves call signatures, including declarations on interfaces. The shipping project remains on TypeScript 7. Dynamic events, overloaded methods, assignments and generated code need manual follow-up. [V8 coverage](https://v8.dev/blog/javascript-code-coverage) and CPU profiles are diagnostic only, collected separately from timing. Mapping function starts to the innermost source span found 937 entries, an approximation affected by bundling and source maps. Two runtime helpers had no map. Worker execution is outside that page target. The index does not demonstrate execution or manual review of every function.

| Source area | Mapped / indexed | Workflows, evidence and limits |
| --- | ---: | --- |
| Core | 192 / 469 | Document, selection, composite, cel, history, fill and blend kernels. Exact mask, hidden RGB, bounds and undo checks constrain changes. The before-image for an existing large cel also serves snapshots, rollback and committed reads. Removing it would require a before-write contract. |
| Editor | 95 / 156 | Pencil, eraser, shape, picker, symmetry, coalescing, select, move, undo, redo, paste, layers and frames. Stamps and composite work both appear in HD profiles. Area and distance matter as well as event frequency. |
| Renderer | 187 / 403 | Stage input, settled redraw, texture uploads, playback, onion skin, viewport pan/zoom, promotion, loss and offscreen lifecycle. A GPU API change does not remove source composition. Dirty uploads and cache budgets remain. |
| Other UI | 295 / 2,048 | DOM update keys, accessibility labels, focus, thumbnails, locale changes, layout and lazy generation UI. Most callbacks are outside the 31-task tour. The browser suites exercise dialogs and narrow layouts. The attachment fixture maps to fitPicture, blocky and nearest. |
| Host | 50 / 135 | Controller load, clips, alternate/repeated positions, Move, paste, status and policy. The filmstrip test checks first-position labels, order, active ID, roving tabindex and wrap. No event batching or new data ownership in the public SDK. |
| I/O | 47 / 247 | Project Blob, PNG, GIF, Aseprite, clipboard, workers and recovery. Exact round-trips and malformed-input safeguards take precedence over bypassing decode or transfer copies. |
| App | 39 / 314 | Clean first input, service-worker-controlled reopen, pointer and IDB checks. The cold fixture uses an iframe with a fresh recovery DB. It cannot represent service worker upgrades, networked installs or cold storage. |
| Entry points, AI provider modules, scripts, Vite configs | 32 / 66, 0 / 506, 0 / 132, configs at module scope | Package imports, installed hosts, type and locale checks, provider mocks and lazy graph size guards are separate from page coverage. Live providers and account credentials were excluded. No runtime dependency, framework, worker protocol, package API or build target change. |

The [survey](../../../bench/browser/variants/survey.mjs) exercises 31 fresh production workflows per device. Single observations locate risks, without inference about speedups. A and D desktop clean navigations through first pencil input took 56.24 and 53.31 ms. Save via getProject took 31.62 and 33.80 ms, reopen 30.81 and 43.08 ms. A and C on Pixel took 158.71 and 191.31 ms for first input, 102.92 and 146.32 for serialization, 90.38 and 110.83 for reopen. There is no startup, save or reopen win established here. The [standalone Save path](../../../src/ui/file-io.ts) still prepares a PNG and project for the callback. Choosing only one format would require preserving the picker gesture, revision captured before the picker, cancellation, both file types and complete host save events.

- **Pacing.** A 2000 × 477 masked Move uploaded 954,000 pixels on the first draw on both devices. Desktop A/D first matching submission took 21.78 / 15.52 ms and neither had a gap over 25 ms in 12 intervals. Pixel A/C first submission took 37.74 / 38.88 ms and 5 / 6 of 12 gaps respectively exceeded 25 ms. Both Pixel playback samples had 0 of 72 above 25 ms. HD pencil single-pass worst gaps of 106.51 / 93.41 ms on desktop warrant caution even with the smoother repeated dispatch workload. The system is still short of a consistent frame deadline.
- **Persistence.** Six edits spaced by 375 ms on four HD cels submitted 16 deflate jobs totaling 126.5625 MiB in each of 12 Pixel runs. Only sequence 6 reached the recovery transaction. Four interleaved rounds of `C-save-usb` yielded 1,933 / 2,247 vs 1,809 / 1,940 ms from the last click to transaction acknowledgement, ratio .936 [.788, 1.085], inconclusive. Worst gap reached 57 ms on C and 54 ms on the repeat A. The D desktop survey submitted 189.84 MiB and acknowledged at 537 ms. The page profile points to base64Parts. Canceling superseded jobs needs ownership through worker completion, strict flush and transfer-fallback handling. Skipping an old write after compression does not save its input bandwidth.
- **Memory.** After 100 repeated Chromium mounts and removals with forced GC at checkpoints, zero additional live editors, workspaces, documents, DOM nodes or JS listeners remained relative to cycle one. Heap rose from 2.112 to 3.246 MiB. Ten cycles temporarily had 954 extra nodes. The 96-second Pixel WebGL 2 pilot on B completed 45 strokes, zero context losses, thermal status 0 and sampled JS heap 4.0 → 8.1 peak sampled → 6.1 MiB. Three 30-second windows recorded five gaps above 50 ms, maximum 241.7 ms. Chrome process PSS was shared and some renderer readings were unavailable. These observations cannot bound a long session's GPU memory or establish a leak-free release.
- **Size.** First-interaction gzip rose 149,270 → 149,925 B (+655 B), the editor chunk 122,189 → 122,407 B (+218 B), loader 2,915 → 2,916 B. The size check passed its graph guards. Four soft overages remain at 119.54 KiB editor, 146.41 KiB first interaction, 7.99 KiB Gemini and 8.66 KiB OpenAI. Both provider entries were already over by the same amount. No threshold was raised.


### Browser comparison

With seven rounds × three trials of the same 1024² commands on D, Firefox 159.0 showed lower medians for solid Wand (8.18 → 4.86 ms), sparse Wand (1.50 → .48 ms), Invert (2.08 → .48 ms) and Rotate (10.14 → 7.08 ms). WebKit 27.2 confirmed the first three (17.76 → 4.46, 1.26 → .32 and 1.70 → .34 ms). Its rotation result (9.42 → 6.64 ms) did not meet the adjusted test. See `D-firefox` and `D-webkit` for per-arm p95 and uncertainty. The reported WebGL strings in these engines may be masked. They are not a hardware identification check.

On E, Firefox wide-pencil dispatch fell from 5.01 / 9.28 to 2.95 / 5.89 ms, ratio .589 [.473, .755]. No drawing interval exceeded 25 ms. Long-clip steps fell from 8.48 / 10.66 to 3.18 / 6.78 ms, ratio .375 [.351, .450]. The short clip was inconclusive. WebKit measured 32.08 / 46.94 → 30.78 / 46.26 ms for the long clip, ratio .959 [.656, .975]. This missed the 10% threshold, and the second A median was 45.50 ms. Its short clip was equivalent at 30.58 → 30.44 ms. Both engines ran seven fresh rounds, with five trials per clip and one stroke per page. Replace the Chromium flags below with `--browser firefox --headed` or `--browser webkit --headed`.

WebKit wide-pencil dispatch was 2.18 / 4.45 → 1.08 / 3.15. The repeated A (2.24 / 4.53) differed significantly, so this failed the control rule. Work through the frame task took 31.16 / 47.57 → 31.38 / 47.55, with 104, 93 and 108 gaps above 25 ms per 168 intervals for A, E and A respectively. The wide-pencil digests matched within each engine. Different stage geometry and input coordinates preclude treating the hashes as interchangeable across engines.

**Firefox pointer release** took 1.94 / 2.29 → 2.68 / 3.39 in the seven-round run. A 12-round repeat (`E-up-firefox`) found 1.69 / 2.35 → 3.00 / 3.49, ratio 1.775 [1.131, 2.110], adjusted p = .030. Move dispatch in that run was 4.90 / 9.72 → 2.18 / 5.69. No intervals exceeded 25 ms. The pencil's release handler still commits the edit with the original tile scan and patch copies. In `rev-up`, nine rounds on frozen E/A/E paths, the release medians were 1.48, 1.46 and 1.50. With one warmup and two strokes per page over eight frozen A/E/A rounds (`matched-warm-up`, seed 513), release took 1.35 / 2.04 → 1.78 / 2.78, adjusted p = .144. Work through the frame task while moving fell from 6.04 / 15.39 to 3.83 / 14.08. Those controls do not explain the fresh-page release increase. Keep it open for per-phase commit and CPU-frequency tracing.

## Reproduction

Use Node 24.22.1. In separate clean checkouts of A, D and E run `npm ci` and `npm run build`. Copy each pair of `dist` and `dist-app` directories into the ignored frozen directories above. Keep D in the live output directories for D measurements, E for final checks, or C for the GPU crossover. Run the current harness for both arms. Check the machine's browser budget before each run per the project instructions. Keep other timed work idle and serve only trusted generated fixtures on loopback.

```powershell
$out = "test-results/round4-replay"
New-Item -ItemType Directory -Force $out
node bench/browser/differential.mjs builds/A builds/D
node bench/browser/foreground.mjs --out "$out/standalone.json"
node bench/browser/foreground.mjs --renderer webgpu --channel msedge --out "$out/edge.json"

function Measure-PixifulWorkflow($variant, $rounds, $trials, $warm, $settings) {
  $old = "$variant" + "?lib=/bench/browser/builds/A/index.js"
  npm run bench:browser -- --variants "$old,$variant,$old" --headed --gpu hardware --iterations 1 --rounds $rounds --trials $trials --warmup $warm --out $out @settings
}
Measure-PixifulWorkflow ui/selection-actions 10 3 1 @("--param","size=1024","--param","op=solid,wand,invert,rotate","--seed","73")
Measure-PixifulWorkflow ui/wand-runs 8 3 1 @("--param","pattern=comb,global")
Measure-PixifulWorkflow ui/clip-step 9 6 1 @("--param","frames=512,16","--seed","73")
Measure-PixifulWorkflow ui/clip-step 3 1 0 @("--param","frames=512","--param","probe=1","--param","painted=0,1")
Measure-PixifulWorkflow ui/hd-stroke 7 1 0 @("--param","moves=24","--param","samples=4","--param","layers=4","--param","size=32,1","--param","verify=1","--seed","81")
Measure-PixifulWorkflow ui/hd-stroke 7 1 0 @("--param","moves=12","--param","tool=shape,eraser","--param","size=12","--param","mirror=1","--param","verify=1","--seed","63")
# E repeats and separate call-count diagnostics
Measure-PixifulWorkflow ui/selection-actions 7 3 1 @("--param","size=1024","--param","op=solid,invert","--seed","92")
Measure-PixifulWorkflow ui/clip-step 9 5 1 @("--param","frames=512,16","--param","replace=1","--seed","89")
Measure-PixifulWorkflow ui/clip-step 8 5 1 @("--param","frames=512,16","--seed","82")
$wide = @("--param","moves=24","--param","samples=4","--param","layers=4","--param","size=32","--param","verify=1")
Measure-PixifulWorkflow ui/hd-stroke 20 1 0 ($wide + @("--seed","641"))
Measure-PixifulWorkflow ui/hd-stroke 1 1 0 ($wide + @("--param","probeCalls=1"))
Measure-PixifulWorkflow ui/hd-stroke 1 1 0 @("--param","moves=12","--param","tool=shape,pencil,eraser","--param","size=12","--param","mirror=1","--param","verify=1","--param","probeCalls=1")
$gpu = "ui/vp-backend?renderer=webgl2,ui/vp-backend?renderer=webgpu,ui/vp-backend?renderer=webgl2"
npm run bench:browser -- --variants $gpu --channel msedge --headed --gpu hardware --param op=tour --param res=1080 --iterations 1 --warmup 0 --trials 1 --rounds 7 --seed 99 --out $out
$chunk = (Get-ChildItem dist/chunks/ai-pics-*.js).Name
npm run bench:browser -- --scenario survey --variants "survey?chunk=/dist/chunks/$chunk" --headed --gpu hardware --out $out
npm run bench:browser -- --scenario survey --variants "survey?chunk=/dist/chunks/$chunk" --headed --gpu hardware --diagnostics --out $out
node bench/browser/inventory.mjs $out
node bench/browser/ui-leaks.mjs --lib /dist/index.js --cycles 100 --repeats 1 --out $out
```

- Run `node bench/browser/compare-metrics.mjs <adhoc.json>` on timing files with a common trajectory. It compares native SHA-256 values where captured and prints median/p95 by arm, then ratio/lower/upper/adjusted-p by comparison and counts over 25/50 ms and total intervals. For the signature index, pass the path to an isolated TypeScript 6.0.3 installation as the second inventory argument. Use a clean directory of matching profiles per build. The [surveys](../../../bench/browser/scenarios/survey.mjs) for A also pin `lib=/bench/browser/builds/A/index.js`, `app=/bench/browser/builds/A-app/index.html` and its matching AI chunk in the variant query.
- For USB use [Chrome remote debugging](https://developer.chrome.com/docs/devtools/remote-debugging/) and verify the device and socket. Reserve free ports with `adb forward --no-rebind tcp:19374 localabstract:chrome_devtools_remote` and `adb reverse --no-rebind tcp:19375 tcp:19375`. Replace desktop browser flags with `--cdp http://127.0.0.1:19374 --port 19375` and add `--param pointer=touch` for editor inputs. The foreground script takes only the CDP URL and manages its own reverse mapping. For recovery use `--variants "load/autosave?app=/bench/browser/builds/A-app/index.html,load/autosave,load/autosave?app=/bench/browser/builds/A-app/index.html" --iterations 1 --rounds 4 --warmup 0 --trials 1 --param res=1080 --param layers=4 --param edits=6 --param trace=1 --param probeWorkers=1`. Remove only the mappings created by the run with `adb reverse --remove tcp:19375` and `adb forward --remove tcp:19374`.

## Final verification and qualifications

The full Playwright run on D covered Chromium, Firefox and WebKit. It passed 1,433 tests, skipped 555 and failed one. A Firefox layout trace recorded a write to the already hidden recovery badge. A direct MutationObserver probe failed on D with the same redundant hidden attribute. [Recovery attention](../../../src/ui/recovery-attention.ts) now uses the existing equality guards for hidden and aria-description. On E the unchanged layout assertion and the expanded [embedded badge test](../../../test/e2e/recover.spec.ts) passed in all three engines (6/6), including unchanged hidden and visible states. The full suite was run once per local browser rules.

- D device profiles passed 261, skipped 36. Browser performance passed 15/15, including the sparse host Move and the 500-stroke history check (4,406,000 bytes in each engine). Forced Canvas 2D and WebGL 2 checks passed 6 each on Chromium. Explicit Edge WebGPU passed 9, including fractional zoom, alpha, device loss and reentry. The browser profiles are independent of USB evidence.
- E passed typecheck, locale checks, production builds, size gates, differential checks and unit tests (1,510 passed, 17 skipped). Node history/fill benchmarks completed. The clean-install integration runner passed 24 tests for packaged and static hosts, using a temporary copy with the worker budget, reporter and output directory set explicitly. The byte hashes of all 389 files still matched after the package rebuild.
- An isolated PixelDoll checkout at `ea5ae9b885c2c6653f07936c585862c4fe5969b4` rejected its inherited modules as stale. Installing from the host lock with the local E tarball substituted for the moving Git dependency resolved the mismatch. Its production build and distribution guard passed, as did four Studio tests using its dev server (locale switching, item/move/state menus, opening a saved character on mobile, range Move with body pixels and a joint). The local release check emitted a non-JSON response warning. Live AI credits, remote production traffic, publishing and CI were excluded.
- **Recovery fixture correction.** Early desktop foreground checks sometimes reloaded before artwork was available on both A and D. In this Playwright version the polling routine checked the predicate's Promise for truthiness before awaiting its value. Two returned handles contained false. The corrected journey polls the resolved transaction, matching the final history sequence as well as bytes and write ID. A and E on Chromium, E Canvas 2D and E on Edge WebGPU each reported sequence 4 of 4, dirty restoration, controlled reload, matching pixels and successful reopen. Raw logs are `ack-A.json`, `ack-E.json`, `ack-canvas.json`, `ack-edge.json`. Earlier Pixel journeys verified restored content, but cannot establish the stronger pre-reload acknowledgement. The separate autosave transaction traces do not use that predicate.
- **Response boundary.** Desktop D wide-pencil frame work measured 1.62 / 5.44 → 1.35 / 3.75 ms. The filled shape measured 6.30 / 15.47 → 4.32 / 11.86 ms. A faster command can still wait for the same refresh. Invert on Pixel C took 20.66 / 25.14 → 20.85 / 29.06 ms through the frame task. Long clip steps on C took 33.27 / 558.99 → 16.71 / 717.22 ms to that task, with the repeated A at 33.08 / 552.35. The tail remains a release risk. The result describes the main thread and the scheduled task, with no inference about photon timing.

## Release decision

Keep the local branch for further verification. ADB logged a transport read failure at 00:59:32 after the GPU campaign. Windows still enumerated the Android composite interface, but a daemon restart and an offline reconnect did not restore a usable transport. There was no device in the final ADB list and no remaining host forward. The disconnected device could not be queried for reverse mappings.

**No regression-free sign-off.** The phone ran through C. Resolve the Firefox pointer-release and short host-clip timing differences before accepting the combined patch. Repeat A/E/A on USB for wide and mirrored tools, small controls, clip replacement and stepping, populated and empty thumbnail batches, renderer changes, save contention, the corrected recovery journey and sustained use. Separate the initial thumbnail batch from warm stepping and instrument the remaining long tasks. Check CPU, GPU and memory after warmup and again under prolonged editing. The app still misses frame deadlines in some workflows. The source inventory also leaves indirect calls and worker execution to verify. No measurement establishes a universal speedup across all SDK methods, tools or supported devices.
