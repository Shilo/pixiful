# Render backends: WebGPU, WebGL 2, WebGL 1 and Canvas 2D

6 December 2026. This is research for the stack refactor, not a decision. It answers the owner's proposal of a swappable render backend with a fallback chain that starts at WebGPU, then WebGL 2, maybe WebGL 1, then Canvas 2D. It builds on [ADR-0003](../../architecture/adr/0003-canvas2d-rendering.md), [the technology comparison](../technology-comparison.md) and [the performance budget](../../performance/performance-budget.md).

Status labels: **measured** means run on this workstation for this report. **Cited** means taken from the linked primary source. **Unverified** means it comes from secondary reports or reasoning and needs a check before anyone relies on it.

## Recommendation in one paragraph

Add the backend abstraction, but ship **two** backends: **WebGL 2 as the default display backend and Canvas 2D as the always-available fallback and test reference**. Do not ship WebGL 1. Do not put WebGPU first. Keep WebGPU as a later, opt-in third backend that is worth building only when one of two things happens. The first is GPU layer compositing or compute effects arriving. The second is many editors per page hitting the WebGL context cap. For this workload (one full-screen triangle and two or three textures), WebGPU costs roughly 100 to 250 ms more to start than WebGL 2. It reaches fewer users, cannot run in the current Playwright matrix, and makes construction asynchronous. In exchange, it gives no measurable per-frame benefit. Keep the JS compositor as the single source of truth for every pixel that leaves the editor. GPU compositing can be made bit-exact only if the reference compositor switches to integer math. That is a separate decision with export consequences (see [Exactness](#5-exactness-can-the-gpu-match-the-js-compositor)).

Before any of this, note what a GPU backend does **not** fix. The slow cases in ADR-0003 are the JS recomposites (48 to 111 ms for 1024² × 8 translucent layers), not the display blit. A WebGL 2 display backend speeds up the per-frame underlay: the checker drawn with many `fillRect` calls, the pixel grid at up to (W/z + H/z) `fillRect` calls, and a 36-device-pixel `shadowBlur` repainted on every frame. The "below/above active layer" composite cache from ADR-0003 is still the first fix for large documents, whichever backend wins.

## 1. Support matrix, late 2026

### WebGPU

| Platform | Chrome / Edge | Firefox | Safari | Source |
|---|---|---|---|---|
| Windows x64 | 113+ | 141+ | — | [gpuweb Implementation Status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status) (last edited 2 October 2026) |
| Windows ARM64 | Behind a flag | Unverified | — | same |
| macOS Apple Silicon | 113+ | 145+ on macOS 26, 147+ on all macOS | 26+ | same; [WebKit Safari 26](https://webkit.org/blog/17333/webkit-features-for-safari-26-0/) |
| macOS Intel | 113+ | **Nightly only** | 26+ | same |
| ChromeOS | 113+ | — | — | same |
| Linux | Intel Gen12+ from 144; NVIDIA 535.183.01+ on **Wayland** from 147; AMD and others behind flags | **Nightly only** ("expects to ship in 2026"; the [ESR 153 notes](https://www.firefox.com/en-US/firefox/153.0esr/releasenotes/) list Windows and Apple Silicon only) | — | same; [Chrome 144](https://developer.chrome.com/blog/new-in-webgpu-144), [Chrome 147–148](https://developer.chrome.com/blog/new-in-webgpu-147-148) |
| Android | 121+ on Android 12+ with ARM, Qualcomm or Intel GPUs; Imagination on Android 16+ from 139; **Samsung Xclipse TBD**; compatibility mode on OpenGL ES 3.1 is opt-in from 146 | Off by default (flag in Beta/Nightly) | — | same; [Chrome 146](https://developer.chrome.com/blog/new-in-webgpu-146) |
| iOS / iPadOS | WebKit only | WebKit only | 26+ | same |
| Samsung Internet | MDN BCD lists 121 because it mirrors Chrome Android. **Unverified** on Xclipse devices, which Chrome itself lists as TBD | | | [MDN BCD](https://github.com/mdn/browser-compat-data/blob/main/api/HTMLCanvasElement.json) |
| Android WebView | MDN BCD lists 121 (a mirror). Compatibility mode was planned to ship on WebView at 146 according to the intent. **Unverified** | | | [Intent to Ship: compatibility mode](https://groups.google.com/a/chromium.org/g/blink-dev/c/N3RlLGCOTJ4) |
| WKWebView (iOS/macOS apps, Tauri on Apple) | Follows the Safari default from 26. An Apple engineer said so on the forums; this is not a release note | | | [Apple forum thread](https://developer.apple.com/forums/thread/770862) |
| Electron | Bundled Chromium, so the Chrome row for each OS applies | | | Reasoning |
| Tauri on Linux (WebKitGTK) | **No evidence** that WebGPU is enabled. An open-source WebKit build flag landed in January 2026; GTK `navigator.gpu` was null as of the last report | | | [Tauri Linux graphics](https://v2.tauri.app/develop/debug/linux-graphics/), [WebKit bug 306223](https://bugs.webkit.org/show_bug.cgi?id=306223) |

Every engine also requires a secure context, and `requestAdapter()` can return `null` even when `navigator.gpu` exists. Causes include a blocklisted GPU, a crashed GPU process, or no matching adapter ([Chrome troubleshooting](https://developer.chrome.com/docs/web-platform/webgpu/troubleshooting-tips)). Recent API churn also matters for any WebGPU code. `isFallbackAdapter` moved to `adapter.info` and was removed from the adapter (Chrome 136–140), and a second `requestDevice()` on the same adapter now rejects (Chrome 140) ([Chrome 155–156 index](https://developer.chrome.com/blog/new-in-webgpu-155-156)). A WebKit bug reports canvas flicker with WebGPU on iOS 26.2, and the reporter **disabled WebGPU on iOS** in response ([WebKit bug 301627](https://bugs.webkit.org/show_bug.cgi?id=301627)).

**Summary:** WebGPU is the default on Windows, macOS and ChromeOS in Chromium, in Safari 26 everywhere, and in Firefox on Windows and Apple Silicon. It is **not** a default on Firefox Linux, Firefox Android, Firefox on Intel Macs, most Chrome Linux setups (AMD, X11 NVIDIA, older Intel), Samsung Xclipse, or anything older than Safari 26 and iOS 26. For an embeddable component, the population that *lacks* WebGPU is the population the fallback must serve well anyway.

### WebGL 2, WebGL 1, OffscreenCanvas and Canvas 2D options

From [MDN browser-compat-data](https://github.com/mdn/browser-compat-data/blob/main/api/HTMLCanvasElement.json) (cited):

| Feature | Chrome | Chrome Android / WebView / Samsung | Edge | Firefox | Safari / iOS |
|---|---|---|---|---|---|
| `webgl` | 33 | 33 / 37 / 33 | 79 | 24 | 8 |
| `webgl2` | 56 | 56 | 56 | 51 | 15 |
| `transferControlToOffscreen` | 69 | 69 | 69 | 105 | 16.4 (WebGL 2 in OffscreenCanvas from 17) |
| 2D `desynchronized` | 81 (Windows, ChromeOS) | 75 | 79 | **No** ([bug 1536809](https://bugzilla.mozilla.org/show_bug.cgi?id=1536809)) | 15 |
| 2D `willReadFrequently` | 99 | 99 | 99 | 28 | 18 |
| 2D `colorSpace` | 92 | 92 | 92 | 160, partial and behind a preference | 15.2 |
| WebGL 2 `desynchronized` | 81 | 81 | 79 | No | No ([web-features](https://web-platform-dx.github.io/web-features-explorer/features/webgl2-desynchronized)) |

Pixiful already requires container queries (14 `@container` rules in `src/ui/styles.ts`), which means at least Safari 16, Chrome 105 and Firefox 110. **Every browser that can run Pixiful's UI exposes the WebGL 2 API.** The only WebGL-1-but-not-WebGL-2 cases left are driver or blocklist decisions on individual devices.

### Software rendering and blocklists

- Chrome is removing automatic **SwiftShader** fallback for WebGL. Deprecation started in 130. Experiments from 139 removed it on macOS and Linux and substituted **WARP** on Windows. Opting back in needs `--enable-unsafe-swiftshader` or the temporary enterprise policy ([Intent to Remove](https://groups.google.com/a/chromium.org/g/blink-dev/c/yhFguWS_3pM), [chromedp note](https://chromium.googlesource.com/external/github.com/chromedp/chromedp/+/refs/tags/v0.14.1)). As a result, on a blocklisted GPU `getContext("webgl2")` may now return `null` (macOS, Linux) or a software WARP context (Windows). The exact stable state per OS is **unverified**.
- WebKitGTK masks the renderer string and creates WebGL 2 contexts that are silently software-rasterized ([Tauri](https://v2.tauri.app/develop/debug/linux-graphics/)).
- **Measured:** software WebGL is *slower than Canvas 2D* for this workload. Playwright Chromium 159 headless used SwiftShader. A 1280 × 800 full-screen fragment pass cost 5 to 8 ms per frame, against 0.3 to 0.6 ms for the Canvas 2D blit ([table below](#measurements)). Fragment cost scales with screen pixels, so a 4K stage would cost several times more. The WebGL backend must therefore request `failIfMajorPerformanceCaveat: true` and fall back to Canvas 2D when that fails. Whether Chrome treats WARP as a "major performance caveat" is **unverified**; also check `UNMASKED_RENDERER_WEBGL` for `SwiftShader`, `llvmpipe` and `Basic Render Driver`.

### Headless Playwright (measured, Playwright 1.65.1, Windows 11, RTX 3070 Ti)

| Browser | WebGL | WebGPU |
|---|---|---|
| Chromium 159 headless, default flags | SwiftShader (Vulkan, Subzero) | `requestAdapter()` returns `null` |
| Chromium 159 headless, `--enable-gpu --use-angle=d3d11 --enable-unsafe-webgpu` | ANGLE D3D11 on the NVIDIA GPU | The adapter is found, but **`requestDevice()` throws** "DynamicLib.Open: dxcompiler.dll". Playwright's Chromium build does not ship DXC |
| Edge 158 (`channel: "msedge"`) headless, same flags | ANGLE D3D11 on the NVIDIA GPU | Works |
| Firefox 159 headless | ANGLE D3D11 (renderer string spoofed) | `requestAdapter()` returns `null` |
| WebKit 27.2 (Playwright Windows build) | Works | No `navigator.gpu` |

Chrome documents that headless disables the GPU by default and that Linux needs Vulkan flags plus a real driver ([Chrome headless WebGPU](https://developer.chrome.com/blog/supercharge-web-ai-testing)). On GPU-less Linux CI, expect software WebGL and no WebGPU. **A WebGPU backend cannot be exercised by the current three-browser Playwright matrix.** It would need a branded-channel project with a GPU runner, or real-device runs.

## 2. What the display path actually costs

The display workload per frame is one 1× RGBA composite texture, an optional onion texture, and a full-screen pass that does the following:

1. Fills the bed color outside the artboard.
2. Draws a two-color checker in device pixels, anchored to the document origin.
3. Blends the onion texture at its alpha.
4. Blends the composite texture with a nearest-neighbour lookup.
5. Optionally blends the pixel grid where `(p − pan) mod zoom < 1`.

All of this is about ten lines of shader in each API. The prototypes for this report implemented all five steps.

### Upload

- **WebGL 2:** use `texStorage2D(RGBA8UI)` (or `RGBA8`) plus `texSubImage2D` of the dirty rectangle **directly from the full-width buffer**, with `UNPACK_ROW_LENGTH = width` and `UNPACK_SKIP_PIXELS` and `UNPACK_SKIP_ROWS` set to the rectangle. That is zero JS copies, like `putImageData(img, 0, 0, x, y, w, h)` today. `texelFetch` on an integer texture returns the exact stored bytes, so the texture is a bit-exact mirror of `doc.composite()`.
- **WebGL 1:** has no `UNPACK_ROW_LENGTH`. A dirty rectangle that is narrower than the document needs a JS copy into a scratch buffer, or an upload of full-width rows. It also has no integer textures and no `texelFetch`, so it samples with `NEAREST` at `(floor(p) + 0.5) / size`, which is exact only while the coordinate precision holds (see §7).
- **WebGPU:** `queue.writeTexture` with `offset` and `bytesPerRow = width × 4` (`writeTexture` has no 256-byte row alignment rule, unlike `copyBufferToTexture`). Chrome 144 made `writeBuffer` and `writeTexture` faster ([Chrome 144](https://developer.chrome.com/blog/new-in-webgpu-144)).
- **Premultiplication:** for `ArrayBufferView` uploads, leave `UNPACK_PREMULTIPLY_ALPHA_WEBGL` false (the default) so straight alpha is stored. `UNPACK_COLORSPACE_CONVERSION_WEBGL` only affects DOM image sources, so raw bytes are never color-converted. Integer formats (`RGBA8UI` / `rgba8uint`) sidestep both questions, because they cannot be premultiplied or filtered.
- **Output alpha:** use an opaque drawing buffer (`alpha: false`, or `alphaMode: "opaque"` in WebGPU). The bed covers every pixel, so `premultipliedAlpha` never matters for the screen and the compositor can skip blending the layer. Today's 2D context is already `alpha: false`.

### Measurements

Measured on Windows 11, Intel Core i7-13700K, RTX 3070 Ti, DPR 1, 1280 × 800 canvas. Prototype backends used grid on, onion at 0.3 and zoom 3. Values are medians over 40 to 60 iterations, each followed by a synchronizing readback: `readPixels(1 px)` for GL, `onSubmittedWorkDone` for WebGPU, and `getImageData(1 px)` for 2D. These are **upper bounds on GPU round trips**, not frame costs. The CPU submit time for every GPU backend was ≤ 0.1 ms. Firefox and WebKit timers have 1 ms resolution.

| Config | Backend | Init to first synced frame | Full 256² upload + draw | Full 1024² upload + draw | Dirty 32² upload + draw | Draw only |
|---|---|---:|---:|---:|---:|---:|
| Chromium 159 headless (SwiftShader) | Canvas 2D | 2.8 ms | 0.3 | 0.6 | 0.4 | 0.4 |
| | WebGL 2 | 22.2 ms | 4.9 | 7.9 | 6.6 | 6.7 |
| Chromium 159 headless + GPU (D3D11) | WebGL 1 | 13.4 ms | 0.2 | 0.8 | 0.2 | 0.2 |
| | WebGL 2 | 15.3 ms | 0.2 | 0.3 (p95 1.4) | 0.2 | 0.2 |
| Edge 158 headless + GPU | WebGL 2 | 19.8 ms | 0.2 | 0.3 | 0.2 | 0.2 |
| | **WebGPU** | **258 ms** (adapter 74 + device 39, then a fresh adapter + device + async pipeline 139) | 3.1¹ | 4.0¹ | 3.4¹ | 2.9¹ |
| Firefox 159 headless | WebGL 2 | 140 ms² | 1 | 2 | 1 | 0 |
| WebKit 27.2 headless | WebGL 2 | 43 ms | 0 | 2 | 1 | 0 |
| | Canvas 2D | 5 ms | 2 | 6 | 6 | 2 |

¹ This is the `onSubmittedWorkDone` promise round trip (about 3 ms), not GPU work. CPU submit was 0.1 ms.
² The first GL context in the page cost about 230 ms in Firefox, whichever version ran first. A cold first context is expensive in Firefox and WebKit; this harness ran WebGL 1 first.

**Takeaways.** On real GPUs, the whole display path costs 0.1 to 0.3 ms per frame for WebGL 1, WebGL 2 and WebGPU alike. Nothing separates WebGPU from WebGL 2 at this workload size. Startup does separate them. The comparable cold figure is the 113 ms for adapter plus device alone, measured before the pipeline, against 15 to 20 ms for a WebGL 2 context plus a linked program. In Chromium with GPU flags, the Canvas 2D path showed a 119 to 141 ms *first* synced frame. That is a readback artifact of accelerated 2D canvases, not a draw cost, but it is a warning: never `getImageData` the screen canvas in production.

## 3. Init cost and bundle cost

### Startup

| Step | WebGL 2 | WebGPU |
|---|---|---|
| Context | Synchronous `getContext`, about 1 to 5 ms warm and 40 to 230 ms cold in WebKit and Firefox (measured) | `requestAdapter` 64 to 74 ms, then `requestDevice` 39 ms (Edge, measured) |
| Shaders | Compile and link are synchronous. Use `KHR_parallel_shader_compile` to avoid blocking. About 10 ms total (measured) | `createRenderPipelineAsync` is asynchronous; part of the 139 ms above |
| Shape of the API | The `Viewport` constructor stays synchronous | **Asynchronous**: the first frame must wait, or start on Canvas 2D and swap, which means replacing the `<canvas>` element |

The time-to-interactive budget is 1,500 ms p95 cold at 10 Mbit/s and 80 ms RTT. WebGPU's 110 to 260 ms on a fast desktop is a material fraction of it. It is probably more on mobile, but that is **unverified, needs a device benchmark**. A Canvas 2D first frame followed by a WebGPU swap hides the latency but costs a canvas swap and a second code path in the critical first second.

### Bundle (measured, gzip level 9 after Rolldown minify)

| Prototype | Minified | Gzip |
|---|---:|---:|
| Canvas 2D (blit only) | 532 B | 375 B |
| WebGL 1 | 3,180 B | 1,642 B |
| WebGL 2 | 2,886 B | 1,471 B |
| WebGPU | 2,630 B | 1,425 B |

A production backend adds context-loss recovery, the onion texture lifecycle, the overlay canvas and a renderer probe. **Estimate: 2.5 to 4 KiB gzip per GPU backend (unverified).** Bytes do not separate the APIs. Shader text dominates every prototype, and WGSL is about as compact as GLSL. Bytes do matter for the budget, though. The editor chunk is 62.0 of 65 KiB. Either raise the target deliberately for WebGL 2 or put each GPU backend in its own lazy chunk, `modulepreload`ed in parallel with the editor chunk, so the extra round trip costs nothing. The Canvas 2D backend stays in the editor chunk because it is the fallback.

## 4. Limits, loss and stability

### Context caps and many editors per page

- **Measured:** creating 20 WebGL (1 or 2) contexts in one page lost the **4 oldest** in Chromium 159, Edge 158 and WebKit 27.2 (a cap of 16). Firefox 159 lost none. A Mozilla Bugzilla comment gives 300 per principal and 1,000 in total (`webgl.max-contexts-per-principal`; exact bug **unverified**, likely [1421481](https://bugzilla.mozilla.org/show_bug.cgi?id=1421481)). Chromium is reported to cap at 8 on Android and 4 per worker. That Android figure is **unverified**: it comes from a secondary summary of a Chromium thread whose text I could not confirm ([graphics-dev thread](https://groups.google.com/a/chromium.org/g/graphics-dev/c/fmNedEEAYpA)).
- The cap is **per page and shared with the host.** PixelDoll, or any host with a three.js preview, map or chart, spends the same 16 (or 8) slots. When the cap is reached, the browser silently kills the *oldest* context, which may belong to the host and not to Pixiful.
- **Measured:** Edge created 20 WebGPU devices in 404 ms (about 20 ms each), and none were lost. More importantly, WebGPU allows **one `GPUDevice` to drive many canvases** (`GPUCanvasContext.configure({ device })` per canvas). That is the one architectural WebGPU advantage for this project: N editors can share one device with no cap. WebGL has no cross-canvas context sharing. The WebGL workaround is one shared `OffscreenCanvas` context that renders and `transferToImageBitmap()`s into per-instance `bitmaprenderer` canvases, at the cost of one bitmap transfer per frame (**unverified cost**).
- **Recommendation:** a page-wide `RendererRegistry` (a module singleton keyed on `globalThis` so two Pixiful copies agree) that budgets GPU contexts. Use a default of 4 GPU-backed editors per page. Drop to Canvas 2D for the rest, and for editors that are `display: none` or off-screen for more than a few seconds (`IntersectionObserver`). Release with `WEBGL_lose_context.loseContext()` on disconnect. Expose the budget as a host option.

### Context and device loss

- **WebGL:** call `preventDefault()` on `webglcontextlost` (otherwise no restore event ever fires), then rebuild the program and textures on `webglcontextrestored` and re-upload the full 1× composite. Because the JS `PixelBuffer` is the source of truth, recovery is just one full upload, about 0.3 ms at 1024². Test with `WEBGL_lose_context`.
- **WebGPU:** `device.lost` resolves with `reason` `"destroyed"` (our own call) or `"unknown"`. Recovery needs a **new adapter** (adapters are consumed in Chrome 140+), a new device, reconfiguring the canvas and new resources. That is the 100+ ms init again.
- **Mobile backgrounding:** iOS Safari has repeatedly lost WebGL contexts on backgrounding or locking, from iPadOS 17 through iOS 18, and one report says "all other WebGL apps stop working" afterwards ([WebKit bug 261331](https://bugs.webkit.org/show_bug.cgi?id=261331), [262628](https://bugs.webkit.org/show_bug.cgi?id=262628), [Apple forum](https://developer.apple.com/forums/thread/737042)). I found no 2026 source on WebGPU device loss on iOS backgrounding (**unverified**). An April 2026 WebKit report describes iOS compute queues that hang without a lost event (bug number **unverified**; not a display workload).
- **Fallback policy:** if a restore does not arrive within 3 s, or if loss happens more than twice in 60 s, demote that instance to Canvas 2D for the session. A canvas that has had a `webgl2` context can never return a `2d` context, so demotion means **replacing the `<canvas>` element** (see the test notes in §8).

### Memory, power and thermal

- **Memory:** WebGL 2 holds the composite texture (4 MiB at 1024²), an onion texture (4 MiB) and the double-buffered drawing buffer (stage W × H × 4 × 2; about 23 MiB on a 1170 × 2532 phone). Canvas 2D today holds the detached 1× canvas, the onion canvas and a GPU-backed screen canvas. The two are about the same. The **overlay canvas** proposed in §6 adds one full-stage RGBA layer (about 12 MiB on that phone).
- **Power:** frames are already requested only on change (`requestAnimationFrame` on invalidation), so the idle cost is zero for every backend. Request `powerPreference: "low-power"`. WebGL may otherwise wake a discrete GPU on dual-GPU Macs. Chrome's WebGPU defaults to the discrete GPU on AC power ([Chrome 115](https://developer.chrome.com/blog/new-in-webgpu-115), cited from the index).
- **Thermal:** the shader is a few dozen ALU operations per stage pixel per changed frame. It costs less than Canvas 2D's per-frame `shadowBlur` and rectangle storms. No API difference is expected (**unverified on devices**).

## 5. Exactness: can the GPU match the JS compositor?

**Display only (recommended scope).** If the GPU only *displays* the JS composite, nothing leaves the editor through the GPU, and exports, thumbnails and `sampleDisplay` stay exact by construction. On-screen blending of translucent pixels over the checker is already not byte-identical today, because Canvas 2D `drawImage` blends in premultiplied 8-bit. The GPU path will differ by at most ±1 in display only.

**Layer compositing on the GPU (measured).** I ported `blendOver` (`src/core/color.ts`, double-precision float) to a WebGL 2 highp float shader with `floor(x + 0.5)` to mimic `Math.round` (GLSL's `round()` tie direction is implementation-defined). Then I composited 1,048,576 random destination, source and opacity triples:

| Configuration | Float `blendOver` port: mismatched pixels (max diff) | Integer `blendNormal` port: mismatched pixels |
|---|---|---|
| SwiftShader (Chromium headless) | 2,286 (±1) | **0** |
| NVIDIA D3D11 (Edge) | 2,343 (±1) | **0** |
| WARP (Edge `--use-angle=d3d11-warp`) | 2,314 (±1) | **0** |
| NVIDIA D3D11 (Firefox) | 2,343 (±1) | **0** |
| WebKit (Playwright Windows) | 2,343 (±1) | **0** |

- The float formulation is **not** bit-exact (0.22% of pixels are off by 1), and it **differs between GPUs** (SwiftShader 2,286, WARP 2,314, hardware 2,343). There are two causes: fp32 versus JS doubles, and opacity stored as fp32 (0.9 becomes 0.899999976).
- The integer formulation is Aseprite's `blendNormal` from `src/core/blend.ts`: `MUL_UN8` plus truncating division in `int`. It is **bit-exact on all five configurations**, but only after one more trap is fixed. Opacity must be quantized to 0..255 **in JS** and passed as an integer. Otherwise 0.9 × 255 = 229.5 rounds to 229 in doubles and to 230 in fp32. The first run of this test showed 51,772 mismatches for exactly that reason.
- **The catch:** Pixiful's *normal* layers use the float `blendOver`. Only non-normal blend modes use integer math. Making GPU compositing exact means **changing the reference compositor to integer math** (for example, adopting Aseprite's `blendNormal` for normal layers too). That changes exported bytes for translucent layers relative to today, so it is a format and behavior decision for the owner, not a renderer detail.
- WebGL 1 can never be exact: no integer types, and fragment `highp` is optional on GLES 2 hardware. WebGPU's `u32`/`i32` would be exact like WebGL 2. Negative integer division in GLSL ES 3.00 and WGSL is expected to truncate toward zero; I relied on that and confirmed it only empirically on the five configurations above (**needs mobile GPUs**).
- Even exact GPU compositing would still need the JS compositor for exports, thumbnails, the GIF worker, `compositePixel` (Eyedropper), host `DisplaySource` pictures, Node and `./core` consumers, and the Canvas 2D fallback. GPU compositing would be a *second* implementation, gated by golden tests against the first. It buys faster full recomposites of large documents (48 to 111 ms becomes under 1 ms plus N cel uploads). ADR-0003's cached below/above composites get most of that win in JS.

## 6. Interop with 2D overlays and the host overlay API

Today, overlays and the artwork share **one** 2D context. `OverlayFrame.ctx` and the public `PassiveOverlay.render({ ctx, … })` hand hosts a `CanvasRenderingContext2D` of the screen canvas.

**Proposed:** stack two canvases in `.stage`. The bottom is a **backend canvas** (WebGL 2, or 2D in fallback) showing the bed, artboard shadow, checker, onion, artwork, grid and canvas-edge hairline. The top is an **overlay canvas** (2D, `alpha: true`, `pointer-events: none`) for floating overhang, selection ants, mirror axes, host overlays, cursor and rulers. Keep the host API unchanged by passing the overlay context.

- **Behavior risk for hosts:** a host overlay that uses `globalCompositeOperation` against artwork pixels (`difference`, `destination-out`, `multiply`) or reads pixels with `getImageData` would change. It would see a transparent canvas instead of the artwork. Pixiful's own drawing uses neither (grep: only `shadowBlur` in `viewport.ts`). **PixelDoll's overlays must be checked.** That is an open question; its source is not in this tree. `docs/architecture/public-api.md` should state that overlays draw on a transparent layer above the artwork.
- **Compositor cost:** each canvas is a compositor layer. The opaque bottom layer is cheap. The transparent overlay adds one full-stage blend per composited frame and about W × H × 4 bytes. On integrated and mobile GPUs that is usually well under 1 ms (**unverified, needs a device benchmark**). It also allows a real optimization: redraw the overlay only when overlays change (ants and the cursor), and redraw the backend only when the view or pixels change. Today both redraw together.
- **Shadow and checker:** move the artboard shadow into the fragment shader (an analytic rounded-rect Gaussian via `erf` is a few instructions) or into a CSS `box-shadow` on an element under a transparent backend canvas. The shader route keeps the canvas opaque. Visual parity with the current `shadowBlur` needs screenshot review.
- **Low latency:** the 2D `desynchronized` hint covers Chrome and Safari 15+ but not Firefox. WebGL `desynchronized` is Chrome-only. `GPUCanvasConfiguration` has no equivalent (**unverified** against the current spec). A desynchronized canvas helps most when it is not covered by other layers. Whether a transparent overlay above the backend canvas defeats Chrome's low-latency path is **unverified, needs a benchmark** with the photodiode method in the performance budget. The bigger latency lever is independent of the backend: paint the stroke's dirty rectangle in the same task as the `pointermove`, not one `requestAnimationFrame` later, and consider `getPredictedEvents()` for the brush preview.

## 7. Is WebGL 1 worth a backend? Is WebGPU worth it over WebGL 2?

**WebGL 1: no.**

- Every browser that runs Pixiful's UI has the WebGL 2 API (§1).
- The residual WebGL-1-only population is blocklisted or GLES-2-class hardware. On that hardware, fragment `highp` may be missing. `mediump` has a 10-bit mantissa, so `gl_FragCoord` and pan math lose integer accuracy past about 2,048 device pixels, and that breaks crisp pixels on ordinary phone screens.
- It has no integer textures, no `texelFetch` and no `UNPACK_ROW_LENGTH`. Dirty uploads need JS copies (implemented in the prototype).
- Its prototype was the largest of the four (1.6 KiB gzip).
- Canvas 2D is a better fallback on exactly those devices.

**WebGPU over WebGL 2 for one quad and a few textures: no measurable benefit.**

- Per-frame cost was 0.1 to 0.3 ms for both. The workload is fill-rate bound, and both APIs feed the same rasterizer through ANGLE or Dawn.
- WebGPU costs more to start (about 113 to 258 ms against 15 to 20 ms), reaches fewer users (§1), cannot be tested in CI (§1), makes construction asynchronous, and has a younger, still-moving API surface (§1).
- Its real advantages are elsewhere: a shared device across many canvases (§4), compute for future features such as GPU layer compositing, blend modes, filters, fills on huge canvases or AI preprocessing, and a better error model. None of these is needed by the display path. If GPU compositing is ever approved (after the integer-math decision in §5), WebGPU compute is the natural home, with WebGL 2 fragment ping-pong as the fallback. That is the trigger to add it.

## 8. Recommended interface and fallback strategy

### Interface sketch

```ts
/** What the viewport needs from a renderer. All coordinates in device pixels. */
export type BackendKind = "webgpu" | "webgl2" | "canvas2d";

export interface ViewState {
  panX: number; panY: number; zoom: number;   // integer device px per document px (or fit's fractional zoom)
  stageW: number; stageH: number; dpr: number;
  checkerCell: number;                          // device px
  grid: boolean; onionAlpha: number;            // 0 = no onion
  colors: { bed: Rgba; checkA: Rgba; checkB: Rgba; grid: Rgba; edge: Rgba; shadow: Rgba };
}

export interface RenderBackend {
  readonly kind: BackendKind;
  /** The element this backend draws into; owned by the backend because a canvas keeps its first context type. */
  readonly canvas: HTMLCanvasElement;
  /** Allocates document-sized textures; drops any previous contents. */
  setDocumentSize(width: number, height: number): void;
  /** Uploads straight-alpha RGBA from the full-width 1x composite; rect = null uploads everything. */
  uploadComposite(rgba: Uint8Array, rect: Rect | null): void;
  /** Same for the onion layer (already alpha-weighted by the viewport); null clears it. */
  uploadOnion(rgba: Uint8Array | null): void;
  /** Draws the underlay, onion, artwork and grid for this view. Must not read back. */
  draw(view: ViewState): void;
  resize(deviceW: number, deviceH: number): void;
  /** Fires once when the backend can no longer draw; the viewport then demotes or rebuilds. */
  onLost(callback: (reason: "context-lost" | "device-lost" | "restore-timeout") => void): void;
  /** Re-creates GPU resources after a restore; the viewport re-uploads from its PixelBuffer. */
  restore?(): boolean;
  destroy(): void;
  /** Test and diagnostics only: synchronous RGBA of one device pixel of the last frame. */
  readPixelForTest?(x: number, y: number): [number, number, number, number];
}

export interface BackendFactory {
  kind: BackendKind;
  /** Cheap, synchronous feature probe (no context creation where avoidable). */
  probe(): boolean;
  /** WebGPU resolves asynchronously; others return synchronously wrapped in a resolved promise. */
  create(opts: { lowLatency: boolean; powerPreference: "low-power" }): Promise<RenderBackend | null> | RenderBackend | null;
}
```

The **overlay canvas stays outside the backend.** The viewport owns it and keeps `OverlayFrame`, `drawSelection`, `drawCursor`, `drawRulers` and host overlays exactly as they are, just against a different context. The backend never sees `CanvasRenderingContext2D`.

### Selection and fallback

1. **Choice:** a new `renderer` option on the element and host controller: `"auto"` (default), `"webgl2"`, `"canvas2d"`, and later `"webgpu"`. Also a page-wide `?pixiful-renderer=` override for support, and the `RendererRegistry` budget from §4. `"auto"` means WebGL 2, then Canvas 2D (later: WebGPU only when the host opts in or a device is already shared).
2. **Probe** (synchronous): call `getContext("webgl2", { failIfMajorPerformanceCaveat: true, alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power", desynchronized })`. Reject `null` and renderer strings that mark software rasterizers. Check the `MAX_TEXTURE_SIZE` the document needs: a document wider than the GPU limit (4,096 on some mobile GPUs) must use Canvas 2D or tiling.
3. **Init failure:** shader compile or link failure, or a `GL_OUT_OF_MEMORY` on allocation, makes the instance use Canvas 2D, records `renderer.kind` and the reason in a diagnostics field, and emits no user-facing notice.
4. **Mid-session loss:** preventDefault the loss, wait for the restore, and re-upload. Demote to Canvas 2D on a timeout or repeated loss by swapping the canvas element and re-running `draw()`. Undo, selection and view state live in the viewport and editor, so nothing else changes.
5. **Tests:** force `canvas2d` in the existing e2e suites that read screen pixels. `test/e2e/canvas-view.spec.ts`, `host.spec.ts` and `iteration6.spec.ts` call `.stage canvas` plus `getContext("2d").getImageData`, which returns `null` on a WebGL canvas. Add a focused WebGL 2 suite that reads through `readPixelForTest` (`readPixels` of the last frame, using `preserveDrawingBuffer: true` only under test) and asserts equality with the Canvas 2D backend within ±1 per channel. Give both canvases `data-role` attributes, because `.stage canvas` stops being unique. Add a context-loss test with `WEBGL_lose_context`.
6. **Always in JS:** `doc.composite()`, exports (PNG, GIF, Aseprite, project), timeline thumbnails, `sampleDisplay`, `compositePixel` and the Eyedropper, host `DisplaySource` validation, onion-neighbour compositing, and the playback cache (it can become a cache of `Uint8Array`s uploaded on frame change, which is cheaper than today's canvases). The GPU only ever receives bytes and never sends any back, except in tests.

### Suggested order of work

Each step is separately measurable.

1. In Canvas 2D: cache the static underlay (bed, shadow, checker) per view, and split the overlay canvas so ants and the cursor no longer repaint the artwork. This tests the stacked-canvas question cheaply.
2. Add the backend interface with the Canvas 2D implementation only (a pure refactor; the e2e tests stay green).
3. Add the WebGL 2 backend, the registry and the forced-backend tests.
4. Only after step 3 ships and the integer-compositing decision is made: prototype GPU compositing, then decide whether that work belongs in WebGPU.

## Strongest counterarguments to this recommendation

- **"WebGPU is the future; build once, not twice."** True for compute-heavy roadmaps, and a shared device beats the WebGL context cap for multi-editor hosts. Answer: the interface above admits WebGPU later at about 3 KiB, and the display shader ports line for line (all three prototypes share one design). Building it first means shipping the async, CI-untestable, lower-reach path as the default.
- **"Canvas 2D is already GPU-accelerated; a WebGL backend is churn."** This is a strong argument. Canvas 2D's blit was as fast as anything in the headless runs. The measurable win of WebGL 2 is removing the per-frame `shadowBlur`, checker and grid rectangle work and the 2D state machine, which is unquantified on real devices. If step 1 of the order of work brings the Canvas 2D frame time under budget on the reference i5-8250U laptop and an iPhone, the WebGL 2 backend may not be worth its bytes. Benchmark before step 3.
- **"Two canvases break host overlays."** Only overlays that blend against or read artwork pixels break, but they do break. If PixelDoll does that, either keep a single 2D canvas for the Canvas 2D backend and accept the asymmetry, or upload the overlay canvas as a texture each frame (an extra GPU copy and complexity).

## Open questions that need benchmarks or decisions

1. Device benchmarks for Canvas 2D (current), Canvas 2D (cached underlay plus overlay split) and WebGL 2, by frame time and input-to-photon on the reference i5-8250U laptop, an Apple Silicon Mac, an iPhone on iOS 26, a mid-range Android (Mali or Xclipse) and a low-end Android.
2. Cold-start WebGPU adapter, device and pipeline latency on mobile (iOS 26 Safari, Android Chrome). Is it worse than the 113 to 258 ms measured on desktop?
3. Does a transparent overlay canvas above a `desynchronized` canvas lose Chrome's low-latency path? What does the stacked layer cost on mobile compositors?
4. Is Chrome's WARP fallback treated as a `failIfMajorPerformanceCaveat` caveat? What is the stable SwiftShader status per OS in Chrome 158+?
5. What is the WebGL context cap on Android Chrome today (reported as 8), and how many WebGL contexts does PixelDoll use itself?
6. Do PixelDoll's host overlays use `globalCompositeOperation` or `getImageData` on the overlay context?
7. Owner decision: should normal-layer compositing switch to Aseprite-style integer math (which changes exported bytes for translucent layers) to make GPU compositing exact?
8. iOS 26 WebKit: are WebGL contexts still lost on backgrounding, and does WebGPU device loss behave the same way?

## Method and reproducibility

The prototypes (four backends with checker, grid and onion), the timing page and the exactness harness were throwaway files in the session scratchpad, served from `127.0.0.1` and driven by the repo's Playwright 1.65.1 with its Chromium 159, Firefox 159 and WebKit 27.2, plus installed Edge 158. Rerun them before quoting numbers externally. Single workstation; no mobile devices; headless only. The exactness test used 1,048,576 seeded pseudo-random pixel pairs with alpha biased toward 0, 128 and 255, and opacities {1, 0.9, 0.75, 0.66, 0.5, 0.3, 0.25, 0.1}. Results were read back from an `RGBA8UI` render target with `readPixels(RGBA_INTEGER, UNSIGNED_INT)`.
