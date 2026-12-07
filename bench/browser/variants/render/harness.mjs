// Bench-only glue between bench/browser/page/driver.mjs and the prototype
// display backends. One variant module per backend calls makeVariant(); the
// scenario chooses the workload through params.workload:
//
//   present    full frame (pixels + vector layer), no pixel change
//   stroke     a pencil segment (params.brush px) written into the document, its dirty rect
//              recomposited (JS) or its layer rect uploaded (GPU compositing), full frame
//   overlay    ants phase or hover moves; pixels unchanged (split backends skip the pixel layer)
//   reupload   frame switch: JS full recomposite + full upload, or N layer uploads (GPU compositing)
//   noop       synchronization only: the per-frame sync floor of each backend
//   pan        requestAnimationFrame loop panning 7 device px per frame
//   instances  params.instances editors tiled on one page, each presents a full frame
//   init       cold page: context + shaders/pipeline + composite/upload + first frame
//
// Documents: params.doc is 256 or "3840x2160". params.layers = 0 uses one
// noise image as the composite (helpers.noiseImageData, the small-document
// scenarios); layers >= 1 builds a real PixelDocument (docs.mjs) with a
// full-coverage photographic base and translucent upper layers, composited by
// Pixiful's own JS compositor (/dist/core.js) for the display backends.
//
// Every timed frame ends with a sync (helpers sync2d / syncGl / syncGpu) so
// the time covers completed GPU and raster work, not command submission.
// The submit-only time (CPU, before the sync) is reported as metrics.submitMs.
import { nextFrame, noiseImageData, sync2d, syncGl, syncGpu } from "/bench/browser/page/helpers.mjs";
import { drawVectorLayer, makePlan, makeStage, viewFor } from "./common.mjs";

export const BACKENDS = {
  "canvas2d-current": { file: "./backend-canvas2d.mjs", options: { split: false }, description: "A: one 2D canvas, full repaint per frame (today)" },
  "canvas2d-split": { file: "./backend-canvas2d.mjs", options: { split: true }, description: "B: 2D art canvas + 2D vector canvas; overlay-only frames repaint the top canvas" },
  webgl2: { file: "./backend-webgl2.mjs", options: {}, description: "C: WebGL 2 art canvas (texelFetch, RGBA8) + 2D vector canvas" },
  webgl1: { file: "./backend-webgl1.mjs", options: {}, description: "D: WebGL 1 art canvas (NEAREST texture2D) + 2D vector canvas" },
  webgpu: { file: "./backend-webgpu.mjs", options: {}, description: "E: WebGPU art canvas (textureLoad, rgba8unorm) + 2D vector canvas" },
  "webgl2-layers": { file: "./backend-webgl2-layers.mjs", options: {}, description: "F: WebGL 2 GPU compositing (RGBA8UI layer array, integer blendNormal) + 2D vector canvas" },
  "webgpu-layers": { file: "./backend-webgpu-layers.mjs", options: {}, description: "G: WebGPU GPU compositing (rgba8uint layer array, integer blendNormal) + 2D vector canvas" },
};

export const loadBackend = (name) => import(BACKENDS[name].file);

const now = () => performance.now();
const DEFAULTS = { workload: "present", timing: "loop", doc: 256, layers: 0, zoom: "fit", grid: "auto", onion: false, instances: 1, brush: 8 };
const MiB = 2 ** 20;

/** Wait for everything this frame touched. */
export async function syncBackend(b, pixels = true) {
  if (pixels || !b.split) {
    if (b.gl) syncGl(b.gl);
    else if (b.device) await syncGpu(b.device);
    else sync2d(b.ctx);
  }
  if (b.split) sync2d(b.vector);
}

/** One frame. pixels=false is an overlay-only change; a single-canvas backend must repaint everything. */
export function drawFrame(b, plan, overlay, pixels = true) {
  if (pixels || !b.split) b.drawPixels(plan);
  b.beginVector();
  drawVectorLayer(b.vector, plan, overlay);
}

/** Tile a W x H area into n roughly square cells. */
function tiles(n, width, height) {
  const cols = Math.ceil(Math.sqrt((n * width) / height));
  const rows = Math.ceil(n / cols);
  const w = Math.floor(width / cols);
  const h = Math.floor(height / rows);
  return Array.from({ length: n }, (_, i) => ({ x: (i % cols) * w, y: Math.floor(i / cols) * h, w, h }));
}

