import { prepareMove, loadLib, libUrl, mountEditor, nextTask, rendererQuery, settle, stage, untilPresented, usePointer, workspace } from "./_editor.mjs";
import { rafDrag } from "./_hd.mjs";

export async function setup(params, ctx) {
  usePointer(params);
  const { lib, core } = await loadLib(libUrl(import.meta.url, params));
  const el = await mountEditor(lib, ctx.root, { renderer: rendererQuery(import.meta.url) });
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
  let selection = null;
  if (block) {
    if (block >= Math.min(width, height)) throw new Error("Move block needs room to travel");
    selection = core.Selection.rect(width, height, { x: 0, y: 0, w: block, h: block });
  } else if (pattern === "masked") {
    const mask = new Uint8Array(width * height).fill(1);
    for (let y = Math.floor(height / 3); y < Math.floor(height * 2 / 3); y++) {
      mask.fill(0, y * width + Math.floor(width / 3), y * width + Math.floor(width * 2 / 3));
    }
    selection = core.Selection.fromMask(width, height, mask);
  }
  workspace(el).adoptDocument(doc, "Move benchmark");
  el.setTool("move");
  Object.assign(ctx.state, { el, release: Number(params.release ?? 0), trace: Number(params.trace), canvas: stage(el), width, height, block, selection, samples: Number(params.samples ?? 8), metric: params.metric ?? "dispatch" });
  await settle();
  await untilPresented(el);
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
  const out = { samples: [], metrics: { interval: [], work: [], lift: [], first: [], release: [], commit: [], uploadPixels: [], firstDraw: [] } };
  for (let i = 0; i < n; i++) {
    if (s.block && s.selection.rectangular === false) throw new Error("The small selection unexpectedly materialized its mask");
    if (s.selection) {
      ed.setSelection(s.selection);
      await untilPresented(s.el);
    }
    const travelX = s.block ? s.width - s.block - 1 : 96;
    const travelY = s.block ? s.height - s.block - 1 : 12;
    const offsetX = s.block ? travelX : travelX + 8 * s.release;
    const offsetY = s.block ? travelY : travelY + s.release;
    const corner = s.block - 1;
    const cel = ed.doc.peekCel(ed.activeLayerId, ed.activeFrameId);
    const sentinel = s.block ? cel.get(corner, corner) : 0;
    const destination = cel.get(offsetX, offsetY);
    const drag = await rafDrag(s, {
      moves: 12,
      path: (step) => s.block
        ? [Math.round(travelX * step / 12), Math.round(travelY * step / 12)]
        : [Math.floor(s.width / 2) + step * 8, Math.floor(s.height / 2) + step],
      prepareMove: prepareMove(s.samples),
      afterDown: async () => {
        await untilPresented(s.el);
        s.counter?.take(); // Don’t attribute lift uploads to the first move.
        if (s.trace) s.startFirst = true;
      },
      isolateFirst: s.metric === "first-work" || Boolean(s.trace),
      release: s.block ? 0 : s.release,
    });
    const start = performance.now();
    if (s.trace) performance.mark("move:place");
    if (!ed.placeFloating()) throw new Error("Move preview did not place");
    if (s.trace) performance.mark("move:placed");
    out.metrics.commit.push(performance.now() - start);
    if (cel.get(0, 0) !== 0 || cel.get(offsetX, offsetY) !== 0xff000000) throw new Error("Move placed the wrong pixels");
    if (s.block && (cel.get(corner, corner) || cel.get(offsetX + corner, offsetY + corner) !== sentinel)) {
      throw new Error("Move clipped the small selection");
    }
    ed.undo();
    if (cel.get(0, 0) !== 0xff000000 || cel.get(offsetX, offsetY) !== destination ||
        (s.block && cel.get(corner, corner) !== sentinel)) throw new Error("Move undo did not restore the cel");
    ed.deselect();
    await untilPresented(s.el);
    if (s.metric === "commit") out.samples.push(out.metrics.commit.at(-1));
    else if (s.metric === "lift") out.samples.push(drag.metrics.down);
    else if (s.metric === "first") out.samples.push(drag.samples[0]);
    else if (s.metric === "first-work") out.samples.push(drag.metrics.firstWork);
    else if (s.metric === "steady") out.samples.push(...drag.samples.slice(1));
    else if (s.metric === "release") out.samples.push(drag.metrics.up);
    else out.samples.push(...drag.samples);
    out.metrics.interval.push(...drag.metrics.interval);
    out.metrics.work.push(...drag.metrics.work);
    out.metrics.lift.push(drag.metrics.down);
    out.metrics.first.push(drag.samples[0]);
    out.metrics.release.push(drag.metrics.up);
    if (s.trace) {
      out.metrics.firstDraw.push(s.firstDraw - s.firstStart);
      out.metrics.trace = performance.getEntriesByType("measure").filter((e) => e.name.startsWith("move:"))
        .map(({ name, startTime, duration }) => ({ name, startTime, duration }));
    }
    if (s.counter) out.metrics.uploadPixels.push(...drag.metrics.writes);
    out.metrics.renderer = drag.metrics.renderer;
  }
  return out;
}

// Diagnostic runs only. Wrappers emit intervals on the browser trace.
function installTrace(s, core) {
  const { editor, viewport } = workspace(s.el);
  const backend = viewport.life.backend;
  const wrap = (target, method, name, before, after) => {
    const original = target[method];
    if (typeof original !== "function") throw new Error("Move trace hook missing: " + method);
    target[method] = function (...args) {
      before?.();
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
  wrap(editor, "moveFloating", "update", () => {
    if (!s.startFirst) return;
    s.firstStart = performance.now();
    performance.mark("move:first-position");
    s.firstPending = true;
    s.startFirst = false;
  });
  wrap(core.Selection.prototype, "edges", "edges");
  wrap(viewport.source.compositor, "composite", "composite");
  wrap(backend, "uploadArt", "upload-submit");
  wrap(backend, "drawPixels", "pixel-submit");
  wrap(viewport.vector, "drawSelection", "outline");
  wrap(viewport, "draw", "draw", undefined, () => {
    if (!s.firstPending) return;
    s.firstDraw = performance.now();
    performance.mark("move:first-draw-submitted");
    s.firstPending = false;
  });
}

export async function teardown(ctx) {
  ctx.state.el?.remove();
  await nextTask();
}
