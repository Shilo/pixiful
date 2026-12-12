// High-definition, full-coverage documents for the ui/hd-* variants.
// Params: res = 1080 (1920x1080) | 2160 (3840x2160), layers (default 1), frames (default 1).
// Every pixel is set: layer 0 is an opaque "photographic" field (smooth gradients plus
// noise, 1 in 5 pixels translucent); upper layers are noise, half opaque and half
// translucent (alpha 96), so every layer contributes to the composite.
// The document is built with the editor's own PixelDocument class and handed to the
// workspace with adoptDocument (the path a re-inserted element uses). Serializing a
// 3840x2160x8 project for loadProject takes about 37 s, which is why this does not
// use the public project path; update here if the refactor renames adoptDocument.
import { defineUiVariant, loadLib, libUrl, mountEditor, nextFrame, nextTask, pointer, settle, stage, workspace, mutationCounter, installProfiler, docToClient, untilPresented, rendererOf, rendererQuery, usePointer } from "./_editor.mjs";

export const RES = { 1080: [1920, 1080], 2160: [3840, 2160] };

export function fill(data, w, h, layer, frame) {
  let s = (0x9e3779b9 ^ (layer * 7919 + frame * 104729)) >>> 0;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      s = (Math.imul(s, 1103515245) + 12345) >>> 0;
      if (layer === 0) {
        const r = ((x * 255) / w + (s & 31)) & 255;
        const g = ((y * 255) / h + ((s >> 5) & 31)) & 255;
        const b = (((x + y + frame * 97) & 255) ^ ((s >> 10) & 15)) & 255;
        const a = s % 5 === 0 ? 160 : 255;
        data[i] = ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
      } else {
        const a = s & 0x80000000 ? 255 : 96;
        data[i] = ((a << 24) | (s & 0xffffff)) >>> 0;
      }
    }
  }
}

export async function adoptHd(el, { res = 1080, layers = 1, frames = 1 } = {}) {
  const [w, h] = RES[res] ?? RES[1080];
  const ws = workspace(el);
  const Doc = ws.editor.doc.constructor;
  const doc = new Doc({ width: w, height: h, history: { maxBytes: 512 * 1024 * 1024 } });
  for (let i = 1; i < layers; i++) doc.addLayer();
  for (let i = 1; i < frames; i++) doc.addFrame();
  doc.layers.forEach((l, li) => doc.frames.forEach((f, fi) => fill(doc.cel(l.id, f.id).data, w, h, li, fi)));
  if (typeof ws.adoptDocument !== "function") throw new Error("workspace.adoptDocument missing: update _hd.mjs");
  ws.adoptDocument(doc, `HD ${w}x${h}`);
  await settle(4);
  // Builds with a time-sliced recomposite (after ca0823c) are still compositing the new document
  // here: a 4K × 8 composite takes about 30 frames at CPU 1×. Without this wait its last slices
  // landed in the first timed events of a page (the "first 4K zoom" p95 of about 15 ms,
  // docs/research/stack-refactor/18-before-after.md).
  await untilPresented(el);
  return { w, h };
}

const hdParams = (p) => ({ res: Number(p.res ?? 1080), layers: Number(p.layers ?? 1), frames: Number(p.frames ?? 1) });

/** Mounts a blank editor (on the backend the variant query ?renderer= asks for), adopts the HD document, then runs `prepare`. */
export async function setupHd(moduleUrl, params, ctx, prepare) {
  usePointer(params);
  // deviceMemory=<GiB>: a phone's navigator.deviceMemory, read when the editor mounts (cache budget).
  if (params.deviceMemory) Object.defineProperty(Navigator.prototype, "deviceMemory", { configurable: true, get: () => Number(params.deviceMemory) });
  const { lib } = await loadLib(libUrl(moduleUrl, params));
  const el = await mountEditor(lib, ctx.root, { renderer: rendererQuery(moduleUrl) });
  const s = Object.assign(ctx.state, { el, canvas: stage(el), i: 0 });
  Object.assign(s, await adoptHd(el, hdParams(params)));
  await prepare?.(s, params);
  await settle(3);
  s.counter = mutationCounter(el);
  s.profiler = Number(params.profile) ? installProfiler(el, undefined, { deep: Number(params.profile) > 1 }) : null;
  return s;
}

