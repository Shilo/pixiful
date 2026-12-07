// In-page correctness and limits probes for the render backends, driven by
// bench/browser/render-check.mjs (not a timing variant).
//
// renderAndCompare(): draw a test document with one backend (grid, onion and
// vector layer off), read the art canvas back and compare every device pixel
// whose center lies on the artwork with the expected nearest-neighbor
// magnification of the JS composite over the document-anchored checker:
//   doc pixel = floor((device + 0.5 - pan) / zoom)   (hit-testing formula, audit H6)
//   opaque      -> exactly the composite bytes
//   transparent -> exactly the checker color
//   translucent -> round(checker * (1 - a) + color * a) in exact arithmetic
import { BACKENDS, drawFrame, loadBackend, syncBackend } from "./harness.mjs";
import { DEFAULT_THEME, docIndex, makePlan, makeStage, parseColor, viewFor } from "./common.mjs";

/** About 40% opaque, 25% translucent (alpha 1..254), 35% transparent with random RGB. */
export function checkImage(w, h, seed = 11) {
  const out = new Uint8ClampedArray(w * h * 4);
  let s = seed >>> 0;
  const next = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0);
  for (let i = 0; i < w * h; i++) {
    const r = next() % 100;
    out[i * 4] = next() & 255;
    out[i * 4 + 1] = next() & 255;
    out[i * 4 + 2] = next() & 255;
    out[i * 4 + 3] = r < 40 ? 255 : r < 65 ? 1 + (next() % 254) : 0;
  }
  return out;
}

let current = null;

function root() {
  const old = document.getElementById("bench-root");
  const el = document.createElement("div");
  el.id = "bench-root";
  old.replaceWith(el);
  return el;
}

async function readback(b, plan) {
  const { width: W, height: H } = plan;
  if (b.gl) {
    const gl = b.gl;
    const px = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const out = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) out.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
    return out;
  }
  if (b.device) {
    const { device, context, format } = b;
    const bpr = Math.ceil((W * 4) / 256) * 256;
    const buf = device.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: context.getCurrentTexture() }, { buffer: buf, bytesPerRow: bpr }, [W, H]);
    device.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(buf.getMappedRange());
    const out = new Uint8ClampedArray(W * H * 4);
    const bgra = format.startsWith("bgra");
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * bpr + x * 4;
        const o = (y * W + x) * 4;
        out[o] = src[i + (bgra ? 2 : 0)];
        out[o + 1] = src[i + 1];
        out[o + 2] = src[i + (bgra ? 0 : 2)];
        out[o + 3] = src[i + 3];
      }
    }
    buf.unmap();
    buf.destroy();
    return out;
  }
  return b.ctx.getImageData(0, 0, W, H).data;
}

/** Compare a device-pixel image (top-down RGBA, origin at the art canvas origin) with the expected display. */
export function compare(pixels, stride, plan, bytes) {
  const { zoom, panX, panY, docW, docH, cell } = plan;
  const A = parseColor(plan.theme.checkA);
  const B = parseColor(plan.theme.checkB);
  const cats = {};
  for (const k of ["opaque", "translucent", "transparent"]) cats[k] = { n: 0, exact: 0, within1: 0, maxDiff: 0, boundaryMismatch: 0 };
  const x0 = Math.max(0, Math.ceil(panX - 0.5));
  const y0 = Math.max(0, Math.ceil(panY - 0.5));
  const x1 = Math.min(plan.width, Math.ceil(panX + docW * zoom - 0.5));
  const y1 = Math.min(plan.height, Math.ceil(panY + docH * zoom - 0.5));
  for (let y = y0; y < y1; y++) {
    const dy = docIndex(y, panY, zoom);
    if (dy < 0 || dy >= docH) continue;
    const by = docIndex(y - 1, panY, zoom) !== dy || docIndex(y + 1, panY, zoom) !== dy;
    for (let x = x0; x < x1; x++) {
      const dx = docIndex(x, panX, zoom);
      if (dx < 0 || dx >= docW) continue;
      const s = (dy * docW + dx) * 4;
      const a = bytes[s + 3];
      const chk = (Math.floor(dx / cell) + Math.floor(dy / cell)) & 1 ? B : A;
      const c = a === 255 ? cats.opaque : a === 0 ? cats.transparent : cats.translucent;
      const o = (y * stride + x) * 4;
      let diff = 0;
      for (let ch = 0; ch < 3; ch++) {
        const want = a === 255 ? bytes[s + ch] : a === 0 ? chk[ch] : Math.round(chk[ch] + ((bytes[s + ch] - chk[ch]) * a) / 255);
        diff = Math.max(diff, Math.abs(pixels[o + ch] - want));
      }
      c.n++;
      if (diff === 0) c.exact++;
      if (diff <= 1) c.within1++;
      else if (by || docIndex(x - 1, panX, zoom) !== dx || docIndex(x + 1, panX, zoom) !== dx) c.boundaryMismatch++;
      c.maxDiff = Math.max(c.maxDiff, diff);
    }
  }
  return cats;
}

