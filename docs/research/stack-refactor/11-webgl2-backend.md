# WebGL 2 backend in the real editor

6 December 2026. This compares the WebGL 2 display backend ([ADR-0009](../../architecture/adr/0009-render-backends.md)) with the Canvas 2D backend ([10](10-render-seam.md)) inside the real editor. The comparison covers documents at HD and 4K. It follows the isolated benchmarks in [05](05-render-benchmarks.md) and the decision in [08](08-decision.md) and [14](14-challenge-round2.md).

## Method

- **Harness.** `bench/browser` ([04](04-benchmark-methodology.md)), with the scenario `ui-vp-backend` and the variant `ui/vp-backend?renderer=canvas2d|webgl2`. The variant sets the `pixiful-renderer` override before the editor mounts. It fails if the editor reports a different `data-renderer`.
- **Browser and machine.**
  - Chromium 159, headless, with `--gpu hardware` (ANGLE D3D11, RTX 3070 Ti). Viewport 1440 × 900 at DPR 1.
  - CPU throttle 1× and 4×.
  - Five interleaved rounds, with a fresh page per variant run.
  - The machine was shared: the host CPU was 34–57% busy, including the browser under test.
- **Documents.** Full-coverage HD (1920 × 1080) and 4K (3840 × 2160) documents at fit zoom.
- **Stroke, overlay, pan and zoom.**
  - One change per animation frame: a pencil segment over the existing image, an overlay-only frame (an ants tick or hover), a 7 px pan, or one zoom step.
  - A sample is the **main-thread work of that frame**: from a rAF callback registered before the viewport's to a task after the frame. That includes input, the viewport draw, style, layout and the paint record.
  - GPU work runs asynchronously and is not in the sample, because the editor never waits for the GPU. For the cost of presenting a frame on the GPU, see 05: about 2× faster with WebGL 2 at fit, 8 of 8 rounds.
  - Each sample covers 1 layer, with 900 samples per variant.
- **Frame switch and open.**
  - Frame switch: the next animation frame of a 4-layer, 2-frame document. Open: `adoptDocument` of a second document that was already built. That is the path a re-inserted element takes.
  - A sample is the wall time until no time-sliced recomposite is pending and one more frame was presented.
- **Verdicts.** Holm-adjusted Mann-Whitney and a bootstrap CI of the median ratio, as in 04. Ratios are webgl2 / canvas2d; below 1 is faster.

Raw results: `bench/results/ui-vp-backend-2026-12-06-*`.

## Results

Median ms per sample, canvas2d → webgl2. Each ratio has its 95% CI and the number of rounds in which webgl2 was faster.

### Per-frame main-thread work

| Case | CPU 1× | CPU 4× |
| --- | --- | --- |
| HD stroke | 0.397 → 0.390 (0.98 [0.92, 1.04], 4/5) | 1.64 → 1.62 (0.99 [0.82, 1.10], 3/5) |
| HD overlay | 0.190 → 0.170 (0.90 [0.82, 0.97], 4/5) | 0.815 → 0.790 (0.97 [0.81, 0.99], 4/5) |
| HD pan | 0.200 → 0.180 (0.90 [0.86, 0.95], 5/5) | 0.740 → 0.655 (0.89 [0.81, 1.00], 4/5) |
| HD zoom | 0.700 → 0.700 (1.00 [0.97, 1.07], 4/5) | 2.83 → 2.84 (1.00 [0.88, 1.15], 2/5) |
| 4K stroke | 0.480 → 0.410 (0.85 [0.78, 0.96], 5/5); p95 1.12 → 0.855 | 2.03 → 1.83 (0.90 [0.81, 0.99], 4/5); p95 7.62 → 6.77 |
| 4K overlay | 0.215 → 0.190 (0.88 [0.84, 0.95], 4/5) | 0.805 → 0.795 (0.99 [0.92, 1.15], 3/5) |
| 4K pan | 0.215 → 0.195 (0.91 [0.89, 0.93], 5/5) | 0.805 → 0.795 (0.99 [0.83, 1.25], 2/5); p95 2.44 → 1.91 |
| 4K zoom | 0.585 → 0.575 (0.98 [0.95, 1.02], 3/5) | 3.24 → 3.05 (0.94 [0.88, 0.99], 5/5) |

No comparison was significant after Holm correction. Every point estimate is at or below 1, and most rounds go to WebGL 2. The CPU cost per frame is **the same or slightly lower** with WebGL 2. The largest gain is on 4K strokes (0.85×, 5/5 rounds at 1×), where Canvas 2D scales the whole artwork with `drawImage` every frame.

Both backends stay far inside a 60 Hz budget: the highest median is 3.2 ms, at 4K zoom with 4× throttle.

### Frame switch and open (4 layers, 2 frames)

| Case | CPU 1× | CPU 4× |
| --- | --- | --- |
| HD frame switch | 113.4 → 104.8 (0.92 [0.88, 0.98], 3/5) | 312.2 → 293.4 (0.94 [0.92, 0.96], 5/5, **faster**) |
| HD open | 113.1 → 113.9 (1.01 [1.00, 1.01], equivalent) | 403.2 → 399.1 (0.99 [0.92, 1.04], 3/5) |
| 4K frame switch | 297.9 → 297.8 (1.00 [1.00, 1.00], equivalent) | 1552 → 1430 (0.92 [0.87, 0.94], 5/5) |
| 4K open | 302.3 → 296.5 (0.98 [0.95, 1.01], 5/5) | 1428 → 1636 (1.15 [0.96, 1.50], 1/5) |

These wall times come from the JS composite, not from the display. Both backends run the same time-sliced recomposite. Each slice takes 60% of the measured rAF interval, which is about 10 ms at 60 Hz (`sliceBudget`). The old picture stays on screen until the composite is done.

- At 1×, frame switch and open take the same time with either backend. That supports what 05 found: the cost at 4K is compositing.
- At 4×, a WebGL 2 frame switch was 6–8% faster in every round. The cause was not isolated. The likely cause is the cheaper per-frame draw while slices are pending, but that was not checked.
- The 4K open at 4× was noisy (CI 0.96 to 1.50, 1 of 5 rounds) and is not evidence either way. Re-measure it on a quiet machine before relying on it.

## Not measured here

- **GPU time per frame.** It is not part of these samples. Use 05's synced present numbers.
- **Other machines.** Phones, integrated GPUs and other browsers were not benchmarked. In auto mode, Firefox and WebKit pick WebGL 2 in the headless e2e probe. Chromium on SwiftShader (headless without `--gpu hardware`) is refused for auto and runs Canvas 2D.
- **Cold start.** Creating the context and compiling the program costs about 6 ms extra at mount (05, cold page). That cost was not re-measured in the editor.

## Accuracy at fractional zoom

At fractional zoom the GPU path maps device pixels to art pixels with the hit-testing formula, `floor((i + 0.5 - pan) / zoom)`, through a lookup texture. That makes it **more accurate than Canvas 2D**, whose scaled `drawImage` can sample the neighboring texel at a device pixel whose center falls exactly on a texel edge (10, K1). The two backends therefore differ at fractional zoom by design.

- At integer zoom, opaque pixels are byte-identical.
- At fractional zoom, `test/e2e/render-backends.spec.ts` asserts the exact mapping at DPR 1, 1.5 and 2.
