# HD memory

- 2026-12-07T08:39:50.607Z, Chromium 159.0.8154.6 headless, a fresh browser per document, GPU preset `hardware`, library /bench/browser/builds/final/index.js, renderer forced to canvas2d. MiB above the blank editor, after 3 forced GCs. Buffers: ArrayBuffer backing stores; GPU: the GPU process's dedicated video memory; Renderer: private bytes of the renderer processes (Windows counters; "-" where unavailable).

| Document | Renderer | Cel data | Heap after open | Buffers after open | after a stroke | after a frame step | after idle | after a visibility toggle | GPU after open | after a frame step | after idle | after a toggle | Renderer after open | after idle |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1920x1080, 8 layer(s), 2 frame(s) | canvas2d | 126.6 | 0.5 | 150.3 | 150.7 | 150.7 | 150.7 | 150.7 | 61.5 | 74.6 | 74.6 | 75.5 | 158.5 | 159.1 |
| 3840x2160, 8 layer(s), 1 frame(s) | canvas2d | 253.1 | 0.3 | 316.4 | 317.2 | - | - | 317.2 | 70 | - | - | 81.9 | 323.5 | 325.4 |
| 3840x2160, 8 layer(s), 2 frame(s) | canvas2d | 506.3 | 0.5 | 601.2 | 602 | 602 | 602 | 602 | 85 | 98.1 | 98.1 | 99 | 611.5 | 611.8 |
