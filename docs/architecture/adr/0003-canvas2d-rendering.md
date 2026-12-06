# ADR-0003: Canvas 2D with a JS compositor and integer device-pixel zoom

Status: accepted, 2026-11-22. Display parts superseded by [ADR-0009](0009-render-backends.md) (WebGL 2 by default, Canvas 2D fallback); the JS compositor, zoom levels and export bytes stand.

**Problem.** Pixels must be crisp at every zoom and DPR, strokes must feel instant, and output must be byte-identical across browsers.

**Alternatives.** (a) Canvas 2D, JS straight-alpha compositor into one 1× `ImageData`, nearest-neighbour blit; (b) Canvas 2D with one canvas per layer composited by `drawImage` + `globalAlpha`; (c) WebGL 2 textures + shader; (d) WebGPU; (e) WASM compositor.

**Evidence** (`docs/performance/results-*.json`, Playwright, 2026-11-22):

| | Chromium | Firefox | WebKit |
|---|---|---|---|
| Dirty 32² recomposite, 1024²×8 layers | 0.1 ms | <1 ms | <1 ms |
| Full recomposite 256²×8 | 3.3 ms | 6 ms | — |
| Full recomposite 1024²×8 (noise, 50% translucent) | 48 ms | 87 ms | 111 ms |
| Frame interval while stroking 1024²×8, p50 / p95 | 16.6 / 21.9 ms | 17 / 27 ms | n/a (headless throttles rAF) |

WebGPU is not default-on across Firefox/Linux/Intel Mac (technology-comparison.md). (b) premultiplies alpha in the browser, so translucent results differ by browser and from exports. WASM would speed the full recomposite but adds a build target for a cost users meet only on frame/visibility switches of very large documents.

**Decision.** (a). Zoom levels are integers in **device** pixels (1, 2, 3, 4, 5, 6, 8, …, 128; ½, ¼, ⅛ below 1) and pan is rounded to device pixels, so every document pixel has the same size. Overlays are drawn in screen space.

**Trade-off accepted.** Full recomposites of very large, translucent, many-layer documents exceed one frame (48–111 ms). Typical pixel art (≤256², ≤8 layers) recomposites in 3–6 ms.

**Revisit when** documents ≥1024² with many layers become a target use case: first add an opaque fast path and per-layer cached "below/above active layer" composites; then try (c).

**Update, 6 December 2026.** HD and 4K documents became a target. The first step is done without changing any output byte: exact inlined kernels with opaque and transparent fast paths, a display `Compositor` with tile summaries and a below-active cache, and time-sliced full recomposites in the viewport. An "above active" cache was not built: source-over in floating point is not associative, so layers above the active one cannot be pre-flattened exactly; opaque tiles above the active layer give the exact part of that win. Measurements and trade-offs: [compositor performance](../../performance/compositor.md).
