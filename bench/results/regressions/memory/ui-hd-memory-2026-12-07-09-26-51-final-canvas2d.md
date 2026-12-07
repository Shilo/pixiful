# HD memory

- 2026-12-07T09:26:51.006Z, Chromium 159.0.8154.6 headless, a fresh browser per document, GPU preset `hardware`, library /bench/browser/builds/final/index.js, renderer forced to canvas2d, idle 2000 ms, final idle 6000 ms. MiB above the blank editor, after 3 forced GCs. Buffers: ArrayBuffer backing stores; GPU: the GPU process's dedicated video memory; Renderer: private bytes of the renderer processes (Windows counters; "-" where unavailable).

| Document | Renderer | Cel data | Heap after open | Buffers after open | after a stroke | after a frame step | after idle | after a visibility toggle | after a final idle | GPU after open | after a frame step | after idle | after a toggle | after a final idle | Renderer after open | after idle |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1920x1080, 8 layer(s), 2 frame(s) | canvas2d | 126.6 | 0.5 | 150.3 | 150.7 | 150.7 | 150.7 | 150.7 | 150.7 | 61.3 | 74.8 | 74.8 | 75.7 | 75.7 | 159.2 | 160.3 |
| 3840x2160, 8 layer(s), 1 frame(s) | canvas2d | 253.1 | 0.3 | 316.4 | 317.2 | - | - | 317.2 | 317.2 | 64.3 | - | - | 78.3 | 78.3 | 323.4 | 327.6 |
| 3840x2160, 8 layer(s), 2 frame(s) | canvas2d | 506.3 | 0.4 | 601.2 | 602 | 602 | 602 | 602 | 602 | 84.9 | 98.1 | 98.1 | 99 | 99 | 594.3 | 595.2 |
