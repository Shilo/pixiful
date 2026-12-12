// The real editor's render backends head to head (docs/research/stack-refactor/11-webgl2-backend.md,
// 15-webgpu-backend.md). Pick the backend with a query on the variant name, e.g.
//   --variants "ui/vp-backend?renderer=canvas2d,ui/vp-backend?renderer=webgl2,ui/vp-backend?renderer=webgpu"
// It is set through the `pixiful-renderer` localStorage override before the editor mounts. WebGPU
// starts on its stand-in (WebGL 2) and swaps in when its device is ready; setup waits for the swap.
// Params: res (1080 | 2160), layers, zoom (optional, set after the fit), gap (ms idle before
// each frame step, default 0), op:
//   stroke   one pencil segment per animation frame (pointer moves over the existing image)
//   tour     verified stroke, overlay, pan, zoom and fresh-device mount, once per fresh page
//   overlay  an overlay-only frame per animation frame (what an ants tick or hover costs)
//   pan      panBy 7 device px per animation frame
//   zoom     one zoom step in or out per animation frame
//   present  Canvas 2D: a full synchronous redraw after a pan, flushed by a 1-pixel readback
//   frame    next animation frame ('.'): time until the new frame is fully on screen
//   open     switch to another, already built HD document (adoptDocument, the path a re-inserted
//            element takes): time until it is fully on screen
//   init     mount a new (default-size) editor: time until the asked backend presents its first
//            frame, after the swap for WebGPU. Each sample starts without a WebGPU device (the
//            last one is destroyed), so it includes requesting the device. metrics.first is the
//            time to the first frame of any backend (the stand-in's for WebGPU).
// For the per-frame ops a sample is the main-thread work of one frame: from the start of a rAF
// callback registered before the viewport's to a task after that frame (input, the viewport draw,
// style, layout, paint record). GPU work runs asynchronously and shows only through the frame
// intervals (metrics.interval). For frame and open a sample is the wall time until no time-sliced
// recomposite is pending and one more frame was presented.
// clock=1 (per-frame ops): after each sample, times a fixed JS loop (metrics.clock, ms). On a phone
// the CPU clock follows the load, so the same main-thread work takes longer when a backend leaves
// the CPU idler: work / clock compares the work itself (18-before-after.md, "Real device").
import { adoptHd, setupHd } from "./_hd.mjs";
import { docToClient, key, nextTask, pointer, settle, workspace } from "./_editor.mjs";

export const meta = { description: "Real editor: Canvas 2D vs WebGL 2 vs WebGPU backend frames" };

const raf = () => new Promise((r) => requestAnimationFrame(r));
const rendererOf = (el) => el.shadowRoot.querySelector(".stage")?.dataset.renderer;

/** Waits (animation frames, at most `ms`) until the editor draws with `kind`. */
async function until(el, kind, ms = 10_000) {
  const t = performance.now();
  while (rendererOf(el) !== kind && performance.now() - t < ms) await raf();
  return rendererOf(el) === kind;
}

/** Destroys the page's shared WebGPU device, so the next WebGPU editor requests a new one. */
async function dropDevice() {
  const reg = globalThis[Symbol.for("pixiful.webgpu-device")];
  const p = reg?.request;
  if (!p) return;
  reg.request = null;
  try {
    (await p).device.destroy();
  } catch {
    // No device was created.
  }
}

