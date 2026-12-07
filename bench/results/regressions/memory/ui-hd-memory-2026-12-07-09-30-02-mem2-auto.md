# HD memory

- 2026-12-07T09:30:02.354Z, Chromium 159.0.8154.6 headless, a fresh browser per document, GPU preset `hardware`, library /bench/browser/builds/mem2/index.js, idle 2000 ms, final idle 6000 ms. MiB above the blank editor, after 3 forced GCs. Buffers: ArrayBuffer backing stores; GPU: the GPU process's dedicated video memory; Renderer: private bytes of the renderer processes (Windows counters; "-" where unavailable).

| Document | Renderer | Cel data | Heap after open | Buffers after open | after a stroke | after a frame step | after idle | after a visibility toggle | after a final idle | GPU after open | after a frame step | after idle | after a toggle | after a final idle | Renderer after open | after idle |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1920x1080, 8 layer(s), 2 frame(s) | webgl2 | 126.6 | 0.4 | 150.3 | 150.7 | 142.8 | 142.8 | 142.8 | 142.8 | 90.6 | 104 | 104 | 104.9 | 104.9 | 157.4 | 150 |
| 3840x2160, 8 layer(s), 1 frame(s) | webgl2 | 253.1 | 0.3 | 316.4 | 317.2 | - | - | 317.2 | 285.6 | 123.1 | - | - | 137.3 | 137.3 | 322.3 | 324.8 |
| 3840x2160, 8 layer(s), 2 frame(s) | webgl2 | 506.3 | 0.4 | 601.2 | 602 | 570.3 | 570.3 | 570.3 | 570.3 | 138 | 153.1 | 153.1 | 154.1 | 154.1 | 593.9 | 563.4 |