/**
 * Render the check document with one backend and compare its native readback.
 * Leaves the frame on screen so the runner can also compare a page screenshot.
 */
export async function renderAndCompare(name, { docW = 61, docH = 47, zoom = 8 } = {}) {
  await dispose();
  const el = root();
  const cssW = el.clientWidth;
  const cssH = el.clientHeight;
  const dpr = devicePixelRatio;
  const width = Math.round(cssW * dpr);
  const height = Math.round(cssH * dpr);
  const stage = makeStage(el, cssW, cssH);
  const mod = await loadBackend(name);
  const b = await mod.create(stage, { width, height, readable: true, ...BACKENDS[name].options });
  const bytes = checkImage(docW, docH);
  b.upload(bytes, docW, docH, null);
  const view = viewFor(docW, docH, width, height, zoom);
  const plan = makePlan({ width, height, dpr, docW, docH, ...view, grid: false, theme: DEFAULT_THEME });
  drawFrame(b, plan, {});
  const pixels = await readback(b, plan);
  await syncBackend(b);
  current = { b, plan, bytes, stage };
  return {
    zoom: plan.zoom,
    panX: plan.panX,
    panY: plan.panY,
    dpr,
    highp: b.highp,
    format: b.format,
    native: compare(pixels, width, plan, bytes),
    // CSS-pixel clip of the stage for page.screenshot
    clip: { x: 0, y: 0, width: cssW, height: cssH },
  };
}

/** Compare a PNG screenshot (device pixels, base64) of the stage with the expected display. */
export async function compareScreenshot(pngBase64) {
  const { plan, bytes } = current;
  const blob = await (await fetch(`data:image/png;base64,${pngBase64}`)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  const c = Object.assign(document.createElement("canvas"), { width: bmp.width, height: bmp.height });
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  const px = g.getImageData(0, 0, bmp.width, bmp.height).data;
  return { size: [bmp.width, bmp.height], cats: compare(px, bmp.width, plan, bytes) };
}

export async function dispose() {
  if (!current) return;
  current.b.destroy();
  current.stage.remove();
  current = null;
}

/** Create n instances of one backend on one page; report creation time and which were lost. */
export async function probeInstances(name, n) {
  await dispose();
  const el = root();
  const mod = await loadBackend(name);
  const cols = Math.ceil(Math.sqrt((n * el.clientWidth) / el.clientHeight));
  const w = Math.floor(el.clientWidth / cols);
  const h = Math.floor(el.clientHeight / Math.ceil(n / cols));
  const list = [];
  const errors = [];
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    const stage = makeStage(el, w, h, (i % cols) * w, Math.floor(i / cols) * h);
    try {
      const b = await mod.create(stage, { width: Math.round(w * devicePixelRatio), height: Math.round(h * devicePixelRatio), ...BACKENDS[name].options });
      const bytes = checkImage(64, 64, i + 1);
      b.upload(bytes, 64, 64, null);
      const plan = makePlan({ width: b.canvas.width, height: b.canvas.height, dpr: devicePixelRatio, docW: 64, docH: 64, ...viewFor(64, 64, b.canvas.width, b.canvas.height, "fit") });
      drawFrame(b, plan, { cursor: { x: 3, y: 3, size: 1, color: "#36c" } });
      list.push({ b, stage, plan });
    } catch (e) {
      errors.push(`#${i}: ${String(e?.message ?? e)}`);
      stage.remove();
    }
  }
  for (const x of list) await syncBackend(x.b);
  const createMs = performance.now() - t0;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  // Redraw every instance once more: evicted contexts stay lost.
  const t1 = performance.now();
  for (const x of list) x.b.drawPixels(x.plan);
  for (const x of list) await syncBackend(x.b);
  const redrawMs = performance.now() - t1;
  const lost = list.map((x, i) => (x.b.lost ? i : -1)).filter((i) => i >= 0);
  for (const x of list) {
    x.b.destroy();
    x.stage.remove();
  }
  return { n, created: list.length, lost, errors, createMs, redrawMs };
}