export async function setup(params, ctx) {
  const renderer = new URL(import.meta.url).searchParams.get("renderer") ?? "auto";
  localStorage.setItem("pixiful-renderer", renderer);
  const s = await setupHd(import.meta.url, params, ctx, (s) => {
    s.el.setTool("pencil");
    s.el.setBrushSize(4);
  });
  if (renderer === "webgpu") await until(s.el, "webgpu");
  localStorage.removeItem("pixiful-renderer");
  s.renderer = renderer;
  s.vp = workspace(s.el).viewport;
  s.op = params.op ?? "stroke";
  s.res = Number(params.res ?? 1080);
  s.layers = Number(params.layers ?? 1);
  s.gap = Number(params.gap ?? 0);
  s.clock = params.clock === "1" || params.clock === 1;
  if (params.zoom) {
    // A set zoom (device px per document px), e.g. fractional >= 1 for Canvas 2D's exact strips.
    s.vp.setZoom(Number(params.zoom));
    await settle(3);
  }
  const got = s.el.shadowRoot.querySelector(".stage").dataset.renderer;
  if (renderer !== "auto" && got !== renderer) throw new Error(`asked for ${renderer}, editor uses ${got}`);
  ctx.state.renderer = got;
  if (s.op === "init") {
    // Only the timed editors use the device from here on.
    s.el.remove();
    s.el = null;
    await settle(2);
  }
  if (s.op === "frame" && s.vp.editor.doc.frames.length < 2) throw new Error("op=frame needs frames>=2");
  if (s.op === "open") {
    // Two documents built up front, so a sample times the open, not building the pixels.
    const ws = workspace(s.el);
    s.docs = [ws.editor.doc];
    await adoptHd(s.el, { res: s.res, layers: s.layers, frames: Number(params.frames ?? 1) });
    s.docs.push(ws.editor.doc);
  }
}

/** Runs `apply(i)` at the start of `frames` consecutive animation frames; returns work per frame and intervals. */
async function rafLoop(frames, apply, clock = null) {
  const work = [], interval = [];
  let last = 0;
  await new Promise((done) => {
    let i = 0;
    const cb = () => {
      const t = performance.now();
      if (last) interval.push(t - last);
      last = t;
      if (i >= frames) return done();
      requestAnimationFrame(cb);
      apply(i++);
      nextTask().then(() => {
        work.push(performance.now() - t);
        if (clock) clock.push(clockLoop());
      });
    };
    requestAnimationFrame(cb);
  });
  await nextTask();
  return { work, interval };
}

/** A fixed amount of JS work (about 40 µs on a Pixel 8 Pro at a high clock); returns its ms. */
function clockLoop() {
  const t = performance.now();
  let h = 2166136261;
  for (let j = 0; j < 20000; j++) h = Math.imul(h ^ j, 16777619);
  return performance.now() - t + (h === 42 ? 1e-9 : 0);
}

/** Mounts a new editor on `renderer`; returns ms to its first frame and to the asked backend presenting. */
async function mountTimed(root, renderer) {
  await dropDevice();
  localStorage.setItem("pixiful-renderer", renderer);
  const el = document.createElement("pixiful-editor");
  el.style.cssText = "display:block;width:100%;height:100%";
  const t = performance.now();
  root.append(el);
  await el.ready;
  localStorage.removeItem("pixiful-renderer");
  let first = 0;
  const target = renderer === "auto" ? null : renderer;
  for (let i = 0; i < 2000; i++) {
    const view = el.shadowRoot.querySelector(".stage canvas")?.dataset.view;
    if (view && !first) first = performance.now() - t;
    if (first && (!target || rendererOf(el) === target)) break;
    await raf();
  }
  if (target && rendererOf(el) !== target) throw new Error(`asked for ${target}, editor uses ${rendererOf(el)}`);
  // The frame drawn by the asked backend is presented with the next one.
  await raf();
  const shown = performance.now() - t;
  el.remove();
  await nextTask();
  return { first, shown };
}

/** Wall time from `act()` until the picture is complete (no recomposite pending) and presented. */
async function untilShown(s, act) {
  const t = performance.now();
  await act();
  await raf();
  while (s.vp.source.busy) await raf();
  await raf();
  return performance.now() - t;
}