/** Document source: { w, h, layered entry or null, comp bytes for display backends }. */
async function docSource(p, layeredBackend) {
  const { parseSize, layeredDoc } = await import("./docs.mjs");
  const [w, h] = parseSize(p.doc);
  if (!p.layers) {
    if (layeredBackend) throw new Error("GPU compositing variants need params.layers >= 1");
    const img = noiseImageData(w, h, 7);
    return { w, h, entry: null, bytes: img.data, alt: p.workload === "reupload" ? noiseImageData(w, h, 8).data : null };
  }
  const entry = layeredDoc(w, h, p.layers);
  return { w, h, entry, bytes: null, alt: null };
}

/** Full JS composite of a layered document into its (cached) composite buffer. */
function compositeAll(src) {
  const { entry } = src;
  entry.comp = entry.doc.composite(entry.frameId, entry.comp);
  src.bytes = new Uint8ClampedArray(entry.comp.data.buffer);
}

async function makeInstance(name, mod, root, box, p, marks) {
  const dpr = devicePixelRatio;
  const width = Math.round(box.w * dpr);
  const height = Math.round(box.h * dpr);
  const layeredBackend = name.endsWith("-layers");
  const src = await docSource(p, layeredBackend);
  const stage = makeStage(root, box.w, box.h, box.x, box.y);
  const t0 = now();
  const b = await mod.create(stage, { width, height, ...BACKENDS[name].options, marks });
  const inst = { b, stage, src, lostEvents: 0, stroke: { t: 0, x: -1, y: -1 } };
  b.canvas.addEventListener("webglcontextlost", () => inst.lostEvents++);
  const { w, h } = src;
  if (b.layered) {
    b.setLayers(src.entry.layers.length, w, h, src.entry.layers.map((l) => l.opacity));
    src.entry.layers.forEach((l, i) => b.uploadLayer(i, l.cel.data, null));
  } else {
    if (src.entry && (marks || !src.entry.comp)) {
      const c0 = now();
      compositeAll(src);
      inst.compositeMs = now() - c0;
    } else if (src.entry) src.bytes = new Uint8ClampedArray(src.entry.comp.data.buffer);
    b.upload(src.bytes, w, h, null);
  }
  if (p.onion && !b.layered) b.setOnion(noiseImageData(w, h, 99).data, w, h);
  if (marks) marks.upload = now();
  const view = viewFor(w, h, width, height, p.zoom);
  inst.plan = makePlan({ width, height, dpr, docW: w, docH: h, ...view, grid: p.grid, onionAlpha: p.onion ? 0.24 : 0 });
  const q = Math.max(1, Math.min(w, h) >> 2);
  inst.overlay = { selection: { x: q, y: q, w: w >> 1, h: h >> 1 }, ants: 0, cursor: { x: w >> 1, y: h >> 1, size: 1, color: "#3366cc" } };
  drawFrame(b, inst.plan, inst.overlay);
  inst.createMs = now() - t0;
  inst.memory = memoryEstimate(name, b, src, width, height, !!p.onion);
  return inst;
}

/**
 * Bytes held for the display, computed from buffer sizes (CDP JS heap misses
 * canvas and GPU memory). CPU: layer cels + JS composite. GPU: textures +
 * backing stores (art canvas double-buffered, vector canvas, 2D comp canvas).
 */
function memoryEstimate(name, b, src, W, H, onion) {
  const doc = src.w * src.h * 4;
  const cels = src.entry ? src.entry.layers.length * doc : 0;
  const cpu = cels + (b.layered ? 0 : doc) + (onion ? doc : 0);
  const screen = W * H * 4;
  let gpu = screen * 2 + (b.split ? screen : 0);
  gpu += b.layered ? cels : doc; // composite texture or the 2D comp canvas, or the layer array
  if (onion) gpu += doc;
  return { cpuMiB: cpu / MiB, gpuMiB: gpu / MiB };
}

