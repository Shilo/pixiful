# Round 1 before and after: startup, drawing, files, UI events, mobile simulation, backends

[Wide brush movement and release](30-brush-frame-work.md) follows up on the Pixel frame timings with direct comparisons against the JavaScript shipped in 0.5.67 and 0.5.70.

[November tag through the mirrored drawing update](29-performance-milestones.md) compares five builds on Windows and a USB-connected Pixel 8 Pro. It includes the 0.5.67 release, a separate retest of the final drawing changes, and the input mismatch found on the November build.

The later editor campaigns start from the rebuilt stack and use separate release baselines. [Move incident audit](19-editor-performance-audit.md), [Pixiful 0.5.4 performance follow-up](20-performance-followup.md)

6–7 December 2026. This compares the editor before the stack refactor with the editor at the end of round 1, across every path the owner asked about: initial loading, drawing on large images, opening and saving files, UI events, and the same paths on a simulated phone. It also compares the after build's three render backends with each other. Round 2 ([16](16-round-2-plan.md)) repeats this on a quiet machine, in other browsers and on real devices.

## Summary

The [December 11 editor audit](19-editor-performance-audit.md) covers the large-image Move regression and subsequent startup, rendering, and I/O checks against `9c5f2fc`.

Desktop at 1× unless marked; after = the default WebGL 2 backend. Ratios below 1 are faster.

| Path | Before | After | Ratio | Verdict |
| --- | ---: | ---: | ---: | --- |
| App cold start | 420 ms | 360 ms | 0.86 | faster |
| Element cold mount | 528 ms | 444 ms | 0.84 | faster |
| 4K × 8 stroke, main-thread work per frame | 0.78 ms | 0.41 ms | 0.53 | faster |
| 4K frame step, 400 ms apart, until shown | 47.4 ms | 10.2 ms | 0.22 | faster |
| 4K × 8 layer toggle, until shown | 520 ms | 289 ms | 0.55 | faster |
| Open PNG 1080 | 58.0 ms | 49.4 ms | 0.85 | faster |
| Project load 4K × 8 | 2.48 s | 931 ms | 0.38 | faster |
| Project save 4K × 8 | 7.81 s | 1.28 s | 0.16 | faster |
| Aseprite save 4K, longest frame gap | 2.10 s | 56.0 ms | 0.027 | faster |
| Autosave 4K, longest frame gap | 949 ms | 25.1 ms | 0.026 | faster |
| Layer select, 64 × 64 | 2.26 ms | 0.21 ms | 0.091 | faster |
| Phone at 6×: app cold start | 574 ms | 468 ms | 0.82 | faster |
| Phone at 6×: 4K frame step, back to back | 317 ms | 247 ms | 0.78 | faster |
| Phone at 6×: autosave 4K, longest frame gap | 6.81 s | 65.8 ms | 0.010 | faster |
| First input, warm (WebGL 2) | 12.6 ms | 16.8 ms | 1.33 | slower |
| Pointer-move dispatch, 64 × 64 pencil | 0.085 ms | 0.11 ms | 1.29 | slower |
| Memory, 4K × 8 (renderer + GPU) | 453 MiB | 555 MiB | 1.23 | more |

**Wins.** Startup is 14–18% faster on desktop and the simulated phones, from fewer request round trips. Drawing on large images takes about half the main-thread work per frame on desktop and 10–42% less on the simulated phones. Saving and autosaving no longer freeze the page, and project files load 1.4–3× faster and save 1.8–6× faster. Stepping through frames while looking at them is 1.6–4.6× faster on desktop and 5–13× on the simulated phones, thanks to the idle prefetch, and the key press itself no longer blocks the page. Most 64 × 64 UI events take a third to a tenth of the script time. The slower the main thread, the larger the gains.

**Regressions, and why.**

- **Warm mount and first input with WebGL 2: +4 ms** (1.33×; mount and unmount 1.45×). Creating the WebGL 2 context and its programs costs about 4 ms once per editor. With Canvas 2D the after build is faster than before (0.92× and 0.97×). On the simulated phones the first input was not significantly different.
- **Pointer-move dispatch: +10–25 µs on desktop, up to +180 µs on the simulated phone.** Significant for the 64 × 64 pencil stroke (1.29×) and on the phone at 4× (1.05–1.43×); the HD strokes lean the same way without significance. The drawing itself moved out of the event into the next frame, where the after build does less work, so the frame budget is better overall. The extra dispatch cost was not isolated; the input layer's coalesced and predicted event handling is the first candidate.
- **Panning on the simulated phone at 4×: +21–27% main-thread work per frame** (6×: +9–12%, not significant; desktop: −8–10%, not significant). Not isolated; see "Mobile simulation".
- **First 4K zoom per page: about 15 ms**, the p95 of the 4K zoom run (the median is unchanged, and the frame work after a zoom fell from 2.36 to 0.90 ms). One event per page pays it; the cause was not isolated.
- **Memory: +19–23% with WebGL 2, +11% with Canvas 2D,** for the below-active cache, the prefetched frames and the GPU textures.
- **Leaning slower but not significant:** opening a 4K GIF (1.11 [1.00, 1.21]) and the first input's frame work on the phone at 6× (significant there, 1.44, but 0.27 at 4×). Both need more rounds or a profile.
- The tool switch's script per event was not significantly different (1.09, MDE ±44% because of the noise bursts); its frame work after the switch halved.

**Not measured here.** Headless Chromium on one desktop machine can't show:

- Real phones and tablets: their GPUs, thermal limits and memory pressure. The mobile runs above slow only the main thread.
- Input-to-photon latency and real display refresh. The samples end at a presented frame as the browser reports it, not at the screen.
- GPU time. The backend comparison sees only main-thread work and frame intervals.
- Firefox and WebKit, whose canvas, WebGL and timer behavior differ.
- Long sessions: memory over hours of editing and the hidden-page release of caches.

[16](16-round-2-plan.md) plans these: a quiet, dedicated machine, other browsers and real devices.

## Method

**Builds.** Both are frozen copies, so later builds can't change the numbers (gitignored, in `bench/browser/builds/`):

- **Before:** `ca0823c` (0.1.45-dev), the pre-refactor build baselined in [06](06-ui-benchmarks.md). Library in `ca0823c/`, standalone app in `ca0823c-app/`. It has only Canvas 2D.
- **After:** `6d1b85a` (0.2.34-dev), the round-1 tip, 147 commits later. Library in `final/`, app in `final-app/`. Its `auto` renderer picked WebGL 2 in every desktop and mobile run here.

Every variant name carries `?lib=` or `?app=`, so both builds run in the same interleaved session. Each report row names the backend each side actually drew with, read from the editor's stage (`data-renderer`).

**Machine and browser.**

- Intel i7-13700K (8 performance and 8 efficiency cores, 24 threads), NVIDIA RTX 3070 Ti, 31.7 GiB, Windows 11 (10.0.26300), Balanced power plan, Node 25.0.0.
- Playwright's Chromium 159.0.8154.6 headless shell with `--gpu hardware`: ANGLE on Direct3D 11 on the RTX 3070 Ti, so WebGL 2 is the real GPU, not SwiftShader.
- Backends section only: branded Edge 158.0.4370.61 (`--channel msedge`), because Playwright's Chromium can't create a WebGPU device on this machine ([15](15-webgpu-backend.md)).
- Desktop viewport 1440 × 900 (load scenarios 1280 × 800) at DPR 1. Pages are cross-origin isolated, so the timer resolution is 5 µs.

**Mobile simulation.** Viewport 390 × 844 at DPR 3 (an iPhone-class screen, so the stage canvas is 1170 device pixels wide), a touch screen (`--touch`: `pointer: coarse`, `hover: none`, one touch point), touch pointer events where the variant sends pointer input (`pointer=touch`), and CDP CPU throttling at 4× (mid-range phone) and 6× (low-end phone). The GPU is still the desktop RTX 3070 Ti and throttling slows only the main thread, so these runs rank main-thread costs; they don't predict phone timings ([04](04-benchmark-methodology.md), "CPU throttling").

**Statistics.** The harness from [04](04-benchmark-methodology.md):

- Variants run in interleaved rounds, in a random order per round, each on a fresh page.
- Each row gives the median and p95, the median ratio (after / before; below 1 is faster) with a 95% bootstrap CI that resamples whole rounds, and the rounds the after build won.
- Verdicts use Mann-Whitney on per-round medians, Holm-adjusted across the comparisons of one run. "Faster" or "slower" needs adjusted p < 0.05 and a CI that excludes 1. "Equivalent" needs the CI inside ±3%. Anything else is "not significant", and the row's minimum detectable effect (MDE) says how large a change the run could have seen.
- With 5 rounds the smallest per-round p is about 0.012, so a run with more than 4 comparisons cannot reach significance after Holm; 6 rounds allow 9 and 7 rounds allow 23. Runs with many parameter sets therefore used 6 or 7 rounds, and the cheap 64 × 64 UI events 20.
- Some scenarios' samples are not the whole cost. The HD strokes and pans sample the pointer-event dispatch, and the 64 × 64 events sample the script up to the next task. For those, `bench/browser/before-after-report.mjs` tests a secondary metric with the same clustered statistics, Holm-adjusted per run file: `work` (main-thread work per animation frame of a drag), `frame` (main-thread work in the frames after an event) or `sync` (the synchronous part of an event timed until shown).

**Noise, and what was done about it.** The machine was otherwise idle but not dedicated: other applications were open, and host CPU use was 8–60% during runs.

- In a first A/A run (the after build against itself), tool switches came in bursts: runs of events at 1.5 ms, then runs at 5–6 ms, minutes apart and in both builds. The calibration loop stayed flat at 0.45 ms. The MDE was ±104%, so the run could not have told a 2× effect from noise.
- Pinning to the performance cores alone left the MDE at ±69%. Adding a one-thread spin loop on the remaining two logical CPUs brought the median from 4.2 to 1.95 ms; that points to CPU power states (the Balanced plan on an idle machine).
- The campaign therefore ran pinned to logical CPUs 0–13 with the spin loop on 14–15 (`before-after-suite.sh`; `BENCH_SPIN=0` turns it off). The power plan itself was not changed. The bursts did not go away completely (see the tool switch below), which is the main reason round 2 asks for a quiet, dedicated machine.

A/A checks in the same conditions, at the start of the campaign:

| A/A run (after vs after) | Rounds | Ratio [95% CI] | MDE | Verdict |
| --- | ---: | --- | ---: | --- |
| Tool switch, script per event | 20 | 1.03 [0.99, 1.08] | ±6.3% | not significant |
| Tool switch, frame work per event | 20 | 1.09 [0.99, 1.22] | ±16% | not significant |
| 4K × 8 stroke, dispatch per move | 5 | 1.04 [0.90, 1.17] | ±20% | not significant |
| 4K × 8 stroke, main-thread work per frame | 5 | 1.02 [0.95, 1.10] | ±11% | not significant |
| App cold start (reference network) | 10 | 0.99 [0.98, 1.01] | ±2.0% | equivalent |
| 4K project save | 5 | 1.00 [1.00, 1.01] | ±0.9% | equivalent |
| 4K project load | 5 | 1.00 [0.96, 1.02] | ±4.8% | not significant |

And at the end, after about five hours of runs:

| A/A run | Rounds | Ratio [95% CI] | MDE | Verdict |
| --- | ---: | --- | ---: | --- |
| Tool switch, script per event (after vs after) | 20 | 0.97 [0.87, 1.02] | ±12% | not significant |
| Tool switch, frame work per event (after vs after) | 20 | 0.99 [0.98, 1.02] | | equivalent |
| 4K × 8 stroke on the simulated phone at 4×, dispatch per move (before vs before) | 5 | 0.97 [0.56, 1.01] | ±52% | not significant |
| Same, main-thread work per frame | 5 | 0.99 [0.90, 1.10] | | not significant |

No A/A run found a difference. The MDEs say how large a change each kind of run could have missed: about ±6–12% for the 20-round UI events, ±10–20% for the 5- and 6-round drags and steps (more on the dispatch samples, whose 5 µs timer steps are a large share of a 0.1 ms sample), and ±1–5% for loads and saves.

**What the samples are.**

| Scenario | Sample |
| --- | --- |
| App cold start | Standalone app in a fresh iframe, empty cache, reference network (10 Mbit/s, 80 ms RTT, gzip), until a 256² document is shown and a pencil dot is committed ([13](13-load-paths.md)) |
| Element cold mount | `<pixiful-editor>` with a fresh module map on a loaded host page, same network, until the pencil dot |
| First input (warm) | Mount with the library cached, until a pencil dot's frame is done; 64 × 64 × 8 layers |
| Mount/unmount | One mount and removal with the library cached |
| HD stroke, pan | 120 rAF-paced pointer moves on a full-coverage 1920 × 1080 or 3840 × 2160 image (1 or 8 layers). Sample: dispatch per move; secondary: main-thread work per frame |
| HD zoom | `+`/`-` shortcut, 8 layers; sample: script per step; secondary: frame work |
| HD frame step, layer toggle | `.` shortcut (4 frames, 1 layer) or eye click (8 layers), timed until the new picture is complete and presented (`sample=shown`). `gap=400`: 400 ms idle before each step, as a user looking at a frame |
| Open image, paste | The editor's file-open and paste paths until the picture is presented |
| Project, Aseprite | Save (to a Blob) and load or open (to the presented picture); `gap`: the longest frame interval during an Aseprite save |
| Autosave | Standalone app, 4K × 1 project: edit to IndexedDB commit (`latency`) and longest frame interval meanwhile (`gap`) |
| 64 × 64 UI events | Script per event (dispatch to the next task); secondary: frame work in the 2 frames after |

**Harness changes for this campaign** (`db87c49`):

- `?renderer=` on a UI variant forces a backend, so the after build's Canvas 2D path can be compared with the before build on the same backend.
- `pointer=touch` and `--touch` for the mobile runs.
- `sample=shown` and `gap=` for the frame step and the layer toggle. The after build recomposites in time slices over several frames, and the old per-event sample (script plus two frames) stopped counting most of that work. It also fired the next step before the previous one finished.
- The wait for a presented picture gave builds without a time-sliced recomposite (like `ca0823c`) one extra frame, about 16.7 ms that only they paid. They now get the same single frame as a build whose recomposite is done.
- Each report names the backend each variant drew with.
- Later, with this document: the suite script runs a chosen set of UI events (`UI_EVENTS`), and `ui-hd-memory.mjs` takes `--renderer`, `--gpu`, `--docs` and `--idle-ms`, reads the GPU process's video memory and the renderer's private bytes on Windows, adds frame-step and idle checkpoints, and starts a fresh browser per document.

## Results

Times are medians with p95 in parentheses. Ratios are after / before with the 95% CI; below 1 is faster. "After canvas2d" is the after build forced to Canvas 2D with `?renderer=canvas2d`; plain "after" is its default (WebGL 2 here). The per-run reports and a generated summary are in `bench/results/final/` (`summary.md` from `before-after-report.mjs`).

### Startup

| Path | Before | After | Ratio [95% CI] | Verdict |
| --- | ---: | ---: | --- | --- |
| App cold start | 420 ms (427) | 360 ms (373) | 0.86 [0.85, 0.87] | faster, 10/10 rounds |
| Element cold mount | 528 ms (535) | 444 ms (463) | 0.84 [0.83, 0.86] | faster, 10/10 |
| First input, warm (after: WebGL 2) | 12.6 ms (15.8) | 16.8 ms (22.9) | 1.33 [1.21, 1.40] | **slower**, 0/8 |
| First input, warm (after canvas2d) | 12.6 ms (15.8) | 11.6 ms (15.2) | 0.92 [0.87, 0.97] | faster, 6/8 |
| First input, frame work after the dot | 1.75 ms | 1.53 ms (canvas2d 1.11) | 0.87 (canvas2d 0.63) | faster |
| Mount and unmount, warm (after: WebGL 2) | 8.89 ms (11.5) | 12.9 ms (17.5) | 1.45 [1.43, 1.48] | **slower**, 0/8 |
| Mount and unmount, warm (after canvas2d) | 8.89 ms (11.5) | 8.61 ms (10.9) | 0.97 [0.96, 0.99] | faster, 6/8 |

- The cold paths are faster because the after build fetches its chunks in parallel: the app's request waterfall went from 2 levels to 1 and the element's from 4 to 3. On the reference network each level costs at least one 80 ms round trip, which is most of the 60–84 ms saved.
- The bytes went up, not down. The chunk that mounts the editor grew from 84.8 to 105.9 KiB gzip for the library and from 82.2 to 103.1 KiB for the app. The loader stayed at 2.64 → 2.69 KiB and the app entry at 10.5 → 10.9 KiB. The bigger chunk costs less than the round trip it saves at 10 Mbit/s; on a slower link the balance shifts.
- The warm mount is slower only with WebGL 2. Creating the WebGL 2 context and its programs adds about 4 ms to a mount (ready time 9.2 → 13.3 ms; 9.1 ms with Canvas 2D). With Canvas 2D the after build mounts and draws its first dot faster than before. This cost is paid once per editor, and the WebGL 2 path then draws each frame with less main-thread work (below).

### Drawing on HD and 4K images

HD strokes and pans dispatch 120 pointer moves, one per animation frame, over a full-coverage image. The sample is the time to dispatch each move. The after build defers most drawing to the next frame, so the secondary metric, main-thread work per frame during the drag, is the one that shows the cost of drawing.

| Stroke | Dispatch per move, before → after | Work per frame, before | After (WebGL 2) | Ratio | After canvas2d | Ratio |
| --- | --- | ---: | ---: | --- | ---: | --- |
| 1920 × 1080, 1 layer | 0.080 → 0.10 ms, n.s. | 0.65 ms (1.96) | 0.34 ms (0.95) | 0.52 [0.51, 0.53] | 0.37 ms | 0.57 [0.54, 0.65] |
| 1920 × 1080, 8 layers | 0.085 → 0.11 ms, n.s. | 0.71 ms (1.73) | 0.37 ms (0.98) | 0.52 [0.50, 0.58] | 0.40 ms | 0.57 [0.54, 0.63] |
| 3840 × 2160, 1 layer | 0.13 → 0.14 ms, n.s. | 0.92 ms (2.50) | 0.39 ms (1.22) | 0.42 [0.39, 0.47] | 0.51 ms | 0.55 [0.49, 0.61] |
| 3840 × 2160, 8 layers | 0.095 → 0.12 ms, n.s. | 0.78 ms (2.78) | 0.41 ms (1.26) | 0.53 [0.49, 0.59] | 0.50 ms | 0.64 [0.57, 0.70] |

All eight work-per-frame comparisons are faster, 6/6 rounds each. Frame pacing was the same in both builds: p95 frame interval about 17.9 ms and no interval over 25 ms. The dispatch per move is 10–25 µs longer in the after build (ratios 1.12–1.35, none significant after Holm; see "Regressions" in the summary).

| Other drawing paths | Before | After | Ratio [95% CI] | Verdict |
| --- | ---: | ---: | --- | --- |
| Pan 1080 × 8, dispatch | 0.040 ms | 0.045 ms (canvas2d 0.050) | 1.13 (1.25) | not significant |
| Pan 2160 × 8, dispatch | 0.040 ms | 0.050 ms (canvas2d 0.050) | 1.25 [1.25, 1.25] | slower (one 5 µs timer step) |
| Pan, work per frame | 0.45–0.46 ms | 0.41 ms (canvas2d 0.50–0.51) | 0.90–0.92 (1.09–1.13) | not significant |
| Zoom 2160 × 8, script per step | 0.14 ms (0.28) | 0.13 ms (15.0) | 0.86 [0.64, 1.37] | not significant |
| Zoom 2160 × 8, frame work | 2.36 ms | 0.90 ms | 0.38 [0.30, 0.54] | faster |
| Zoom 1080 × 8, frame work | 1.91 ms | 1.78 ms | 0.93 [0.51, 1.69] | not significant |
| Pencil stroke 64 × 64, dispatch | 0.085 ms (0.30) | 0.11 ms (0.34) | 1.29 [1.16, 1.35] | **slower**, 0/10 |
| Pencil stroke 64 × 64, frame work | 0.36 ms | 0.38 ms | 1.07 [1.00, 1.13] | not significant |

Frame step and layer toggle, timed until the new picture is presented:

| Event | Before | After (WebGL 2) | Ratio [95% CI] | After canvas2d | Ratio | Verdict |
| --- | ---: | ---: | --- | ---: | --- | --- |
| Frame step 1080, back to back | 16.9 ms (30.4) | 16.9 ms (34.8) | 1.00 [0.96, 1.03] | 17.5 ms | 1.03 [1.01, 1.06] | not significant |
| Frame step 2160, back to back | 51.6 ms (67.0) | 50.0 ms (55.0) | 0.97 [0.97, 1.00] | 50.1 ms | 0.97 [0.97, 1.00] | not significant |
| Frame step 1080, 400 ms apart | 15.3 ms (20.3) | 9.60 ms (16.1) | 0.63 [0.55, 0.74] | 9.40 ms | 0.61 [0.54, 0.71] | faster |
| Frame step 2160, 400 ms apart | 47.4 ms (66.9) | 10.2 ms (18.5) | 0.22 [0.19, 0.24] | 11.0 ms | 0.23 [0.21, 0.26] | faster |
| Layer toggle 1080 × 8 | 132 ms (261) | 79.9 ms (151) | 0.61 [0.58, 0.75] | | | faster |
| Layer toggle 2160 × 8 | 520 ms (1.05 s) | 289 ms (572) | 0.55 [0.54, 0.56] | | | faster |

- Stepping through frames back to back takes as long as before: the after build still has to composite each new frame, it just does it in slices. What changed is the synchronous part, the time the key press blocks the page: 1.39 → 0.38 ms at HD and 23.0 → 0.38 ms at 4K (ratios 0.27 and 0.016, faster). The page stays responsive while the frame is built.
- With 400 ms between steps, as when someone looks at each frame, the idle prefetch has the next frame ready, and the 4K step is shown in 10 ms instead of 47 ms.
- The layer toggle's synchronous part fell from 2.19 to 0.30 ms (HD) and 6.93 to 0.33 ms (4K), and its p95 from 240 and 973 ms to 0.41 and 11.4 ms.
- The WebGL 2 and Canvas 2D paths of the after build are within a few percent of each other here; the gains come from the compositor and caches, not from the backend.

### Loading images and files

| Path | Before | After | Ratio [95% CI] | Verdict |
| --- | ---: | ---: | --- | --- |
| Open PNG 256² | 18.0 ms | 17.4 ms | 0.97 [0.95, 1.01] | not significant |
| Open PNG 1080 | 58.0 ms (65.0) | 49.4 ms (56.4) | 0.85 [0.81, 0.88] | faster, 7/7 |
| Open PNG 2160 | 225 ms (246) | 210 ms (225) | 0.93 [0.90, 1.11] | not significant |
| Open JPEG 256² | 17.3 ms | 16.9 ms | 0.98 [0.95, 1.02] | not significant |
| Open JPEG 1080 | 30.2 ms | 27.5 ms | 0.91 [0.88, 0.94] | faster, 7/7 |
| Open JPEG 2160 | 103 ms | 104 ms | 1.01 [0.97, 1.03] | equivalent |
| Open WebP 256² / 1080 / 2160 | 17.7 / 79.2 / 291 ms | 17.6 / 74.5 / 283 ms | 1.00 / 0.94 / 0.97 | not significant |
| Open GIF 256² / 1080 | 17.9 / 25.4 ms | 17.4 / 22.4 ms | 0.97 / 0.88 [0.85, 0.93] | not significant |
| Open GIF 2160 | 81.5 ms (93.2) | 90.5 ms (106) | 1.11 [1.00, 1.21] | not significant, 1/7 |
| Paste PNG 2160 | 351 ms (389) | 324 ms (522) | 0.92 [0.82, 1.19] | not significant (MDE ±31%) |
| Project load 512 × 4 | 39.9 ms | 25.5 ms | 0.64 [0.62, 0.65] | faster |
| Project load 1080 × 4 | 297 ms | 142 ms | 0.48 [0.47, 0.48] | faster |
| Project load 2160 × 1 | 228 ms | 163 ms | 0.71 [0.66, 0.76] | faster |
| Project load 2160 × 8 | 2.48 s | 931 ms | 0.38 [0.37, 0.38] | faster |
| Project save 512 × 4 | 119 ms | 24.9 ms | 0.21 [0.20, 0.21] | faster |
| Project save 1080 × 4 | 950 ms | 182 ms | 0.19 [0.19, 0.19] | faster |
| Project save 2160 × 1 | 917 ms | 527 ms | 0.57 [0.57, 0.58] | faster |
| Project save 2160 × 8 | 7.81 s | 1.28 s | 0.16 [0.16, 0.17] | faster |
| Aseprite open 1080 × 4 | 273 ms (321) | 244 ms (263) | 0.89 [0.88, 0.95] | faster |
| Aseprite open 2160 × 4 | 1.13 s (1.30 s) | 908 ms (938) | 0.80 [0.77, 0.83] | faster |
| Aseprite save 1080 × 4 | 507 ms | 151 ms | 0.30 [0.29, 0.30] | faster |
| Aseprite save 2160 × 4 | 2.12 s | 598 ms | 0.28 [0.28, 0.29] | faster |
| Aseprite save, longest frame gap 1080 × 4 | 507 ms | 21.1 ms | 0.042 [0.040, 0.044] | faster |
| Aseprite save, longest frame gap 2160 × 4 | 2.10 s | 56.0 ms (99.4) | 0.027 [0.023, 0.034] | faster |
| Autosave 2160 × 1, edit to commit | 1.38 s | 957 ms | 0.69 [0.69, 0.70] | faster |
| Autosave 2160 × 1, longest frame gap | 949 ms | 25.1 ms (32.7) | 0.026 [0.025, 0.028] | faster |

