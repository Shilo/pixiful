# Performance follow-up on Pixiful 0.5.4

December 11, 2026. The comparison starts at the source of the shipped release, `4e6dd50`. The original Move reproduction is a 2000 × 477 PNG. Benchmarks use generated fixtures. The candidate remains in the performance follow-up worktree.

The [performance research spike](21-performance-research-spike.md) maps workflow coverage and specifies the experiments that follow these results.

## Changes

- Standalone rectangular lifts clear the source once. Each update restores the previous destination from the original pixels outside the cut and from transparent pixels inside it. The renderer receives the previous and current destination bounds. Undo tracks the cut and current destination, and cancel restores the pre-edit cel. A pasted block, a masked lift, or a host write-boundary edit uses the existing preview path.
- A rectangular lift checks its existing pixel data for hidden RGB at the first move whose visible destination fits inside the cut. When the floating pixels already represent zero alpha as the zero word, the preview can copy rows over the cleared source. Pixels with hidden RGB still use the alpha test. Copy, clipping, and translucent packed values keep their existing behavior.
- An irregular Move finds the first and last selected pixel on each clipped row. It copies the membership and updates the bounds once per row. The public mask remains a document-sized array with the same holes and bounds.
- Canvas resize copies the clipped overlap in rows. A committed rectangle read during an open edit copies only the requested pixels. Image import into a new drawing adopts the decoder's owned buffer.

## Measurement

Rebuild the release with `npm run build` in a separate checkout. Copy `dist/` to `bench/browser/builds/release/` and `dist-app/` to `bench/browser/builds/release-app/` in the follow-up checkout. Rebuild the candidate with the same dependencies. The variants run in randomized rounds. The third variant loads the same candidate as an A/A control. [Benchmark methodology](04-benchmark-methodology.md)

```powershell
$variants = 'ui/image-move?renderer=webgl2&lib=/bench/browser/builds/release/index.js,ui/image-move?renderer=webgl2,ui/image-move?renderer=webgl2&control=1'
node bench/browser/run.mjs --scenario ui-image-move --gpu hardware --variants $variants --rounds 7 --trials 1 --warmup 1 --param width=3840 --param height=2160 --param pattern=transparent --param samples=1 --param uploads=1 --viewport 390x844 --dpr 3 --touch --cpu-throttle 4 --param pointer=touch
```

Move records handler duration, frame work, and, with `uploads=1`, the area submitted for artwork upload. Frame work includes the current dispatch and work up to a task after the animation frame. It is a main-thread measure. The simulated phone uses Chromium with a 390 × 844 viewport, DPR 3, touch input, and 4× main-thread CPU throttling on the desktop GPU. `ui-document-edit` measures a clipped committed read or resize, including a separate wait for artwork and undo to complete. The autosave variant can drive six distinct edits with `edits=6` and waits for the final edit's sequence to commit. A/A noise and the limits of each metric apply to the numerical comparisons.

### Main results

Times are in milliseconds. The ratios and their 95% confidence intervals compare candidate and release medians. The p95 includes slow events in the measured window.

| Workload | Median, release → candidate | Median ratio [95% CI] | Frame work or completed operation |
| --- | ---: | ---: | --- |
| Transparent 3840 × 2160 Move, simulated mobile | 157.40 → 57.81 | 0.367 [0.347, 0.413] | p95 frame work 462.34 → 369.30 ms |
| 64 × 64 selection dragged across 4K, desktop | 0.230 → 0.165 | 0.717 [0.688, 0.750] | p95 frame work 23.62 → 2.20 ms |
| Original-size 2000 × 477 Move, desktop | 1.895 → 1.230 | 0.649 [0.628, 0.672] | p95 frame work 7.92 → 7.21 ms |
| Desktop 4K resize | 41.93 → 14.66 | 0.349 [0.337, 0.361] | median through complete artwork 76.79 → 47.13 ms |
| Desktop committed 64 × 64 read on a 4K cel with an open edit | 11.42 → 0.035 | 0.0031 [0.0025, 0.0033] | copies the request and avoids cloning the 31.6 MiB cel |

