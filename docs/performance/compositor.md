# Compositor performance

Measured 6 December 2026 for HD (1920 × 1080) and 4K (3840 × 2160) documents. Every optimization keeps the output byte-identical to the compositor before this work: `test/reference/composite-reference.ts` is a frozen copy of it, and the tests below compare against it.

## What changed

1. **Exact kernels** (`src/core/composite.ts`, used by `PixelDocument.composite`, so exports and thumbnails benefit too):
   - `blendOver` is inlined with the same floating-point operations in the same order, with per-alpha terms from tables built once per opacity.
   - `Math.round(x)` becomes `(x + 0.5) | 0`, except for x = 0.49999999999999994, the one non-negative double where they differ. This is about twice as fast in V8, and a unit test checks it against `Math.round`.
   - A source with effective alpha 1 is copied. Over a transparent backdrop, the source keeps its color and takes its alpha from a table. Over an opaque backdrop, the division by the result alpha is dropped for every source alpha where that alpha is exactly 1.
   - Transparent runs are skipped eight pixels per test. The bottom layer is written without clearing first.
   - Blend-mode layers skip the blend function over a transparent backdrop, where Aseprite's modes reduce to `blendNormal`. `merge` in `blend.ts` no longer allocates arrays per pixel.
2. **Display `Compositor`** (`src/core/compositor.ts`, used by the viewport). It is internal and not exported from `./core`. It keeps two caches:
   - **Tile summaries.** Each cel's 64 × 64 tiles are marked empty, opaque or mixed. Empty tiles are skipped. An opaque tile of a normal layer at full opacity hides everything below it.
   - **Below-active composite.** The composite of the layers under the active layer is kept per tile, so strokes and large dirty rectangles fold only the active layer and the layers above it. Showing, hiding or changing the opacity of a layer above the active one also keeps this cache.

   Pixel events invalidate exactly the tiles they touch. Appearance changes are caught by comparing the layer stack. Any other structural change clears both caches. Like the viewport, the `Compositor` relies on document events, so `PixelDocument.composite` remains the path for exports.
3. **Time-sliced full recomposites** (`src/ui/render/frame-source.ts`). A full recomposite runs in 64-row bands for 60% of the measured frame interval per animation frame, between 3 and 12 ms. The previous picture stays on screen until the new one is complete, so frames never tear, and a newly opened document appears band by band. Any complete picture counts as the previous one: a host display picture or a playback frame shown before the first recomposite finished is kept too. Playback still composites each frame whole, because a frame spread over several animation frames would never finish before the next one starts. For the same reason, a recomposite that interrupts one that already ran for a frame (frames stepped faster than they composite, such as holding the next-frame key) finishes in that frame. With onion skin on, the recomposite also composites the onion neighbours, and the artwork and its onion reach the screen together. A change to another frame only rebuilds the onion, not the artwork.

**Not done:** an "above active" composite cache. Source-over in floating point is not associative, so the layers above the active one cannot be flattened in advance without changing bytes. The opaque-tile cover provides the exact part of that win.

## Results

Run with `node bench/composite/node.mjs` and `node bench/composite/browser.mjs [--cpu-throttle 4]` (options: `--sizes`, `--layers`, `--contents`, `--budget`, `--out`). Before and after runs interleave in one process, so their ratio is robust to load. The machine was shared with other benchmarks, so absolute numbers vary by about ±30% between runs.

Contents:
- **noise**: ADR-0003's worst case. Every pixel of every layer is random, and half are translucent.
- **mixed**: an opaque photo, then layers of opaque and translucent shapes covering about a third of the canvas, some at 75% opacity.
- **sparse**: the photo plus one 64 × 64 sprite per layer.
- **blend**: like mixed, with the upper layers in Aseprite blend modes.

Implementations:
- **Before**: the reference.
- **After**: `doc.composite`.
- **Tiles**: the `Compositor` with warm summaries, as after a frame switch.
- **Tiles + below**: the `Compositor` with the middle layer active and both caches warm, as during strokes and visibility changes above the active layer.
- **Cold**: a new `Compositor`, as when a document opens. It costs within about 10% of **After**, but up to 1.5× on sparse documents, because it reads every tile once to build the summaries.

Chromium 159, headless, 1× CPU, 8 layers, median / p95 ms:

