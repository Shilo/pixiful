import { prepareMove, loadLib, libUrl, mountEditor, nextTask, rendererQuery, settle, stage, untilPresented, usePointer, workspace } from "./_editor.mjs";
import { rafDrag } from "./_hd.mjs";

export async function setup(params, ctx) {
  usePointer(params);
  const { lib, core } = await loadLib(libUrl(import.meta.url, params));
  // Diagnostic only. Isolate rasterization of the selection overlay from
  // submission of the underlying artwork. Never qualify a hidden outline.
  const ink = new URL(import.meta.url).searchParams.get("ink");
  if (ink === "software") {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, options) {
      if (kind === "2d" && options?.alpha === true) return get.call(this, kind, { ...options, willReadFrequently: true });
      return get.apply(this, arguments);
    };
    ctx.state.restoreContext = () => { HTMLCanvasElement.prototype.getContext = get; };
  }
  const el = await mountEditor(lib, ctx.root, { renderer: rendererQuery(import.meta.url) });
  if (ink === "none") workspace(el).viewport.vector.hideSelection = true;
  const width = Number(params.width ?? 2000);
  const height = Number(params.height ?? 477);
  const block = Number(params.block ?? 0);
  const doc = new core.PixelDocument({ width, height });
  const layers = Number(params.layers ?? 1);
  for (let i = 1; i < layers; i++) doc.addLayer();
  for (let i = 0; i < layers - 1; i++) {
    doc.cel(doc.layers[i].id, doc.frames[0].id).data.fill((0xc0000000 | (i * 8179)) >>> 0);
  }
  const pattern = params.pattern ?? "opaque";
  // Deterministic pixels, with a distinct first pixel that can be checked after placement.
  const cel = doc.cel(doc.layers.at(-1).id, doc.frames[0].id);
  for (let i = 0; i < cel.data.length; i++) {
    if (pattern !== "transparent" || (i + 1) % 7 !== 0) cel.data[i] = 0xff000000 | ((i * 8179) & 0xffffff);
  }
  const landmark = Number(params.landmark) && !block ? { x: Math.floor(width / 4), y: Math.floor(height / 5) } : null;
  if (landmark) {
    for (let y = landmark.y; y < landmark.y + 16; y++) {
      cel.data.fill(0xff13c5fa, y * width + landmark.x, y * width + landmark.x + 16);
    }
  }
  let selection = null;
  if (block) {
    if (block >= Math.min(width, height)) throw new Error("Move block needs room to travel");
    selection = core.Selection.rect(width, height, { x: 0, y: 0, w: block, h: block });
  } else if (pattern === "checkerboard") {
    const mask = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = y % 2; x < width; x += 2) mask[y * width + x] = 1;
    }
    selection = core.Selection.fromMask(width, height, mask);
  } else if (pattern === "masked" || pattern === "fragmented") {
    const mask = new Uint8Array(width * height).fill(1);
    for (let y = Math.floor(height / 3); y < Math.floor(height * 2 / 3); y++) {
      const left = Math.floor(width / 3), removed = Math.floor(width * 2 / 3) - left;
      if (pattern === "masked") mask.fill(0, y * width + left, y * width + left + removed);
      else for (let i = 0; i < removed; i += 16) {
        const x = y * width + Math.floor(width / 6) + i * 2;
        mask.fill(0, x, x + Math.min(16, removed - i));
      }
    }
    selection = core.Selection.fromMask(width, height, mask);
  }
  workspace(el).adoptDocument(doc, "Move benchmark");
  el.setTool("move");
  Object.assign(ctx.state, { el, release: Number(params.release ?? 0), trace: Number(params.trace), landmark, canvas: stage(el), width, height, block, selection, samples: Number(params.samples ?? 8), metric: params.metric ?? "dispatch" });
  await settle();
  await untilPresented(el);
  if (ink === "software" && !stage(el).getContext("2d").getContextAttributes().willReadFrequently) throw new Error("Missing software hint");
  if (Number(params.verify)) ctx.state.before = cel.data.slice();
  ctx.state.placement = Number(params.placement);
  if (ctx.state.trace) installTrace(ctx.state, core);
  if (params.uploads) {
    const backend = workspace(el).viewport.life.backend;
    const upload = backend.uploadArt;
    let uploadedPixels = 0;
    backend.uploadArt = function (rect) {
      uploadedPixels += rect ? rect.w * rect.h : width * height;
      return upload.call(this, rect);
    };
    ctx.state.counter = {
      take() {
        const count = uploadedPixels;
        uploadedPixels = 0;
        return count;
      },
    };
  }
}