The median A/A comparisons for these rows showed no significant difference. An earlier transparent 4K replay under lower machine load measured 75.16 → 24.73 ms handler time. The absolute times vary with the shared machine's load. The change consistently reduces preview work while 4K frame tails still exceed the frame budget. The transparent 4K fixture still needs nearly 8.3 million artwork pixels uploaded on a typical frame. The small diagonal selection's p95 upload area fell from 8.29 million to 287,316 pixels. That counts the area passed to the backend, independent of GPU transfer time.

These rows use the `d14415d` comparison build or, for desktop resize and committed read, the earlier build with the same operation code. Raw browser reports and check logs are under `test-results/performance-followup/` in this worktree.

The final source `dcda0f1` reduced the transparent 4K simulated-mobile median drag update from 125.09 to 44.75 ms, ratio 0.358 [0.251, 0.408]. The p95 frame work fell from 448.26 to 284.04 ms. The HD eight-layer irregular selection on desktop went from 13.25 to 10.77 ms median, ratio 0.812 [0.805, 0.817]. Its handler p95 went from 22.32 to 25.87 ms, while its frame-work p95 fell from 39.46 to 34.77 ms. The duplicate candidate measured 25.82 ms handler p95. Those tails describe different work and need separate interpretation.

The final simulated-mobile eight-layer HD lift measured 31.67 → 33.61 ms, ratio 1.061 [0.783, 1.098], with no significant median difference. Its p95 fell from 44.12 to 34.62 ms. The simulated 4K lift was noisier and had a higher candidate median in that session. The alpha classification now occurs on the first move that uses it.

### Wider controls

| Workload | Median, release → candidate | Median ratio [95% CI] |
| --- | ---: | ---: |
| Original-size Move, Firefox WebGL 2 | 1.12 → 0.77 | 0.687 [0.655, 0.741] |
| Original-size Move, WebKit WebGL 2 | 0.98 → 0.70 | 0.714 [0.425, 0.927] |
| 4K resize through complete artwork, simulated mobile | 502.59 → 305.71 | command-only ratio 0.330 [0.280, 0.342] |
| 4K JPEG open through complete artwork, desktop | 170.16 → 163.97 | 0.964 [0.867, 1.005] |
| 4K PNG open through complete artwork, desktop | 205.93 → 202.18 | 0.982 [0.640, 1.202] |
| HD PNG open through complete artwork, simulated mobile | 309.60 → 301.86 | 0.975 [0.888, 1.066] |
| HD filled Shape dispatch with eight samples, simulated mobile | 8.47 → 7.80 | 0.921 [0.772, 1.041] |
| HD four-layer frame step through complete artwork, desktop | 99.62 → 99.38 | 0.998 [0.963, 1.057] |
| HD eight-layer visibility toggle through complete artwork, simulated mobile | 379.95 → 355.44 | 0.935 [0.863, 1.049] |
| HD four-layer project open, desktop | 139.62 → 157.57 | 1.129 [0.993, 1.134] |
| HD four-layer project save, desktop | 218.22 → 217.72 | 0.998 [0.869, 1.153] |
| Longest frame gap during six HD four-layer edits and autosave, desktop | 27.38 → 25.67 | 0.938 [0.860, 1.001] |
| Cold start to first pencil input with a stored previous 4K drawing, simulated mobile | 669.96 → 732.68 | 1.094 [0.965, 1.230] |

Firefox Move was faster under the campaign rule. WebKit's comparison was inconclusive under that rule despite the direction of the point estimate. File-open, Shape, frame-step, layer-visibility, project I/O, and sustained autosave comparisons also had no significant median difference. The second copy of the candidate opened the HD project in 140.74 ms median, close to the release's 139.62 ms. The two candidate copies separate that uncertainty from the measured Move gains. Image adoption eliminates one full-size allocation and copy. The timing results do not measure peak memory.