// One page per backend per round. Keep readback, digest, undo, device teardown and
// verification out of the per-frame samples. Reuse exactly the individual trajectories.
async function tour(ctx) {
  const s = ctx.state;
  const ed = s.vp.editor;
  const pixels = () => ed.doc.peekCel(ed.activeLayerId, ed.activeFrameId).data;
  const before = pixels().slice();
  const edits = ed.doc.history.size;
  const metrics = { renderer: s.renderer };
  s.el.setColor("#fa6313");
  s.el.setBrushSize(12);
  await settle(2);
  let samples;
  for (const op of ["stroke", "overlay", "pan", "zoom"]) {
    if (document.hidden) throw new Error("Background measurement");
    s.op = op;
    const result = await run(1, ctx);
    if (rendererOf(s.el) !== s.renderer || result.samples.length !== 60) throw new Error("Backend or frame count changed");
    metrics[op] = result.samples;
    metrics[op + "Gap"] = result.metrics.interval;
    if (op !== "stroke") continue;
    samples = result.samples;
    const x = s.w / 10, y = s.h / 2;
    if (ed.doc.history.size !== edits + 1 || pixels()[y * s.w + x] !== 0xff1363fa) throw new Error("Stroke missed");
    const [ox, oy, z] = s.canvas.dataset.view.split(",").map(Number);
    const rgba = await s.canvas[Symbol.for("pixiful.readScreen")](
      Math.floor(ox + (x + 0.5) * z), Math.floor(oy + (y + 0.5) * z), 1, 1, true,
    );
    if (String(rgba) !== "250,99,19,255") throw new Error("Unexpected stroke landmark " + rgba);
    const hash = await crypto.subtle.digest("SHA-256", pixels());
    metrics.sha256 = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
  }
  ed.undo();
  const restored = pixels();
  if (ed.doc.history.size !== edits || before.some((word, i) => word !== restored[i])) throw new Error("Bad stroke undo");
  s.el.remove();
  s.el = null;
  await settle(2);
  const mount = await mountTimed(ctx.root, s.renderer);
  metrics.first = mount.first;
  metrics.backend = mount.shown;
  return { samples, metrics };
}

export async function run(n, ctx) {
  const s = ctx.state;
  if (s.op === "tour") return tour(ctx);
  const out = { samples: [], metrics: { interval: [] } };
  for (let k = 0; k < n; k++) {
    if (s.op === "init") {
      const r = await mountTimed(ctx.root, s.renderer);
      out.samples.push(r.shown);
      (out.metrics.first ??= []).push(r.first);
      continue;
    }
    if (s.op === "frame") {
      // Idle time before the step (a user looking at a frame), in which the next frame can be prefetched.
      if (s.gap) await new Promise((r) => setTimeout(r, s.gap));
      out.samples.push(await untilShown(s, () => key(s.canvas, ".")));
      continue;
    }
    if (s.op === "present") {
      // Canvas 2D only: one full redraw (a 7 px pan), synchronous, with the GPU work flushed by a
      // 1-pixel readback, so the sample includes the raster work the per-frame ops do not see.
      const ctx2d = s.canvas.getContext("2d");
      const t = performance.now();
      s.vp.panBy(k % 2 ? -7 : 7, 0);
      s.vp.draw();
      ctx2d.getImageData(0, 0, 1, 1);
      out.samples.push(performance.now() - t);
      continue;
    }
    if (s.op === "open") {
      const doc = s.docs[++s.i % 2];
      out.samples.push(await untilShown(s, () => workspace(s.el).adoptDocument(doc, "HD")));
      continue;
    }
    let apply;
    if (s.op === "stroke") {
      const pts = Array.from({ length: 61 }, (_, i) => docToClient(s.el, s.w * (0.1 + (0.8 * i) / 60), s.h * (0.5 + 0.25 * Math.sin(i / 10 + k))));
      pointer(s.canvas, "pointerdown", pts[0].x, pts[0].y, 1);
      apply = (i) => pointer(s.canvas, "pointermove", pts[i + 1].x, pts[i + 1].y, 1);
      const r = await rafLoop(60, apply, s.clock ? (out.metrics.clock ??= []) : null);
      pointer(s.canvas, "pointerup", pts[60].x, pts[60].y, 0);
      out.samples.push(...r.work);
      out.metrics.interval.push(...r.interval);
      await settle(2);
      continue;
    }
    if (s.op === "overlay") apply = () => s.vp.request();
    else if (s.op === "pan") apply = (i) => s.vp.panBy(i % 2 ? -7 : 7, 0);
    else if (s.op === "zoom") apply = (i) => s.vp.zoomStep(i % 2 ? -1 : 1);
    else throw new Error(`unknown op ${s.op}`);
    const r = await rafLoop(60, apply, s.clock ? (out.metrics.clock ??= []) : null);
    out.samples.push(...r.work);
    out.metrics.interval.push(...r.interval);
  }
  return out;
}

export async function teardown(ctx) {
  ctx.state.counter?.stop();
  ctx.state.el?.remove();
  await nextTask();
}
