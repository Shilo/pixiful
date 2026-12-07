# HD memory

- 2026-12-07T15:37:12.983Z, Chromium 159.0.8154.6 headless, a fresh browser per document, GPU preset `hardware`, library /bench/browser/builds/final/index.js, renderer forced to canvas2d, idle 2000 ms, final idle 6000 ms. MiB above the blank editor, after 3 forced GCs. Buffers: ArrayBuffer backing stores; GPU: the GPU process's dedicated video memory; Renderer: private bytes of the renderer processes (Windows counters; "-" where unavailable).

| Document | Renderer | Cel data | Heap after open | Buffers after open | after a stroke | after a frame step | after idle | after a visibility toggle | after a final idle | GPU after open | after a frame step | after idle | after a toggle | after a final idle | Renderer after open | after idle |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1920x1080, 8 layer(s), 2 frame(s) | canvas2d | 126.6 | 0.4 | 150.3 | 150.7 | 150.7 | 150.7 | 150.7 | 150.7 | 61.4 | 74.6 | 74.6 | 75.5 | 75.5 | 158.5 | 159 |
| 3840x2160, 8 layer(s), 1 frame(s) | canvas2d | 253.1 | 0.3 | 316.4 | 317.2 | - | - | 317.2 | 317.2 | 70 | - | - | 84.1 | 84.1 | 323.2 | 325.9 |
| 3840x2160, 8 layer(s), 2 frame(s) | canvas2d | 506.3 | 0.5 | 601.2 | 602 | 602 | 602 | 602 | 602 | 84.9 | 98.1 | 98.1 | 99 | 99 | 611.8 | 612.1 |
