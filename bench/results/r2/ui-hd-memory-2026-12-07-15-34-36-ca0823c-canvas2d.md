# HD memory

- 2026-12-07T15:34:36.558Z, Chromium 159.0.8154.6 headless, a fresh browser per document, GPU preset `hardware`, library /bench/browser/builds/ca0823c/index.js, renderer forced to canvas2d, idle 2000 ms, final idle 6000 ms. MiB above the blank editor, after 3 forced GCs. Buffers: ArrayBuffer backing stores; GPU: the GPU process's dedicated video memory; Renderer: private bytes of the renderer processes (Windows counters; "-" where unavailable).

| Document | Renderer | Cel data | Heap after open | Buffers after open | after a stroke | after a frame step | after idle | after a visibility toggle | after a final idle | GPU after open | after a frame step | after idle | after a toggle | after a final idle | Renderer after open | after idle |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1920x1080, 8 layer(s), 2 frame(s) | unset | 126.6 | 0.2 | 134.5 | 134.9 | 134.9 | 134.9 | 134.9 | 134.9 | 55.9 | 70.2 | 70.2 | 71.1 | 71.1 | 141.1 | 143.6 |
| 3840x2160, 8 layer(s), 1 frame(s) | unset | 253.1 | 0.2 | 284.8 | 285.5 | - | - | 285.5 | 285.5 | 64.3 | - | - | 78.7 | 78.7 | 290.9 | 294.2 |
| 3840x2160, 8 layer(s), 2 frame(s) | unset | 506.3 | 0.2 | 537.9 | 538.7 | 538.7 | 538.7 | 538.7 | 538.7 | 79.3 | 93.4 | 93.4 | 94.4 | 94.4 | 545.8 | 549 |