/** Advance a continuous pencil line one segment and return its dirty rect. */
function strokeSegment(inst, p) {
  const { w, h } = inst.src;
  const s = inst.stroke;
  const brush = p.brush;
  s.t += 1;
  // A Lissajous path keeps the stroke on the artwork and moving 4..8 px per frame.
  const x = Math.round((w - brush) * (0.5 + 0.45 * Math.sin(s.t * 0.011)));
  const y = Math.round((h - brush) * (0.5 + 0.45 * Math.sin(s.t * 0.017 + 1)));
  const x0 = s.x < 0 ? x : s.x;
  const y0 = s.y < 0 ? y : s.y;
  s.x = x;
  s.y = y;
  const color = s.t & 64 ? 0xff3366cc : 0xff22aa66;
  const target = inst.src.entry ? inst.src.entry.layers[inst.src.entry.layers.length - 1].cel.data : new Uint32Array(inst.src.bytes.buffer);
  const steps = Math.max(Math.abs(x - x0), Math.abs(y - y0), 1);
  for (let k = 0; k <= steps; k++) {
    const cx = Math.round(x0 + ((x - x0) * k) / steps);
    const cy = Math.round(y0 + ((y - y0) * k) / steps);
    for (let r = 0; r < brush; r++) target.fill(color, (cy + r) * w + cx, (cy + r) * w + cx + brush);
  }
  return { x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0) + brush, h: Math.abs(y - y0) + brush };
}