/** State-event HD variant: same measurement as defineUiVariant, HD document. */
export function defineHdVariant(moduleUrl, spec) {
  const base = defineUiVariant(moduleUrl, { ...spec, doc: { size: 8 } });
  return {
    async setup(params, ctx) {
      await setupHd(moduleUrl, params, ctx, spec.prepare);
      ctx.state.nullMs = 0;
    },
    run: base.run,
    teardown: base.teardown,
  };
}

/**
 * Pointer drag driven by animation frames, like a real pointer that delivers one
 * (coalesced) move per frame. A self-chaining rAF callback registers the next
 * frame first, then dispatches the move, so it runs before the viewport's draw
 * callback in every frame. Per frame it records:
 *   interval  rAF-to-rAF time (frame pacing; quantized to the refresh)
 *   move      synchronous pointermove dispatch time (the sample)
 *   work      from the callback start to a task after the frame: rAF callbacks
 *             (incl. the canvas draw of the previous move), style, layout, paint record
 */
export async function rafDrag(s, { moves = 120, path, button = 1, dispatchMove, prepareMove, afterDown, afterFirst, afterRelease, isolateFirst = false, release = 0 }) {
  const pts = Array.from({ length: moves + 1 }, (_, i) => {
    const [x, y] = path(i);
    return docToClient(s.el, x, y);
  });
  const prepared = prepareMove && pts.slice(1).map((p, i) => prepareMove(s.canvas, pts[i], p, button));
  const releasePoint = release ? docToClient(s.el, ...path(moves + release)) : pts[moves];
  s.profiler?.reset();
  s.counter?.take();
  const downStart = performance.now();
  pointer(s.canvas, "pointerdown", pts[0].x, pts[0].y, button);
  const down = performance.now() - downStart;
  await nextTask();
  if (afterDown) await afterDown();
  const move = [], interval = [], work = [], writes = [];
  let last = 0, lastDispatch = 0, lastStamp;
  let firstWork, firstDrawWork, firstDrawWrites;
  await new Promise((done, reject) => {
    let i = 0;
    const cb = (stamp) => {
      const t = performance.now();
      if (last) interval.push(t - last);
      last = t;
      if (isolateFirst && i === 1 && firstWork === undefined) {
        nextTask().then(async () => {
          firstDrawWork = performance.now() - t;
          firstDrawWrites = s.counter?.take() ?? 0;
          if (!Number.isFinite(work[0])) throw new Error("Missing first dispatch completion");
          firstWork = work[0] + firstDrawWork;
          if (afterFirst) await afterFirst();
          last = 0; // This isolated measurement inserts a frame outside steady pacing.
          requestAnimationFrame(cb);
        }).catch(reject);
        return;
      }
      if (i >= moves) {
        // One more frame so the last move's draw is counted.
        nextTask().then(() => {
          work.push(performance.now() - t);
          writes.push(s.counter?.take() ?? 0);
          done();
        });
        return;
      }
      requestAnimationFrame(cb);
      s.profiler?.begin("script");
      const previous = pts[i];
      const p = pts[++i];
      const dispatchStart = performance.now();
      if (prepared) prepared[i - 1]();
      else if (dispatchMove) dispatchMove(s.canvas, previous, p, button);
      else pointer(s.canvas, "pointermove", p.x, p.y, button);
      move.push(performance.now() - dispatchStart);
      lastDispatch = dispatchStart;
      lastStamp = stamp;
      s.profiler?.begin("frame");
      nextTask().then(() => {
        work.push(performance.now() - t);
        writes.push(s.counter?.take() ?? 0);
      });
    };
    requestAnimationFrame(cb);
  });
  s.profiler?.end();
  const upStart = performance.now();
  pointer(s.canvas, "pointerup", releasePoint.x, releasePoint.y, 0);
  const up = performance.now() - upStart;
  if (afterRelease) {
    const frameStamp = await nextFrame();
    const frameStart = performance.now();
    await nextTask();
    // An earlier last draw can leave more time until the next refresh. Keep the
    // previous input as a second starting point for the same verified response.
    const end = performance.now();
    // Separate the animation clock from work after the callback begins.
    // Neither timestamp measures when a physical display presents pixels.
    afterRelease(end - upStart, end - lastDispatch, frameStamp - lastStamp, end - frameStart);
    await settle(1);
  } else await settle(2);
  const metrics = { events: moves, interval, work, writes, down, up, firstWork, firstDrawWork, firstDrawWrites, renderer: rendererOf(s.el) };
  if (s.profiler) metrics.profile = s.profiler.snapshot();
  return { samples: move, metrics };
}

export { nextFrame };
