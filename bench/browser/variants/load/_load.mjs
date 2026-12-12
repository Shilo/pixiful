// Shared in-page helpers for the load-path scenarios (bench/browser/scenarios/load-*.mjs).
// Method and results: docs/research/stack-refactor/13-load-paths.md
//
// Builds: a variant loads the library from /dist/index.js and the standalone app from
// /dist-app/index.html unless its name carries ?lib=<url> or ?app=<url>, so one variant file runs
// against a frozen "before" build and the current build in the same interleaved run:
//   --variants "load/open-image?lib=/bench/browser/builds/before/index.js,load/open-image"
//
// Fixtures never go through either build's project serializer: projectText() below writes the
// project format itself (version 1, deflate-raw+base64 cels), so "before" and "after" parse
// byte-identical input, and building a 3840x2160x8 fixture does not take the old 37 s.
import { RES, fill } from "../ui/_hd.mjs";
import { loadLib, nextFrame, nextTask, pointerType, rendererOf, settle, untilPresented, usePointer, workspace } from "../ui/_editor.mjs";

// untilPresented (wait for a complete, presented picture) is shared with the UI variants.
export { RES, fill, loadLib, nextFrame, nextTask, rendererOf, settle, untilPresented, usePointer, workspace };

const query = (moduleUrl, key) => new URL(moduleUrl).searchParams.get(key);
export const libUrl = (moduleUrl) => query(moduleUrl, "lib") ?? "/dist/index.js";
export const appUrl = (moduleUrl) => query(moduleUrl, "app") ?? "/dist-app/index.html";

/** [width, height] from params.res (256, 512: square; 1080: 1920x1080; 2160: 3840x2160) or params.doc ("<res>x<layers>"). */
export const dims = (params) => {
  const res = Number(params.doc ? String(params.doc).split("x")[0] : params.res ?? 1080);
  return RES[res] ?? [res, res];
};

/** Layer count from params.doc ("<res>x<layers>") or params.layers. */
export const layerCount = (params, fallback) => Number(params.doc ? String(params.doc).split("x")[1] : params.layers ?? fallback);

/** Mounts a blank editor filling `root` and resolves once it is ready and settled. */
export async function mountBlank(root, options = {}, tag = "pixiful-editor") {
  const el = document.createElement(tag);
  el.options = options;
  el.style.cssText = "display:block;width:100%;height:100%";
  root.append(el);
  await el.ready;
  await settle(3);
  return el;
}

/** RGBA pixels (packed, little endian) of the deterministic HD field for one layer. */
export function pixels(w, h, layer = 0) {
  const data = new Uint32Array(w * h);
  fill(data, w, h, layer, 0);
  return data;
}

/** Encodes the layer-0 field as an image file. GIF is quantized to a 3-3-2 palette (256 colors) and encoded with the library's GIF encoder. */
export async function imageFile(format, w, h, core) {
  const data = pixels(w, h, 0);
  if (format === "gif") {
    for (let i = 0; i < data.length; i++) {
      const v = data[i];
      // 3-3-2 levels, opaque (GIF has 1-bit alpha; keep it simple and opaque).
      const r = v & 0xe0, g = (v >> 8) & 0xe0, b = (v >> 16) & 0xc0;
      data[i] = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
    }
    const bytes = core.encodeGif(w, h, [{ data, duration: 100 }]);
    return new File([bytes], `fixture.gif`, { type: "image/gif" });
  }
  // Playwright's WebKit on Windows has no OffscreenCanvas: encode through a detached <canvas> there.
  const offscreen = typeof OffscreenCanvas !== "undefined";
  const c = offscreen ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = c.getContext("2d");
  ctx.putImageData(new ImageData(new Uint8ClampedArray(data.buffer), w, h), 0, 0);
  const type = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp" }[format];
  if (!type) throw new Error(`Unknown format ${format}`);
  const blob = offscreen ? await c.convertToBlob({ type, quality: 0.9 }) : await new Promise((resolve) => c.toBlob(resolve, type, 0.9));
  if (!blob) throw new Error(`This browser cannot encode ${type}`);
  if (blob.type !== type) throw new Error(`This browser cannot encode ${type}`);
  return new File([blob], `fixture.${format === "jpeg" ? "jpg" : format}`, { type });
}

async function deflateRaw(bytes) {
  const out = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer();
  return new Uint8Array(out);
}