The Pencil comparison initially replayed the exact warmup stroke. Its timed case could leave the artwork unchanged. The corrected benchmark verifies every stroke creates a history entry and undoes it outside the timed replay. The observer for long animation frames covers the entire trial, including undo.

The final seeded startup comparison used the same directory layout for both builds. The two copies of the release had medians of 669.96 and 705.70 ms. The candidate result was inconclusive, and the interval still allows a meaningful startup cost.

## Review coverage

One Opus 5.5 Medium reviewer challenged the retained cut and original-pixel model. DeepSeek V4.1 Flash Low served as an independent reviewer. GPT‑6.2 Sol Medium reviewers audited editor and host transactions, compositor and backend lifecycle, file I/O and persistence, AI, and the test campaign. A separate GPT review challenged the diff and found a shared mutable damage rectangle and a browser test whose readback could round translucent colors. The candidate detaches the event rectangle and checks the exact committed bytes.

The reviews found additional hot paths that warrant individual benchmarks: full-cel snapshots at the start of a stroke, large irregular selection masks and their outlines, large host Move groups, dense layer compositing and GPU uploads, and repeated project compression during autosave. A small selection moving gradually no longer repeatedly composites back to its source. A large jump between destinations can still produce a wide dirty rectangle. Full artwork upload and viewport redraw remain costs for a full-canvas Move.

## Browser verification

The T3 Code browser opened a disposable 2000 × 477 image on the public release, placed the moved image through WebGL 2, and verified exact undo. A local production build passed a trusted mouse drag with pointer capture and a phone-sized touch replay with exact undo and project reopen. On the final app bundle, a Wand selection of four isolated pixels moved through the canvas edge. The two remaining pixels and their selection bounds were exact, and cancel restored the original drawing.