/** Cold init on a fresh page (and, from the runner, a fresh browser). */
export async function coldInit(name) {
  const el = root();
  const mod = await loadBackend(name);
  const marks = {};
  const t0 = performance.now();
  const stage = makeStage(el, el.clientWidth, el.clientHeight);
  const width = Math.round(el.clientWidth * devicePixelRatio);
  const height = Math.round(el.clientHeight * devicePixelRatio);
  const b = await mod.create(stage, { width, height, marks, ...BACKENDS[name].options });
  const bytes = checkImage(256, 256);
  b.upload(bytes, 256, 256, null);
  const plan = makePlan({ width, height, dpr: devicePixelRatio, docW: 256, docH: 256, ...viewFor(256, 256, width, height, "fit") });
  drawFrame(b, plan, { cursor: { x: 3, y: 3, size: 1, color: "#36c" } });
  await syncBackend(b);
  const synced = performance.now() - t0;
  await new Promise((r) => requestAnimationFrame(r));
  const presented = performance.now() - t0;
  const rel = (k) => (marks[k] === undefined ? null : marks[k] - t0);
  b.destroy();
  return { device: rel("device"), context: rel("context"), program: rel("program"), synced, presented };
}

/**
 * GPU compositing exactness: composite `layers` translucent layers (no opaque
 * base, random per-pixel alpha, layer opacities 0.5..1) on the GPU, read the
 * raw composite back through the debug outputs (RGB pass, alpha pass) at
 * zoom 1, and compare with Pixiful's JS compositor (float blendOver) and with
 * the integer blendNormal reference. RGB is compared only where the reference
 * alpha is non-zero.
 */