export async function run(n, ctx) {
  const s = ctx.state;
  const ed = workspace(s.el).editor;
  const out = { samples: [], metrics: { interval: [], work: [], lift: [], first: [], release: [], commit: [], uploadPixels: [], firstDraw: [], firstDrawWork: [], firstDrawUploadPixels: [] } };
  for (let i = 0; i < n; i++) {
    if (s.block && s.selection.rectangular === false) throw new Error("The small selection unexpectedly materialized its mask");
    if (s.selection) {
      ed.setSelection(s.selection);
      await untilPresented(s.el);
    }
    const traceStart = performance.now();
    s.firstDraw = undefined;
    const travelX = s.block ? s.width - s.block - 1 : 96;
    const travelY = s.block ? s.height - s.block - 1 : 12;
    if (!travelX && !travelY) throw new Error("Move fixture has no cells to travel");
    const offsetX = s.block ? travelX : travelX + 8 * s.release;
    const offsetY = s.block ? travelY : travelY + s.release;
    const corner = s.block - 1;
    const cel = ed.doc.peekCel(ed.activeLayerId, ed.activeFrameId);
    const sentinel = s.block ? cel.get(corner, corner) : 0;
    const destination = cel.get(offsetX, offsetY);
    const started = performance.now();
    const drag = await rafDrag(s, {
      moves: 12,
      path: (step) => s.block
        ? [pathStep(travelX, step), pathStep(travelY, step)]
        : [Math.floor(s.width / 2) + step * 8, Math.floor(s.height / 2) + step],
      prepareMove: prepareMove(s.samples),
      afterDown: async () => {
        await untilPresented(s.el);
        s.counter?.take(); // Don’t attribute lift uploads to the first move.
        if (s.trace) s.startFirst = true;
        if (s.landmark && await landmarkValue(s) === "250,197,19,255") throw new Error("Move landmark was present before displacement");
      },
      isolateFirst: s.metric === "first-work" || Boolean(s.trace || s.landmark),
      afterFirst: s.landmark ? async () => {
        if (await landmarkValue(s) !== "250,197,19,255") throw new Error("First displaced draw did not contain the artwork landmark");
      } : undefined,
      release: s.block ? 0 : s.release,
    });
    const start = performance.now();
    if (s.trace) performance.mark("move:place");
    if (!ed.placeFloating()) throw new Error("Move preview did not place");
    if (s.trace) performance.mark("move:placed");
    out.metrics.commit.push(performance.now() - start);
    if (s.placement) {
      await untilPresented(s.el);
      const end = performance.now();
      (out.metrics.placeFrame ??= []).push(end - start);
      (out.metrics.gesture ??= []).push(end - started);
    }
    if (cel.get(0, 0) !== 0 || cel.get(offsetX, offsetY) !== 0xff000000) throw new Error("Move placed the wrong pixels");
    if (s.block && (cel.get(corner, corner) || cel.get(offsetX + corner, offsetY + corner) !== sentinel)) {
      throw new Error("Move clipped the small selection");
    }
    if (s.before) {
      const hash = await crypto.subtle.digest("SHA-256", cel.data);
      (out.metrics.sha256 ??= []).push(Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join(""));
    }
    ed.undo();
    if (s.before && s.before.some((word, i) => cel.data[i] !== word)) throw new Error("Move undo changed native pixels");
    if (cel.get(0, 0) !== 0xff000000 || cel.get(offsetX, offsetY) !== destination ||
        (s.block && cel.get(corner, corner) !== sentinel)) throw new Error("Move undo did not restore the cel");
    ed.deselect();
    await untilPresented(s.el);
    if (s.metric === "commit") out.samples.push(out.metrics.commit.at(-1));
    else if (s.metric === "lift") out.samples.push(drag.metrics.down);
    else if (s.metric === "first") out.samples.push(drag.samples[0]);
    else if (s.metric === "first-work") out.samples.push(drag.metrics.firstWork);
    else if (s.metric === "steady") out.samples.push(...drag.samples.slice(1));
    else if (s.metric === "interval") out.samples.push(...drag.metrics.interval);
    else if (s.metric === "release") out.samples.push(drag.metrics.up);
    else out.samples.push(...drag.samples);
    out.metrics.interval.push(...drag.metrics.interval);
    out.metrics.work.push(...drag.metrics.work);
    out.metrics.lift.push(drag.metrics.down);
    out.metrics.first.push(drag.samples[0]);
    out.metrics.release.push(drag.metrics.up);
    if (s.trace) {
      if (s.firstDraw === undefined) throw new Error("No draw matched the first displaced position");
      out.metrics.firstDraw.push(s.firstDraw - s.firstStart);
      (out.metrics.trace ??= []).push(performance.getEntries().filter((e) => e.name.startsWith("move:") && e.startTime >= traceStart)
        .map(({ name, startTime, duration }) => ({ name, startTime, duration })));
    }
    if (drag.metrics.firstDrawWork !== undefined) out.metrics.firstDrawWork.push(drag.metrics.firstDrawWork);
    if (s.counter) {
      out.metrics.uploadPixels.push(...drag.metrics.writes);
      if (drag.metrics.firstDrawWrites !== undefined) out.metrics.firstDrawUploadPixels.push(drag.metrics.firstDrawWrites);
    }
    out.metrics.renderer = drag.metrics.renderer;
  }
  return out;
}