The final source, `dcda0f1`, passed type checking and 1,479 unit tests with 17 skips. The device matrix passed 261 with 36 skips. The forced-renderer runs passed 17 Canvas 2D tests, three Chromium hardware WebGL 2 tests, and two Edge WebGPU tests. The full browser performance suite passed all 15 cases, including the 500-stroke memory check and sustained host nudge. All 24 clean-install package examples passed. The [USB Android pass](#usb-android-pass) records the hardware results. Keyed provider calls remain untested in this campaign.

The 1,959-case end-to-end matrix across Chromium, Firefox, and WebKit first recorded 1,394 passes, 555 skips, and 10 failures. Three Help checks caught an embedded library built before the final version stamp. Six cases hit interaction or teardown deadlines, and a Firefox locale case observed notification text left in English. After rebuilding the embedded library, the host matrix passed 200 with four skips. All 10 original failures passed in a separate single-worker replay.

## USB Android pass

The physical phone was the owner's Pixel 8 Pro on Android 17 with Chrome 158.0.8127.125 and the Mali-G715 renderer. Chrome reported a 448 × 891 CSS viewport at DPR 2.25 for the live run. The public site and the local production candidate each imported the generated 2000 × 477 PNG and received 12 trusted touch moves under pointer capture. Both moved it by 108 × 24 pixels, matched the complete translated cel, and restored it exactly on undo and redo. Both supported native pinch zoom, pencil input, and project save and reopen. The candidate also passed the same gesture and exact-pixel checks with the supplied PNG in an isolated loopback tab.

The quantitative cases used `run.mjs --cdp` through USB with five randomized rounds, a release build, a candidate build, and a duplicate candidate. The cases used the device's own CPU, GPU and viewport, with generated artwork on a disposable loopback origin. The timed inputs were reproducible touch-event replays. The separate trusted touch checks exercised Android Chrome's input pipeline through CDP. [Pixiful's Android method](04-benchmark-methodology.md#real-android-phones), [Chrome remote debugging](https://developer.chrome.com/docs/devtools/remote-debugging/), [USB port forwarding](https://developer.chrome.com/docs/devtools/remote-debugging/local-server/)

| Move on the Pixel 8 Pro | Median handler, release → candidate | Median ratio [95% CI] | p95 frame work, release → candidate |
| --- | ---: | ---: | ---: |
| 2000 × 477, eight samples | 2.01 → 1.44 ms | 0.718 [0.631, 0.753] | 8.82 → 7.43 ms |
| Transparent 3840 × 2160 | 23.28 → 6.94 ms | 0.298 [0.280, 0.315] | 42.65 → 25.07 ms |
| 64 × 64 selection dragged across 4K | 0.61 → 0.41 ms | 0.661 [0.585, 0.774] | 31.01 → 4.34 ms |
| Irregular selection on HD with eight layers | 27.43 → 25.09 ms | 0.915 [0.832, 0.970] | 87.45 → 88.25 ms |

The one-sample 2000 × 477 Move measured 1.83 → 1.48 ms, ratio 0.808 [0.675, 0.905]. Only the duplicate candidate cleared the multiple-comparison threshold for that row. The irregular selection comparison also had no significant median difference under the campaign rule. The transparent 4K lift measured 61.76 → 52.17 ms median, with a duplicate result of 57.29 ms. At 4K the artwork still crosses the frame budget in slower frames. The browser frame-work proxy tracks main-thread work. Continuous move events are excluded from browser Event Timing, and an optical input-to-display measurement requires a separate physical recording. [Event Timing specification](https://www.w3.org/TR/event-timing/)

The other Pixel 8 Pro measurements use the same protocol. Times are in milliseconds.

| Workload | Median, release → candidate | Median ratio [95% CI] |
| --- | ---: | ---: |
| HD pencil move dispatch | 0.403 → 0.410 | 1.019 [0.965, 1.075] |
| HD filled Shape move dispatch | 7.16 → 7.06 | 0.986 [0.873, 1.028] |
| HD pan dispatch | 0.210 → 0.210 | 1.000 [0.953, 1.024] |
| HD four-layer animation frame step through complete artwork | 104.24 → 105.64 | 1.013 [0.905, 1.409] |
| HD eight-layer visibility toggle through complete artwork | 151.79 → 148.07 | 0.975 [0.950, 1.003] |
| HD PNG open through complete artwork | 97.88 → 94.12 | 0.962 [0.939, 1.076] |
| HD JPEG open through complete artwork | 76.71 → 83.45 | 1.088 [0.967, 1.334] |
| HD four-layer project open | 238.29 → 223.06 | 0.936 [0.936, 1.083] |
| HD four-layer project save | 600.41 → 548.31 | 0.913 [0.903, 1.041] |
| Cold start to first pencil input, empty recovery | 449.24 → 444.92 | 0.990 [0.965, 1.007] |
| Cold start to first pencil input, stored previous 4K drawing | 452.55 → 443.42 | 0.980 [0.943, 1.036] |
| Longest frame gap during six HD four-layer edits and autosave | 40.83 → 41.75 | 1.022 [0.743, 1.532] |

These rows showed no significant median decrease or increase under the comparison rule. The JPEG open, animation and autosave comparisons have wider intervals. The on-device startup comparison with a previous drawing did not reproduce the slower simulation estimate. Autosave committed the final revision in each six-edit trial. Median time from the last edit to that commit was 2.60 s for the release and 2.66 s for the candidate, leaving repeated compression and storage work as a separate cost.

The applied build also completed the 90-second native-touch stress phase on a 4K eight-layer document. It ran 244 input cycles and committed 231 edits through tool switches, zoom, pinch and pencil strokes. WebGL 2 stayed active with zero context losses and zero reported page errors. Of 8,363 recorded frame intervals, p50 was 8.3 ms, p95 was 16.7 ms, and p99 was 25.0 ms. Thirteen intervals exceeded 50 ms and the longest was 258.4 ms. This candidate-only stress pass measures stability and the remaining tail under mixed work.