export async function layeredExactness(name, { size = 512, layers = 8, mode = 0 } = {}) {
  await dispose();
  const { PixelDocument } = await import("/dist/core.js");
  const { fillLayer, LAYER_OPACITY, compositeInteger } = await import("./docs.mjs");
  const doc = new PixelDocument({ width: size, height: size, maxLiveBytes: 2 ** 30 });
  for (let i = 1; i < layers; i++) doc.addLayer();
  const fid = doc.frames[0].id;
  doc.layers.forEach((l, i) => {
    l.opacity = LAYER_OPACITY[i % LAYER_OPACITY.length];
    fillLayer(doc.cel(l.id, fid).data, size, size, i + 1, 5);
  });
  const entry = { layers: doc.layers.map((l) => ({ opacity: l.opacity, cel: doc.cel(l.id, fid) })) };
  const floatRef = doc.composite(fid).data;
  const intRef = compositeInteger(entry, size, size);
  const el = root();
  const stage = makeStage(el, el.clientWidth, el.clientHeight);
  const width = Math.round(el.clientWidth * devicePixelRatio);
  const height = Math.round(el.clientHeight * devicePixelRatio);
  if (width < size || height < size) throw new Error("stage smaller than the test document");
  const mod = await loadBackend(name);
  const b = await mod.create(stage, { width, height, readable: true });
  b.mode = mode;
  b.setLayers(layers, size, size, entry.layers.map((l) => l.opacity));
  entry.layers.forEach((l, i) => b.uploadLayer(i, l.cel.data, null));
  const plan = makePlan({ width, height, dpr: devicePixelRatio, docW: size, docH: size, zoom: 1, panX: 0, panY: 0, grid: false });
  const passes = [];
  for (const o of [1, 2]) {
    b.debugOutput = o;
    b.drawPixels(plan);
    passes.push(await readback(b, plan));
  }
  b.destroy();
  stage.remove();
  const result = {};
  for (const [key, ref] of [["vsJsFloat", floatRef], ["vsIntegerRef", intRef]]) {
    let px = 0;
    let rgbMismatch = 0;
    let alphaMismatch = 0;
    let maxDiff = 0;
    let translucent = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const c = ref[y * size + x];
        const a = c >>> 24;
        const o = (y * width + x) * 4;
        px++;
        if (a > 0 && a < 255) translucent++;
        const da = Math.abs(passes[1][o] - a);
        if (da) alphaMismatch++;
        let d = da;
        if (a > 0) {
          const dr = Math.max(Math.abs(passes[0][o] - (c & 255)), Math.abs(passes[0][o + 1] - ((c >>> 8) & 255)), Math.abs(passes[0][o + 2] - ((c >>> 16) & 255)));
          if (dr) rgbMismatch++;
          d = Math.max(d, dr);
        }
        maxDiff = Math.max(maxDiff, d);
      }
    }
    result[key] = { pixels: px, translucent, rgbMismatch, alphaMismatch, maxDiff };
  }
  // How far apart the two JS compositors themselves are.
  let jsDiff = 0;
  for (let i = 0; i < floatRef.length; i++) if (floatRef[i] !== intRef[i] && (floatRef[i] >>> 24 || intRef[i] >>> 24)) jsDiff++;
  result.jsFloatVsInteger = jsDiff;
  return result;
}

/**
 * Whole-frame comparison of two backends with the same plan (grid and onion
 * as given, vector layer off): share of differing device pixels on the
 * artwork and off it (bed, shadow, edge hairline), and the largest difference.
 */
export async function crossCompare(a, b, { docW = 61, docH = 47, zoom = 8, grid = true, onion = false } = {}) {
  const shots = [];
  let plan;
  for (const name of [a, b]) {
    await dispose();
    const el = root();
    const dpr = devicePixelRatio;
    const width = Math.round(el.clientWidth * dpr);
    const height = Math.round(el.clientHeight * dpr);
    const stage = makeStage(el, el.clientWidth, el.clientHeight);
    const mod = await loadBackend(name);
    const be = await mod.create(stage, { width, height, readable: true, ...BACKENDS[name].options });
    const bytes = checkImage(docW, docH);
    be.upload(bytes, docW, docH, null);
    if (onion) be.setOnion(checkImage(docW, docH, 3), docW, docH);
    plan = makePlan({ width, height, dpr, docW, docH, ...viewFor(docW, docH, width, height, zoom), grid, onionAlpha: onion ? 0.24 : 0 });
    be.drawPixels(plan);
    shots.push(await readback(be, plan));
    current = { b: be, plan, bytes, stage };
  }
  await dispose();
  const r = { art: { n: 0, diff: 0, max: 0 }, outside: { n: 0, diff: 0, max: 0 } };
  for (let y = 0; y < plan.height; y++) {
    for (let x = 0; x < plan.width; x++) {
      const dx = docIndex(x, plan.panX, plan.zoom);
      const dy = docIndex(y, plan.panY, plan.zoom);
      const c = dx >= 0 && dy >= 0 && dx < docW && dy < docH ? r.art : r.outside;
      const o = (y * plan.width + x) * 4;
      const d = Math.max(Math.abs(shots[0][o] - shots[1][o]), Math.abs(shots[0][o + 1] - shots[1][o + 1]), Math.abs(shots[0][o + 2] - shots[1][o + 2]));
      c.n++;
      if (d) c.diff++;
      c.max = Math.max(c.max, d);
    }
  }
  return r;
}
