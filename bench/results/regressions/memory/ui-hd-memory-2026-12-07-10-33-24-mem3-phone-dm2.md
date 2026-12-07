# HD memory

- 2026-12-07T10:33:24.783Z, Chromium 159.0.8154.6 headless, a fresh browser per document, GPU preset `hardware`, library /bench/browser/builds/mem3/index.js, navigator.deviceMemory 2, phone screen 390x844 at DPR 3, idle 2000 ms, final idle 6000 ms. MiB above the blank editor, after 3 forced GCs. Buffers: ArrayBuffer backing stores; GPU: the GPU process's dedicated video memory; Renderer: private bytes of the renderer processes (Windows counters; "-" where unavailable).

| Document | Renderer | Cel data | Heap after open | Buffers after open | after a stroke | after a frame step | after idle | after a visibility toggle | after a final idle | GPU after open | after a frame step | after idle | after a toggle | after a final idle | Renderer after open | after idle |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1920x1080, 8 layer(s), 2 frame(s) | webgl2 | 126.6 | 0.4 | 150.3 | 150.7 | 142.8 | 142.8 | 142.8 | 142.8 | 57.6 | 69.3 | 69.3 | 69.3 | 69.3 | 156.6 | 150.1 |
| 3840x2160, 8 layer(s), 2 frame(s) | webgl2 | 506.3 | 0.3 | 537.9 | 538.7 | 538.7 | 538.7 | 538.7 | 538.7 | 105.4 | 116.9 | 116.9 | 117 | 117 | 544.2 | 546.4 |