| Size | Content | Composite | Before | After | Tiles | Tiles + below |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 1920×1080 | noise | full | 425 / 426 | 196 / 197 | 204 / 206 | 106 / 107 |
| 1920×1080 | mixed | full | 129 / 131 | 51 / 55 | 42 / 44 | 28 / 30 |
| 1920×1080 | sparse | full | 28 / 29 | 16 / 17 | 5.1 / 5.3 | 3.9 / 4.4 |
| 1920×1080 | blend | full | 343 / 432 | 51 / 53 | 42 / 44 | 28 / 29 |
| 1920×1080 | mixed | dirty 512² | 12.8 / 13.1 | 5.5 / 5.9 | 4.3 / 4.5 | 3.0 / 3.2 |
| 3840×2160 | noise | full | 1517 / 1645 | 746 / 771 | 776 / 803 | 397 / 414 |
| 3840×2160 | mixed | full | 354 / 497 | 109 / 188 | 78 / 140 | 54 / 94 |
| 3840×2160 | sparse | full | 110 / 114 | 58 / 65 | 19 / 20 | 15 / 16 |
| 3840×2160 | blend | full | 1251 / 1420 | 188 / 189 | 140 / 140 | 93 / 93 |
| 3840×2160 | mixed | dirty 512² | 18.7 / 19.1 | 6.9 / 7.2 | 5.6 / 5.7 | 2.8 / 2.9 |
| 3840×2160 | noise | dirty 64² | 0.7 / 0.8 | 0.4 / 0.4 | 0.4 / 0.4 | 0.2 / 0.3 |

Chromium at 4× CPU throttling (a mid-range phone), 8 layers, full composite, median / p95 ms:

| Size | Content | Before | After | Tiles | Tiles + below |
| --- | --- | ---: | ---: | ---: | ---: |
| 1920×1080 | mixed | 346 / 570 | 225 / 249 | 177 / 211 | 109 / 143 |
| 1920×1080 | sparse | 105 / 116 | 67 / 82 | 21 / 26 | 19 / 21 |
| 1920×1080 | blend | 1857 / 2061 | 235 / 249 | 197 / 200 | 133 / 164 |
| 3840×2160 | mixed | 2770 / 3055 | 848 / 1089 | 636 / 713 | 476 / 495 |
| 3840×2160 | sparse | 255 / 290 | 109 / 117 | 32 / 37 | 39 / 44 |
| 3840×2160 | blend | 4066 / 4604 | 528 / 578 | 396 / 414 | 253 / 326 |

In Node 25 (V8), the speedups are similar or larger: 4K × 8 mixed went from 436 to 96 ms (49 ms with both caches warm), and 4K × 8 blend from 1226 to 121 ms.

## Trade-offs

- **Full passes still exceed a frame.** At 4K, many translucent layers still take more than 50 ms per full pass on a throttled CPU, and dense content is bound by real per-pixel blending. Time slicing keeps input and animation responsive: in `test/e2e/large-document.spec.ts` at 4× throttling, the longest frame during a 4K × 4 recomposite is 33 to 50 ms, against about 330 ms unsliced. The cost is latency. The new picture appears after the whole pass, a little later than a blocking pass would deliver it, and an opened document appears band by band.
- **Memory.** The below-active cache holds one document-sized buffer (33 MiB at 4K), allocated only when there are visible layers below the active one. The display keeps it only while the document is being edited: the opening recomposite and every edit keep it for 5 s more (`FrameSource.BELOW_KEEP_MS`; a stroke held down keeps it too), and after that it is released and full recomposites skip it until the next edit rebuilds it tile by tile. It is also freed when nothing lies below the active layer, during playback (no active layer), after a step to a prefetched frame (it holds the frame left behind), on a hidden page or a stage with no size (`Compositor.releaseBelow`), with the viewport when the editor is disconnected, and never built for a frame larger than the device's cache budget (`cacheBudget`, from `navigator.deviceMemory`). Measured trade-offs: [18](../research/stack-refactor/18-before-after.md), "Regression fixes". Idle prefetch of neighbouring frames composites through `compositeAside`, which uses the tile summaries but neither reads nor frees the below-active cache of the displayed frame. Tile summaries use 1 byte per tile per cel. The per-opacity tables are 4 KiB each, at most 64 of them.
- **Size changes.** Crop, resize and their undo reallocate the composite, so a large document reappears band by band, like a newly opened one. Keeping the old picture would mean showing it at the wrong size and position, because the view refits to the new size, so this is accepted.
- **Remaining.** Faster exact kernels for translucent pixels over translucent backdrops (still three divisions per pixel), a kernel path for Merge Down (its hidden blend-mode layer at opacity 0 differs from compositing, so it still uses the per-pixel fold), and device measurements on real phones.
