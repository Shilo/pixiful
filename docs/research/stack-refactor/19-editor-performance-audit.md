# Editor performance audit

December 11, 2026. The baseline is Pixiful `9c5f2fc`. The original reproduction opened a 2000 × 477 PNG and dragged it with Move. The exact attachment was opened and moved in the local T3 Code browser. The benchmarks use generated pixels so the reproduction can be shared without the attachment.

## Move and selection

The old input path replayed every coalesced position. For Move, each position rebuilt a document-sized selection mask, restored the cel tile by tile, cleared the lift source, and wrote the translated pixels. The overlay then rescanned the mask on each drawn frame. The reported slowdown was reproduced with WebGL 2 active. The pixels reached the backend after most of the time had already been spent on editor and overlay work. Coalesced positions still matter for freehand strokes, where intermediate samples describe the path. [Pointer Events specification](https://www.w3.org/TR/pointerevents/latest/#coalesced-events)

Move and floating selection drags now consume the position on the dispatched event. This keeps the browser's final coordinates even when they differ from the last raw sample. Rectangles keep their bounds and materialize their enumerable public `mask` when requested. Their outlines are drawn as a continuous dashed rectangle, which changes the dash pattern on rectangular selections. Irregular masks still represent gaps and disjoint selections. The preview clips before blitting, uses row copies when every source pixel has nonzero alpha, and restores dense tile ranges in contiguous copies. Translucent pixels retain their packed color, and alpha-zero source pixels leave the destination alone. Placement, cancellation, undo, and host write boundaries go through the existing edit model.

### Move measurements

`ui-image-move` uses a full-coverage cel the same size as the imported image. It records pointer dispatch and frame work, verifies the placement in the cel, then undoes and resets the selection for the next drag. It can also exercise transparent pixels, an irregular mask, and 4K. Each row below uses seven randomized interleaved rounds. Chromium uses a real RTX 3070 Ti through ANGLE. The simulated phone is Chromium at 390 × 844 CSS pixels, DPR 3, touch input, and 4× CPU throttling on the desktop GPU. Headless frame intervals are diagnostic. The dispatch measurements end when the pointer handler returns.

| Workload | Baseline median / p95 | Candidate median / p95 | Candidate / baseline median ratio, 95% CI |
| --- | ---: | ---: | ---: |
| Desktop WebGL 2, one sample | 10.64 / 17.79 ms | 0.96 / 1.30 ms | 0.090 [0.079, 0.097] |
| Desktop WebGL 2, eight samples | 79.83 / 124.63 ms | 0.95 / 1.48 ms | 0.012 [0.009, 0.014] |
| Simulated phone WebGL 2, eight samples | 313.82 / 785.54 ms | 3.72 / 11.24 ms | 0.012 [0.007, 0.014] |
| Desktop WebGL 2, transparent pixels, eight samples | 76.65 / 102.32 ms | 2.39 / 4.94 ms | 0.031 [0.028, 0.042] |
| Desktop WebGL 2, nonrectangular mask, eight samples | 75.09 / 93.05 ms | 5.82 / 11.96 ms | 0.078 [0.076, 0.080] |
| Desktop WebGL 2, 3840 × 2160, one sample | 89.69 / 117.79 ms | 7.27 / 8.26 ms | 0.081 [0.073, 0.086] |
| Firefox WebGL 2, eight samples | 52.93 / 95.73 ms | 1.33 / 1.88 ms | 0.025 [0.016, 0.028] |
| WebKit WebGL 2, eight samples | 62.01 / 75.83 ms | 1.00 / 1.48 ms | 0.016 [0.016, 0.017] |
| Desktop Canvas 2D, eight samples | 77.18 / 89.31 ms | 0.81 / 1.10 ms | 0.010 [0.010, 0.011] |

The Chromium A/A comparison reused the same candidate binary and had no significant difference in the median at either viewport. In the eight-sample desktop run, p95 main-thread frame work fell from 134.44 to 3.56 ms. Chromium reported a median of 12 long animation frames per drag in the baseline and zero in the candidate. The simulated mobile run's p95 frame work fell from 776.82 to 17.00 ms. It still recorded a median of three long animation frames per test, whose window includes placement and undo. A full HD or 4K move still composites and uploads a large dirty rectangle. [Long Animation Frames API](https://www.w3.org/TR/long-animation-frames/)

On the final build, another seven-round run with A/A controls confirmed the result under higher host load. Median dispatch went from 108.6 to 1.46 ms on desktop and from 526.6 to 4.74 ms on simulated mobile. The p95 went from 139.2 to 1.99 ms and from 754.1 to 28.45 ms, respectively. The final simulated-mobile A/A interval was wide, so the earlier run gives a more stable estimate of typical timing. Both repeats measured a large improvement against the old build.

Placement also improved after adjacent changed history tiles were packed into row strips. A separate interleaved comparison used the drag fix before and after that history change. Desktop 4K placement fell from 49.13 ms median (50.08 ms p95) to 15.25 ms (19.16 ms p95), a ratio of 0.31 [0.29, 0.37]. Simulated-mobile placement of the 2000 × 477 image fell from 30.34 ms (36.85 ms p95) to 8.63 ms (9.33 ms p95), a ratio of 0.28 [0.26, 0.31]. Neither A/A comparison showed a significant median difference. The 4K lift still copies the original cel before editing, and that one-time cost measured about 23 ms median in the initial 4K run.

The following command runs the workload against a frozen baseline library and a fresh `npm run build:lib`.

```powershell
npm run bench:browser -- --scenario ui-image-move --gpu hardware --variants 'ui/image-move?renderer=webgl2&lib=/bench/browser/builds/move-baseline/index.js,ui/image-move?renderer=webgl2' --param 'samples=1,8'
```

Use `--viewport 390x844 --dpr 3 --touch --cpu-throttle 4 --param pointer=touch` for the mobile profile and `--browser firefox` or `--browser webkit` for the other engines. The `pattern` parameter accepts `opaque`, `transparent`, and `masked`. Set `metric=lift` or `metric=commit` to measure either endpoint separately. See the [benchmark methodology](04-benchmark-methodology.md) for the A/A protocol.

## Import and recovery

- PNG and GIF headers now provide the supported canvas size error before allocating a browser bitmap when either side exceeds 4096 px. Supported PNGs and GIFs use the same exact decoder. Browser-decoded images reuse the fresh RGBA storage from `getImageData`; an `ImageData` passed in by a caller still has its own independent copy. JPEG, WebP, AVIF and BMP remain on the browser decoder's dimension check. [HTML Canvas pixel data](https://html.spec.whatwg.org/multipage/canvas.html#dom-context-2d-getimagedata)
- The standalone editor retains the previous drawing's metadata. Focus and visibility refreshes read the stored project in the existing recovery worker and return only metadata. The recovery dialog reads and holds its exact previewed project until it closes so a peer-tab write cannot silently replace the selected version. Initial availability in the Document menu uses the existing startup read so worker availability cannot delay access to the editor. The disk record and cross-tab write checks keep their existing format. [IndexedDB record reads](https://developer.mozilla.org/en-US/docs/Web/API/IDBObjectStore/get)

4K JPEG open through first complete frame fell from 94.52 to 88.48 ms median, ratio 0.94 [0.92, 0.95]. 4K WebP open fell from 218.7 to 212.3 ms, ratio 0.97 [0.97, 0.98]. Both desktop A/A controls were equivalent. The synthetic phone's HD PNG paste reached its first complete frame in 275 ms versus 399 ms in the exploratory run. That comparison lacked an A/A control.

## Wider regression checks

The Chromium campaign interleaved the frozen main build and the candidate. The cells show median milliseconds for the baseline and candidate with a bootstrap interval for their ratio. Unless marked equivalent, the rows have no significant difference in the median under this campaign's verdict rule. The intervals show the limits of the comparison, especially for multi-layer save paths. Raw results are under `test-results/performance-audit/` and `test-results/move-bench/` in the audit worktree.

| Scenario | Profile | Baseline → candidate | Ratio, 95% CI |
| --- | --- | ---: | ---: |
| Cold start to first pencil input, empty recovery | Desktop | 384.62 → 379.72 | 0.99 [0.98, 1.02], equivalent |
| Cold start to first pencil input, previous 4K drawing | Desktop | 383.55 → 385.65 | 1.01 [0.98, 1.04] |
| Cold start to first pencil input, empty recovery | Simulated mobile | 605.92 → 557.68 | 0.92 [0.74, 1.06] |
| Cold start to first pencil input, previous 4K drawing | Simulated mobile | 465.41 → 470.48 | 1.01 [0.93, 1.07] |
| 4K pencil dispatch | Desktop | 0.100 → 0.095 | 0.95 [0.90, 1.11] |
| HD pencil dispatch, eight layers | Simulated mobile | 0.400 → 0.395 | 0.99 [0.98, 1.01], equivalent |
| HD pan, eight layers | Simulated mobile | 0.19 → 0.20 | 1.00 [1.00, 1.03], equivalent |
| HD zoom, eight layers | Desktop | 0.12 → 0.12 | 1.02 [0.98, 1.04] |
| HD frame step to presentation | Desktop | 14.22 → 14.50 | 1.02 [0.97, 1.06] |
| HD frame step to presentation | Simulated mobile | 18.64 → 18.45 | 0.99 [0.81, 1.15] |
| HD layer visibility to presentation, eight layers | Desktop | 64.98 → 65.03 | 1.00 [0.90, 1.06] |
| Tool switch | Simulated mobile | 14.39 → 15.38 | 1.07 [0.95, 1.38] |
| Host status update | Desktop | 0.71 → 0.73 | 1.03 [0.99, 1.05] |
| HD PNG open | Desktop | 53.49 → 53.70 | 1.00 [0.98, 1.02], equivalent |
| HD PNG open | Simulated mobile | 232.22 → 238.14 | 1.03 [0.96, 1.06] |
| HD GIF open | Desktop | 38.52 → 38.27 | 0.99 [0.96, 1.12] |
| Project save / open, 512² × 4 layers | Desktop | 24.24 → 23.30 / 24.77 → 24.21 | 0.96 [0.90, 1.09] / 0.98 [0.93, 1.03] |
| HD Aseprite save / open | Desktop | 178.29 → 205.21 / 39.42 → 39.18 | 1.15 [0.94, 1.37] / 0.99 [0.83, 1.01] |
| HD 4-layer autosave, commit latency / longest frame gap | Desktop | 864.25 → 894.85 / 24.14 → 23.61 | 1.04 [0.92, 1.09] / 0.98 [0.91, 1.03] |

An experiment overlapping the previous-drawing read with mount was 2–4% slower on desktop. The final build restores the original read and mount order. The startup rows use the final seven-round runs with an A/A control in each viewport. The focus-refresh regression test separately verifies that the app lists the previous revision without reading the project on the page for each focus event.

An initial simulated-mobile pencil run showed a higher p95 while the calibration loop varied threefold. The final run used seven stable rounds and included an A/A control. The p95 was 0.63 ms for main, 0.78 ms for its A/A duplicate, and 0.61 ms for the candidate.

The functional checks ran after rebasing onto `0ae5c0b`, which adds installed-file launch guards. The main comparisons use the frozen `9c5f2fc` build so they isolate this audit's changes. Against the rebased main commit, the final library adds 380 gzip bytes to the editor chunk (117.04 → 117.41 KiB) and 838 gzip bytes to the first-interaction graph (141.73 → 142.54 KiB). Both values exceed their soft targets. The loader and initial import-graph checks pass. The Gemini and OpenAI entry overages already existed on main and are the same size on this branch.

## Review coverage and limits

Opus 5.5 Medium traced Move, challenged the implementation and measured workload design, and reviewed input, compositor and backend lifecycle, startup, animation, panels, file I/O, recovery, offline updates, and host and AI integration. DeepSeek V4.1 Flash Low independently reviewed the original path, its coverage gaps, and host and selection compatibility. The findings were checked against the source and tested where they affected this branch.

The T3 Code browser ran the exact import and Move reproduction using WebGL 2. A separate production-build pass on desktop and a phone viewport with synthetic touch checked drawing, undo and redo, erasing, selections, transparent moves, layers, frames, animation, PNG export, and project export and reopen.

The full automated browser run passed 1,388 cases across Chromium, Firefox, and WebKit. It skipped 555 cases under the suite's capability and project rules. A WebKit offline-update case timed out while waiting for a service-worker update, before the backup step. It passed in isolation on the baseline and the candidate. The device matrix passed 261 cases with 36 skips. The forced WebGL 2 suite passed 105 cases, the Edge WebGPU parity and lifecycle group passed eight, and the browser performance suite passed all 15 cases.

After the final Move-coordinate and recovery-read follow-ups, all 15 focused cases passed across the three engines. The dedicated Move case passed again on forced Chromium WebGL 2 and Edge WebGPU, with the selected renderer checked. The forced Canvas 2D group passed all 16 cases covering imports, exact pixels, Move, and a many-layer 4K document. The WebKit offline-update case also passed again. The clean-install suite passed 23 of 24 cases. The Firefox static host example timed out before drawing and passed in isolation against the same installed package. The cold-start fixture check passed with an empty database and with a seeded 4K previous drawing.

Type checking and both production builds passed. The unit suite had 1,460 passes with 17 skips before the follow-ups. On the final code, 1,459 passed outright and a release-script test that hit the five-second limit passed when rerun with its file in isolation. Seeded comparisons matched the reference bounds and rectangular masks in 8,192 buffers, including empty, sparse, and clipped cases.

The work that remains measurable after this pass is concentrated in full-cel snapshots at stroke start, full-image recomposition and upload on very large or many-layer edits, and repeated full-project compression during sustained editing. A tile-on-first-write stroke snapshot needs to preserve host preview rollback and committed snapshots. An incremental compression cache needs correct invalidation for undo, frame and layer edits, and replaced documents. These are larger changes than applying an input or copy optimization. Hardware timing on the USB phone and iOS Safari is deferred. Local model and mocked-provider tests do not exercise external AI services.
