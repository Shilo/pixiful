// Shared helpers for variants. Import with
//   import { ... } from "/bench/browser/page/helpers.mjs";

/** Deterministic noisy RGBA test image (about 1 in 4 pixels opaque, some translucent). */
export function noiseImageData(width, height, seed = 7) {
  const img = new ImageData(width, height);
  const px = new Uint32Array(img.data.buffer);
  let s = seed >>> 0;
  for (let i = 0; i < px.length; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    px[i] = s & 3 ? 0 : (s & 0x00ffffff) | ((s >>> 31 ? 0xff : 0x80) << 24);
  }
  return img;
}

/** Visible canvas of a CSS size appended to root, with pixel-art defaults. */
export function makeCanvas(root, width, height, { cssWidth = width, cssHeight = height } = {}) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  c.style.width = `${cssWidth}px`;
  c.style.height = `${cssHeight}px`;
  c.style.imageRendering = "pixelated";
  root.append(c);
  return c;
}

/**
 * Force a 2D canvas to finish pending raster work. It copies one pixel into a
 * 1×1 probe canvas and reads that back. Reading the canvas under test
 * directly with getImageData would make Chromium demote it to a CPU
 * (software) canvas after a few readbacks, which changes what is measured.
 */
let probe;
export function sync2d(ctx2d) {
  probe ??= Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  probe.drawImage(ctx2d.canvas, 0, 0, 1, 1, 0, 0, 1, 1);
  probe.getImageData(0, 0, 1, 1);
}

/** Force a WebGL context to finish pending GPU work (one-pixel readPixels stalls the pipeline). */
const pixel = new Uint8Array(4);
export function syncGl(gl) {
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
}

/** Wait for WebGPU queue completion (resolves after submitted work finishes on the GPU). */
export function syncGpu(device) {
  return device.queue.onSubmittedWorkDone();
}

export const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

/**
 * Run `perFrame(i)` inside n consecutive animation frames and return the
 * rAF-to-rAF intervals in ms. Use as `return { samples: await rafIntervals(...) }`
 * from run() for frame-time scenarios (pan/zoom at 60 Hz, animated ants).
 * Note: intervals are quantized to the display refresh; report the share of
 * intervals over 1.5 frame budgets as "dropped frames" too.
 */
export async function rafIntervals(n, perFrame) {
  const out = [];
  let prev = await new Promise((r) => requestAnimationFrame(r));
  for (let i = 0; i < n; i++) {
    const t = await new Promise((r) =>
      requestAnimationFrame((ts) => {
        perFrame?.(i, ts);
        r(ts);
      }),
    );
    out.push(t - prev);
    prev = t;
  }
  return out;
}