- Saving no longer freezes the page. Before, an Aseprite save or an autosave of a 4K document blocked the main thread for its whole length (2.1 s and 0.95 s). The after build compresses in slices of at most about 8 ms and yields between them, with native base64 where the browser has it ([13](13-load-paths.md)); its longest frame gap during the same work is 25–56 ms.
- Project files load 1.4–2.7× faster and save 1.8–6× faster.
- Opening a single image changed little, since the browser does the decoding: PNG and JPEG at 1080 are 9–15% faster, and the other rows are within noise. The GIF 4K row leans slower (1.11, 1 of 7 rounds faster) but is not significant; see "Regressions" in the summary.

### UI events on a 64 × 64 document

20 rounds each. The sample is the script per event; the secondary is the main-thread work in the two frames after it.

| Event | Before | After | Ratio [95% CI] | Verdict | Frame work, before → after |
| --- | ---: | ---: | --- | --- | --- |
| Layer select | 2.26 ms (4.89) | 0.21 ms (0.55) | 0.091 [0.067, 0.12] | faster, 20/20 | 1.05 → 0.77 ms, 0.73, faster |
| Layer visibility | 2.35 ms (5.72) | 0.35 ms (0.85) | 0.15 [0.11, 0.17] | faster, 20/20 | 2.12 → 2.28 ms, 1.07, n.s. |
| Frame step | 1.90 ms (7.41) | 0.40 ms (1.31) | 0.21 [0.18, 0.23] | faster, 20/20 | 1.90 → 1.42 ms, 0.75, n.s. |
| Color change | 1.99 ms (5.15) | 0.75 ms (2.10) | 0.37 [0.35, 0.40] | faster, 20/20 | 1.04 → 0.97 ms, 0.94, n.s. |
| Tool switch | 3.40 ms (6.16) | 3.69 ms (7.49) | 1.09 [0.81, 1.35] | not significant (MDE ±44%) | 3.86 → 1.71 ms, 0.44, faster |
| Host status update | 0.65 ms (2.24) | 0.62 ms (2.20) | 0.95 [0.92, 1.06] | not significant | 0.56 → 0.57 ms, n.s. |
| Color picker drag | 0.085 ms (1.46) | 0.095 ms (0.72) | 1.12 [0.91, 1.37] | not significant | 0.38 → 0.32 ms, 0.85, n.s. |
| Picking the color already selected | 2.18 ms (6.23) | 0.29 ms (0.78) | 0.14 [0.12, 0.16] | faster, 20/20 | 1.27 → 1.20 ms, 0.94, n.s. |

- The tool switch run fell into the power-state bursts described under Method: both builds swung between about 1.5 and 6 ms, so its MDE is ±44%. The after build's frame work after a switch is less than half the before build's, so the switch is not slower in total.
- The zen-mode tool switch was not compared: `ca0823c` has no zen mode, so the variant fails on it.
- Leak check, 50 mounts and removals on 3 pages each (`ui-leaks-*`): neither build grows. DOM nodes and listeners stay at the count of one or two editors the collector has not reclaimed yet, and the JS heap after 50 cycles is 0.68 MiB (before) and 0.92 MiB (after) above the first cycle, flat from cycle 25 on. A mount and removal cycle takes 10.2 ms before and 15.6 ms after (WebGL 2 context creation and teardown, as in the warm mount above).

### Mobile simulation

390 × 844 at DPR 3 with a touch screen and touch pointer events, CPU throttled 4× and 6×. The after build drew with WebGL 2 in every run. 5–8 rounds per run (`*-mobile-4x`, `*-mobile-6x`).

| Path | 4×: before → after | Ratio [95% CI] | Verdict | 6×: before → after | Ratio [95% CI] | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| App cold start | 504 → 418 ms | 0.83 [0.81, 0.85] | faster | 574 → 468 ms | 0.82 [0.80, 0.83] | faster |
| Element cold mount | 612 → 518 ms | 0.85 [0.84, 0.85] | faster | 682 → 580 ms | 0.85 [0.82, 0.87] | faster |
| First input, warm | 117 (199) → 91.7 (266) ms | 0.79 [0.67, 0.98] | not significant | 184 (271) → 171 (209) ms | 0.93 [0.81, 1.00] | not significant |
| First input, frame work after the dot | 24.3 → 6.58 ms | 0.27 [0.22, 0.31] | not significant | 26.4 → 38.1 ms | 1.44 [1.26, 1.76] | **slower** |
| HD stroke 1080 × 8, dispatch per move | 0.42 → 0.59 ms | 1.43 [1.35, 1.51] | **slower** | 0.42 → 0.60 ms | 1.43 [1.02, 1.47] | not significant |
| HD stroke 1080 × 8, work per frame | 2.01 → 1.81 ms | 0.90 [0.82, 0.99] | faster | 2.51 → 2.00 ms | 0.80 [0.71, 0.84] | faster |
| HD stroke 2160 × 8, dispatch per move | 0.39 → 0.41 ms | 1.05 [1.03, 1.11] | **slower** | 0.58 → 0.63 ms | 1.07 [1.05, 1.46] | not significant |
| HD stroke 2160 × 8, work per frame | 2.21 (7.86) → 1.27 (3.20) ms | 0.58 [0.55, 0.69] | faster | 3.02 (12.7) → 2.22 (4.45) ms | 0.73 [0.67, 0.78] | faster |
| HD pan 1080 × 8, work per frame | 0.97 → 1.23 ms | 1.27 [1.17, 1.71] | **slower** | 1.44 → 1.57 ms | 1.09 [0.82, 1.30] | not significant |
| HD pan 2160 × 8, work per frame | 0.99 → 1.19 ms | 1.21 [1.08, 1.38] | **slower** | 1.62 → 1.82 ms | 1.12 [1.04, 1.31] | not significant |
| Frame step 1080, back to back | 69.0 → 48.9 ms | 0.71 [0.65, 0.73] | faster | 118 → 70.4 ms | 0.60 [0.54, 0.63] | faster |
| Frame step 2160, back to back | 238 → 161 ms | 0.68 [0.65, 0.69] | faster | 317 → 247 ms | 0.78 [0.77, 0.79] | faster |
| Frame step 1080, 400 ms apart | 82.4 → 17.6 ms | 0.21 [0.19, 0.24] | faster | 123 → 21.8 ms | 0.18 [0.17, 0.18] | faster |
| Frame step 2160, 400 ms apart | 216 → 21.6 ms (p95 179) | 0.100 [0.085, 0.11] | faster | 366 → 28.8 ms (p95 288) | 0.079 [0.072, 0.089] | faster |
| Frame step 2160, synchronous part, back to back | 14.4 (271) → 1.85 (16.2) ms | 0.13 | faster | 310 → 2.82 ms | 0.009 [0.009, 0.010] | faster |
| Open PNG 2160 | 527 → 461 ms | 0.87 [0.86, 0.92] | faster | 799 → 708 ms | 0.89 [0.86, 0.95] | not significant |
| Project load 1080 × 4 | 1.20 s → 406 ms | 0.34 [0.34, 0.34] | faster | 2.20 s → 681 ms | 0.31 [0.30, 0.31] | faster |
| Project load 2160 × 1 | 924 → 362 ms | 0.39 [0.39, 0.39] | faster | 1.49 s → 516 ms | 0.35 [0.30, 0.36] | faster |
| Autosave 2160 × 1, edit to commit | 4.55 s → 1.15 s | 0.25 [0.25, 0.25] | faster | 7.43 s → 1.37 s | 0.18 [0.18, 0.20] | faster |
| Autosave 2160 × 1, longest frame gap | 3.80 s → 37.6 ms | 0.010 [0.010, 0.012] | faster | 6.81 s → 65.8 ms | 0.010 [0.009, 0.011] | faster |
| Tool switch, 64 × 64 | 10.9 → 9.42 ms | 0.86 [0.80, 0.88] | faster | 22.2 → 20.1 ms | 0.91 [0.81, 1.03] | not significant |
| Tool switch, frame work | 2.22 (18.0) → 2.02 (2.67) ms | 0.91 [0.81, 0.95] | faster | 4.09 (41.0) → 3.45 (5.45) ms | 0.84 [0.76, 0.99] | faster |

- On a slow main thread the gains grow. A 4K autosave froze the simulated low-end phone for 6.8 s before and for at most 66 ms after; edit to commit went from 7.4 s to 1.4 s. Project loads are about 3× faster, and frame steps are faster even back to back, because the after build's compositor does less main-thread work per frame.
- The p95 of the 4K frame step with a 400 ms gap (179 and 288 ms) is the first step on each page, before the prefetch has run; the median is the steady state.
- Strokes on a large image cost the phone 10–42% less main-thread work per frame. The dispatch per move is 0.02–0.18 ms longer (see "Regressions" in the summary).
- Panning costs 21–27% more main-thread work per frame at 4× (significant) and 9–12% more at 6× (not significant), unlike the desktop, where the after build's pan work was 8–10% lower. The cause was not isolated in this campaign. At DPR 3 the 390 × 844 viewport is about 3.0 million device pixels against 1.3 million on the desktop, so per-frame costs that scale with the canvas (the WebGL 2 draw and the overlay) weigh more; a profile on a real phone in round 2 should settle it.
- The frame work after the first dot disagrees between 4× (0.27, lower) and 6× (1.44, higher). Both runs had 6 rounds with wide p95s. The likely source is one-time WebGL 2 setup (program link, first texture uploads) landing either before or after the dot depending on timing, but this was not confirmed.

### Backends (after build only)

The after build's three backends head to head in branded Edge 158 (`ui-vp-backend`, `*-backends-1x` and `*-backends-4x`), forced with `?renderer=`; every run drew with the backend it asked for. The sample is the main-thread work of one animation frame during the operation (input, the viewport draw, style, layout, paint record), on a one-layer full-coverage image at 1440 × 900, DPR 1. GPU work is asynchronous and shows only in the frame intervals. 7 rounds, 16 comparisons per run. Ratios are against Canvas 2D.

| Operation | Canvas 2D, 1× | WebGL 2 | WebGPU | Canvas 2D, 4× | WebGL 2 | WebGPU |
| --- | ---: | --- | --- | ---: | --- | --- |
| Stroke, 1080 | 0.43 ms | 1.21 [0.91, 1.53] | 1.05 [0.79, 1.34] | 1.62 ms | 1.00 [0.95, 1.02] | 1.13 [1.10, 1.20] |
| Stroke, 2160 | 0.79 ms | 0.80 [0.63, 1.00] | 0.87 [0.81, 0.93] | 2.00 ms | 0.90 [0.85, 0.97] | 1.01 [1.00, 1.09] |
| Overlay only, 1080 | 0.30 ms | 0.88 [0.74, 1.03] | 0.80 [0.66, 1.00] | 0.98 ms | 0.91 [0.87, 0.96] | 0.97 [0.86, 1.03] |
| Overlay only, 2160 | 0.27 ms | 1.06 [0.90, 1.17] | 0.98 [0.73, 1.18] | 1.00 ms | 0.82 [0.80, 0.94] | 0.84 [0.81, 0.98] |
| Pan, 1080 | 0.27 ms | 1.04 [0.81, 1.24] | 1.20 [1.05, 1.40] | 1.00 ms | 0.96 [0.84, 0.99] | 0.97 [0.89, 0.99] |
| Pan, 2160 | 0.28 ms | 1.03 [0.82, 1.16] | 0.97 [0.71, 1.22] | 0.82 ms | 1.00 [0.84, 1.22] | 0.99 [0.84, 1.07] |
| Zoom, 1080 | 1.21 ms | 1.04 [0.71, 1.50] | 1.10 [0.82, 1.59] | 3.01 ms | 1.00 [0.96, 1.05] | 0.96 [0.94, 1.02] |
| Zoom, 2160 | 0.86 ms | 1.34 [0.85, 1.82] | 1.17 [0.87, 1.44] | 2.04 ms | 0.99 [0.76, 1.17] | 0.91 [0.82, 1.06] |