function base64(bytes) {
  if (typeof bytes.toBase64 === "function") return bytes.toBase64();
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * A project file (format version 1) with `layers` full-coverage layers of the HD field, written
 * independently of the library under test. Cels: deflate-raw+base64, like the editor writes them.
 */
export async function projectText(w, h, layers) {
  const cels = [];
  for (let l = 0; l < layers; l++) {
    const data = pixels(w, h, l);
    cels.push({ layer: `l${l}`, frame: "f0", encoding: "deflate-raw+base64", data: base64(await deflateRaw(new Uint8Array(data.buffer))) });
  }
  return JSON.stringify({
    format: "pixel-editor-project",
    version: 1,
    width: w,
    height: h,
    palette: ["#000000", "#ffffff"],
    layers: Array.from({ length: layers }, (_, l) => ({ id: `l${l}`, name: `Layer ${l + 1}`, visible: true, locked: false, opacity: 1 })),
    frames: [{ id: "f0", duration: 100 }],
    cels,
  });
}

/** Fills an editor's document in place with the HD field (layers added as needed), without the project path. */
export async function adoptFilled(el, w, h, layers) {
  const ws = workspace(el);
  const Doc = ws.editor.doc.constructor;
  const doc = new Doc({ width: w, height: h, history: { maxBytes: 512 * 1024 * 1024 } });
  for (let i = 1; i < layers; i++) doc.addLayer();
  doc.layers.forEach((l, li) => fill(doc.cel(l.id, doc.frames[0].id).data, w, h, li, 0));
  ws.adoptDocument(doc, `Fixture ${w}x${h}`);
  await untilPresented(el);
  await settle(2);
  return doc;
}

/** Stage canvas inside an editor whose pointer capture calls never throw (synthetic pointers). */
export function stageOf(el) {
  const canvas = el.shadowRoot.querySelector(".stage canvas");
  if (!canvas) throw new Error("No .stage canvas");
  const proto = canvas.ownerDocument.defaultView.HTMLElement.prototype;
  for (const name of ["setPointerCapture", "releasePointerCapture"]) {
    const orig = proto[name];
    canvas[name] = function (id) {
      try {
        return orig.call(this, id);
      } catch {
        return undefined;
      }
    };
  }
  return canvas;
}

/** A pencil click at document pixel (x, y), using the element's own realm for the events (pointer type from usePointer). */
export function click(el, x, y) {
  const canvas = stageOf(el);
  const p = el.ws.viewport.toClient(x + 0.5, y + 0.5);
  const PE = canvas.ownerDocument.defaultView.PointerEvent;
  const init = { clientX: p.x, clientY: p.y, pointerId: 1, pointerType: pointerType(), isPrimary: true, button: 0, bubbles: true, composed: true, cancelable: true };
  canvas.dispatchEvent(new PE("pointerdown", { ...init, buttons: 1 }));
  canvas.dispatchEvent(new PE("pointerup", { ...init, buttons: 0 }));
}

/** Resolves in a new task of `win` (an iframe's own event loop turn). */
export const taskIn = (win) => new Promise((r) => {
  const ch = new win.MessageChannel();
  ch.port1.onmessage = () => r();
  ch.port2.postMessage(0);
});
export const frameIn = (win) => new Promise((r) => win.requestAnimationFrame(() => r()));

/** Polls (one task per check, no timers clamped to 4 ms) until fn() is truthy. */
export async function until(fn, win = window, timeoutMs = 120_000) {
  const t0 = performance.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (performance.now() - t0 > timeoutMs) throw new Error("Timed out waiting");
    await new Promise((r) => win.setTimeout(r, 1));
  }
}

/** Deletes the standalone app's recovery database (empty-cache cold start). */
export function clearRecovery() {
  return Promise.all(["pixiful-recovery", "pixel-editor"].map((name) => new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(name);
    // A blocked delete is still pending. Start the next fixture only after it commits.
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  })));
}

export function iframe(root, src) {
  const f = document.createElement("iframe");
  f.style.cssText = "position:absolute;inset:0;width:100%;height:100%;border:0";
  f.src = src;
  root.append(f);
  return f;
}

/** After timing, return focus inside the same tab before its active document disappears. */
export function removeFrame(f) {
  if (document.activeElement === f && document.hasFocus()) window.focus();
  f.remove();
}

/** Times on the iframe's clock as times on this page's clock. */
export const toParentClock = (win, t) => t + win.performance.timeOrigin - performance.timeOrigin;
