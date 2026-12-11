import { coalescedMove, loadLib, libUrl, mountEditor, nextTask, rendererQuery, settle, stage, untilPresented, usePointer, workspace } from "./_editor.mjs";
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
  Object.assign(ctx.state, { el, canvas: stage(el), width, height, block, selection, samples: Number(params.samples ?? 8), metric: params.metric ?? "dispatch" });
  await settle();
  await untilPresented(el);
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
  const out = { samples: [], metrics: { interval: [], work: [], lift: [], commit: [], uploadPixels: [] } };
  for (let i = 0; i < n; i++) {
    if (s.block && s.selection.rectangular === false) throw new Error("The small selection unexpectedly materialized its mask");
    if (s.selection) ed.setSelection(s.selection);
    const offsetX = s.block ? s.width - s.block - 1 : 12 * s.samples;
    const offsetY = s.block ? s.height - s.block - 1 : 12;
    const corner = s.block - 1;
    const cel = ed.doc.peekCel(ed.activeLayerId, ed.activeFrameId);
    const sentinel = s.block ? cel.get(corner, corner) : 0;
    const destination = cel.get(offsetX, offsetY);
    const drag = await rafDrag(s, {
      moves: 12,
      path: (step) => s.block
        ? [Math.round(offsetX * step / 12), Math.round(offsetY * step / 12)]
        : [Math.floor(s.width / 2) + step * s.samples, Math.floor(s.height / 2) + step],
      dispatchMove: coalescedMove(s.samples),
    });
    const start = performance.now();
    if (!ed.placeFloating()) throw new Error("Move preview did not place");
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
    else out.samples.push(...drag.samples);
    out.metrics.interval.push(...drag.metrics.interval);
    out.metrics.work.push(...drag.metrics.work);
    out.metrics.lift.push(drag.metrics.down);
    if (s.counter) out.metrics.uploadPixels.push(...drag.metrics.writes);
    out.metrics.renderer = drag.metrics.renderer;
  }
  return out;
}

export async function teardown(ctx) {
  ctx.state.el?.remove();
  await nextTask();
}