- No comparison is significant after Holm, at 1× or 4×. At 1× the MDEs are ±10–72% because the per-frame work is a fraction of a millisecond; at 4× they are ±6–36%. Some CIs exclude 1 (the WebGPU stroke at 4×, 1.13, and WebGL 2's overlay frames at 4×, 0.82–0.91), which hints at small differences that more rounds could confirm.
- Frame pacing was identical: the median frame interval was 16.6 ms and the p95 17.1–17.9 ms for every backend and operation at 4×.
- So on this machine the backend choice does not change the main-thread cost of a frame in a way this campaign can detect. Where the after build is faster than the before build, the gain comes mostly from work shared by all three backends (the compositor, caches and the time-sliced recomposite), which matches the after build's forced Canvas 2D runs above. The GPU backends' own advantage, GPU-side compositing of large images, is not visible in main-thread time; measuring it needs GPU timing or real devices ([16](16-round-2-plan.md)).

### Memory

`bench/browser/ui-hd-memory.mjs` (`ui-hd-memory-*` in `bench/results/final/`) opens one editor in a fresh browser per document (Playwright's Chromium, `--gpu hardware`, 1440 × 900), adopts a full-coverage document and reads memory at checkpoints: the blank editor, after the document is presented, after a 120-move pencil stroke, after a frame step (`.`), after 2 s idle, and after a layer visibility toggle. Each reading follows 3 forced garbage collections, two frames and 300 ms. One run per build and backend; memory doesn't vary like timing, and repeated probes agreed to within 0.6 MiB.

What is counted:

- **Buffers:** ArrayBuffer backing stores from CDP `Runtime.getHeapUsage`: the cels, history, composites and the after build's render caches, which are typed arrays. The JS heap from the same call stayed under 2 MiB in every build and is left out of the table.
- **GPU:** the dedicated video memory of the browser's GPU process, from the Windows "GPU Process Memory" counters. It covers WebGL 2 and WebGPU textures, GPU-accelerated Canvas 2D backing stores, the compositor's tiles and the swap chain.
- **Renderer:** private bytes of the browser's renderer processes. It includes the buffers and heap, plus software canvas backing stores, decoded images and Skia's caches.
- Not counted: the browser and utility processes, and driver memory outside the GPU process's counters. `performance.measureUserAgentSpecificMemory()` was not used: Chromium's implementation reports JavaScript memory, not GPU textures or canvas backing stores, so it would miss the caches in question.

Buffers and GPU are MiB above the blank editor. "At the end" is after the idle period on two-frame documents and after the toggle on the one-frame document. The total is renderer plus GPU there, in absolute MiB.

| Document (cel data) | Build | Buffers after open | Buffers at the end | GPU after open | GPU at the end | Total at the end |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1920 × 1080 × 8 layers × 2 frames (126.6) | before | 134.5 | 134.9 | 55.9 | 69.9 | 293 |
| | after, WebGL 2 | 150.3 | 150.7 | 90.6 | 103.7 | 355 (+21%) |
| | after, canvas2d | 150.3 | 150.7 | 61.5 | 74.6 | 326 (+11%) |
| 3840 × 2160 × 8 layers × 1 frame (253.1) | before | 284.8 | 285.5 | 64.3 | 78.3 | 453 |
| | after, WebGL 2 | 316.4 | 317.2 | 123.1 | 137.2 | 555 (+23%) |
| | after, canvas2d | 316.4 | 317.2 | 70.0 | 81.9 | 501 (+11%) |
| 3840 × 2160 × 8 layers × 2 frames (506.3) | before | 537.9 | 538.7 | 79.2 | 93.7 | 722 |
| | after, WebGL 2 | 601.2 | 602.0 | 137.8 | 151.5 | 856 (+19%) |
| | after, canvas2d | 601.2 | 602.0 | 85.0 | 98.1 | 802 (+11%) |

- Above the cels, the before build holds one full-size RGBA composite (7.9 MiB at HD, 31.6 MiB at 4K). The after build holds two on a one-frame document (the composite and the below-active cache) and three on a two-frame document (plus the prefetched neighboring frame, which fits the 64 MiB prefetch cache). At 4K that is +31.6 and +63.3 MiB of buffers over the before build. The before build's 4K × 8 figure, 284.8 MiB, matches [06](06-ui-benchmarks.md).
- The prefetch had already run by the "after open" reading, because the reading itself waits through idle frames. The frame step and the idle period add no buffers in either build. A stroke adds 0.4–0.8 MiB of history in both.
- WebGL 2 holds 35–59 MiB more video memory than the before build after opening: the document-size art texture (31.6 MiB at 4K; layers are composited in JavaScript, not on the GPU), its drawing buffers and the onion textures when onion skin is on. The after build on Canvas 2D holds about 6 MiB more. The blank after-build editor also starts with about 12 MiB more video memory than the blank before-build editor, on either backend (63 against 51 MiB for the GPU process); the table's deltas leave that out and the totals include it. The first stroke adds 11–14 MiB in every build, which looks like browser compositor memory rather than the editor's.
- Renderer private bytes track the buffers to within 11 MiB in every row, so no large cache hides outside the buffers in the page's process.
- In total the after build uses 19–23% more memory than the before build with WebGL 2 (62–134 MiB) and 11% more with Canvas 2D (33–80 MiB). That memory buys the faster frame steps, layer toggles and strokes above. The after build frees the below-active cache and the prefetched frames when its page is hidden (`releaseCaches`), which this script does not exercise.

## Regression fixes

Round-2 fixes for the regressions above, each measured against the frozen round-1 tip (`final`) in interleaved runs on the campaign machine, with the same harness and CPU pinning (later the same day, so absolute times differ from the round-1 tables). Raw runs (gitignored) and per-run summaries are in `bench/results/regressions/`.

### Memory

**Cause.** Above the cels and one composite, the after build held two document-sized buffers that bought nothing most of the time:

- The **below-active cache** was built by every full recomposite and kept until the page was hidden. It speeds up only edits on the active layer and appearance changes above it, and building it during a full recomposite costs 2–17% more than compositing without it (4K × 8 in Node, `bench/composite`: 811 → 825 ms on noise, 140 → 163 ms on mixed content). After a step to a prefetched frame it still held the frame left behind.
- The **prefetched neighbor frame** (up to the 64 MiB cache) on documents with more than one frame. It is what makes a step after a pause fast (47 → 10 ms at 4K), so it stays.
- No composite was held twice: a step moves the prefetched buffer into the composite and the left frame into the cache, and onion composites share the prefetched buffers.

**Fix** (`src/ui/render/frame-source.ts`, `src/core/compositor.ts`):

- The display keeps the below-active cache only while the document is being edited: from the opening and each edit for 5 s (`BELOW_KEEP_MS`; a stroke held down keeps it). Then it is released, and full recomposites (frame steps, visibility toggles) skip it until the next edit. A step to a prefetched frame drops it.
- After a release, an edit rebuilds the cache tile by tile, but a call that covers only part of a tile composites that part directly until such parts add up to a whole tile (a ski-rental rule; `Compositor`, unit-tested for exact bytes). Filling whole 64 × 64 tiles for a thin stroke had made the first stroke after a pause cost 1.56× the work per frame; with the rule it is 1.24×.
- The prefetch and playback caches, and the largest frame kept below the active layer, follow `navigator.deviceMemory`: 8 MiB per GiB, at most 64 MiB (`cacheBudget`). That is the full 64 MiB on a desktop and where the browser reports nothing (Firefox, Safari), 32 MiB (one 4K frame) at 4 GiB, and 16 MiB (two HD frames, no 4K caches) at 2 GiB.
- No browser exposes a memory-pressure event to pages. The existing release on a hidden page (`releaseCaches`) remains the only such hook.

**Memory** (`ui-hd-memory.mjs`, real GPU, 1440 × 900; buffers are MiB above the blank editor; totals are renderer private bytes plus GPU video memory in absolute MiB; "end" is after the toggle and a further 6 s idle; before = the round-1 figures above):

| Document (cel data) | Build | Buffers after open | after a frame step | at the end | Total at the end, WebGL 2 | Total at the end, Canvas 2D |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| HD × 8 × 2 frames (126.6) | before | 134.5 | | 134.9 | 293 | 293 |
| | final | 150.3 | 150.7 | 150.7 | 360 (+23%) | 331 (+13%) |
| | fixed | 150.3 | 142.8 | 142.8 | 348 (+19%) | 319 (+9%) |
| 4K × 8 × 1 frame (253.1) | before | 284.8 | | 285.5 | 453 | 453 |
| | final | 316.4 | | 317.2 | 556 (+23%) | 496 (+9%) |
| | fixed | 316.4 | | 285.6 | 524 (+16%) | 469 (+4%) |
| 4K × 8 × 2 frames (506.3) | before | 537.9 | | 538.7 | 722 | 722 |
| | final | 601.2 | 602.0 | 602.0 | 860 (+19%) | 803 (+11%) |
| | fixed | 601.2 | 570.3 | 570.3 | 829 (+15%) | 772 (+7%) |

- Once editing stops, the buffers above the cels are back to the before build's single composite on one-frame documents (285.6 against 285.5 MiB at 4K), and one prefetched frame more on animations (+7.9 MiB at HD, +31.6 MiB at 4K).
- With the same 2 s idle as the round-1 table, the two-frame documents already show the saving (the frame step releases the cache); the one-frame document's toggle came less than 5 s after its stroke, so the cache was still held there and freed by the end.
- "After open" and "after a stroke" are unchanged: the cache is kept for the first strokes, so peak memory while drawing is unchanged.
- GPU memory did not change (within ±6 MiB between runs). The rest of the gap to the before build is the WebGL 2 art texture (31.6 MiB at 4K) and the blank editor's extra 12 MiB (below, and itemized in "Blank editor GPU memory").

**Speed paths that use the caches** (6 interleaved rounds, `final` vs `final` (A/A) vs fixed; ratios fixed / final with 95% CI, WebGL 2):

| Path | final | fixed | Ratio [95% CI] | A/A ratio, MDE | Verdict |
| --- | ---: | ---: | --- | --- | --- |
| 4K × 8 stroke, work per frame | 0.44 ms | 0.40 ms | 0.90 [0.82, 0.94] | 0.98, ±15% | faster (6/6; not expected from the change, likely noise) |
| HD × 8 stroke, work per frame | 0.42 ms | 0.44 ms | 1.14 [0.96, 1.31] | 1.08, ±25% | not significant |
| 4K × 8 stroke after a 6 s pause, work per frame | 0.37 ms | 0.47 ms | 1.24 [1.12, 1.39] | 0.97, ±15% | slower |
| 4K frame step, 400 ms apart, until shown | 11.3 ms | 11.9 ms | 1.05 [0.81, 1.30] | 0.93, ±27% | not significant |
| 4K frame step, back to back | 50.2 ms | 50.3 ms | 1.00 [0.99, 1.01] | 1.02, ±21% | equivalent |
| HD frame step, 400 ms apart / back to back | 10.1 / 16.4 ms | 9.74 / 16.7 ms | 0.96 / 1.02 | 1.01 / 1.02 | not significant |
| 4K × 8 layer toggle, until shown | 290 ms | 292 ms | 1.01 [1.00, 1.04] | 1.01, ±2.8% | not significant (MDE ±3.1%) |
| HD × 8 layer toggle, until shown | 78.0 ms | 81.1 ms | 1.04 [0.97, 1.13] | 1.10, ±15% | not significant |

The stroke and pause rows are from the final build of the fix; the frame-step and toggle rows from the build before the ski-rental rule, which does not touch them (one-layer steps have no below-active cache, and a toggle's full recomposite covers whole tiles). The stroke runs saw more machine noise than the campaign (A/A MDE up to ±55% on the dispatch sample), so only the work per frame is quoted.

- The measured wins hold: 4K strokes 0.78 → 0.40 ms of work per frame (before → fixed), the 4K step after idle 47 → 12 ms, the 4K toggle 520 → 292 ms.
- The cost is the first stroke after at least 5 s without editing: about 0.1 ms more work per frame (0.37 → 0.47 ms median, p95 0.66 → 1.11 ms) while the cache is rebuilt, still below the before build's 0.78 ms. Frame pacing did not change (p95 interval 17.8–18.0 ms, no interval over 25 ms).

**Low-memory phones** (CPU 4×, 390 × 844 at DPR 3, touch, `navigator.deviceMemory` overridden; `final` ignores it):

| Device memory | Document | final | fixed | Ratio [95% CI] | A/A ratio, MDE | Verdict |
| --- | --- | ---: | ---: | --- | --- | --- |
| 4 GiB (32 MiB budget) | 4K frame step, 400 ms apart | 33.6 ms | 29.7 ms | 0.88 [0.77, 1.11] | 0.87, ±39% | not significant |
| 2 GiB (16 MiB) | 4K frame step, 400 ms apart | 29.5 ms | 195 ms | 6.61 [5.91, 6.80] | 0.95, ±16% | slower, by design (no 4K prefetch) |
| 1 GiB (8 MiB) | HD frame step, 400 ms apart | 18.5 ms | 18.4 ms | 0.99 [0.90, 1.09] | 0.85, ±23% | not significant |
| 0.5 GiB (4 MiB) | HD frame step, 400 ms apart | 20.7 ms | 58.3 ms | 2.82 [2.44, 3.55] | 1.01, ±28% | slower, by design (no prefetch) |

Buffers in the same phone setting (MiB above the blank editor, `--mobile --device-memory`):

| Device memory | Document | final: after open / at the end | fixed: after open / at the end |
| --- | --- | ---: | ---: |
| 4 GiB | 4K × 8 × 2 frames | 601.2 / 602.0 | 601.2 / 570.3 |
| 2 GiB | 4K × 8 × 2 frames | 601.2 / 602.0 | 537.9 / 538.7 (the before build's figure) |
| 4 or 2 GiB | HD × 8 × 2 frames | 150.3 / 150.7 | 150.3 / 142.8 |

- A phone that reports 4 GiB keeps the 4K step win with one prefetched frame (the next one; the frame a step leaves still becomes the previous). The budget is chosen so the prefetch, which is what makes a step after a pause fast, survives on mid-range phones.
- At 2 GiB and below the caches are skipped for frames over the budget: 63 MiB less on a 4K animation, at the price of the frame steps the prefetch made fast (back to the cost without prefetch). Strokes there composite every layer in the changed rectangle, like the stroke after a pause above.
- The 4× CPU throttling slows only the main thread; real phones' memory limits and their behavior under memory pressure were not measured ([16](16-round-2-plan.md)).

**The blank editor's extra 12 MiB of video memory.** Reproduced: 50.4 MiB for the GPU process with a blank before-build editor, 62.9 with WebGL 2 and 62.0 with Canvas 2D in the after build. Chromium's memory dumps later itemized it ("Blank editor GPU memory", below): on WebGL 2 it is the GL canvas's two drawing buffers, which any GPU canvas has, and on Canvas 2D the screen-sized `base` and strip caches. Both stay.

### 4K GIF open

**Result: not a regression.** The round-1 row (81.5 → 90.5 ms, 1.11 [1.00, 1.21], 1 of 7 rounds faster) was noise.

- The image-open path is the same for every format: `decodeImage` (`src/io/browser.ts`) has the browser decode the file with `createImageBitmap`, draws it to a canvas and reads the pixels. `src/core/gif.ts` is only the encoder, and neither file changed between `ca0823c` and `final`. JPEG and PNG at 4K, which take that path too, were equivalent or faster in round 1.
- The benchmark's fixture is encoded in the page by each build's own `encodeGif`; both builds produced the same 3,829,175-byte file.
- Twelve interleaved rounds (`load-open-image`, `format=gif res=2160`, 3 opens per round, until presented), with the after build twice as an A/A check:

| Variant | Median (p95) | Ratio to before [95% CI] | Rounds faster | MDE | Verdict |
| --- | ---: | --- | ---: | ---: | --- |
| before (`ca0823c`) | 97.7 ms (118) | | | | |
| after (`final`) | 95.6 ms (116) | 0.98 [0.92, 1.04] | 8/12 | ±9.1% | not significant |
| after, second copy (A/A) | 97.9 ms (108) | 1.00 [0.94, 1.05] | 6/12 | ±8.8% | not significant |
| fixed (memory fix, before the ski-rental rule) | 95.9 ms (138) | 0.98 [0.93, 1.03] | 7/12 | ±7.6% | not significant |

The absolute times are higher than in round 1 on both builds (machine load differed), but the ratio is 0.98 with a CI inside ±8%. A one-frame image has no below-active cache to build (one layer) and no neighbor to prefetch, so the open triggers no extra composite in the after build. Nothing was changed for it.

### Phone pan

Results: `bench/results/regressions/` (`ui-hd-pan-*-mobile-4x`, `profiles/pan-mobile-4x.md`). Setting: 390 × 844 at DPR 3, touch, CPU 4×, WebGL 2 on the hardware GPU. Builds: before (`ca0823c`), after (`final`), `base` (the after code rebuilt, an A/A check) and the fix (`cand4`).

**Cause.** Thread-time profiles of 8 pans at 1080 (3 passes × 5 drags; `bench/browser/variant-profile.mjs`) put the after build's main thread at 124.2 ms per drag against 109.3 ms before. Three costs were the WebGL 2 backend's and the viewport's own:

- The device-to-document lookup tables were keyed on the pan, so every pan move rebuilt both tables and uploaded them whole: 4.1 ms of JS per drag.
- Over a GPU canvas the top canvas is a transparent vector layer. The viewport cleared it on every frame, even when nothing had been drawn on it: 1.3 ms per drag.
- That clear dirtied the layer, so the compositor re-rasterized and committed a full DPR-3 canvas each frame: commit, layer update and raster took 9.0 ms per drag against 8.0 ms before.

**Fix.**

- `DeviceMap` (`gpu-shared.ts`) is now a windowed lookup keyed on zoom, document size and screen size. The shaders subtract the pan and a per-axis window offset (`u[10].zw`) before the lookup. A pan inside the window uploads nothing. A pan that leaves it refills only that axis's row, up to 3 × the screen width, centered on the visible offsets. The mapping is unchanged (`floor((device + 0.5 - pan) / zoom)` with an integer pan), so both GPU backends stay 100% exact. Unit tests check the mapping at several zooms and pans, and the upload counts.
- The viewport clears the vector layer only when the previous frame drew on it. A once-per-context probe on the drawing methods records whether `vector.draw` inked anything. A new e2e test counts the clears and checks that the layer stays blank across zooms and is cleared after the selection ants go away.

**Before → after (thread-time profile, ms per drag, mean of 3 passes):**

| Cost | before | after (`base`) | fix (`cand4`) | after on Canvas 2D |
| --- | ---: | ---: | ---: | ---: |
| Main thread, all | 109.3 | 124.2 | 105.8 | 118.1 |
| Lookup rebuild and upload | 0.0 | 4.1 | 0.1 | 0.0 |
| Vector-layer clear | 0.1 | 1.3 | 0.3 | 0.3 |
| Commit, layer update and raster | 8.0 | 9.0 | 5.9 | 9.3 |

The harness's work per frame (7 rounds) agrees but cannot resolve it: at 1080, 1.56 → 1.52 ms, 0.97 [0.83, 1.10], MDE ±22%; at 2160, 1.63 → 1.42 ms, 0.87 [0.69, 0.99], MDE ±30%. Neither is significant after Holm. A/A: 1.02 [0.82, 1.11] and 0.82 [0.66, 0.95]. The before build was 1.27 and 1.41 ms, and the after build forced to Canvas 2D 1.27 and 1.60 ms.

**Left.** The fix brings WebGL 2 pans back to the before build's thread time. What remains over the before build is shared with Canvas 2D, which is why the after build on Canvas 2D is also above it:

- the zen-mode wake on every move (`zen.ts`, 2–5 ms of JS per drag);
- the input path (`input.ts`, about 2 ms);
- native event dispatch (+1.5 ms of thread time);
- the IntersectionObserver that parks editors scrolled out of view (0.7–1.0 ms).

These files belong to other owners and were not changed here. The WebGL 2 draw calls themselves cost about 3.8 ms per drag.

### WebGL 2 warm mount

Results: `bench/results/regressions/` (`ui-mount-unmount-*-1x`, `ui-first-input-*-1x`, `ui-leaks-*`). 8 rounds, 1440 × 900, hardware GPU.

**Cause.** Every mount created a WebGL 2 context and linked its program, and every unmount lost the context. `bench/browser/webgl2-steps.mjs` times each step in Chromium on Windows (ANGLE D3D11), as median ms: getContext 2.7, LINK_STATUS 1.4 (the wait for the link), drawing-buffer resize 0.8 and loseContext 1.3. Those steps cost 4–6 ms per mount and unmount across runs on this busy machine, which accounts for the 4 ms the after build added. A parallel compile (`KHR_parallel_shader_compile`) cannot hide the link, because `getUniformLocation` blocks until the link finishes. Hiding it would need an asynchronous first frame.

**Fix.** A destroyed WebGL 2 backend keeps its canvas, context, program, lookup texture and framebuffer as a spare for 5 s (`SPARE_CONTEXT_MS`), and the next backend created in that window adopts them. Its own textures are deleted, and the drawing buffer keeps its size.

- There is one spare per Pixiful copy. It holds a slot of the 2-context page budget, which protects host contexts such as PixelDoll's WebGL 2 stage from eviction: the next editor adopts it in that slot, and any editor (or a parked editor returning) that needs a slot while the budget is spent loses the spare first. A parked or suspended editor, or a WebGL 2 stand-in that WebGPU replaces, keeps no spare.
- A spare is not kept when the context is lost, when the page is hidden, when a spare already exists, or when no slot is free.
- It is not adopted when the backend asks for a different `failIfMajorPerformanceCaveat` setting.
- `releaseSpareContext()` frees it early.

Unit tests cover adoption with no new program, the release, each case that refuses a spare, and the budget: an editor needing the last slot, and a parked editor returning to a spent budget, each lose the spare first.

**Before → after:**

| | before | after | fix | fix, Canvas 2D | Ratio fix/after [95% CI] | MDE |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| Mount/unmount cycle | 9.84 ms | 15.5 ms | 8.68 ms | 9.27 ms | 0.56 [0.53, 0.64], faster | ±14.6% |
| Mount to first input | 13.6 ms | 18.3 ms | 13.1 ms | 12.2 ms | 0.71 [0.65, 0.84], not significant after Holm | ±19.8% |

A/A: 1.04 [0.96, 1.15] and 0.97 [0.89, 1.25]. Leak check (50 cycles, 3 repeats): after and fix are identical, with heap +0.90 MiB and DOM nodes back to 0; cycle time 19.25 against 19.07 ms.

With the spare counted against the budget (`cand5`; `adhoc-*-budget-1x`, 6 rounds, a later and busier session), mount/unmount is unchanged against the first version of the fix: 18.49 → 10.17 ms, 0.55 [0.53, 0.60], against 10.08 ms for `cand4` (MDE ±10–13%). A single editor's spare fits beside it in the budget, so it takes the same path.

**Trade-off.**

- The first mount on a page still pays the full creation, because no spare exists yet: 55.7 ms after, 56.6 ms with the fix and 46.7 ms before.
- Two editors mounted at once share only one spare.
- The spare holds its drawing buffer (4 bytes per device pixel of the last editor) for up to 5 s, inside the budget.
- A Canvas 2D first frame that swaps to WebGL 2 was considered and not taken. It would upload large documents twice, show an inexact stand-in and run two backends at mount.

### First 4K zoom

Results: `bench/results/regressions/explore/ui-hd-zoom-*-zoom-settled-1x`, `profiles/zoom-2160.md`.

**Cause.** The harness, not the zoom. A profile of 8 zooms on a freshly opened 4K document spent 371 ms busy, about 300 ms of it in `composite.ts` with its texture uploads. The after build time-slices the first full recomposite of a newly adopted document (`FrameSource`). `ui-hd-zoom` started zooming after a fixed number of frames, before that recomposite had finished, so its remaining slices landed in the first zoom's frames. The before build composites synchronously while it adopts, so its setup absorbed the same work.

Nothing is created lazily on the first zoom. Once the composite has been presented, the same 8 zooms take 54 ms with no compositing. The windowed lookup does not change zoom cost: thread time is 33.9 ms per 8 zooms on `base` against 35.3 ms with the fix (3 passes each).

**Fix.** `adoptHd` (`bench/browser/variants/ui/_hd.mjs`) now waits for `untilPresented` after it settles, so the HD scenarios time the operation and not the tail of the open. This also changes the first trial of the HD stroke and pan scenarios.

**Before → after.** ui-hd-zoom at 2160, 5 rounds: the after build's p95 drops from 15.04 to 0.28 ms, and its script time per round from 168.6 to 4.86 ms. The before build's p95 is 0.35 ms.

**Trade-off.** The cost has not gone. A 4K document's first recomposite, a few hundred milliseconds of sliced work on this machine, still runs in the frames after it opens. Whatever the user does first (a zoom, a pan or a stroke) shares those frames.

### IntersectionObserver during a pan

**Cause.** This cost does not come from anything the viewport does. The viewport observes the stage once, at mount, and never resizes, moves or re-observes it during a pan. Chromium computes intersections in every main-frame update while any observation exists, about twice per frame (243 calls in 124 frames). The callback runs only on a change.

`bench/browser/io-probe.mjs` measures one observed stage for 120 frames, unthrottled, three runs:

| Frame content | Thread time |
| --- | ---: |
| Nothing changes | 0.18–0.51 ms |
| A WebGL canvas inside the stage redraws | 0.55–0.92 ms |
| A 2D canvas inside the stage redraws | 0.89–1.06 ms |

Neither of the viewport's per-frame writes made a difference: an inline custom property on the stage (0.48–0.85 ms with WebGL) or `data-view` on the canvas. Neither did observing an empty sentinel element beside the canvases instead of the stage (0.58–0.82 ms).

**Fix.** None. The 0.7–1.0 ms per drag at 4× is the price of parking editors scrolled out of view, and a redrawing canvas sets that price. The only ways to remove it would be to drop the observer or poll geometry instead, which costs more.

### Blank editor surfaces (tried, not kept)

Results: `bench/results/regressions/blank-surfaces/` (`blank-desktop.md`, the driver `blank-mem.mjs`, and the tried change as `tried.patch`). Setup: a blank editor (a 32 × 32 document fitted at zoom 24.125) at 1440 × 900, `ui-hd-memory.mjs --docs 1080x1x1 --gpu hardware`, a fresh browser per run, 3 interleaved runs per build.

The memory section above attributes the blank after-build editor's extra 12 MiB of GPU process memory, by size, to two stage-sized surfaces per backend. Both suggested changes were built and measured:

- **WebGL 2:** the vector canvas kept at 0 × 0 until a frame draws on it. Host overlays kept it sized, and it was freed again when a frame drew nothing.
- **Canvas 2D:** the `exact` strip cache sized to the visible artwork, 772 × 772 instead of 1440 × 900. The `base` cache covered only the artboard and its shadow (936 × 900) over a flat bed fill. The strip canvases were already created on first use.

| Build | GPU process, MiB (runs) | Renderer private, MiB (runs) |
| --- | --- | --- |
| before | 50.5 (50.2, 50.5, 50.5) | 46.7 (46.7, 51.4, 29.0) |
| after, WebGL 2 | 62.9 (62.6, 62.9, 63.2) | 32.2 (47.3, 30.1, 32.2) |
| tried, WebGL 2 | 63.5 (63.5, 63.4, 63.5) | 34.1 (52.1, 30.0, 34.1) |
| after, Canvas 2D | 62.1 (62.1, 62.1, 62.1) | 29.8 (29.8, 29.4, 46.9) |
| merged, Canvas 2D (without the tried change) | 62.1 (62.1, 62.1, 62.0) | 29.4 (29.4, 50.2, 29.3) |
| tried, Canvas 2D | 72.2 (72.2, 72.0, 72.2) | 29.9 (29.9, 29.6, 29.9) |

- **WebGL 2:** the 0 × 0 vector canvas did not lower the GPU process's memory (62.9 → 63.5 MiB). This did not mean the vector canvas holds no memory: the dumps in the next section show what freeing it costs elsewhere.
- **Canvas 2D:** the smaller caches raised it by 10 MiB, steadily across runs. A likely explanation is that Chromium accelerates offscreen 2D canvases of these smaller sizes but not screen-sized ones. That was not confirmed.
- **Renderer private bytes** are bimodal (about 29 or 47–52 MiB, whatever the build), so they show nothing either way.

Both changes were reverted. Chromium's memory dumps later explained the WebGL 2 result (next section): the counter keeps freed video memory, and once the vector canvas has no bitmap, the browser rasterizes the editor's interface into GPU tiles, which cost more than the canvas did. The Canvas 2D result was not dumped again.

### Blank editor GPU memory

Results: `bench/results/regressions/blank-surfaces/` (the driver `gpu-dump.mjs` and `gpu-dump-summary.mjs`). Setup: as above (1440 × 900, Playwright's Chromium headless, `--gpu hardware`: ANGLE on D3D11, Skia Graphite on Dawn), a fresh browser per run. After the mount (and the HD document when there is one) and 1.5 s, the driver reads the Windows counter as before, then has Chromium dump its own memory accounting: CDP `Tracing.start` with `disabled-by-default-memory-infra`, then `Tracing.requestMemoryDump` at the detailed level. Each canvas, WebGL drawing buffer, compositor tile and GPU texture is a "shared image" in the GPU process, listed with its size, format and a label naming its owner (`CanvasResourceRaster`, `WebGLDrawingBuffer`, `GpuRasterTile`). The dump has no `gpu/gl` entry on this setup; ANGLE's own allocations are not itemized. `SystemInfo.getInfo` reports the GPU and driver but no memory, so it was not used. Repeated dumps of the same build agreed to within 0.1 MiB for the dumps and 0.4 MiB for the counter, except one HD run of the fix (below).

MiB, blank editor (32 × 32, fitted at zoom 24.1) unless marked; "shared images" is the GPU process's total, which the next three columns are part of:

| Build | Counter (GPU process dedicated) | Shared images | 2D canvases | WebGL drawing buffer | Transfer buffers |
| --- | ---: | ---: | ---: | ---: | ---: |
| before | 50.1 | 11.3 | 9.9 (the stage canvas: 2 buffers) | | 2.3 |
| before, after 20 hover moves | 50.2 | 11.3 | 9.9 | | 4.3 |
| final, WebGL 2 | 62.9 | 21.4 | 9.9 (vector canvas: 2) | 9.9 (2 buffers) | 3.4 |
| final, Canvas 2D | 62.1 | 21.6 | 20.0 (stage 2, `base` 1, `exact` 1, `inter`) | | 2.3 |
| r2, WebGL 2 | 57.6 | 16.5 | 4.9 (vector canvas: 1) | 9.9 | 3.4 |
| r2, WebGL 2, after 20 hover moves | 62.9 | 21.2 | 9.9 (vector canvas: 2) | 9.9 | 3.4 |
| tip (`53b6771`), WebGL 2 | 80.1 | 26.1 | 14.8 (vector canvas: 3) | 9.9 | 5.4 |
| tip, Canvas 2D | 62.0 | 21.6 | 20.0 | | 2.3 |
| fixed, WebGL 2 | 69.3 | 16.2 | 4.9 (vector canvas: 1) | 9.9 | 5.4 |
| fixed, Canvas 2D | 61.7 | 21.4 | 20.0 | | 2.3 |
| before, HD 1920 × 1080 | 60.4 | 19.8 | 17.8 | | 11.3 |
| final, WebGL 2, HD | 77.3 | 26.7 | 9.9 | 14.8 (with the art texture) | 11.3 |
| r2, WebGL 2, HD | 71.9 | 21.8 | 4.9 | 14.8 | 11.3 |
| tip, WebGL 2, HD | 97.7 | 36.6 | 14.8 | 14.8 | 21.3 |
| fixed, WebGL 2, HD | 86.8 (86.8, 86.8, 92.5) | 21.7 | 4.9 | 14.8 | 21.3 |
| tip, Canvas 2D, HD | 72.1 | 24.9 | 22.7 | | 13.3 |
| fixed, Canvas 2D, HD | 71.8 | 29.7 | 27.7 | | 19.3 |

Every screen-sized surface is 4.94 MiB (1440 × 900 × 4 bytes). GPU raster (Dawn: the compositor's output surface, its depth buffer and the interface's raster tiles, 6.3–9.3 MiB) and the tiles' own memory (1.1–2.2 MiB) were the same in every build.

**What owns the round-1 12 MiB.** On both backends, two screen-sized surfaces, 9.9 MiB, which the dumps name:

- **WebGL 2:** the GL canvas's drawing buffer, a back buffer and one buffer handed to the compositor (`RGBX_8888`, so `alpha: false` holds). With `preserveDrawingBuffer: false` this pair is what any WebGL canvas holds: the compositor shows one buffer while the next frame is drawn into the other. The context asks for no antialiasing, depth or stencil buffers, and none were allocated. The transparent vector canvas above it holds two buffers once it has been redrawn, like the before build's single stage canvas (r2 after hover moves). So the after build has one canvas more than the before build, and that canvas is the GPU one. This is inherent to drawing with WebGL 2 under a 2D overlay, and it stays. The art texture is not part of it: 32 × 32 on a blank editor, and 7.9 MiB with the HD document, in the WebGL column of the HD rows.
- **Canvas 2D:** the `base` cache (the bed, shadow and checker, repainted only when the view changes) and the `exact` strip cache (the artwork at fractional zoom), one screen-sized buffer each, plus the 1440 × 32 `inter` strip. These caches are what make Canvas 2D frames cheap ([10](10-render-seam.md), [17](17-render-lifecycle.md)), so they stay.
- The rest of the counter's difference, 1–3 MiB, is the WebGL context's command and transfer buffers and memory the dumps do not itemize.

**Why the round-1 attempts did not move the counter.** The counter is a high-water mark, not live memory. Creating two 1440 × 900 canvases, drawing them and freeing them (`width = 0`) left the counter at 73.3 MiB, against 73.1 when they were kept, although the dump showed both freed. Chromium on Windows keeps freed video memory in its GPU process. And a vector canvas set to 0 × 0 in place freed its two buffers, but the counter rose 18 MiB: without a canvas layer over the stage, the browser rasterized the editor's interface into GPU tiles (7 tiles of 736 × 256 and 3 of 896 × 256), and Skia Graphite added a 4 MiB text atlas and 9 MiB of multisample buffers for them. Freeing the vector canvas trades 9.9 MiB of buffers for more raster memory.

**A new 17 MiB in the round-2 tip.** Since `ec25589` (WebGL 2 promoted after the mount's first frame), a blank WebGL 2 editor reads 80.1 MiB, 17 MiB above final and 23 above r2. That memory belongs to the Canvas 2D stand-in that draws until the promotion:

- It drew three frames before the promotion (at 99, 111 and 114 ms after the mount, in a logged build), so it allocated its `base` and `exact` caches. They were freed with the stand-in, but stayed in the counter: with the promotion delayed by 5 s, the counter read 62.1 MiB before the promotion and 80.5 after; with a stand-in drawing without its caches, 51.2 (the before build's 50.1) and 69.7.
- The stand-in drew opaque frames on the top canvas, which became the vector layer. It kept three screen-sized buffers (14.8 MiB, live) where r2's vector canvas had one.
- Also new at the tip: after the HD document opened, the WebGL context's transfer buffer was 16 MiB, where final's and r2's were 8 MiB (renderer and GPU process shared memory, not video memory). Whether the stand-in causes it was not found.

**Fix** (`canvas2d.ts`, `viewport.ts`, and two lines in `lifecycle.ts`):

- The stand-in is `lean`: it draws each frame straight onto the top canvas, the strips through a strip-tall pass that it frees after the frame, and allocates no `base` or `exact` cache. The lifecycle sets this only for the stand-in it creates at mount, and clears it when the promotion does not happen (refused, or the editor was parked), so a Canvas 2D backend that stays builds its caches on its next frame. Every other Canvas 2D backend (forced, after a loss, parked, a screen too large) is unchanged.
- When a GPU backend takes over the top canvas, the viewport gives it a new bitmap, even at the same size. Chromium then drops the buffers Canvas 2D presented on it, and the clear in the same frame gives the vector layer one buffer again. In place, this frees 9.9 MiB of live memory (shared images 26.1 → 16.2 MiB). It does not lower the counter, because those buffers were already allocated.

Results: the blank WebGL 2 editor 80.1 → 69.3 MiB, the HD document 97.7 → 86.8 MiB. Canvas 2D is unchanged (62.0 → 61.7 MiB blank, 72.1 → 71.8 HD). The fix is still 12–15 MiB above r2 (57.6 blank, 71.9 HD): the counter keeps the vector canvas's extra buffers, which are freed only after the stand-in has drawn them, and the HD document's transfer buffer stays at 16 MiB. Removing the first needs the stand-in to present fewer frames, or none, before the promotion. Those are in the promotion's timing, which is being changed separately, so it was left alone.

- The lean stand-in repaints the shadow and checker on each of its frames instead of blitting a cache. In a small sample, the promotion came about 50 ms later (from the stand-in's first frame to WebGL 2: median 476 ms at the tip, 402–550; 529 ms with the fix, 470–583; 4 runs each, waiting for idle time in a headless browser). This was not tested for significance. The stand-in's picture is the same either way.
- `mountEditor`'s renderer check in `bench/browser/variants/ui/_editor.mjs` runs before the promotion is certain to have happened, so `--renderer webgl2` in `ui-hd-memory.mjs` can fail at the tip. It failed in about half the runs with the fix, which promotes later. `gpu-dump.mjs` mounts on `auto` and waits for WebGL 2 instead. `ui-hd-memory.mjs` was not changed.
- Single runs of a forced Canvas 2D HD editor differed by one stage-canvas buffer (4.9 MiB of live memory) between the tip and the fix, while the counter matched (72.1 and 71.8 MiB). The fix does not touch forced Canvas 2D, so this is most likely frame timing.
- Measured on Windows only. The counter's behavior with freed memory is that of this driver and Chromium on D3D11. The dumps' sizes are allocations, which other platforms share.

### Canvas 2D, round 3 consolidation

The lean stand-in, the WebKit underlay rule and the Safari scratch-canvas frees now share one frame path in `canvas2d.ts`. A lean frame is a new-view frame that never caches. A gesture that puts the promotion off ends lean, so strokes on the stand-in blit the cached underlay again. Review and full tables: [17](17-render-lifecycle.md#canvas-2d-round-3-consolidation).

- **Promotion.** Not later with lean, measured interleaved over 8–16 rounds in three engines. The first frame to WebGL 2, tip against this change: Chromium 15.5 / 15.6 ms; Firefox, headed, 56.4 / 57.4 (32 × 32) and 58.4 / 53.6 (256 × 256); WebKit 149.9 / 149.7 (32 × 32, 16 rounds) and 151.6 / 147.4 (256 × 256). No difference is significant. The tip without lean was not significantly faster in any engine.
- **GPU memory** (`gpu-dump.mjs`, WebGL 2, 3 runs): blank 69.3 → 69.0 MiB, HD 78.6 → 78.0 MiB. In these runs the HD editor read 78 MiB, not the 86.8 above.
- **HD transfer buffer.** The 16 MiB transfer buffer did not reproduce. Measured with depth-5 dumps, r2 and this change hold the same 8 MiB WebGL transfer buffer. Total transfer memory is 11.3 MiB for r2 and 13.3 for the tip and this change: one more 2 MiB buffer on the page's client, which the stand-in's 2D drawing probably accounts for. That is not a clear waste, so it is left as it is.
- **Bench.** `mountEditor` now waits up to 10 s for the requested renderer on a timer. It used to wait 600 frames, which a headless page can run through before its idle time comes, so `--renderer webgl2` failed intermittently.

### Pointer-move dispatch

**Measured regression:** a pencil move on 64 × 64 took 0.085 → 0.11 ms (ratio 1.29). The simulated phone's HD stroke took 0.42 → 0.59 ms (1.43).

**Cause.** The comparison used a CPU profile of `ui-pencil-stroke`: `bench/browser/ui-cpu-profile.mjs --variant … --under pointer --tree N`, which shows only the samples inside the synthetic dispatch. The input routing, editor stroke code and stamping are unchanged since `ca0823c`. Their self times match. What grew is the work that runs on every move:

- Zen mode added a `pointermove` listener on `.app` for every move, even when zen mode was off. Each call cleared and re-armed a 2.5 s timer, deleted `data-zen-idle`, and read the app's `classList` twice. It cost 0.010–0.021 ms per move in the profiles.
- Each stamp sends a `pixels` document change. Two new document listeners run for every change: the compositor's tile invalidation and the frame source's prefetch invalidation. On top of the editor's own listener, this took `emit` from 0.006–0.007 ms to 0.018–0.030 ms per move. An HD stroke makes about 13 stamps per move (a 4 px brush moving 1/160 of the width), so it paid this cost about 13 times per move.
- The predicted cursor calls `getPredictedEvents()` on every mouse or pen move: 0.004–0.007 ms.
- Real pointers deliver several coalesced samples per event. Each sample, and the prediction, re-read the canvas's `getBoundingClientRect()`. A read after the handler's own DOM writes (the status coordinates) can force a layout. The vector pass also built a view-key string on every prediction check.

Sampled profiles on a shared machine drift by ±30% between runs. Each listener's share was therefore checked with `bench/browser/ui-dispatch-control.mjs`. That script times a fixed control dispatch and then the real move in the same frame, and reports move/control per build. Builds with one piece removed, used only for this diagnosis, gave these move/control values: 2.68 with the first fixes, 2.54 without prediction, 2.46 without the compositor and frame-source listeners, and 2.59 without the zen listener. `ca0823c` gave 2.00.

**Fix** (`src/ui/zen.ts`, `src/core/document.ts`, `src/ui/render/input.ts`, `src/ui/render/vector.ts`, plus a one-line optional argument on `Viewport.toDoc`):

- Zen mode attaches its `pointermove` listener only while zen mode is on. `zenMode` reads a field instead of `classList`. The idle timer is armed once and re-arms itself for the rest of the delay instead of being recreated on every move. `data-zen-idle` is removed only when it is set.
- `CelEdit.previewPaint` stages pixel events for every sample, not only hosted ones. A pointer move now sends one `pixels` change for the union of its stamps, including pixel-perfect elbow restores. This matches what a host-checked sample already sent. The guard is the unit test "a pointer move sends one pixel change for all of its stamps" in `test/unit/editor.test.ts`.
- The input router reads the canvas rect once per event it handles. Coalesced samples, the prediction, the hover and pinch math all reuse it.
- The prediction keeps its view as three numbers instead of a string.

Painting, coalesced points, the predicted cursor and its staleness rules, and hover are unchanged.

**Results** (`bench/results/regressions/`). The comparisons run in one interleaved process at a time on the same shared i7-13700K. Other benchmarks were running at the same time (host CPU busy 22–46%). Each run includes an A/A comparison.

`ui-dispatch-control` measures the pencil move against the control, with 8 rounds. The median is over rounds, with the min and max over rounds in brackets:

| Build | Move / control |
| --- | --- |
| `ca0823c` | 2.04 [1.96, 2.10] |
| `final` | 2.79 [2.72, 3.32] |
| fixed | 2.53 [2.46, 3.03] |

The fix removes about a third of the gap to `ca0823c`: about 0.26 of 0.75 control units, or roughly 5 µs of the 15 µs at 1×.

The `run.mjs` harness (`--gpu hardware`) gave these results. Ratios are fixed/`final` and `ca0823c`/`final`.

| Scenario | `final` median | Fixed / `final` | `ca0823c` / `final` | A/A | MDE |
| --- | ---: | --- | --- | --- | --- |
| Pencil stroke, 1×, 10 rounds | 0.130 ms | 0.96 [0.92, 1.00] | 0.85 [0.72, 0.89] | 1.00 [0.93, 1.08] | ±6–16% |
| HD stroke 1080 × 1, 1×, 7 rounds | 0.170 ms | 1.09 [0.93, 1.23] | 0.82 [0.70, 1.16] | 0.94 [0.78, 1.13] | ±23–44% |
| HD stroke 2160 × 1, 1×, 7 rounds | 0.185 ms | 0.95 [0.88, 1.14] | 0.81 [0.68, 0.89] | 1.00 [0.81, 1.25] | ±21–37% |
| Phone, HD 1080 × 8, touch, 4×, 7 rounds | 0.685 ms | 0.91 [0.77, 0.98] | 0.89 [0.78, 0.95] | 1.01 [0.83, 1.14] | ±15–26% |
| Phone, HD 2160 × 8, touch, 4×, 7 rounds | 0.800 ms | 0.73 [0.70, 0.98] | 0.54 [0.51, 0.77] | **0.76** [0.73, 1.01] | ±26–35% |

- After Holm adjustment, no fixed-vs-`final` comparison is significant. The harness's 5 µs timer quantizes the 0.13 ms pencil median, and the shared machine widened the MDEs to ±6–44%. The pencil p95 dropped from 0.405 to 0.280 ms.
- On the phone at 1080, the fixed build's median (0.620 ms) matches `ca0823c`'s (0.610 ms). The 2160 phone run failed its A/A check (0.76), so its ratios are not evidence.
- The control-normalized result and the profiles above are the primary evidence.

**Still slower than `ca0823c`** by about 0.5 control units (about 10 µs per move at 1×). Most of that is the two document listeners and the prediction, which are features of the new renderer.

**Shared document subscription, tried and not kept.** One subscription for the compositor and the frame source, with compositor tile invalidation deferred to the next composite, was built and tested (branch `worktree-agent-ab3bcbd7535f535f7`, `7f3e510`). In a 12-round control-normalized run it moved the per-move cost by 0.98 [0.90, 1.05] against the merged tip, within noise: the 0.22-unit share attributed to the listeners above came from one 8-round run and was mostly noise. The deferred invalidation adds a correctness obligation to the compositor for no measurable gain, so it was left out. In that run the merged tip measured 2.60 move/control, `final` 2.88 and `ca0823c` 2.18: about 9% faster per move than the round-1 tip and about 20% slower than the pre-refactor build, of which the predicted cursor is about a third. The rest is not attributable to any one function.

- The compositor and frame source could share one subscription. They could also defer their invalidation to the next frame instead of running it on each change. Both are in the compositor and frame-source files, which this fix leaves to their owners.
- About 0.2 units are not attributed to any single function.

## Round 2: carried save and recovery items

7 December 2026. Three items carried in [16](16-round-2-plan.md) §3. "Before" is the refactor branch at `e0c133d`; "after" adds the fixes. Both library builds were frozen into `bench/browser/builds/` and run interleaved with `bench/browser/run.mjs` (5 rounds × 3 trials, Chromium, 1×, canvas2d). The machine was shared with other agents' runs (host CPU busy medians 32–61%). In the first run (copy-on-write only) every gap round and one time round had a calibration loop over 1.25× its median; the second run had none. Read the CIs, not the point estimates.

### 4K Aseprite save: the long frame

**What the frame was.** Round 2 ([13](13-load-paths.md)) attributed the 85 ms frame to `doc.snapshot()`. The long-animation-frame attribution shows two pieces: the snapshot copy (a separate frame of about 25 ms, 132 MB at 4K × 4) and a frame of 70–110 ms in an `import.then` continuation. The second is the compression pool: when four workers are free, `pump()` builds four jobs' inputs in one task, and an Aseprite cel's input is a full mapping pass over the cel (about 20 ms at 4K).

**Fix.**

- **Copy-on-write snapshots** (`src/core/buffer-share.ts`, `document.ts`). The editor's save paths (`getProject()`, autosave, Save, Aseprite export) take an internal `_sharedSnapshot()` that shares each cel's memory instead of copying it. The public `snapshot()` and `serializeProject()` of a live document stay independent copies (review fix below). `PixelDocument.cel()`, the accessor every writer goes through (strokes, Undo and Redo, `writeCels`, `translateCels`, host loads), first gives any snapshot that shares that cel its own copy. The live buffer keeps its object and array, so renderers and open edits never see a swap. Cels of open edits are still copied at once, because a stroke writes without calling `cel()` again. The project writer now reads each cel when its job starts, and the bytes it reads across yields on the main thread are stable (`stableBytes`). The Aseprite encoder already read every cel synchronously after each await.
- **Review fixes** (after the merge at `e8a3381`).
  - *Public API.* The first version made the public `snapshot()` copy-on-write and `PixelBuffer.data` writable. A caller that kept a buffer from `cel()` and wrote it after `snapshot()` or `serializeProject(liveDoc)` leaked those writes into the copy (6 of 10 cels in the reviewer's test), and an array captured from a snapshot's cel could turn into the live array. `snapshot()` is a real copy again (the shared snapshot with each cel unshared: one copy, as before), copy-on-write is internal to `src/ui/file-io.ts`, and `data` is `readonly` in the public types again.
  - *Releasing.* A dropped snapshot counted as a sharer until garbage collection cleared its `WeakRef`, so the first write to each cel after an autosave made an extra full copy (33 MB per 4K cel, on top of the stroke's undo copy). `getProject()` and Aseprite export now release their snapshot when they finish (`_releaseShared()`). The `buildSaveResult` snapshot is kept, because the result's `aseprite()` and `gif()` read it later; it stops counting once collected.
  - *Refused strokes.* `CelEdit.commit()` now keeps the edit open until the host's preflight has answered, so a snapshot the policy takes copies that cel instead of sharing a buffer the refusal then reverts.
  - Tests: `test/unit/snapshot-cow.test.ts` covers the two external patterns, `serializeProject` of a live document written through kept buffers while it compresses, release (also through `projectBlob` and the Aseprite export) and the refused stroke.
- **Input budget per task** (`src/core/codec-pool.ts`). The pool spends at most about 8 ms per task building job inputs, across every job queued from that task. The next job is taken in a later task, so the page can paint between cels.

The saved bytes are unchanged: the Aseprite fixtures still round-trip byte for byte, and a new test encodes a document whose every cel is overwritten (and one edit undone) while the save runs and compares the file with one encoded before the edits.

| 4K × 4 Aseprite save | Before | After | Ratio [95% CI] | Rounds faster |
| --- | ---: | ---: | --- | ---: |
| Longest frame gap, COW only | 95.7 ms | 89.4 ms | 0.93 [0.84, 1.05] | 3/5 |
| Longest frame gap, COW and pool budget | 68.3 ms | 42.6 ms | **0.62** [0.57, 0.70] | 5/5 |
| Total time, COW and pool budget | 651 ms | 600 ms | 0.92 [0.90, 1.03] | 4/5 |

- With both fixes the gap is "faster" under the Holm-adjusted test. Long animation frames (over 50 ms) during the timed saves fell from 5 per round to none. The baseline's gap differs between the two runs (95.7 and 68.3 ms) with machine load.
- Copy-on-write alone removed the snapshot's frame (the long frame now starts 1 ms after the call instead of about 25 ms) but not the pool's frame, so its gap is not significant.
- What is left is one cel's mapping (about 20 ms) per task, plus paint. Moving the mapping into the worker would remove it; it was not needed to remove the long frame.
- **Project save** (regression check, 2 trials): 4K × 1 0.99 [0.96, 1.01], 4K × 8 0.93 [0.87, 0.96], neither significant after Holm. Its long frames in this scenario come from the benchmark's own `Blob.text()` of the 311 MB result.

### Autosave read-back of "previous"

After every autosave the page read the "previous" record back to refresh the Document menu, a full read and structured clone when another drawing was stored there. The write now reports the record it moved into "previous". The worker sends it back without its project, and the menu lists it from that metadata. The project is read only to preview or recover the record, and only while it is still that exact record (same session, sequence, time and title). A write that cannot tell what it moved (a record a stopped worker had already committed) still reads it back. Because a write that moved nothing reports nothing, a "previous" record replaced by another tab is read again when this tab becomes visible or gets focus (review fix), not after every autosave.

The e2e test "the autosave stores from a worker and never reads the stored records on the page" now also counts reads of "previous" (0). The older-build test checks that the moved drawing is offered in Recover work, with its preview.

**Left as is: the first write's project text.** The first autosave after startup or after recovering sends the record the page loaded, with its project text, to the worker so the worker can compare it with the stored record (about 8 ms to clone at 4K, once per session or recovery). Cheaper forms were not safe or not cheaper. Comparing only the record's metadata would miss an older build's tab that changed only the project, which an e2e test covers. Encoding the text to transfer it costs more than the clone. Reading it in the worker at startup would compare with a later record, not the one this tab loaded.

### Host persistence on leaving the page

Hosts now get a `persistrequest` event on the element (`{ reason: "hidden" | "pagehide" | "freeze" }`), documented in [public-api.md](../../architecture/public-api.md#events). It fires synchronously from `visibilitychange` (hidden), `pagehide` and `freeze` while the document is dirty: once per departure, and again only after the page shows (`pageshow`, `resume`, visible) or the history revision changes. It adds one event type and no option, so existing hosts are unaffected. Tests: `test/unit/page-leave.test.ts` (order, dedupe, unsaved work only, disposal) and an e2e test in `test/e2e/host.spec.ts` (Chromium, Firefox and WebKit). Size: the editor chunk grew by about 0.2 KiB (105.38 of 106 KiB), the first interaction is 128.70 of 129 KiB.

### Layout pass docking (tried, not kept)

**The item** ([16](16-round-2-plan.md) §3): to measure the undocked sizes of the rail, Colors and the Layers panel, the layout pass clears their `data-docked` and the panel's inline `max-height`, then sets them back. That is 8 mutation records per pass. In `ui-mutations.mjs` they are 7.6 of the 25.4 records per tool switch.

**What was tried.** The docking rules, except Zoom's, moved into a small stylesheet that each editor owns, adopted after the shared one. It had two `@media` blocks: the docking rules, and rules that give a docked group what the `:not([data-docked])` rules give an undocked one. While the pass measured, it switched the first block off and the second on through `MediaList.mediaText`, so `data-docked` and `max-height` were never written. A pair of `<style>` elements covered browsers without constructable sheets. The attempt was not committed.

**The layout stayed identical.** An ad hoc script mounted each build: `before` is `e0c133d` and `after` is the attempt. It ran 7 scenarios: plain, Layers docked, Animate open, an active selection that docks the options at the bottom, zen mode, host controls, and the select tool. In each scenario it resized the host through 17 sizes from 1440 × 900 down to 260 × 420. Those sizes reach the two-column rail, collapsed tools, `short` Colors, panel launchers and the scrollable overflow dock. At all 119 steps, the app and every group matched: class, `hidden`, `style`, docking attributes and rectangle. This held in Chromium, Firefox and WebKit, and in Chromium with the `<style>` fallback. The full e2e suite passed in all three browsers: 954 passed. A Firefox tooltip test and a WebKit PWA test timed out under load and passed when rerun alone.

**Records** (`ui-mutations.mjs`, 21 operations each):

- Tool switch: 25.4 → 17.8.
- Pencil stroke: 2.6 → 2.2.
- Layer toggle (32): 5.8 → 5.4.
- Every other scenario: unchanged.

A forced pass over a docked layout wrote 8 docking records before and 0 after.

**Cost.** The table gives the median time of a forced `layoutChrome()` followed by a layout read. The setup was Layers docked at 1440 × 900, 200 passes, with the two builds in interleaved rounds. Firefox and WebKit timers have only 1 ms resolution.

| Engine | `e0c133d` | Attempt |
| --- | ---: | ---: |
| Chromium | 0.5 ms | 0.7 ms |
| Firefox | 1 ms | 5 ms |
| WebKit | 1 ms | 6 ms |

An isolated toggle-and-measure test, in ms:

| Engine | Attributes | Media text | Two sheets toggled by `disabled` |
| --- | ---: | ---: | ---: |
| Chromium | 0.2 | 0.4 | 0.3 |
| Firefox | 1 | 4 | 4 |
| WebKit | 1 | 5 | 3 |

An attribute change invalidates only the elements its selectors can match. Any stylesheet change makes Firefox and WebKit restyle the whole shadow tree, however the sheet is switched.

**Decision:** keep the attribute toggles. Mutation records stand in for style work, and here they point the wrong way: 8 targeted records cost less than one stylesheet switch. Measuring a clone would add DOM writes of its own. Sizes cached from an earlier pass give no signal for when they go stale.

## Round 2 campaign (quiet machine)

7 December 2026, 05:37–08:30, plus a 6-minute follow-up. This repeats the round-1 campaign with three frozen builds side by side in the same interleaved runs: `ca0823c` (before the refactor), `final` (the round-1 tip, `6d1b85a`) and `r2` (the round-2 tip, source at `b866470`, built as 0.2.64-dev). It also adds the first timing runs in Firefox and WebKit. It plans the real-device runs that remain ([16](16-round-2-plan.md) §2).

### Method and machine

- **Same machine, quieter:** i7-13700K, RTX 3070 Ti, Windows 11, Balanced plan, Node 25.0.0, Playwright 1.65.1. Chromium 159.0.8154.6 headless shell with `--gpu hardware` (ANGLE D3D11 on the RTX 3070 Ti), branded Edge for WebGPU, Firefox 159.0 and WebKit 27.2.
  - No other benchmarks, builds or test runs were started during the campaign. Before each phase, the host CPU was 13–22% busy with the probe's own PowerShell, Defender (`MsMpEng`), WSL and desktop apps. A `rustc` build by another session ran for about 3 minutes between the two batches; the second batch waited for it to finish.
  - During runs, the host CPU was 21–33% busy at the median, including the browser under test and the spin loop. The save, autosave and Aseprite runs were 51–63% busy because of their worker pools. The calibration loop stayed at 0.45–0.47 ms at 1×, against 0.445–0.46 ms in round 1.
  - Pinning and the spin loop were kept from round 1 (`before-after-suite.sh`), so the conditions match it.
- **Builds:** `bench/browser/builds/r2/` (dist of `npm run build:lib`) and `r2-app/` (dist-app), copied like the others.
- **Harness** (`bench/browser/round2-suite.sh`, `round2-report.mjs`): the suite runs each scenario three-way (`ca0823c`, `final`, `r2`) in the same random order per round. The report compares every pair, so r2 is tested against both the before build and the round-1 tip, with Holm across all pairs of a run file. Runs with two parameter sets used 7 rounds or more, so 6 comparisons can reach significance. `load/mount-cold` gained `?renderer=` for the Firefox follow-up.
- Raw runs (gitignored), per-run summaries and `summary.md` (every pair, primary and secondary metrics, and machine load per file) are in `bench/results/r2/`.
- **Not rerun** (round-1 verdicts stand): HD zoom, which the harness fix under "First 4K zoom" explained, the 64 × 64 events other than the tool switch and layer visibility, paste, JPEG and WebP opens, Aseprite open, the frame step back to back, the phone's first input and frame steps, and the leak loop.

**A/A checks** (r2 against itself):

| A/A run | When | Rounds | Ratio [95% CI] | MDE | Verdict |
| --- | --- | ---: | --- | ---: | --- |
| Tool switch, script per event | start | 20 | 0.97 [0.93, 1.02] | ±7.6% | not significant |
| Tool switch, frame work | start | 20 | 0.91 [0.83, 1.00] | ±15% | not significant |
| 4K × 8 stroke, dispatch per move | start | 6 | 1.00 [1.00, 1.05] | ±3.4% | not significant |
| 4K × 8 stroke, work per frame | start | 6 | 1.01 [0.99, 1.05] | ±4.6% | not significant |
| App cold start | start | 10 | 1.00 [0.99, 1.02] | ±2.4% | equivalent |
| Tool switch, script per event | end | 20 | 0.97 [0.88, 1.10] | ±17% | not significant |
| Phone pan 1080 × 8 at 4×, dispatch | end | 6 | 0.98 [0.97, 1.03] | ±3.7% | equivalent |
| Phone pan 1080 × 8 at 4×, work per frame | end | 6 | 0.99 [0.90, 1.00] | ±8.0% | not significant |

No A/A run found a difference. The MDEs are about half of round 1's: ±3–5% on the 4K stroke against ±11–20%, and ±7.6% on the tool switch against ±6–12%. The power-state bursts that round 1 saw in the tool switch did not recur at the start, but the closing A/A was wider (±17%).

### Results

Medians with p95 in parentheses. "r2 / before" and "r2 / final" are ratios with 95% CIs (below 1 is faster). The verdict covers r2 against before, then r2 against final. Where the round-1 row was too wide to decide, the table says so.

**Startup** (desktop, reference network for the cold paths):

| Path | Before | Final | r2 | r2 / before | r2 / final | Verdict |
| --- | ---: | ---: | ---: | --- | --- | --- |
| App cold start | 419 ms (437) | 351 ms (372) | 362 ms (375) | 0.86 [0.86, 0.88] | 1.03 [1.02, 1.06] | faster; slower than final |
| Element cold mount | 528 ms (546) | 443 ms (466) | 458 ms (509) | 0.87 [0.85, 0.88] | 1.03 [1.01, 1.05] | faster; slower than final |
| First input, warm | 13.9 ms (23.1) | 19.2 ms (26.3) | 12.8 ms (19.5) | 0.92 [0.86, 1.03] | 0.67 [0.61, 0.75] | not significant; faster |
| First input, frame work after the dot | 1.83 ms | 1.63 ms | 1.22 ms | 0.67 [0.63, 0.72] | 0.75 [0.70, 0.88] | faster; faster |
| Mount and unmount, warm | 9.76 ms (13.6) | 13.8 ms (18.2) | 9.09 ms (13.3) | 0.93 [0.89, 0.97] | 0.66 [0.64, 0.67] | faster; faster |

- The WebGL 2 warm-mount regression is gone: the spare context makes r2's mount and unmount 7% faster than before and a third faster than final.
- The cold paths are 3% slower than final. That is consistent with the larger chunk (the app's mount chunk grew from 103.1 to 106.1 KiB gzip, about 2.4 ms at 10 Mbit/s, plus parsing). They are still 13–14% faster than before.

**Drawing** (WebGL 2 in final and r2):

| Path | Before | Final | r2 | r2 / before | r2 / final | Verdict |
| --- | ---: | ---: | ---: | --- | --- | --- |
| Pencil 64 × 64, dispatch per move | 0.085 ms (0.29) | 0.10 ms (0.29) | 0.095 ms (0.32) | 1.12 [1.06, 1.25] | 0.95 [0.90, 1.00] | slower; not significant |
| Pencil 64 × 64, frame work | 0.38 ms | 0.36 ms | 0.38 ms | 1.00 [0.94, 1.07] | 1.04 [0.97, 1.15] | not significant |
| HD 1080 × 8 stroke, work per frame | 0.75 ms (2.51) | 0.39 ms (1.19) | 0.39 ms (1.23) | 0.52 [0.50, 0.56] | 1.01 [0.94, 1.09] | faster; not significant |
| 4K 2160 × 8 stroke, work per frame | 0.82 ms (2.55) | 0.42 ms (1.09) | 0.42 ms (1.11) | 0.51 [0.49, 0.52] | 0.99 [0.93, 1.03] | faster; not significant |
| 4K × 8 stroke, dispatch per move | 0.11 ms (0.32) | 0.13 ms (0.35) | 0.12 ms (0.35) | 1.10 [1.05, 1.20] | 0.85 [0.79, 0.92] | not significant; faster |
| HD × 8 stroke, dispatch per move | 0.10 ms | 0.11 ms | 0.11 ms | 1.15 [0.92, 1.42] | 1.00 [0.88, 1.22] | not significant (MDE ±27–37%) |
| Pan 1080 × 8, work per frame | 0.48 ms (1.50) | 0.44 ms (1.29) | 0.41 ms (1.21) | 0.87 [0.84, 0.89] | 0.94 [0.90, 0.95] | faster; faster |
| Pan 2160 × 8, work per frame | 0.52 ms (1.76) | 0.45 ms (1.36) | 0.41 ms (1.23) | 0.80 [0.72, 0.86] | 0.93 [0.90, 0.95] | faster; faster |
| Pan 1080 / 2160, dispatch | 0.045 ms | 0.055 ms | 0.050 ms | 1.11 [1.00, 1.22] | 0.91 [0.78, 1.00] | not significant (one 5 µs timer step) |
| HD frame step, 400 ms apart, until shown | 15.7 ms (26.3) | 9.20 ms (18.1) | 9.23 ms (18.2) | 0.59 [0.48, 0.63] | 1.00 [0.76, 1.21] | faster; not significant |
| 4K frame step, 400 ms apart, until shown | 47.9 ms (80.9) | 9.76 ms (19.6) | 11.1 ms (18.6) | 0.23 [0.21, 0.23] | 1.13 [0.94, 1.32] | faster; not significant |
| 4K frame step, synchronous part | 47.5 ms | 4.25 ms | 4.39 ms | 0.092 [0.088, 0.098] | 1.03 [0.96, 1.12] | faster; not significant |
| HD × 8 layer toggle, until shown | 132 ms (262) | 80.0 ms (154) | 79.5 ms (152) | 0.60 [0.58, 0.65] | 0.99 [0.93, 1.08] | faster; not significant |
| 4K × 8 layer toggle, until shown | 537 ms (1.09 s) | 296 ms (600) | 305 ms (596) | 0.57 [0.55, 0.58] | 1.03 [0.99, 1.06] | faster; not significant |

- Desktop pan now has a decision. Round 1's "not significant" (0.90–0.92, wide) is now 13–20% less work per frame than before, and 6–7% less than final. That fits the windowed lookup and the skipped vector clear ("Phone pan" above).
- The round-1 pencil dispatch regression (1.29) is smaller but still significant: 1.12 [1.06, 1.25], about 10 µs per move. That matches the control-normalized result below.
- The 4K stroke's work per frame was halved in round 1, and r2 keeps that. Its dispatch per move is 15% lower than final.

**Pointer-move dispatch against a control** (`ui-dispatch-control.mjs`, 12 rounds, 840 moves each, 10%-trimmed means):

| Build | Control | Move | Move / control [min, max over rounds] |
| --- | ---: | ---: | --- |
| `ca0823c` | 19.0 µs | 40.3 µs | 2.14 [2.06, 2.22] |
| `final` | 18.1 µs | 53.0 µs | 2.98 [2.88, 3.06] |
| `r2` | 18.4 µs | 50.6 µs | 2.73 [2.61, 2.83] |

The round-1 fixes removed 0.25 of the 0.84 control units: r2 is 8% cheaper per move than final and 28% dearer than before, about 10 µs per move at 1×. The ranges over rounds do not overlap.

**Loading and saving:**

| Path | Before | Final | r2 | r2 / before | r2 / final | Verdict |
| --- | ---: | ---: | ---: | --- | --- | --- |
| Open PNG 1080 | 54.2 ms | 45.4 ms | 45.3 ms | 0.84 [0.81, 0.86] | 1.00 [0.98, 1.02] | faster; equivalent |
| Open PNG 2160 | 189 ms | 173 ms | 174 ms | 0.92 [0.89, 0.97] | 1.00 [0.98, 1.07] | faster (round 1: n.s.); n.s. |
| Open GIF 1080 | 26.0 ms | 22.4 ms | 22.8 ms | 0.88 [0.85, 0.95] | 1.02 [0.97, 1.13] | faster; n.s. |
| Open GIF 2160 | 80.9 ms (87.0) | 83.2 ms (93.7) | 80.7 ms (105) | 1.00 [0.98, 1.12] | 0.97 [0.91, 1.09] | not significant (MDE ±11–14%) |
| Project save 1080 × 4 | 937 ms | 186 ms | 180 ms | 0.19 [0.19, 0.20] | 0.96 [0.93, 1.03] | faster; n.s. |
| Project save 2160 × 1 | 916 ms | 521 ms | 522 ms | 0.57 [0.55, 0.59] | 1.00 [0.97, 1.04] | faster; n.s. |
| Project save 2160 × 8 | 7.90 s | 1.53 s | 1.35 s (p95 3.24 s) | 0.17 [0.16, 0.28] | 0.88 [0.77, 1.57] | faster; n.s. (1 trial per round) |
| Project load 1080 × 4 | 303 ms | 142 ms | 140 ms | 0.46 [0.45, 0.48] | 0.99 [0.98, 0.99] | faster; equivalent |
| Project load 2160 × 1 | 234 ms | 157 ms | 160 ms | 0.68 [0.61, 0.75] | 1.02 [0.89, 1.14] | faster; n.s. |
| Project load 2160 × 8 | 2.59 s | 975 ms | 946 ms | 0.37 [0.33, 0.40] | 0.97 [0.93, 1.05] | faster; n.s. |
| Aseprite save 2160 × 4 | 2.14 s | 668 ms | 672 ms | 0.31 [0.26, 0.38] | 1.01 [0.84, 1.14] | faster; n.s. |
| Aseprite save 2160 × 4, longest frame gap | 2.33 s | 84.9 ms (138) | 77.6 ms (96.3) | 0.033 [0.030, 0.039] | 0.91 [0.81, 1.09] | faster; n.s. |
| Autosave 2160 × 1, edit to commit | 1.56 s | 1.09 s | 1.08 s | 0.69 [0.67, 0.70] | 0.99 [0.97, 1.01] | faster; equivalent |
| Autosave 2160 × 1, longest frame gap | 1.03 s (1.41 s) | 23.7 ms (28.6) | 22.6 ms (25.5) | 0.022 [0.016, 0.024] | 0.95 [0.89, 1.03] | faster; n.s. |

- The 4K GIF open is confirmed not to be a regression in either build: r2 / before is 1.00.
- The Aseprite gap here (78 ms for r2) is larger than in the carried-items run (43 ms). A likely reason is the setting: this run drew with WebGL 2 and ran three builds, the earlier one used Canvas 2D and two builds. Its p95 fell from 138 to 96 ms, but the medians are not significantly different at ±23%. The project load and save of the 4K × 8 document, with one trial per round, stay too wide to compare final and r2.

**UI events, 64 × 64** (20 rounds):

| Event | Before | Final | r2 | r2 / before | r2 / final | Verdict |
| --- | ---: | ---: | ---: | --- | --- | --- |
| Tool switch, script per event | 1.77 ms (3.60) | 1.79 ms (3.28) | 1.74 ms (3.29) | 0.98 [0.95, 1.04] | 0.97 [0.93, 1.04] | not significant (MDE ±7–8%; round 1: ±44%) |
| Tool switch, frame work | 2.26 ms | 0.97 ms | 0.92 ms | 0.41 [0.39, 0.42] | 0.95 [0.89, 1.01] | faster; n.s. |
| Layer visibility, script per event | 1.82 ms (4.27) | 0.30 ms (0.70) | 0.31 ms (0.73) | 0.17 [0.17, 0.18] | 1.03 [0.98, 1.07] | faster; n.s. |
| Layer visibility, frame work | 1.67 ms | 2.02 ms | 2.07 ms | 1.23 [1.18, 1.30] | 1.02 [0.97, 1.08] | **slower**; n.s. |

- The tool switch now has a decision: the script per event is unchanged from before, within about ±7%, and the frame work after the switch is 59% lower.
- New in this run: the frame work after a layer visibility toggle is 21–23% higher in final and r2 than before (round 1: 1.07, not significant). The script per event is 83% lower, so the toggle costs less in total (2.38 ms against 3.49 ms). The extra frame work is the recomposite that moved out of the event and into the next frames.

**Mobile simulation** (390 × 844 at DPR 3, touch, WebGL 2; 6–8 rounds):

| Path | CPU | Before | Final | r2 | r2 / before | r2 / final | Verdict |
| --- | --- | ---: | ---: | ---: | --- | --- | --- |
| App cold start | 4× | 528 ms | 440 ms | 445 ms | 0.84 [0.82, 0.86] | 1.01 [0.99, 1.04] | faster; n.s. |
| | 6× | 643 ms | 527 ms | 544 ms | 0.85 [0.82, 0.86] | 1.03 [1.01, 1.05] | faster; n.s. |
| HD 1080 × 8 stroke, dispatch per move | 4× | 0.39 ms | 0.41 ms | 0.40 ms | 1.04 [1.01, 1.06] | 0.99 [0.89, 1.00] | n.s.; n.s. |
| | 6× | 0.59 ms | 0.62 ms | 0.61 ms | 1.04 [1.03, 1.05] | 0.99 [0.98, 0.99] | **slower**; faster |
| 4K 2160 × 8 stroke, dispatch per move | 4× | 0.40 ms | 0.57 ms | 0.42 ms | 1.06 [1.03, 1.17] | 0.75 [0.72, 0.82] | **slower**; faster |
| | 6× | 0.61 ms | 0.80 ms | 0.62 ms | 1.02 [1.02, 1.31] | 0.78 [0.76, 0.98] | **slower**; faster |
| HD 1080 × 8 stroke, work per frame | 4× | 1.62 ms | 1.41 ms | 1.40 ms | 0.87 [0.77, 0.89] | 0.99 [0.91, 1.01] | faster; n.s. |
| | 6× | 2.62 ms | 2.23 ms | 2.22 ms | 0.85 [0.84, 0.85] | 1.00 [0.99, 1.00] | faster; equivalent |
| 4K 2160 × 8 stroke, work per frame | 4× | 2.00 ms (7.49) | 1.59 ms (3.03) | 1.59 ms (2.82) | 0.79 [0.71, 0.86] | 1.00 [0.92, 1.01] | faster; n.s. |
| | 6× | 3.23 ms (10.3) | 2.42 ms (4.16) | 2.41 ms (3.87) | 0.75 [0.66, 0.80] | 1.00 [0.92, 1.00] | faster; n.s. |
| Phone pan 1080 × 8, dispatch | 4× | 0.20 ms | 0.21 ms | 0.20 ms | 1.00 [0.98, 1.03] | 0.95 [0.95, 0.98] | equivalent; faster |
| Phone pan 2160 × 8, dispatch | 4× | 0.20 ms | 0.21 ms | 0.20 ms | 1.00 [1.00, 1.03] | 0.95 [0.95, 0.98] | equivalent; faster |
| Phone pan, dispatch | 6× | 0.21 ms | 0.23 / 0.38 ms | 0.21 ms | 1.00–1.02 | 0.57–0.96 | equivalent; faster |
| Phone pan 1080 × 8, work per frame | 4× | 1.27 ms | 1.40 ms | 1.41 ms | 1.11 [0.85, 1.57] | 1.01 [0.86, 1.29] | not significant (MDE ±33–55%) |
| Phone pan 2160 × 8, work per frame | 4× | 1.41 ms | 1.63 ms | 1.43 ms | 1.01 [0.85, 1.15] | 0.88 [0.75, 1.13] | not significant (MDE ±24–34%) |
| Phone pan 1080 × 8, work per frame | 6× | 2.21 ms | 2.62 ms | 2.42 ms | 1.09 [0.81, 1.20] | 0.92 [0.72, 1.20] | not significant (MDE ±33–44%) |
| Phone pan 2160 × 8, work per frame | 6× | 2.20 ms | 2.78 ms | 2.61 ms | 1.19 [1.17, 1.43] | 0.94 [0.92, 1.21] | **slower**; n.s. |
| Autosave 2160 × 1, longest frame gap | 4× | 4.37 s | 50.2 ms (57.1) | 30.1 ms (37.0) | 0.007 [0.007, 0.007] | 0.60 [0.58, 0.70] | faster; faster |
| | 6× | 6.52 s | 66.1 ms (81.8) | 36.8 ms (46.2) | 0.006 [0.006, 0.006] | 0.56 [0.49, 0.58] | faster; faster |

- The phone's 4K stroke dispatch regression (1.43 in round 1) is mostly gone. r2 is 22–25% below final and 2–6% above before.
- The phone pan's work per frame still cannot be decided at 4×. Its per-round medians vary widely, which leaves the MDE at ±24–55% even with 8 rounds and a quieter machine (the A/A at the end, r2 against itself at 1080: ±8%). The point estimates put r2 between before and final. At 6× on the 4K document, r2 is still significantly 19% above before. The pan's dispatch is back to the before build's. The thread-time profile ("Phone pan" above) remains the better instrument for this question, and a real phone is the deciding one.
- The phone's autosave gap fell by about 40% from final (50 → 30 ms at 4×, 66 → 37 ms at 6×), from the copy-on-write snapshot and the pool's input budget.

**Memory** (`ui-hd-memory.mjs`, real GPU, 1440 × 900, one run per build and backend; total = renderer private bytes plus GPU video memory at the end, after a further 6 s idle):

| Document | Before | Final, WebGL 2 | r2, WebGL 2 | Final, Canvas 2D | r2, Canvas 2D |
| --- | ---: | ---: | ---: | ---: | ---: |
| HD × 8 × 2 frames | 294 | 356 (+21%) | 337 (+15%) | 327 (+11%) | 319 (+9%) |
| 4K × 8 × 1 frame | 452 | 557 (+23%) | 508 (+12%) | 505 (+12%) | 471 (+4%) |
| 4K × 8 × 2 frames | 722 | 857 (+19%) | 818 (+13%) | 805 (+11%) | 772 (+7%) |

- The buffers match the "Regression fixes" table exactly (for example, 4K × 8 × 1 at the end: 285.6 MiB in r2 against 317.2 in final and 285.5 before).
- r2's WebGL 2 GPU process starts 5 MiB lower than final's for a blank editor (58 against 63 MiB) and is 11 MiB lower after opening a document. The remaining gap to the before build is the WebGL 2 art texture.

**Backends** (r2 only, branded Edge 158, forced with `?renderer=`, every run drew with the backend it asked for; main-thread work per frame on a one-layer image; 8 rounds; ratios against Canvas 2D unless marked):

| Operation | Canvas 2D, 1× | WebGL 2 | WebGPU | WebGPU / WebGL 2 | Canvas 2D, 4× | WebGL 2 | WebGPU | WebGPU / WebGL 2 |
| --- | ---: | --- | --- | --- | ---: | --- | --- | --- |
| Stroke 1080 | 0.30 ms | 1.02 [0.98, 1.03] | **1.13** [1.10, 1.16] | **1.11** [1.08, 1.15] | 2.01 ms | 1.01 [0.92, 1.11] | 1.11 [1.10, 1.21] | 1.10 [1.01, 1.21] |
| Stroke 2160 | 0.39 ms | 0.91 [0.86, 0.96] | 1.09 [1.02, 1.20] | **1.20** [1.16, 1.27] | 2.19 ms | **0.91** [0.88, 0.97] | 1.03 [1.00, 1.17] | **1.13** [1.11, 1.22] |
| Pan 1080 | 0.18 ms | **0.67** [0.64, 0.69] | **0.67** [0.64, 0.71] | 1.00 [0.96, 1.09] | 1.06 ms | **0.76** [0.70, 0.80] | **0.76** [0.69, 0.79] | 0.99, equivalent |
| Pan 2160 | 0.23 ms | **0.70** [0.67, 0.73] | **0.70** [0.68, 0.74] | 1.00 [0.97, 1.06] | 1.20 ms | **0.68** [0.68, 0.73] | **0.67** [0.67, 0.73] | 0.99, equivalent |

Bold marks a significant verdict after Holm.

- Unlike round 1, where no backend comparison was significant, the GPU backends now pan with 24–33% less main-thread work per frame than Canvas 2D, at 1× and 4×. That fits the windowed lookup and the skipped vector clear, which only the GPU backends use.
- WebGPU costs 10–20% more main-thread work per stroke frame than WebGL 2 (significant at 1080 at 1× and at 2160 at both rates). This adds to the evidence behind 08's WebGL 2 default; whether WebGPU earns its place still needs GPU time on real devices.
- The 4× run was 50–58% host-busy, compared with 17–26% at 1×; its calibration was flat (1.01–1.03 ms throttled), so the load was most likely the throttled browser itself.

### Firefox and WebKit

Playwright's Firefox 159.0 and WebKit 27.2 on the same machine, `ca0823c` against r2, 6–8 rounds. Both were cross-origin isolated with 20 µs timers. The harness needed no changes: its CDP features are skipped outside Chromium. What that means here:

- No CPU throttling, so no phone simulation.
- No network emulation, so the cold mount ran over loopback and measures parsing and mounting, not round trips.
- No GPU flags and no CDP layout counters.
- Firefox reports a masked "GTX 980 or similar" renderer and WebKit "Apple GPU", so whether WebGL ran on the real GPU is not known.

| Path | Firefox: before → r2 | Ratio [95% CI] | Verdict | WebKit: before → r2 | Ratio [95% CI] | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| Element cold mount (loopback) | 77.9 → 238 ms | 3.06 [2.87, 3.34] | **slower** | 123 → 169 ms | 1.37 [1.26, 1.38] | **slower** |
| Same, r2 forced to Canvas 2D | 63.4 → 62.7 ms | 0.99 [0.81, 1.10] | not significant | 124 → 140 ms | 1.13 [1.11, 1.14] | **slower** |
| First input, warm | 64.6 → 41.0 ms | 0.63 [0.58, 0.77] | faster | 75.3 → 75.6 ms | 1.00 [1.00, 1.01] | equivalent (frame-bound) |
| First input, frame work | 4.83 → 2.71 ms | 0.56 [0.52, 0.64] | faster | 28.8 → 29.3 ms | 1.02 | frame-bound |
| Pencil 64 × 64, dispatch per move | 0.19 → 0.24 ms | 1.26 [1.20, 1.33] | **slower** | 30.6 → 30.5 ms | 1.00 | frame-bound, see below |
| Pencil 64 × 64, frame work | 7.95 → 0.94 ms | 0.12 [0.11, 0.12] | faster | 30.5 → 30.4 ms | 1.00 | frame-bound |
| 4K × 8 stroke, dispatch per move | 0.22 → 0.30 ms | 1.36 [1.15, 1.50] | **slower** | 0.12 → 0.14 ms | 1.17 [1.17, 1.17] | **slower** |
| 4K × 8 stroke, work per frame | 4.31 → 3.72 ms | 0.86 [0.80, 1.17] | not significant | 46.1 → 30.6 ms | 0.66 [0.66, 0.67] | faster (one frame fewer) |
| 4K × 8 pan, dispatch | 0.080 → 0.10 ms | 1.25 [1.00, 1.33] | not significant | 0.040 → 0.040 ms | 1.00 | equivalent |
| 4K × 8 pan, work per frame | 0.38 → 0.37 ms | 0.97 [0.89, 1.31] | not significant | 30.5 → 30.5 ms | 1.00 | frame-bound |

- **Firefox cold mount: 3× slower, all of it the WebGL 2 context.** The modules finish loading by about 14 ms in both builds, but the editor is ready at about 230 ms against 64 ms. Forced to Canvas 2D, r2 mounts as fast as before (follow-up run, `*-firefox-renderer-1x`). The first WebGL 2 context in a fresh document costs about 170–220 ms in this headless Firefox. A warm mount on a page that already holds a context (the first input) is faster than before. Whether a real, GPU-accelerated Firefox pays the same cost is not known. If it does, `auto` should consider Canvas 2D for the first frame in Firefox, or create the context off the critical path. This needs a headed Firefox on real hardware.
- **WebKit cold mount: +46 ms, of which WebGL 2 is about +30 ms** and the rest (+16 ms, 1.13 with Canvas 2D) is the larger bundle's parse and mount.
- **WebKit's frame-based metrics are frame-bound.** Playwright's WebKit on Windows appears to deliver animation frames about every 30 ms here (inferred from the samples, which sit at 30.4–30.6 ms in both builds). Any sample that waits for a frame or a following task (the 64 × 64 "script per event", first input, frame work) measures that interval, not the work: 30.5 ms in both builds. Only the synchronous dispatch samples are usable: the 4K stroke dispatch is 17% slower (one 20 µs timer step), and the pan dispatch is equivalent. The 4K stroke's "work per frame" dropped by exactly one frame interval, because the before build spilled into a second frame.
- **Firefox shows the same split as Chromium:** dispatch per move up 26–36%, much more than Chromium's 10–12%, and the work after it down sharply (pencil frame work 8× lower). The dispatch control script is Chromium-only (it launches Chromium directly), so the per-move share was not normalized in Firefox.

### Firefox and WebKit cold mount

Follow-up to the cold mount above: the page's first WebGL 2 context is now created after the mount's first frame ([17](17-render-lifecycle.md#webgl-2-promoted-after-the-first-frame)). `r2-defer` is r2 plus that change, frozen like the others. Three-way interleaved with `ca0823c` and r2, 10 rounds (8 for the first input), Firefox 159 headed on the RTX 3070 Ti, WebKit 27.2 headless, Chromium 159 headless with `--gpu hardware`; the host was 18–25% busy at the median. Per-run summaries and `summary.md`: `bench/results/defer/`. `load/mount-cold` gained `gpuMs`, the time from the mount call until the editor draws with a GPU backend (measured outside the sample).

| Path | Engine | Before | r2 | r2-defer | r2-defer / r2 [95% CI] | r2-defer / before | Verdict |
| --- | --- | ---: | ---: | ---: | --- | --- | --- |
| Element cold mount to first input | Firefox (headed) | 52.6 ms | 80.4 ms | 53.3 ms | 0.66 [0.61, 0.74] | 1.01 [0.87, 1.15] | **faster**; as before |
| Same | WebKit | 125 ms | 186 ms | 153 ms | 0.82 [0.75, 0.91] | 1.23 [1.13, 1.25] | **faster**; still slower than before |
| Same, loopback | Chromium | 28.4 ms | 36.6 ms | 31.5 ms | 0.86 [0.73, 1.08] | 1.11 [1.02, 1.24] | not significant |
| Same, reference network | Chromium | 539 ms | 471 ms | 462 ms | 0.98 [0.96, 1.00] | 0.86 [0.85, 0.87] | not significant |
| First input, warm (spare context) | Firefox | 28.4 ms | 26.2 ms | 25.7 ms | 0.98 [0.94, 1.07] | 0.90 [0.88, 0.96] | not significant |
| Same | WebKit | 76.3 ms | 78.7 ms | 79.6 ms | 1.01 [0.88, 1.16] | 1.04 [1.00, 1.19] | not significant (frame-bound) |
| Same | Chromium | 16.9 ms | 17.7 ms | 15.8 ms | 0.89 [0.78, 1.09] | 0.93 [0.85, 1.12] | not significant |

Medians of the mount call to ready (the first frame) and to the first GPU frame (`gpuMs`), cold mount:

| Engine | r2 ready = GPU frame | r2-defer ready | r2-defer GPU frame |
| --- | ---: | ---: | ---: |
| Firefox | 76.0 ms | 48.9 ms | 87.3 ms (+11) |
| WebKit | 140 ms | 97.7 ms | 243 ms (+103) |
| Chromium, loopback | 33.0 ms | 27.9 ms | 41.5 ms (+8.5) |

- **Firefox: fixed.** The cold mount is as fast as before the refactor, and the first pencil input in it is painted 27 ms sooner. The editor reaches WebGL 2 11 ms later than r2 drew its first frame.
- **WebKit: better, not fixed.** 18% faster than r2, still 1.23× before: r2's Canvas 2D first frame costs more there than before (two `drawImage` calls into a fresh screen-sized canvas, 8–50 ms). Since fixed: [WebKit cold mount, round 3](#webkit-cold-mount-round-3). WebGL 2 arrives about 100 ms later than in r2, because Safari has no `requestIdleCallback` (the 50 ms fallback of `browserIdle`) and these frames are 30 ms apart; the Canvas 2D stand-in shows the artwork in the meantime.
- **Chromium: no regression.** Its first context costs about 4 ms; the differences are inside the noise.
- **Tried first** (`bench/results/defer/v1-idle/`, `v2-timer/`): deferring every mount made WebKit's warm first input 1.76× slower (the Canvas 2D first frame above, paid on every mount), so a mount with a spare context still adopts it at once; promoting in a timer task right after the frame put the context creation back inside the first input's frame in Firefox (1.48× before).

### WebKit cold mount, round 3

Follow-up to the WebKit row above ([17](17-render-lifecycle.md#webkit-the-stand-in-frame-and-the-later-webgl-2-frame)). The cost was the Canvas 2D underlay: painted into the offscreen `base` canvas, it was rasterized when blitted to the screen, 8–15 ms for the mount's first frame and 6–10 ms again for its refit. `r3-webkit` paints a new view's underlay straight onto the screen and caches it from the view's second frame. Three-way interleaved with `ca0823c` and r2-defer, 10 rounds (8 for the first input), same engines and flags as above; the host was 37–58% busy at the median (other sessions' work), so the MDEs are wider. Per-run summaries and `summary.md`: `bench/results/r3-webkit/`.

| Path | Engine | Before | r2-defer | r3-webkit | r3-webkit / r2-defer [95% CI] | r3-webkit / before | Verdict |
| --- | --- | ---: | ---: | ---: | --- | --- | --- |
| Element cold mount to first input | WebKit | 124 ms | 153 ms | 124 ms | 0.81 [0.81, 0.93] | 1.01 [1.00, 1.11] | **faster**; as before |
| Same | Firefox (headed, 16 rounds) | 53.5 ms | 60.3 ms | 56.8 ms | 0.94 [0.86, 1.03] | 1.06 [0.96, 1.21] | not significant |
| Same, loopback | Chromium | 28.9 ms | 28.1 ms | 27.0 ms | 0.96 [0.82, 1.02] | 0.93 [0.87, 0.98] | not significant |
| Same, reference network | Chromium | 525 ms | 449 ms | 449 ms | 1.00 [0.99, 1.01] | 0.85 [0.84, 0.86] | equivalent |
| First input, warm (spare context) | WebKit | 88.0 ms | 91.5 ms | 84.9 ms | 0.93 [0.74, 1.01] | 0.96 [0.81, 1.18] | not significant (frame-bound) |
| Same | Firefox | 31.2 ms | 28.1 ms | 27.6 ms | 0.98 [0.91, 1.02] | 0.88 [0.85, 0.91] | not significant |
| Same | Chromium | 17.5 ms | 15.2 ms | 13.2 ms | 0.87 [0.72, 0.94] | 0.76 [0.70, 0.89] | faster (not expected: this path adopts the spare WebGL 2 context; likely noise) |
| Cold mount, forced Canvas 2D, 64 × 64 (8 rounds) | WebKit | | 157 ms | 141 ms | 0.90 [0.83, 0.92] | | not significant (7/8 rounds faster) |
| Same, 256 × 256 | WebKit | | 141 ms | 124 ms | 0.88 [0.80, 0.99] | | not significant (7/8 rounds faster) |
| HD pan, Canvas 2D, work per frame (7 rounds) | Chromium | | 0.51 ms | 0.50 ms | 0.99 [0.96, 1.08] | | not significant |
| HD × 8 stroke, Canvas 2D, work per frame | Chromium | | 0.41 ms | 0.43 ms | 1.02 [1.01, 1.07] | | not significant |

Medians of the mount call to the first frame (`ready`) and to the first GPU frame (`gpuMs`):

| Engine | Before ready | r2-defer ready / GPU frame | r3-webkit ready / GPU frame |
| --- | ---: | ---: | ---: |
| WebKit | 80.4 ms | 98.6 / 231 ms | 84.4 / 229 ms |
| Firefox (16-round run) | 47.6 ms | 55.3 / 97.7 ms | 51.6 / 96.4 ms |
| Chromium, loopback | 24.9 ms | 24.5 / 39.8 ms | 23.5 / 38.1 ms |

- **WebKit: fixed.** The cold mount is as fast as before the refactor and 19% faster than r2-defer; its first frame is 14 ms sooner. An exploration run (`*-wk-explore`) measured the same (124.2 against 124.1 ms before, r2-defer 141 ms), and a variant that never caches the underlay measured 124.6 ms: caching from the second frame costs the cold mount nothing.
- **The WebGL 2 frame still comes about 230 ms after the mount call in WebKit.** Kept: the stand-in shows the same artwork meanwhile, and promoting earlier puts the context creation in the first input's frame (the `v2-timer` run above: 202 ms against 153 ms). Reasoning and real-Safari limits in [17](17-render-lifecycle.md#webkit-the-stand-in-frame-and-the-later-webgl-2-frame).
- **Firefox:** the first 10-round run read 73.4 ms for r3-webkit (1.20 [1.03, 1.45] against r2-defer, not significant, MDE ±28%, host 37% busy); a 16-round rerun read 56.8 against 60.3 ms. A probe of the 2D calls in headed Firefox found no call over 0.5 ms in either build, so the first reading was noise.
- Size: about +25 B gzip on the first interaction (129.02 of 129 KiB, over the target until the parallel headroom work lands; the editor chunk is 105.65 KiB).

### Verdicts for round 2

- **Decided now that round 1 could not:** the desktop pan (13–20% less work per frame than before), the tool switch (script unchanged, frame work −59%), the 4K PNG open (−8%), and, for the backends, GPU pans (24–33% less work than Canvas 2D) and WebGPU's stroke cost (10–20% above WebGL 2).
- **Fixed regressions confirmed:** WebGL 2 warm mount and first input (now faster than before), the phone's 4K stroke dispatch (1.43 → 1.02–1.06 against before), and the phone pan's dispatch (equivalent to before).
- **Still slower than before:**
  - Pointer-move dispatch, by about 10 µs per move on desktop (1.12, control-normalized 2.73 against 2.14). Since attributed to the render caches' document listeners and the predicted cursor, whose cost was halved ([Pointer-move dispatch, round 3](#pointer-move-dispatch-round-3)).
  - The frame work after a layer visibility toggle (+23%; the toggle is cheaper in total).
  - The phone pan's work per frame at 6× on 4K (+19%).
  - In Firefox and WebKit, the cold mount: the WebGL 2 context creation. Since fixed in Firefox by creating it after the first frame ([Firefox and WebKit cold mount](#firefox-and-webkit-cold-mount)), and in WebKit by also painting the Canvas 2D stand-in's underlay straight onto the screen ([round 3](#webkit-cold-mount-round-3)).
  - The cold paths are 3% slower than the round-1 tip (bundle growth), though still 13–15% faster than before.
- **No difference again:** the 4K GIF open (1.00, MDE ±11%), consistent with the earlier 12-round check.
- **Still undecided:** the phone pan's work per frame at 4×, whose rounds spread too widely (MDE ±24–55%), and every GPU-time question. Both need real devices.

## Round 3: bundle size

7 December 2026. The rare dialogs (New, Rename, Canvas size, Shortcuts, Export, Recover work) moved into a chunk fetched in idle time after the first frame ([performance budget](../../performance/performance-budget.md)). First interaction 129.00 → 123.64 KiB gzip, editor chunk 105.62 → 100.27 KiB, new idle chunk 7.02 KiB. Interleaved against the frozen r2 build (Chromium headless, reference network, 10 rounds × 3 trials):

| Path | CPU | r2 | Round 3 | Ratio [95% CI] | Verdict |
| --- | --- | ---: | ---: | ---: | --- |
| App cold start | 1× | 374 ms | 357 ms | 0.95 [0.93, 1.00] | faster |
| App cold start | 4× | 449 ms | 440 ms | 0.98 [0.98, 1.00] | equivalent |
| Element cold mount | 1× | 481 ms | 472 ms | 0.98 [0.95, 1.00] | faster |
| Element cold mount | 4× | 644 ms | 636 ms | 0.99 [0.97, 1.07] | no significant difference |

Opening Shortcuts with Shift+? (keydown to open dialog, 4× CPU, reference network, 10 fresh pages each): r2 49 ms, round 3 with the chunk prefetched 51 ms, round 3 with the prefetch blocked 163 ms (the open waits for the fetch). Script: a one-off Playwright probe, not in the repository.

## Real device: Pixel 8 Pro

7 December 2026, 11:50–13:30. The first run on a real phone: the owner's Google Pixel 8 Pro (Tensor G3, Mali-G715, 120 Hz display), Android 17, Chrome 158.0.8127.107, USB-connected. `run.mjs --cdp` drove the phone's Chrome over `adb forward`, and the phone loaded the frozen builds from the host through `adb reverse` at `127.0.0.1`: a secure, cross-origin-isolated context (5 µs timers) with WebGL 2 (ANGLE on OpenGL ES 3.2, max texture 8192) and WebGPU (ARM Valhall adapter). Method: [04](04-benchmark-methodology.md#real-android-phones).

### Method

- **Builds,** three-way interleaved in random order per round: `ca0823c` (before the refactor), `r2` (round-2 tip) and `r3-device`, the current tip `ff31163` frozen as `bench/browser/builds/r3-device/` and `r3-device-app/`. `r3-device` is `r2-defer` as committed (WebGL 2 promoted after the mount's first frame, `ec25589`); the `r2-defer` folder had no app build, so `r3-device` stands in for it.
- **The device's own conditions:** no CPU throttling or GPU flags; viewport 448 × 867 CSS px at DPR 2.25 (the bench page now has a device-width viewport); touch pointer events in the stroke and pan scenarios (`pointer=touch`); the cold paths on the reference network emulation (10 Mbit/s, 80 ms RTT). Each tab held a screen wake lock, and the screen stayed on throughout.
- **Rounds:** 7 (6 for A/A, saving and backends), fewer than the desktop campaign because one HD run took 5–8 minutes on the phone. Holm per run file across all three pairs, as in `round2-report.mjs`.
- **Host:** the shared workstation served files only; its CPU was 18–88% busy from other sessions' work. The phone's calibration loop ran at a median of 1.1–2.3 ms per run, with single rounds from 0.76 to 6.3 ms (core and frequency scheduling, and heat).
- **Cut to fit two hours:** the project save and load of 1080 × 4 and 4K × 8, the Aseprite save's total time, the tool switch and layer visibility events, the closing A/A, and the memory runs (`ui-hd-memory.mjs` reads Windows process counters; the stress test samples the phone's process memory instead).
- Raw runs (gitignored), per-run summaries, `summary.md` and the stress log: `bench/results/device/`.

**A/A checks** (`r3-device` against itself):

| A/A run | Rounds | Ratio [95% CI] | MDE | Verdict |
| --- | ---: | --- | ---: | --- |
| 4K × 8 stroke, dispatch per move (first) | 6 | 1.01 [0.96, 1.07] | ±8.3% | not significant |
| 4K × 8 stroke, work per frame (first) | 6 | 0.97 [0.88, 1.08] | ±16% | not significant |
| 4K × 8 stroke, dispatch per move (second) | 6 | 0.93 [0.89, 0.97] | ±6.2% | **"faster"** (false positive) |
| 4K × 8 stroke, work per frame (second) | 6 | 0.95 [0.89, 1.02] | ±10% | not significant |
| App cold start | 6 | 0.99 [0.97, 1.02] | ±3.4% | not significant |

One A/A run out of five comparisons reported a 7% difference that cannot exist. On this phone, treat dispatch and frame-work verdicts under about 10% as unresolved, whatever the p value; the cold paths and the large effects below are well clear of that.

### Results on the phone

Medians with p95 in parentheses; ratios with 95% CIs, below 1 is faster. The verdict covers r3-device against before, then against r2. "WebGL 2" is the default `auto` backend in r2 and r3-device; the before build draws with Canvas 2D.

**Startup:**

| Path | Before | r2 | r3-device | r3 / before | r3 / r2 | Verdict |
| --- | ---: | ---: | ---: | --- | --- | --- |
| App cold start to first input | 489 ms (510) | 416 ms (444) | 393 ms (407) | 0.80 [0.78, 0.83] | 0.94 [0.93, 0.97] | faster; faster |
| Element cold mount to first input | 631 ms (667) | 618 ms (643) | 512 ms (543) | 0.81 [0.78, 0.84] | 0.83 [0.80, 0.87] | faster; faster |
| First input, warm | 44.8 ms (54.6) | 38.6 ms (49.4) | 37.9 ms (52.4) | 0.85 [0.83, 0.89] | 0.98 [0.94, 1.09] | faster; n.s. |
| First input, frame work after the dot | 8.25 ms | 2.62 ms | 2.57 ms | 0.31 [0.27, 0.39] | 0.98 [0.87, 1.06] | faster; n.s. |

- **The first WebGL 2 context costs about 100 ms on this phone.** In the cold mount, r2 (context created before the first frame) is ready at 601 ms and only 2% faster than before; r3-device is ready at 501 ms and reaches WebGL 2 at 579 ms (+78 ms), drawing its first frame with Canvas 2D. Desktop Chromium paid about 4 ms for the same context. Creating it after the first frame (`ec25589`) is the largest startup gain on the phone: 17% on the cold mount and 6% on the app cold start, whose first input is still drawn with Canvas 2D.

**Drawing** (touch pointer events, 8 layers):

| Path | Before | r2 | r3-device | r3 / before | r3 / r2 | Verdict |
| --- | ---: | ---: | ---: | --- | --- | --- |
| Pencil 64 × 64, dispatch per move | 0.35 ms (0.59) | 0.38 ms (0.63) | 0.38 ms (0.63) | 1.12 [1.08, 1.16] | 1.01 [1.00, 1.04] | **slower**; n.s. |
| Pencil 64 × 64, frame work | 1.24 ms | 1.29 ms | 1.31 ms | 1.06 [1.02, 1.09] | 1.02 [0.99, 1.04] | slower (inside the A/A band); n.s. |
| HD 1080 × 8 stroke, dispatch per move | 0.35 ms (0.62) | 0.41 ms (0.71) | 0.41 ms (0.75) | 1.19 [1.14, 1.20] | 1.01 [0.99, 1.05] | **slower**; n.s. |
| 4K 2160 × 8 stroke, dispatch per move | 0.40 ms (0.72) | 0.47 ms (0.84) | 0.45 ms (0.77) | 1.12 [1.09, 1.16] | 0.95 [0.93, 0.97] | **slower**; n.s. (A/A band) |
| HD 1080 × 8 stroke, work per frame | 1.42 ms (3.00) | 1.34 ms (2.52) | 1.36 ms (2.54) | 0.95 [0.92, 0.99] | 1.02 [0.96, 1.08] | n.s. |
| 4K 2160 × 8 stroke, work per frame | 1.68 ms (4.72) | 1.46 ms (2.74) | 1.39 ms (2.65) | 0.83 [0.74, 0.92] | 0.95 [0.89, 1.02] | faster (p95 −44%); n.s. |
| Pan 1080 × 8, dispatch | 0.20 ms | 0.21 ms | 0.21 ms | 1.08 [1.05, 1.11] | 1.00 [0.95, 1.02] | slower (A/A band); n.s. |
| Pan 2160 × 8, dispatch | 0.19 ms | 0.21 ms | 0.20 ms | 1.05 [1.03, 1.11] | 0.95 [0.91, 1.00] | slower (A/A band); n.s. |
| Pan 1080 × 8, work per frame | 1.10 ms (2.58) | 1.22 ms (2.91) | 1.20 ms (2.89) | 1.09 [0.99, 1.19] | 0.98 [0.89, 1.12] | not significant (MDE ±14–18%) |
| Pan 2160 × 8, work per frame | 1.13 ms (2.49) | 1.14 ms (3.01) | 1.10 ms (2.77) | 0.98 [0.88, 1.08] | 0.97 [0.86, 1.05] | not significant (MDE ±15%) |
| HD frame step, 400 ms apart, until shown | 59.7 ms (64.4) | 27.3 ms (38.0) | 26.7 ms (37.1) | 0.45 [0.42, 0.47] | 0.98 [0.91, 1.05] | faster; n.s. |
| 4K frame step, 400 ms apart, until shown | 113 ms (164) | 51.4 ms (61.0) | 50.2 ms (61.9) | 0.44 [0.42, 0.46] | 0.98 [0.93, 1.01] | faster; n.s. |
| 4K frame step, synchronous part | 110 ms | 5.34 ms | 5.18 ms | 0.047 [0.045, 0.048] | 0.97 [0.93, 0.99] | faster; n.s. |
| HD × 8 layer toggle, until shown | 78.7 ms (140) | 96.8 ms (175) | 103 ms (172) | 1.30 [1.29, 1.40] | 1.06 [1.02, 1.19] | **slower**; slower (A/A band) |
| 4K × 8 layer toggle, until shown | 457 ms (884) | 580 ms (883) | 594 ms (921) | 1.30 [1.28, 1.32] | 1.02 [1.00, 1.04] | **slower**; n.s. |
| 4K × 8 layer toggle, synchronous part | 224 ms (828) | 17.3 ms | 17.7 ms | 0.079 [0.060, 0.18] | 1.02 [0.90, 1.10] | faster; n.s. |

- **The phone pan question from round 1 and 2 is answered: no regression.** On the real phone, the pan's work per frame is within ±10% of before at both sizes (1.09 and 0.98, not significant), where the 4× and 6× simulations had shown +11–27%. The simulation overstated it: CPU throttling slows the main thread but not the GPU process.
- **The dispatch cost per move is the one consistent regression,** 12–19% (40–70 µs on this phone), larger than the desktop's 10 µs. It matches the desktop's control-normalized result and Firefox's split: more work per event, less per frame. A 120 Hz phone delivers about 2 coalesced moves per frame, so the per-frame total is about even.
- **Layer toggle until shown is 30% slower on the phone**, against 40% faster on desktop. This is the time-sliced recomposite's design at 120 Hz: `sliceBudget` gives each frame 60% of the 8.3 ms interval (5 ms), so the 4K × 8 recomposite spreads over more frames than one long task. The before build blocks the main thread for the whole composite (224 ms synchronous, p95 828 ms); r2 and r3-device block it for 17 ms and keep the display at frame rate while the new state arrives. Accepted as designed; if the phone's wall time matters more than its responsiveness, raising `SLICE_SHARE` for gesture-free recomposites is the lever.

**Loading and saving:**

| Path | Before | r2 | r3-device | r3 / before | r3 / r2 | Verdict |
| --- | ---: | ---: | ---: | --- | --- | --- |
| Open PNG 1080 | 125 ms | 124 ms | 129 ms | 1.03 [0.96, 1.13] | 1.04 [0.99, 1.12] | not significant (MDE ±10–16%) |
| Open PNG 2160 | 392 ms | 359 ms | 366 ms | 0.93 [0.91, 0.94] | 1.02 [0.97, 1.05] | faster; n.s. |
| Open GIF 1080 | 61.8 ms | 66.6 ms | 71.9 ms | 1.16 [1.00, 1.30] | 1.08 [0.97, 1.11] | not significant (MDE ±10–21%) |
| Open GIF 2160 | 186 ms (218) | 218 ms (238) | 225 ms (250) | 1.21 [1.10, 1.30] | 1.03 [0.96, 1.08] | **slower**; n.s. |
| Project save 2160 × 1 | 2.02 s | 977 ms | 983 ms | 0.49 [0.48, 0.50] | 1.01 [1.00, 1.02] | faster; equivalent |
| Project load 2160 × 1 | 417 ms | 308 ms | 326 ms | 0.78 [0.67, 0.83] | 1.06 [0.86, 1.12] | faster; n.s. |
| Aseprite save 2160 × 4, longest frame gap | 5.96 s | 183 ms (271) | 155 ms (258) | 0.026 [0.023, 0.032] | 0.85 [0.72, 1.02] | faster; n.s. |
| Autosave 2160 × 1, longest frame gap | 1.74 s | 46.4 ms (60.6) | 47.5 ms (59.1) | 0.027 [0.026, 0.031] | 1.02 [0.99, 1.13] | faster; n.s. |

- **The 4K GIF open is 18–21% slower on the phone** (significant in both r2 and r3-device against before), where desktop showed 1.11 (round 1, n.s.) and 1.00 (round 2). It is the only load path slower than before. Profiled and fixed in [Follow-up: the pan and the GIF open](#follow-up-the-pan-and-the-gif-open): equal to before in `r3-phone` (retaken after an overlap with another session).
- The save freezes are gone on the phone too: the 4K Aseprite save's longest frame fell from 6 s to 155–183 ms, and the 4K autosave's from 1.7 s to 47 ms. A 155 ms frame is still visible; it is three times the desktop's (43–78 ms).

**Backends** (r3-device only, forced with `?renderer=`, every run drew with the backend it asked for; main-thread work per frame on a one-layer image, touch-free synthetic strokes and pans; 6 rounds; ratios against Canvas 2D unless marked):

| Operation | Canvas 2D | WebGL 2 | WebGPU | WebGPU / WebGL 2 |
| --- | ---: | --- | --- | --- |
| Stroke 1080 | 1.45 ms (2.99) | 0.98 [0.94, 1.03] | 1.09 [1.03, 1.13] | 1.11 [1.03, 1.16] |
| Stroke 2160 | 1.61 ms (3.45) | 0.87 [0.83, 0.91], 6/6 rounds | 0.98 [0.95, 1.01] | 1.12 [1.07, 1.17] |
| Pan 1080 | 0.77 ms (1.53) | 1.57 [1.47, 1.62], 0/6 rounds | 1.61 [1.50, 1.68] | 1.03 [1.00, 1.05] |
| Pan 2160 | 0.71 ms (1.60) | 1.72 [1.62, 1.80], 0/6 rounds | 1.69 [1.58, 1.77] | 0.98 [0.94, 1.03] |
| Mount to the asked backend's first frame, 1080 | 20.7 ms (31.9) | 0.92 [0.87, 1.02] | **4.00** [3.60, 4.31] (82.6 ms) | **4.33** [3.86, 4.50] |

Twelve comparisons with 6 rounds cannot pass Holm (only the init's WebGPU rows did), so the frame rows are reported by their CIs and round counts. A first attempt failed for WebGL 2: the harness checked the backend right after the mount, before r3-device's idle promotion on the phone; `mountEditor` now waits for it (runs in `bench/results/device/failed-backends/`).

- **On the phone, the GPU backends pan with 57–72% more main-thread work than Canvas 2D** (about 1.2 ms against 0.7–0.8 ms per frame, in 6 of 6 rounds), the opposite of desktop, where they pan with 24–33% less. Both are far inside the 8.3 ms frame. It is the CPU clock, not more work: see [Follow-up: the pan and the GIF open](#follow-up-the-pan-and-the-gif-open).
- **WebGL 2 strokes cost 13% less than Canvas 2D at 4K** (6 of 6 rounds) and the same at HD. This matches desktop.
- **WebGPU is never faster than WebGL 2 here:** 11–12% more work per stroke frame, the same per pan frame, and its device makes the first frame 4.3× later (83 ms against 19 ms). [08](08-decision.md)'s WebGPU-first criterion (at least 20% faster than WebGL 2 on two real phones) **fails on this phone**, half the evidence it asks for.
- **A Canvas 2D bug:** every forced Canvas 2D mount in the init runs (4 per round, every round) threw an uncaught `InvalidStateError` from `drawImage`: "The image argument is a canvas element with a width or height of 0". Repro: in the phone's Chrome, mount `<pixiful-editor>` with `localStorage["pixiful-renderer"] = "canvas2d"` on a 1080 document and remove it right after its first frame is presented (`ui/vp-backend`, `op=init`). WebGL 2 and WebGPU mounts on the same page threw nothing. The suspect is a draw or `keepFrame` scheduled before removal that runs after `Canvas2DBackend.destroy()` has set `base` and `comp` to 0 × 0. Not reproduced on desktop yet (the host's browser budget was spent).

### Stress tests on the phone

`bench/browser/device-stress.mjs`, r3-device, real touch input through Chrome's input pipeline (CDP `Input.dispatchTouchEvent`), 12:47–13:00. No page errors, console errors, crashes or unexpected context losses in any phase.

- **Android Chrome's context limit is 8 per page.** Raw WebGL 2 contexts on 1 × 1 canvases: the 9th evicted the oldest ("Too many active WebGL contexts"), and 8 stayed live out of 40 created. The budget of 2 fits: it leaves 6 for the host page. (Desktop Chromium allows 16, so the budget's share of the limit is a quarter on a phone, not an eighth.)
- **Many editors, budget and parking work as designed.** Six editors in a scrolling column, each 70% of the screen high: the first two took WebGL 2, the other four the shared WebGPU device (the `auto` chain's next step, no context cost), and only 2 WebGL contexts were ever live. Scrolled to the end, the four out of view parked to Canvas 2D after the 3 s delay and released their contexts (the two losses logged are the release's own `loseContext`). Scrolled back, the first two took WebGL 2 again. A new editor mounted in place of a removed one adopted its spare context at once (WebGL 2 at ready, mount 59 ms). Raising the page budget to 16 changed nothing: editors already on WebGPU stay there.
- **Rapid tool, zoom and pan, 4K × 8, 90 s:** 301 steps, each a tool switch, a two-finger pinch with pan or a zoom step, and a 15-move stroke, with a fit every 10th step. The editor stayed on WebGL 2 with no loss and no errors. Frames: median 8.3 ms (120 Hz), p95 16.7 ms, 10 frames over 50 ms in 8,866, the longest 383 ms (a fit or zoom of the 4K × 8 document starting a recomposite).
- **Long session, 4K × 8, 10 minutes:** 278 continuous strokes of 200 moves (about 56,000 touch moves; the CDP round trip limited input to about 90 moves per second). Per 30 s window, the frame median stayed at 8.3 ms and the p95 between 8.3 and 16.7 ms from the first window to the last, with at most 2 frames over 50 ms per window after the first minute: no frame-time drift. Android's thermal status stayed at 0 (none) throughout. The GPU process held steady at 308–316 MiB PSS (203–210 MiB graphics), and the browser process at 288–290 MiB. The JS heap grew from 4.4 to 19 MiB, the history of 278 strokes. The renderer's own PSS cannot be read over `adb` (sandboxed process), so the documents' and history's array buffers were not measured. No WebGL context loss, no crash.
- **Page hide and show could not be tested over CDP.** With DevTools attached, Chrome kept the page "visible" both behind another tab and with Chrome sent to the home screen for 30 s (no `visibilitychange`, confirmed with a bare page). So the suspend and release on hide was not exercised; the editor kept WebGL 2 through both and committed strokes afterwards. This needs a run without DevTools attached (the page reporting its own visibility events to the host) or a manual check.

### Verdicts for the phone

- **Faster than before on the phone:** app cold start (−20%), element cold mount (−19%), warm first input (−15%, frame work −69%), frame steps (−55%, the synchronous part −95%), 4K stroke work per frame (−17%, p95 −44%), the 4K PNG open (−7%), project save and load (−51% and −22%), and the save freezes (Aseprite 6 s → 0.16 s, autosave 1.7 s → 0.05 s).
- **Promoting WebGL 2 after the first frame (r3-device) is the phone's biggest startup fix:** the context costs about 80–100 ms here, and moving it off the first frame made the cold mount 17% faster than r2 and the app cold start 6% faster. Nothing else differs between r2 and r3-device beyond the A/A band.
- **Slower than before on the phone:**
  - Dispatch per move, 12–19% (40–70 µs), the same split as desktop and Firefox.
  - Layer toggle until shown, +30%: the time-sliced recomposite at 120 Hz, which keeps the main thread free (17 ms blocked against 224 ms).
  - The 4K GIF open, +18–21%: fixed in `r3-phone` (equal to before, see the follow-up below).
- **Answered:** the phone pan's work per frame is not a regression on a real phone (0.98–1.09, n.s.); the simulated +19–27% came from CPU throttling.
- **WebGL 2 as the default on this phone:** it earns its place, narrowly. For it: exact pixels at every zoom (Canvas 2D is not, at fractional zoom), 13% less work per 4K stroke frame, the context budget fits Android Chrome's limit of 8, and, since r3-device, its context no longer delays the first frame. Against it, apparently: 57–72% more main-thread time per pan frame than Canvas 2D (0.4–0.5 ms, well inside the frame), which the follow-up traced to a lower CPU clock: WebGL 2 pans with less work and about 44% less CPU time in Chrome overall. Keep the default.
- **WebGPU-first: no.** Not faster than WebGL 2 on this phone (strokes +11–12%, pans equal, first frame 4.3× later).
- **Still needs other devices:** a mid-range and a low-end Android phone (the second phone for the WebGPU criterion, and whether the pan and dispatch results hold on slower CPUs and 60 Hz displays), an iPhone on Safari, and laptops. Also still unmeasured on any phone: page hide and show (DevTools keeps the page visible), renderer-process memory (not readable over `adb`), input-to-photon latency, and GPU time.

### Follow-up: the pan and the GIF open

7 December 2026, same phone and Chrome. The investigation (about 13:00–13:35) used `bench/browser/variant-profile.mjs --cdp` (CPU profile and main-thread trace of one variant on the phone), a per-frame breakdown of the pan, a fixed JS loop timed inside the frames, Chrome's process CPU time from `/proc/<pid>/stat` over `adb`, and the cluster clocks from `/sys/devices/system/cpu/cpu*/cpufreq/scaling_cur_freq`. Another session used the phone for about 4 minutes around 13:20, inside that window, so **every number below was retaken (overlapped another session)** between 14:06 and 14:19, interleaved and with A/A repeats, except the cluster clocks, which were only sampled during the investigation (marked below). Before each block of the retake the phone was checked idle: no other DevTools forward (one stale `adb reverse` of another session's port remained, its tabs idle at 0–2 CPU ticks per 10 s), Chrome in the foreground, thermal status 0 throughout, battery 26.2–26.5 °C at the start and 30.1 °C at the end. The first confirmation run (13:40–13:48) was discarded and retaken too. The fixed build is `r3-phone` (`b8390f1`, frozen as `bench/browser/builds/r3-phone/` and `r3-phone-app/`); the confirmation is `device-suite.sh confirm`, with raw runs and summaries in `bench/results/device-r3-phone/`.

**The GPU pan is not more work; the CPU runs slower.** Per 1080 pan frame (medians of 3 interleaved runs per backend, 14:06–14:08): the bench's own rAF callback (one `panBy`) took 0.18 ms with WebGL 2 against 0.10–0.11 ms with Canvas 2D, the viewport's draw without the pixel layer 0.45–0.46 against 0.27–0.30 ms, and the browser's rendering steps after the draw 0.74–0.77 against 0.63–0.67 ms. Everything was slower, including code that does the same on both backends, and none of the suspects showed up: `uploadArt` is not called during a pan, the `DeviceMap` rewrites nothing for 7 px steps, `drawPixels` itself took 0.02 ms (Canvas 2D 0.14–0.16 ms), and nothing reads back or calls `finish`. A fixed JS loop timed after each frame took 0.04–0.05 ms with Canvas 2D and 0.145 ms with WebGL 2: the same code ran about 3 times slower. Over the same 10 s of panning, Chrome's GPU process used 3.4–3.6 s of CPU with Canvas 2D and 0.88–0.92 s with WebGL 2, the tab's renderer 2.1–2.2 s with both, and the browser process 0.2–0.3 s: **WebGL 2 pans with about 44% less CPU time in Chrome overall.** During the investigation (not retaken), the middle cluster (cpu4–7) ran at 0.7–1.3 GHz during Canvas 2D pans and stayed at its 402 MHz floor during WebGL 2 pans. Canvas 2D's raster work in the GPU process keeps the clock up, which also speeds the renderer's main thread; WebGL 2 leaves the CPU idle enough for the governor to drop it, and 1.3 ms of main thread is still a sixth of the 8.3 ms frame. Desktop CPUs keep their clock under this load, which is why desktop showed the GPU backends 24–33% cheaper. Nothing to fix in Pixiful: spending CPU to raise the clock would cost battery for a frame that already fits. `ui/vp-backend` now takes `clock=1`, which times the same loop after each frame (`metrics.clock`).

| `r3-phone`, pan, 5 rounds (14:13–14:18) | Canvas 2D | WebGL 2 | WebGL 2, A/A copy | WebGPU |
| --- | ---: | --- | --- | --- |
| 1080, main thread per frame | 0.81 ms | 1.24 ms (1.53 [1.43, 1.64]) | 1.30 ms (1.60 [1.45, 1.73]) | 1.21 ms (1.49 [1.42, 1.59]) |
| 2160, main thread per frame | 0.79 ms | 1.19 ms (1.52 [1.42, 1.60]) | 1.23 ms (1.57 [1.43, 1.69]) | 1.24 ms (1.57 [1.43, 1.67]) |
| Clock loop (fixed work) | 0.035 ms | 0.135 ms | 0.135 ms | 0.135 ms |
| Frame work in clock-loop units, 1080 | 23 | 9.2 | 9.6 | 9.0 |

With four variants and 5 rounds no pan row passes Holm (p 0.07), but every round had the GPU backends slower in wall time, and the two WebGL 2 copies agree within 5%.

**The 4K GIF open was ours: two passes nothing needed.** The decode and the open promise cost the same in all builds (about 150–175 ms on the phone; `getImageData` and `drawImage` of the decoded frame dominate). The difference came after it. In the retaken breakdown (2 interleaved runs of 3 opens per build, 14:08), the before build drew the opened image in one frame (28–31 ms of draw work), `r3-device` in 3 frames of the 120 Hz reveal (43–44 ms) and `r3-phone` in 2–3 frames (27–36 ms); the open until shown took 180–200, 232 and 202–221 ms. The profile named the two parts that were new in `r3-device`. The tiled compositor scanned every 64 × 64 tile of the lone layer for its empty, opaque or mixed summary (`scanTile`, about 15 ms at 4K on the phone), which only matters when one layer can hide or skip another. And the band-by-band reveal of a fresh document, having uploaded each band as it was composited, uploaded the whole 33 MB picture again when it completed (`texSubImage2D`, about 10 ms of main thread per open, plus `WaitForToken` stalls). Fixes (`b8390f1`): a frame with one visible layer is composited directly, with no tile summaries and no below-active cache; a first layer at full opacity skips the alpha tables (every pixel keeps its value and a fully transparent one becomes 0, byte for byte the reference's, covered by `compositor.test.ts`); and the reveal's last frame uploads only its own rows (`frame-source.test.ts`).

**Confirmation** (retaken 14:08–14:19; `r3-phone` twice as an A/A check; 5 rounds, 7 for the GIF opens; touch pointer events for the first input and the stroke):

| Path | Before | r3-device | r3-phone | r3-phone A/A copy | r3-phone / before | Verdict |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| Element cold mount to first input | 638 ms | 531 ms | 523 ms | 527 ms | 0.82 [0.80, 0.83] | faster (both copies) |
| First input, warm | 44.3 ms | 39.1 ms | 38.2 ms | 38.1 ms | 0.86 [0.72, 0.94] | faster (both copies) |
| 4K × 8 stroke, dispatch per move | 0.40 ms | 0.47 ms | 0.47 ms | 0.48 ms | 1.18 [1.15, 1.21] | slower, as r3-device (1.16) |
| Open GIF 1080 | 58.9 ms | 65.4 ms | 61.9 ms | 70.5 ms | 1.05 [0.94, 1.11] | n.s. (copies 1.05 and 1.20; MDE ±13–20%) |
| Open GIF 2160 | 195 ms | 215 ms | 189 ms | 198 ms | 0.97 [0.92, 1.05] | **no difference** (copy 1.02); r3-device 1.10 [1.05, 1.14], slower |
| Canvas 2D mount, init op, 1080 | | | 23.3 ms | | | 0 page errors in 4 rounds |

- The 4K GIF open is back to the before build's time (0.97 and 1.02 for the two copies, n.s.), 8–12% faster than `r3-device` in the same run. The 1080 GIF open's two identical copies differ by 14%, so its +5–20% is this phone's noise, not a result.
- The forced Canvas 2D mount-and-remove (`ui/vp-backend`, `op=init`) threw no errors in 4 rounds, where every round threw the `drawImage` `InvalidStateError` before `df246c8`.
- Cold mount, warm first input and the 4K stroke dispatch match `r3-device`; the dispatch regression per move (60–70 µs here) remains, as described above.

**Desktop** (Chromium `--gpu hardware`, RTX 3070 Ti, `r3-phone` against the tip before the fixes, 14:14–14:16; 5 rounds for the opens, 4 for the frames): open GIF 2160 0.84 [0.79, 0.98] (95 → 79 ms, n.s. after Holm, 4 of 5 rounds faster), open PNG 2160 0.89 [0.76, 1.05] (n.s.), WebGL 2 stroke at 2160 1.01 [0.96, 1.04] (n.s.), WebGL 2 pan at 2160 1.03 [0.97, 1.03] (n.s.). No desktop regression. Raw runs in `bench/results/desktop-r3-phone/`.

## Pointer-move dispatch, round 3

Round 2 left a pencil move on 64 × 64 about 10 µs slower than `ca0823c` (control-normalized 2.73 against 2.14). About a third of that was put on the predicted brush cursor, and the rest was called "not attributable". This round asked what the remaining cost really is, and whether it can be removed without losing the predicted cursor, exact rendering or coalesced events.

### Method

`bench/browser/ui-dispatch-knockout.mjs` keeps the timing of `ui-dispatch-control.mjs` (one move per frame, a control dispatch, then the real move, 10%-trimmed means), but compares conditions inside one page. Each pencil stroke runs one condition, a knockout or a swap of one piece of per-move work, applied on the live page: a document listener removed, `PointerEvent.prototype.getPredictedEvents` removed or replaced, an instance method replaced. Strokes run in a shuffled order, several per condition, and every page has an A/A row (`none2`). Separate ablation builds, as in rounds 1 and 2, add page-to-page and build-to-build noise of about ±0.1–0.2 control units, as large as the effects being looked for. In one page the A/A rows stayed within 0.2 µs in two runs, and −1.7 and −2.0 µs in two busier ones. `bench/browser/ui-rect-probe.mjs` times single DOM calls right after an animation frame. Same machine and browser as round 2 (Chromium 159 headless with `--gpu hardware`), shared with other benchmarks under a lock; the host was busier than in the round 2 campaign (control dispatch 25 µs instead of 19 µs).

### The cause: cold code after each frame, and two features

**Per-move work runs cold.** The same strokes with the moves dispatched back to back (`--hot`, no frames in between) take 5.0 µs per move in `ca0823c` and 4.5 µs in the tip: the handlers do the same amount of work. One move per frame, they take 50 and 59 µs. Between two moves, each frame runs the renderer, style, layout and paint, and the move's code and data are no longer in the CPU's caches. Every distinct function, object and native call on the move's path then costs microseconds rather than tenths. Measured right after a frame, in both builds alike:

| Call right after a frame | `ca0823c` | Tip |
| --- | ---: | ---: |
| An empty callback (timer overhead) | 2.7 µs | 2.5 µs |
| `canvas.getAttribute("width")` | 6.4–7.1 µs | 6.7–7.2 µs |
| `canvas.getBoundingClientRect()` | 12.7–12.9 µs | 12.4–12.5 µs |
| `document.body.getBoundingClientRect()` | 14.2–14.6 µs | 13.7–14.1 µs |
| A bare `div`'s `getBoundingClientRect()` | 12.7–13.4 µs | 12.8–13.4 µs |
| The canvas rect, 20 reads in a row, per read | 1.2 µs | 1.2 µs |

The first rect read costs the same on the body and on an unrelated `div`, so it is not a layout that the editor leaves dirty: it is the first native call after the frame. This is why sampled profiles and separate builds never added up. A function that costs 0.1 µs in a tight loop costs several microseconds on a move.

**Two additions account for the whole gap.** In-page knockouts on the tip, 6 rounds of 6 strokes per condition (`ca0823c` in the same run):

| Build, condition | Move / control [min, max] | Δ per move against none |
| --- | --- | ---: |
| `ca0823c`, none | 1.91 [1.89, 2.02] | |
| `ca0823c`, no prediction or coalesced calls (only the coalesced call exists there) | 1.88 [1.82, 1.93] | −1.6 µs |
| Tip, none | 2.29 [2.26, 2.32] | |
| Tip, A/A | 2.28 [2.25, 2.33] | +0.2 µs |
| Tip, without the compositor's and the frame source's document listeners | 2.14 [2.10, 2.19] | −3.8 µs |
| Tip, without the prediction and coalesced calls | 2.12 [2.04, 2.14] | −5.1 µs |
| Tip, without both | 1.94 [1.89, 1.96] | −8.8 µs |

- The two document listeners (the compositor's tile invalidation and the frame source's prefetch invalidation): 3.8–5.8 µs per move over three runs.
- The predicted cursor's `getPredictedEvents()` call: 5.3 µs by itself in a second run, with the coalesced call at 1.8 µs against an A/A of 1.7 µs. Replacing the native call with a JavaScript function that returns `[]` (the ablation used in round 2's review) keeps a call on the path and removes most of its cost; see "Review".
- With both removed, the tip is at `ca0823c`'s level (1.94 against 1.88–1.91). Nothing else is left to attribute.

**One subscription for the two listeners does not help.** Replacing them in the page with one listener that calls both measured 2.32 against 2.30 (+0.1 µs). A build with the frame source forwarding the document's changes to the compositor (`Compositor(doc, false)`) measured 2.55 [2.47, 2.66] against the tip's 2.55 [2.47, 2.71] in 8 interleaved rounds of `ui-dispatch-control.mjs`. The cost is the cold work inside them (a cel lookup by a new key string, a `WeakMap` lookup, a `Map` delete), not the number of listeners, and that work is what keeps the compositor's tile summaries and the prefetched frames correct. It was not kept, as in round 2.

### The predicted cursor, optimized

The synthetic events of the benchmarks carry no predictions, so the measurements above only pay for the call. With real input, every move also converted the prediction, made a new prediction object, and called `clearTimeout` and `setTimeout` to settle the cursor once the pointer stops. The `predictfake` condition makes `getPredictedEvents()` return one event 20 CSS px ahead, so the whole path runs. Changes (`src/ui/render/input.ts`, `src/ui/viewport.ts`, `Editor.brushCursor`):

- Only tools that show a brush cursor read the predicted events: Hand, Move, Select and host tools skip the call. `Editor.brushCursor` is shared with the cursor drawing, so the two cannot disagree.
- Only the last predicted event is read (`at(-1)`).
- A prediction of the hovered cell counts as none: the cursor would be drawn there anyway, so nothing is passed on.
- One settle timer instead of a `clearTimeout` and `setTimeout` per move: when it fires while predictions continue, it waits again for the rest of the time.

`pred1` also removed the per-move allocations (the prediction kept in place, the conversion inlined). It measured the same as `pred2`, which keeps them, and cost 65 more bytes, so the shipped version (`r3-pointer`) keeps the allocations. 5 rounds of 4 strokes per condition at 1×:

| Build | No prediction call | Empty predictions (benchmark events) | One predicted event per move | Cursor's cost, one event per move |
| --- | --- | --- | --- | ---: |
| Tip | 2.18 | 2.41 | 2.81 | 16.4 µs (0.63 units) |
| `pred1` (no allocations) | 2.18 | 2.35 | 2.51 | 5.3 µs (0.33) |
| `pred2` (= `r3-pointer`'s approach) | 2.14 | 2.33 | 2.49 | 7.8 µs (0.35) |

Throttled (3 rounds of 3 strokes; the control drifted between pages, so read the ratios): at 4× the cursor's cost with one predicted event per move is 1.08 control units in the tip, 0.55 in `pred1` and 0.77 in `pred2`; at 6×, 0.45, 0.39 and 0.35. In microseconds that is about 80 µs per move at 4× in the tip.

### Before and after

The shipped build (`r3-pointer`) against `ca0823c` and r2, interleaved in one run. First `ui-dispatch-control.mjs`, 10 rounds of 840 moves:

| Build | Control | Move | Move / control [min, max] |
| --- | ---: | ---: | --- |
| `ca0823c` | 36.7 µs | 74.6 µs | 2.09 [2.03, 2.20] |
| r2 | 35.1 µs | 91.0 µs | 2.63 [2.52, 2.70] |
| `r3-pointer` | 34.8 µs | 88.7 µs | 2.55 [2.47, 2.59] |

Then the knockout script, 5 rounds of 4 strokes per condition at 1×. "Off" removes the prediction call, "one event" makes it return one predicted event per move:

| Build | None (benchmark events) | Off | One event | Cursor's cost, one event against off |
| --- | --- | --- | --- | ---: |
| `ca0823c` | 2.01 | 1.86 | 1.98 | none (no predicted cursor) |
| r2 | 2.46 | 2.21 | 2.90 | 19.6 µs |
| `r3-pointer` | 2.41 | 2.23 | 2.48 | 7.4 µs |

`ca0823c` has no predicted cursor, so its "off" row (−4.0 µs) shows the spread of single conditions at this round count, about ±4 µs. With real predictions, the shipped cursor costs about 8 µs per move instead of r2's 20 µs, in line with the table above. Without predictions (synthetic events, or a browser or device that gives none) `r3-pointer` stays 0.05–0.08 control units below r2, still about 10 µs above `ca0823c`: the two document listeners and the remaining native call. The 4× part of this run was cut off by the lock's time limit; the throttled numbers above are from the earlier run.

### Does the cost touch drawing?

No. The pointer-move handler runs the coalesced samples through `editor.pointerMove` first: the stamps, the pixel event, the compositor and frame-source invalidation and the frame request all happen before `predict()` runs. The prediction changes only which cell the brush cursor overlay is drawn on in the next frame, at the same drawing cost. The handler is a few tens of microseconds in a 16.7 ms frame, so it cannot move the frame in which the stroke is presented unless the main thread is already within microseconds of missing it. The pencil's work in the frame after a move was the same in `ca0823c`, final and r2 (0.38, 0.36, 0.38 ms; round 2 campaign).

So the 10 µs splits in two:

- About half (the two document listeners) is part of drawing: it is what makes the frame cheap. The work per frame of HD and 4K strokes is half of `ca0823c`'s, and the pan's 13–20% lower.
- About half (the prediction) touches only the cursor and hover dispatch. It does not change stroke latency or the time from paint to present.

### Can users perceive it?

| CPU | Move, `ca0823c` | Move, tip | Difference | Share of a 16.7 ms frame |
| --- | ---: | ---: | ---: | ---: |
| 1× | 48–51 µs | 57–63 µs | about 9–13 µs | 0.05–0.08% |
| 4× | 156–190 µs | 198–268 µs | about 40–80 µs | 0.2–0.5% |
| 6× | 277–328 µs | 378–518 µs | about 100–190 µs | 0.6–1.1% |

(Throttled rows are from short runs on a busy host; the spread between runs is as large as the difference.) Even at 6× the whole move, not only the difference, is under 4% of a frame. Nobody can perceive this, and it cannot cost a frame. The predicted cursor, in exchange, shows the brush where the pointer will be at the next frame instead of where it was, which is up to one frame (8–16 ms at 120–60 Hz) less visible lag of the cursor.

### Firefox

Firefox 159, 4 rounds of 4 strokes: `ca0823c` 4.44 [3.82, 5.04] move/control, the tip 5.18 [4.82, 5.24] (95 against 136 µs per move). The 20 µs timer leaves the A/A rows at +6 and +9 µs, so only large effects show. Removing the two document listeners gave −3 µs, the prediction and coalesced calls 0 µs (no measurable cost; Firefox's predictions were not checked), both −3.8 µs. Most of Firefox's gap is therefore not in these two features and is not attributed here; the same cold-code effect is the likely reason (more distinct code per move), but this round did not show it in Firefox.

### Review

An independent reviewer (DeepSeek V4.1 Flash through OpenCode, in its own worktree, given the numbers and files but not this analysis) reported:

- **The extra document listeners cost 4–6 µs per move in place, though 0.15 µs in a tight loop.** Agreed; the knockouts above give 3.8–5.8 µs.
- **The predicted cursor is not a contributor (0.99–1.01).** Disagreed. Its ablation replaced `getPredictedEvents` with a JavaScript function returning `[]`, in separate pages per condition. That keeps a call and measures at a resolution of ±0.1–0.2 units. In one page, removing the call saved 5.3 µs, and with real predictions the tip's cursor costs 16 µs per move.
- **The amplification (1 µs of code measuring 10–20 µs) could not be isolated.** It is the cold-code effect above: the hot moves take 4.5–5 µs in both builds.
- **Fix: read the canvas rect once per stroke**, dropping it on a scroll, a window resize or a canvas resize. It measured 2.27 and 2.39 against r2's 2.56 and 2.65. Its saving is real: the first rect read after a frame costs about 12 µs. Its stated reason is not: the read costs the same on the body and on an unrelated `div`, so it is not "a style and layout flush made dirty by the frame's own writes". Not kept: the canvas can move without a scroll or a resize event (a host inserting content above the editor, a transform or a layout change in an ancestor, a dock that moves the stage without resizing it), and every later sample of the stroke would then paint at an offset. It offsets the regression rather than removing it, and it gives up exact placement for a cost nobody perceives.

### Verdict

- The pointer-move difference against `ca0823c` is fully attributed: the render caches' two document listeners (about half) and the predicted cursor (about half), each costing far more on a move than in a loop because the move's code runs cold after every frame.
- The predicted cursor is kept and now costs about half as much per move with real input (16 → 5–8 µs at 1×); a prediction on the hovered cell and tools without a brush cursor cost nothing beyond a field check.
- Recommendation: keep both. The listeners are what halves the stroke's frame work. The cursor buys up to a frame of visible lag for 5–8 µs per move at 1×, about 40 µs at 4× and 60 µs at 6×: under 0.4% of a frame on a low-end phone.
- Bundle: the first interaction grows by 67 bytes gzip (132,101 → 132,168 B; the tip was already 5 B over the 129.00 KiB target).

## Firefox and WebKit performance suite

7 December 2026, 16:42–18:27 in four benchmark-lock holds, plus the Playwright performance suite in all three engines. Round 2 ran the cold mount, first input, pencil, HD stroke and pan in Firefox and WebKit ([above](#firefox-and-webkit)); this adds the rest: loading and saving, the HD layer toggle, the frame step after idle, the autosave freeze and the tool switch, and a headed Firefox on the real GPU.

### The performance suite in three engines

`test/perf/playwright.config.ts` already listed Firefox and WebKit; the suite ran there but measured little. Changes (`test/perf/perf.spec.ts`):

- **Work time, not frame pacing.** The 1024² × 8 pointer stroke also dispatches 120 pointermoves in the page, one per frame, and times each dispatch with its microtasks and the animation-frame callbacks after it (the editor's draw), from a callback registered before the move to one registered after it. Neither waits for a frame interval or a task. The real-mouse stroke still records frame intervals, and long animation frames where the engine has them (Chromium only; `null` elsewhere).
- **Whole-millisecond timers.** The e2e server is not cross-origin isolated, so Firefox and WebKit timers step in 1 ms (Chromium 0.1 ms). The micro-benchmarks repeat sub-millisecond work until a sample lasts 5 ms (they read 0 ms before), and the stroke reports means over 120 events as well as percentiles.
- **History memory** runs in every engine: it was skipped for `performance.memory`, which it never used.
- Startup records the app's ready mark itself and waits for the paint entry; the project save reports the first save and the warm median. The interaction entry now keeps its undo and work times, which nested writes had never saved.

All 15 tests pass in each engine; nothing is skipped. Per-engine numbers are in the [performance budget](../../performance/performance-budget.md#performance-suite-in-each-engine). The two budgets the suite checks pass everywhere: the 256² × 8 composite (1.5–3.0 ms against 4 ms) and the history cap (4.2 MiB against 32 MiB).

**Playwright's WebKit on Windows is not Safari.** A probe in each engine (Chromium / Firefox / WebKit, medians): a `MessageChannel` message 0 / 0 / 31 ms, a worker round trip 0 / 0 / 15 ms, deflate-raw of 1 MiB on the main thread 43 / 29 / 29 ms, project save of 512² × 4 11 / 12 / 45 ms. Its animation frames arrived 30–350 ms apart. So in WebKit, anything that waits for a frame, a task or a worker measures this port's run loop: frame intervals, "shown" samples, the tool switch's script sample (which ends in a `MessageChannel` task) and the worker-pool saves. Its synchronous dispatch and draw times are usable (pointermove dispatch 0.17 ms mean, draw 0.49 ms). The WebKit project save (45 against 2–3 ms warm) is this latency, not compression. Real Safari needs a Mac.

### Method

- Same machine as the round-2 campaign. Playwright 1.65.1, Firefox 159.0, WebKit 27.2. Firefox reports a masked "GTX 980 … or similar" ANGLE D3D11 renderer and WebKit "Apple GPU". Headless Firefox's GPU use is unknown; the headed runs show the window on the RTX 3070 Ti.
- Builds: `ca0823c` against `r3-perf`, the round-3 tip (`53b6771`, `npm run build`, copied to `bench/browser/builds/r3-perf/` and `r3-perf-app/` like the others). Two-way interleaved, 6 rounds (tool switch 10 in headless Firefox).
- Harness: `bench/browser/engines-suite.sh` (phases `firefox`, `webkit`, `webkit-ui`, `firefox-headed`), report `round2-report.mjs`; per-run summaries and `summary.md` in `bench/results/r3-engines/`. Holds were limited to about 25 minutes, so the WebKit UI runs and the headed Firefox runs were started from the same commands without the suite's CPU pinning and spin loop.
- **The machine was not quiet.** Other sessions ran end-to-end tests between and, at times, during the holds: host CPU 22–67% busy at the median (round 2: 21–33%), with three or more slow calibration rounds in two WebKit files. Treat differences under about 15% as unconfirmed.
- In WebKit, the layer toggle and frame step use the script sample (no `sample=shown`), and the autosave was not run: its gap metric is an animation-frame interval.
- `load/open-image` encoded its PNG fixture with `OffscreenCanvas`, which this WebKit lacks; it now falls back to a `<canvas>` (`variants/load/_load.mjs`). The first WebKit run's PNG rows failed for that reason and were rerun.

### Results

Medians with p95 in parentheses where useful; ratio r3-perf / before with 95% CI. Bold marks a significant slowdown.

| Path | Firefox: before → r3 | Ratio | WebKit: before → r3 | Ratio |
| --- | --- | --- | --- | --- |
| Open PNG 1080 | 70.1 → 49.6 ms | 0.71 [0.68, 0.74] faster | 139 → 139 ms | 1.00 [1.00, 1.12] n.s. |
| Open PNG 2160 | 225 → 216 ms | 0.96 [0.90, 1.00] faster | 507 → 692 ms | 1.36 [1.13, 1.63] n.s. (MDE ±30%) |
| Open GIF 1080 | 41.6 → 34.7 ms | 0.83 [0.76, 0.87] faster | 91.9 → 108 ms | 1.17 [1.02, 1.20] n.s. |
| Open GIF 2160 | 124 → 141 ms | **1.14 [1.12, 1.23] slower** | 218 → 296 ms | **1.36 [1.34, 1.43] slower** |
| Project save 1080 × 4 | 1.48 s → 186 ms | 0.13 [0.11, 0.14] faster | 785 → 194 ms | 0.25 [0.24, 0.32] faster |
| Project save 2160 × 1 | 1.22 s → 545 ms | 0.45 [0.35, 0.48] faster | 822 → 899 ms | **1.09 [1.01, 1.20] slower** |
| Project load 1080 × 4 | 285 → 157 ms | 0.55 [0.54, 0.56] faster | 376 → 240 ms | 0.64 [0.60, 0.66] faster |
| Project load 2160 × 1 | 272 → 199 ms | 0.73 [0.69, 0.77] faster | 248 → 246 ms | 0.99 [0.86, 1.23] n.s. |
| Aseprite save 2160 × 4 | 2.65 s → 685 ms | 0.26 [0.25, 0.29] faster | 3.39 → 1.01 s | 0.30 [0.28, 0.33] faster |
| Same, longest frame gap | 2.38 s → 47.6 ms | 0.020 faster | 3.25 s → 107 ms | 0.033 faster |
| Autosave 2160, edit to commit | 2.10 → 1.64 s | 0.78 [0.77, 0.81] faster | not run | |
| Autosave 2160, longest frame gap | 1.03 s → 43.4 ms | 0.042 faster | not run | |
| HD × 8 layer toggle, 1080 | 137 → 94.8 ms shown | 0.69 [0.59, 0.73] faster | 295 → 46.1 ms script | 0.16 [0.13, 0.17] faster |
| HD × 8 layer toggle, 2160 | 498 → 358 ms shown | 0.72 [0.67, 0.78] faster | 1.07 s → 54.3 ms script | 0.051 faster |
| Frame step, 400 ms apart, 1080 | 34.5 → 5.77 ms shown | 0.17 [0.16, 0.18] faster | not run | |
| Frame step, 400 ms apart, 2160 | 91.1 → 14.7 ms shown | 0.16 [0.16, 0.17] faster | 110 → 61.5 ms script | 0.56 [0.45, 0.57] faster (frame-bound) |
| Tool switch, script per event | 2.92 → 3.06 ms | 1.05 [1.01, 1.19] n.s. | 30.7 → 30.6 ms | equivalent (frame-bound) |
| Tool switch, frame work | 4.58 → 2.80 ms | 0.61 [0.58, 0.65] faster | 56.1 → 56.9 ms | n.s. (frame-bound) |

**Headed Firefox** (real GPU and compositor, 6 rounds):

| Path | Before → r3 | Ratio [95% CI] | Verdict |
| --- | --- | --- | --- |
| Autosave 2160, longest frame gap | 1.74 s → 61.8 ms | 0.035 [0.032, 0.040] | faster |
| Frame step 2160, 400 ms apart, until shown | 138 → 19.9 ms | 0.14 [0.14, 0.15] | faster |
| 4K × 8 stroke, dispatch per move | 0.30 → 0.44 ms | 1.47 [1.40, 1.52] | **slower** |
| 4K × 8 stroke, work per frame | 4.43 → 4.73 ms | 1.07 [0.31, 2.04] | not significant (MDE ±289%) |
| Tool switch, script per event | 3.10 → 3.46 ms | 1.12 [1.04, 1.18] | not significant |
| Tool switch, frame work | 5.27 → 3.55 ms | 0.67 [0.63, 0.75] | faster |

- **The round-1 and round-2 wins hold in both engines:** saves 3–8× faster and their freezes 25–50× shorter (Aseprite gap 2.4 s → 48 ms in Firefox, 3.3 s → 107 ms in WebKit; autosave gap 1.0–1.7 s → 43–62 ms in Firefox), frame steps 6–7× faster in Firefox, layer toggles 28–31% faster in Firefox and much less script in WebKit.
- **4K GIF open is slower in both** (Firefox 1.14, WebKit 1.36), unlike Chromium (1.00 in round 2). The 1080 GIF and both PNGs are not slower, so it is specific to the large GIF. Not investigated further. A likely place is the first complete frame: r3 presents a 4K document with WebGL 2 and time-sliced composites, the before build with one synchronous Canvas 2D draw; in WebKit, each extra frame costs 30 ms or more.
- **WebKit's 4K project save is 9% slower** (one cel, so the worker pool cannot overlap cels). That matches the 15–31 ms cross-thread latency of this port, not compression cost.
- **Pointer-move dispatch is 47% dearer in headed Firefox** (0.30 → 0.44 ms on the 4K × 8 document). Round 2 found +26–36% headless and Chromium +12%; the round-1 split of work out of the frame into the event is costlier in Firefox. The frame work after it is too noisy here to decide (MDE ±289%).
- **Budget failures:** none. No measurement in either engine exceeds a launch budget the suite or the harness can check. The regressions above are against the before build, not budget breaches.
- **Not run:** WebKit autosave and its 1080 frame step (frame-paced), headed Firefox layer toggle and pan, the 4K × 8 project, and anything needing CDP (CPU throttling, the reference network, layout counters).

### Re-check on the final tip

7 December 2026, after the Firefox and WebKit run above, against `ca0823c` with the final refactor tip frozen as `tip-final` (it includes the phone's 4K GIF fix and the cheaper predicted cursor, which the `r3-perf` build above predates). Six interleaved rounds, headless, host CPU about 26% busy (`bench/results/r3-final-check/`).

| Path | Firefox | WebKit |
| --- | --- | --- |
| 4K GIF open | no significant difference (median 0.88 [0.85, 0.98]) | median 1.01 [1.00, 1.06], p95 1.28 [1.13, 1.34] (slower; two rounds on a loaded machine) |
| 4K × 8 stroke, dispatch per pointer move | 1.27 [1.25, 1.40] (0.28 ms median), slower | not run |

The Firefox 4K GIF regression is gone. WebKit's median is unchanged and only its p95 is slower, which fits this port's 30 ms or longer task and frame delays rather than decoding work. The Firefox per-move cost matches round 2 (+26–36% headless): it is the render caches' document listeners and the predicted cursor (see "Pointer-move dispatch, round 3"), about 0.06 ms per move, and it is kept for the frame work it saves. It remains open for the merge review.

## Predicted brush cursor removed

8 December 2026. The owner recorded the live app (Brave, desktop mouse): the brush footprint jumped a cell ahead of the pointer and back again at every speed, including straight horizontal and vertical moves. Chromium's predictor extrapolates a velocity estimate whose error is about as large as its one-frame lead, and snapping to document cells turns each overshoot across a cell edge into a whole-cell jump. An Opus review of hysteresis, a speed threshold, direction clamping and never moving back found no option that removes the back-and-forth without giving back the lead. The prediction is removed: the cursor draws on the hovered cell from real events, and a pointer move no longer pays the 5–8 µs at 1× measured above ("Pointer-move dispatch, round 3"), nor runs the expiry timer. The remaining pointer-move gap against `ca0823c` is the render caches' two document listeners, which halve a stroke's frame work.

## WebGPU out of `auto`, deferred return to WebGL 2, shadow cut-off

9 December 2026. Three changes from a fresh review of the render stack ([16](16-round-2-plan.md) section 1). The numbers below are from the shared development machine (RTX 3070 Ti) and from the Pixel 8 Pro (Chrome 158, Mali-G715) over `adb`, one measurement at a time.

- **`auto` no longer uses WebGPU** (ADR-0009). No performance claim: it removes the least-tested backend from the default path. An editor refused WebGL 2 in `auto` (past the page budget, out of loss retries) draws with Canvas 2D.
- **A page shown again, and a parked editor scrolled back, draw with Canvas 2D first** and take WebGL 2 back through the mount's deferred promotion, unless a spare context can be adopted. Measured by wrapping `getContext` in the built app (`?pixiful-renderer=webgl2`, a simulated `visibilitychange`, 7 runs per engine, medians): no context is created in the task that shows the page in any engine. On this desktop that moves little: creating the context (not a page's first) takes 1.8 ms in Chromium, 1.0 ms in Firefox and 2.0 ms in WebKit, and the show task itself runs 0.8, 9.0 and 11.0 ms (the Canvas 2D frame). WebGL 2 draws again 6.5, 43 and 121 ms after the show; until then the stand-in's picture can differ by a device pixel at document pixel boundaries at fractional zoom, as after a mount. On the Pixel 8 Pro (two passes of 9 runs, medians): no context is created in the show task, which runs 4.3 and 4.8 ms; the first frame callback comes 6.9 and 6.1 ms after the show; creating the context then takes 15.9 and 16.4 ms, and WebGL 2 draws again 34.5 and 37.0 ms after the show. So the change takes about one 60 Hz frame of blocking work (the context alone, before its shaders and uploads) out of the task that shows the page on the phone. The old code was not run side by side, so this is where the cost now sits, not an A/B of the return.
- **The GPU shaders compute the artboard shadow only within 3 sigma of the artboard.** Old and new WebGL 2 fragment shader on the same context, 15 interleaved rounds of up to 200 full-target draws, each followed by a one-pixel read so it completes on the GPU; the two shaders gave identical bytes over the whole target in every case. At 1440 × 900: 0.121 → 0.113 ms and 0.114 → 0.105 ms per draw (artboard 256 and 704 px; ratio 0.95 and 0.93, rounds from 0.73 to 1.11). At 1344 × 2991 (a phone screen at DPR 3): 0.180 → 0.141 ms and 0.177 → 0.157 ms (artboard 384 and 1088 px; ratio 0.77 and 0.90, rounds from 0.63 to 1.07). The desktop figures are a micro-benchmark of GPU time with no A/A check: they show the direction only. On the Pixel 8 Pro (1008 × 1951 device pixels, artboard 256 and 832 px, a draw costs 3–4.5 ms with its read) the same benchmark shows no gain that clears the noise: old against old gave median ratios of 0.997, 1.041, 0.961 and 0.960, and old against new gave 0.900, 0.915, 0.930, 1.031, 1.006 and 0.947, with single rounds from 0.34 to 1.63. The bytes were identical there too. So on the phone the cut-off is harmless and not a measured speedup.

## Follow-up from the frozen 497c8e8 build

11 December 2026. The final build reduced the eight-layer HD masked Move median from 167.2 to 143.1 ms cold and from 98.2 to 69.4 ms warm on a USB Pixel 8 Pro. Cold p95 fell from 179.1 to 155.3 ms. Warm p95 was inconclusive. An earlier build slowed checkerboard frame pacing by 7.4% at the median. The scalar outline fallback retained the HD benefit, and that regression did not recur in two final-build comparisons. The recovery trace found time in both serialization and IndexedDB and reproduced two baseline ordering bugs. See the [audit report](22-performance-audit.md) for the stage measurements, controls, and remaining verification gaps.

## Desktop follow-up from `01a143f7`

On the Windows development workstation, 32 px brush dispatch fell from 3.99 to 1.44 ms median. Pointer-down on a new 4K cel fell from 22.91 to 0.677 ms in the 16-round repeat. Native host cel reads, long-clip sequence construction, sparse Wand selection, and fitting block-scaled AI attachments also improved. The desktop report gives workload boundaries, p95, interleaved controls, discarded prototypes, and verification. [Desktop performance review](23-desktop-performance.md)

## Windows and physical Pixel follow-up from `aab63144`

The [Windows and Pixel performance review](24-windows-pixel-performance.md#foreground-qualification-and-firefox-fix) compares local main against production `c5198c40`. In two verified foreground Firefox runs, skipping an unused canvas geometry read reduced median pencil release handling from .86 to .58 ms and from .84 to .61 ms. Median 32 px pencil move dispatch fell from 3.96 to 2.78 ms in warmed Windows Chromium and from 4.06 to 2.15 ms on the Pixel 8 Pro. With 1,024 populated positions, Pixel keyboard input through the frame task fell from 537.53 to 18.71 ms p95. Keep Canvas 2D first paint, deferred WebGL 2 promotion and explicit WebGPU. The report separates dispatch from frame timing, records controls and lists remaining pacing and size limits.

## Windows and Pixel follow-up from `eea71658`

The [foreground follow-up](25-windows-pixel-followup.md) compares masked Move, mirrored rectangles, populated host clips, standalone Save, recovery previews and startup. On `5cae8306`, median warm masked Move dispatch fell from 5.18 to 3.70 ms on Windows Chromium and 5.83 to 4.14 ms on the Pixel 8 Pro. The Pixel's first mirrored rectangle release through the frame task fell from 72.72 to 35.33 ms. Large placements and Windows WebKit still have long frames. The report separates first use from warm interaction and includes the rejected project codec split.

## Historical comparison from the December 6 baseline

The [December 12 historical comparison](26-historical-comparison.md) measures the original Canvas 2D build at `ca0823cd` against `520b8016`, with a November cross-check. It covers Windows Chromium, Firefox, WebKit and the USB Pixel 8 Pro. See the user overview first, then the timing tables, slower paths, control repeats and rejected experiments.

## Pre-merge regression review

The [follow-up measurements](27-performance-regression-review.md) revisit redraws, brush release, host clips, tool changes, PNG opening and first interaction. On the Pixel 8 Pro, an unprepared HD frame step fell from 80.36 to 57.84 ms against `ca0823cd`. Windows Chromium fell from 94.41 to 28.30 ms. Both library size targets pass. Hosts using every optional group still download more overall. The report distinguishes input handling, the post-release frame and the repeat against the November tag.

## Brush spans, undo and steady controls

[The release follow-up](28-brush-and-release.md) compares the November tag, the previous PR build and `39cb8134`. The 32 px HD brush on the Pixel went from 6.78 to 0.87 ms per move. The Windows report separates Chromium's frame wait from its post-callback work and checks Firefox release dispatch. It also records the WebKit timing tradeoff and the effects that did not earn a change.
