import { loadLib, libUrl, mountEditor, nextTask, pointerType, rendererQuery, settle, stage, untilPresented, usePointer, workspace } from "./_editor.mjs";
import { rafDrag } from "./_hd.mjs";

export async function setup(params, ctx) {
  usePointer(params);
  const { lib, core } = await loadLib(libUrl(import.meta.url, params));
  const el = await mountEditor(lib, ctx.root, { renderer: rendererQuery(import.meta.url) });
  const width = Number(params.width ?? 2000);
  const height = Number(params.height ?? 477);
  const doc = new core.PixelDocument({ width, height });
  const pattern = params.pattern ?? "opaque";
  // Deterministic pixels, with a distinct first pixel that can be checked after placement.
  const cel = doc.cel(doc.layers[0].id, doc.frames[0].id);
  for (let i = 0; i < cel.data.length; i++) {
    if (pattern !== "transparent" || (i + 1) % 7 !== 0) cel.data[i] = 0xff000000 | ((i * 8179) & 0xffffff);
  }
  let selection = null;
  if (pattern === "masked") {
    const mask = new Uint8Array(width * height).fill(1);
    for (let y = Math.floor(height / 3); y < Math.floor(height * 2 / 3); y++) {
      mask.fill(0, y * width + Math.floor(width / 3), y * width + Math.floor(width * 2 / 3));
    }
    selection = core.Selection.fromMask(width, height, mask);
  }
  workspace(el).adoptDocument(doc, "Move benchmark");
  el.setTool("move");
  Object.assign(ctx.state, { el, canvas: stage(el), width, height, selection, samples: Number(params.samples ?? 8), metric: params.metric ?? "dispatch" });
  await settle();
  await untilPresented(el);
}

export async function run(n, ctx) {
  const s = ctx.state;
  const ed = workspace(s.el).editor;
  const out = { samples: [], metrics: { interval: [], work: [], lift: [], commit: [] } };
  for (let i = 0; i < n; i++) {
    if (s.selection) ed.setSelection(s.selection);
    const drag = await rafDrag(s, {
      moves: 12,
      path: (step) => [Math.floor(s.width / 2) + step * s.samples, Math.floor(s.height / 2) + step],
      dispatchMove: (canvas, previous, point, buttons) => {
        const event = (fraction) => new PointerEvent("pointermove", {
          clientX: previous.x + (point.x - previous.x) * fraction,
          clientY: previous.y + (point.y - previous.y) * fraction,
          pointerId: 1, pointerType: pointerType(), isPrimary: true,
          button: -1, buttons, bubbles: true, composed: true, cancelable: true,
        });
        const parent = event(1);
        if (s.samples > 1) {
          const samples = Array.from({ length: s.samples }, (_, index) => event((index + 1) / s.samples));
          Object.defineProperty(parent, "getCoalescedEvents", { value: () => samples });
        }
        canvas.dispatchEvent(parent);
      },
    });
    const start = performance.now();
    if (!ed.placeFloating()) throw new Error("Move preview did not place");
    out.metrics.commit.push(performance.now() - start);
    const cel = ed.doc.peekCel(ed.activeLayerId, ed.activeFrameId);
    if (cel.get(0, 0) !== 0 || cel.get(12 * s.samples, 12) !== 0xff000000) throw new Error("Move placed the wrong pixels");
    ed.undo();
    ed.deselect();
    await untilPresented(s.el);
    if (s.metric === "commit") out.samples.push(out.metrics.commit.at(-1));
    else if (s.metric === "lift") out.samples.push(drag.metrics.down);
    else out.samples.push(...drag.samples);
    out.metrics.interval.push(...drag.metrics.interval);
    out.metrics.work.push(...drag.metrics.work);
    out.metrics.lift.push(drag.metrics.down);
    out.metrics.renderer = drag.metrics.renderer;
  }
  return out;
}

export async function teardown(ctx) {
  ctx.state.el?.remove();
  await nextTask();
}