export function makeVariant(name) {
  const spec = BACKENDS[name];
  const meta = { description: spec.description };

  async function setup(params, ctx) {
    const p = { ...DEFAULTS, ...params };
    ctx.state.p = p;
    ctx.state.mod = await loadBackend(name);
    if (p.workload === "init") {
      // Build (and cache) the document now so init times only the renderer.
      await docSource(p, name.endsWith("-layers"));
      return;
    }
    const { clientWidth: W, clientHeight: H } = ctx.root;
    const n = p.workload === "instances" ? p.instances : 1;
    ctx.state.insts = [];
    for (const box of tiles(n, W, H)) ctx.state.insts.push(await makeInstance(name, ctx.state.mod, ctx.root, box, p));
    for (const inst of ctx.state.insts) await syncBackend(inst.b);
    ctx.state.i = 0;
    ctx.state.dir = 1;
  }

  /** One frame of the workload on one instance; returns false for an overlay-only frame. */
  function step(inst, i, p, acc) {
    const { b, plan, overlay, src } = inst;
    switch (p.workload) {
      case "present":
      case "instances":
        drawFrame(b, plan, overlay);
        return true;
      case "stroke": {
        const rect = strokeSegment(inst, p);
        if (b.layered) b.uploadLayer(src.entry.layers.length - 1, src.entry.layers[src.entry.layers.length - 1].cel.data, rect);
        else {
          if (src.entry) {
            const c0 = now();
            src.entry.doc.composite(src.entry.frameId, src.entry.comp, rect);
            acc.composite += now() - c0;
          }
          b.upload(src.bytes, src.w, src.h, rect);
        }
        overlay.cursor.x = inst.stroke.x;
        overlay.cursor.y = inst.stroke.y;
        drawFrame(b, plan, overlay);
        return true;
      }
      case "overlay":
        if (i & 1) overlay.ants ^= 1;
        else overlay.cursor.x = (overlay.cursor.x + 1) % src.w;
        drawFrame(b, plan, overlay, false);
        return false;
      case "reupload":
        if (b.layered) src.entry.layers.forEach((l, li) => b.uploadLayer(li, l.cel.data, null));
        else if (src.entry) {
          const c0 = now();
          compositeAll(src);
          acc.composite += now() - c0;
          b.upload(src.bytes, src.w, src.h, null);
        } else b.upload(i & 1 ? src.alt : src.bytes, src.w, src.h, null);
        drawFrame(b, plan, overlay);
        return true;
      case "noop":
        return true;
      default:
        throw new Error(`unknown workload ${p.workload}`);
    }
  }

  async function run(iterations, ctx) {
    const { p, insts } = ctx.state;
    if (p.workload === "init") return runInit(ctx);
    if (p.workload === "pan") return runPan(iterations, ctx);
    if (p.timing === "raf") return runRaf(iterations, ctx);
    const acc = { submit: 0, composite: 0 };
    for (let k = 0; k < iterations; k++) {
      const i = ctx.state.i++;
      const t0 = now();
      let pixels = true;
      for (const inst of insts) pixels = step(inst, i, p, acc);
      acc.submit += now() - t0;
      for (const inst of insts) await syncBackend(inst.b, pixels);
    }
    const metrics = { submitMs: acc.submit / iterations, compositeMs: acc.composite / iterations, cpuMiB: insts[0].memory.cpuMiB, gpuMiB: insts[0].memory.gpuMiB };
    if (p.workload === "instances") {
      metrics.lostContexts = insts.filter((x) => x.b.lost).length;
      metrics.lostEvents = insts.reduce((a, x) => a + x.lostEvents, 0);
    }
    return { metrics };
  }

  /**
   * params.timing = "raf": one workload frame per animation frame, as the editor
   * does. Sample = rAF callback start -> work synced. Outside rAF, Chromium's
   * WebGPU resolves onSubmittedWorkDone about 3 ms late after any submitted
   * work (measured: 3.0 ms for a bare clear, 0.8 ms inside rAF), so the
   * back-to-back loop overstates WebGPU; this mode does not.
   */
  async function runRaf(frames, ctx) {
    const { p, insts } = ctx.state;
    const [inst] = insts;
    const acc = { submit: 0, composite: 0 };
    const samples = [];
    const intervals = [];
    let prev = await nextFrame();
    for (let k = 0; k < frames; k++) {
      const t = await new Promise((resolve) =>
        requestAnimationFrame((ts) => {
          const t0 = now();
          const pixels = step(inst, ctx.state.i++, p, acc);
          acc.submit += now() - t0;
          syncBackend(inst.b, pixels).then(() => {
            samples.push(now() - t0);
            resolve(ts);
          });
        }),
      );
      intervals.push(t - prev);
      prev = t;
    }
    intervals.sort((a, c) => a - c);
    return {
      samples,
      metrics: {
        submitMs: acc.submit / frames,
        compositeMs: acc.composite / frames,
        intervalP50: intervals[Math.floor(intervals.length / 2)],
        intervalP95: intervals[Math.min(intervals.length - 1, Math.floor(intervals.length * 0.95))],
        dropped: intervals.filter((x) => x > (1000 / 60) * 1.5).length / intervals.length,
        cpuMiB: inst.memory.cpuMiB,
        gpuMiB: inst.memory.gpuMiB,
      },
    };
  }

  /** rAF-driven pan: per-frame cost (rAF start -> work synced), with intervals and dropped frames. */
  async function runPan(frames, ctx) {
    const [inst] = ctx.state.insts;
    const { b, plan, overlay } = inst;
    const samples = [];
    const intervals = [];
    let submit = 0;
    const center = Math.round((plan.width - plan.docW * plan.zoom) / 2);
    let prev = await nextFrame();
    for (let k = 0; k < frames; k++) {
      const t = await new Promise((resolve) =>
        requestAnimationFrame((ts) => {
          const t0 = now();
          if (Math.abs(plan.panX - center) > 200) ctx.state.dir = -ctx.state.dir;
          plan.panX += 7 * ctx.state.dir;
          drawFrame(b, plan, overlay);
          submit += now() - t0;
          syncBackend(b).then(() => {
            samples.push(now() - t0);
            resolve(ts);
          });
        }),
      );
      intervals.push(t - prev);
      prev = t;
    }
    intervals.sort((a, c) => a - c);
    const budget = 1000 / 60;
    return {
      samples,
      metrics: {
        submitMs: submit / frames,
        intervalP50: intervals[Math.floor(intervals.length / 2)],
        intervalP95: intervals[Math.min(intervals.length - 1, Math.floor(intervals.length * 0.95))],
        dropped: intervals.filter((x) => x > budget * 1.5).length / intervals.length,
      },
    };
  }

  /** Cold init on this page: everything from an empty stage to the first synced and first presented frame. */
  async function runInit(ctx) {
    const { p, mod } = ctx.state;
    const marks = {};
    const t0 = now();
    const inst = await makeInstance(name, mod, ctx.root, { x: 0, y: 0, w: ctx.root.clientWidth, h: ctx.root.clientHeight }, p, marks);
    await syncBackend(inst.b);
    const synced = now();
    await nextFrame();
    const presented = now();
    (ctx.state.insts ??= []).push(inst);
    const rel = (k) => (marks[k] === undefined ? NaN : marks[k] - t0);
    return {
      samples: [synced - t0],
      metrics: {
        deviceMs: rel("device"),
        contextMs: rel("context"),
        programMs: rel("program"),
        uploadMs: rel("upload"),
        compositeMs: inst.compositeMs ?? 0,
        syncedMs: synced - t0,
        presentedMs: presented - t0,
        cpuMiB: inst.memory.cpuMiB,
        gpuMiB: inst.memory.gpuMiB,
      },
    };
  }

  async function teardown(ctx) {
    for (const inst of ctx.state.insts ?? []) {
      inst.b.destroy();
      inst.stage.remove();
    }
    ctx.state.insts = [];
  }

  return { meta, setup, run, teardown };
}
