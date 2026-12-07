# HD memory

- 2026-12-07T09:31:23.067Z, Chromium 159.0.8154.6 headless, a fresh browser per document, GPU preset `hardware`, library /bench/browser/builds/mem2/index.js, renderer forced to canvas2d, idle 2000 ms, final idle 6000 ms. MiB above the blank editor, after 3 forced GCs. Buffers: ArrayBuffer backing stores; GPU: the GPU process's dedicated video memory; Renderer: private bytes of the renderer processes (Windows counters; "-" where unavailable).

| Document | Renderer | Cel data | Heap after open | Buffers after open | after a stroke | after a frame step | after idle | after a visibility toggle | after a final idle | GPU after open | after a frame step | after idle | after a toggle | after a final idle | Renderer after open | after idle |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1920x1080, 8 layer(s), 2 frame(s) | canvas2d | 126.6 | 0.4 | 150.3 | 150.7 | 142.8 | 142.8 | 142.8 | 142.8 | 61.5 | 74.8 | 74.8 | 75.6 | 75.6 | 159.3 | 151.3 |
| 3840x2160, 8 layer(s), 1 frame(s) | canvas2d | 253.1 | 0.3 | 316.4 | 317.2 | - | - | 317.2 | 285.6 | 70 | - | - | 83.9 | 83.9 | 323.5 | 326.2 |
| 3840x2160, 8 layer(s), 2 frame(s) | canvas2d | 506.3 | 0.5 | 601.2 | 602 | 570.3 | 570.3 | 570.3 | 570.3 | 79.2 | 92.6 | 92.6 | 99.1 | 99.1 | 612 | 581 |
