# HD memory

- 2026-12-07T09:24:42.802Z, Chromium 159.0.8154.6 headless, a fresh browser per document, GPU preset `hardware`, library /bench/browser/builds/final/index.js, idle 2000 ms, final idle 6000 ms. MiB above the blank editor, after 3 forced GCs. Buffers: ArrayBuffer backing stores; GPU: the GPU process's dedicated video memory; Renderer: private bytes of the renderer processes (Windows counters; "-" where unavailable).

| Document | Renderer | Cel data | Heap after open | Buffers after open | after a stroke | after a frame step | after idle | after a visibility toggle | after a final idle | GPU after open | after a frame step | after idle | after a toggle | after a final idle | Renderer after open | after idle |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1920x1080, 8 layer(s), 2 frame(s) | webgl2 | 126.6 | 0.6 | 150.3 | 150.7 | 150.7 | 150.7 | 150.7 | 150.7 | 90.6 | 105.7 | 105.7 | 106.7 | 106.7 | 157.9 | 159.6 |
| 3840x2160, 8 layer(s), 1 frame(s) | webgl2 | 253.1 | 0.3 | 316.4 | 317.2 | - | - | 317.2 | 317.2 | 123 | - | - | 136.7 | 136.7 | 323 | 325.1 |
| 3840x2160, 8 layer(s), 2 frame(s) | webgl2 | 506.3 | 0.5 | 601.2 | 602 | 602 | 602 | 602 | 602 | 137.8 | 151.4 | 151.4 | 152.3 | 152.3 | 592.3 | 592.7 |
