# HD memory

- 2026-12-07T08:38:48.426Z, Chromium 159.0.8154.6 headless, a fresh browser per document, GPU preset `hardware`, library /bench/browser/builds/final/index.js. MiB above the blank editor, after 3 forced GCs. Buffers: ArrayBuffer backing stores; GPU: the GPU process's dedicated video memory; Renderer: private bytes of the renderer processes (Windows counters; "-" where unavailable).

| Document | Renderer | Cel data | Heap after open | Buffers after open | after a stroke | after a frame step | after idle | after a visibility toggle | GPU after open | after a frame step | after idle | after a toggle | Renderer after open | after idle |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1920x1080, 8 layer(s), 2 frame(s) | webgl2 | 126.6 | 0.4 | 150.3 | 150.7 | 150.7 | 150.7 | 150.7 | 90.6 | 103.7 | 103.7 | 104.6 | 156.7 | 158.3 |
| 3840x2160, 8 layer(s), 1 frame(s) | webgl2 | 253.1 | 0.3 | 316.4 | 317.2 | - | - | 317.2 | 123.1 | - | - | 137.2 | 322.6 | 324.6 |
| 3840x2160, 8 layer(s), 2 frame(s) | webgl2 | 506.3 | 0.5 | 601.2 | 602 | 602 | 602 | 602 | 137.8 | 151.5 | 151.5 | 152.4 | 610.8 | 611.5 |