function pathStep(travel, step) {
  const position = Math.round(travel * step / 12);
  return step > 0 && travel !== 0 ? Math.max(1, position) : position;
}

async function landmarkValue(s) {
  const [panX, panY, zoom] = s.canvas.dataset.view.split(",").map(Number);
  const x = Math.floor(panX + (s.landmark.x + 19.5) * zoom);
  const y = Math.floor(panY + (s.landmark.y + 8.5) * zoom);
  return String(await s.canvas[Symbol.for("pixiful.readScreen")](x, y, 1, 1, true));
}
// Diagnostic runs only. Wrappers emit intervals on the browser trace.
function installTrace(s, core) {
  const { editor, viewport } = workspace(s.el);
  const backend = viewport.life.backend;
  const wrap = (target, method, name, before, after) => {
    const original = target[method];
    if (typeof original !== "function") throw new Error("Move trace hook missing: " + method);
    target[method] = function (...args) {
      before?.(...args);
      const start = performance.now();
      try {
        return original.apply(this, args);
      } finally {
        performance.measure("move:" + name, { start, end: performance.now() });
        after?.();
      }
    };
  };
  wrap(editor, "lift", "lift");
  wrap(editor, "renderFloating", "preview");
  wrap(editor, "moveFloating", "update", (x, y) => {
    const f = editor.floating;
    if (!s.startFirst || !f || (f.x === x && f.y === y)) return;
    s.firstStart = performance.now();
    performance.mark("move:first-position");
    s.firstPending = { x, y };
    s.startFirst = false;
  });
  wrap(core.Selection.prototype, "edges", "edges");
  wrap(viewport.source.compositor, "composite", "composite");
  wrap(backend, "uploadArt", "upload-submit");
  wrap(backend, "drawPixels", "pixel-submit");
  wrap(viewport.vector, "drawSelection", "outline");
  wrap(viewport, "draw", "draw", undefined, () => {
    const f = editor.floating;
    if (!s.firstPending || f?.x !== s.firstPending.x || f?.y !== s.firstPending.y) return;
    s.firstDraw = performance.now();
    performance.mark("move:first-draw-submitted");
    s.firstPending = null;
  });
}

export async function teardown(ctx) {
  ctx.state.restoreContext?.();
  ctx.state.el?.remove();
  await nextTask();
}
