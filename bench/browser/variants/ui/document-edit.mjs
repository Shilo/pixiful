import { libUrl, loadLib, mountEditor, nextTask, settle, untilPresented, workspace } from "./_editor.mjs";
import { RES } from "./_hd.mjs";

const OPAQUE = 0xff123456;
const TRANSLUCENT = 0x804876ab;

export async function setup(params, ctx) {
  const [width, height] = RES[Number(params.res ?? 2160)];
  const { lib, core } = await loadLib(libUrl(import.meta.url, params));
  const doc = new core.PixelDocument({ width, height, history: { maxBytes: 256 * 1024 * 1024 } });
  const layer = doc.layers[0].id;
  const frame = doc.frames[0].id;
  const cel = doc.cel(layer, frame);
  cel.data.fill(OPAQUE);
  cel.set(width - 1, height - 1, TRANSLUCENT);
  const target = { x: width - 64, y: height - 64, w: 64, h: 64 };
  Object.assign(ctx.state, { doc, layer, frame, width, height, target });
  if (params.op === "read") {
    const edit = doc.beginEdit(layer, frame, "Committed read sample");
    edit.buffer.set(width - 1, height - 1, 0);
    edit.touch(target);
    ctx.state.edit = edit;
  } else {
    const el = await mountEditor(lib, ctx.root, { renderer: "webgl2" });
    workspace(el).adoptDocument(doc, "Resize benchmark");
    ctx.state.el = el;
    await settle();
    await untilPresented(el);
  }
}

export async function run(n, ctx) {
  const { doc, el, edit, layer, frame, width, height, target } = ctx.state;
  const samples = [];
  const presented = [];
  const undo = [];
  for (let i = 0; i < n; i++) {
    const start = performance.now();
    if (edit) {
      const bytes = doc.readRect(layer, frame, target, { committed: true });
      samples.push(performance.now() - start);
      const pixels = new Uint32Array(bytes.buffer);
      if (pixels[0] !== OPAQUE || pixels.at(-1) !== TRANSLUCENT) throw new Error("Incorrect committed read");
    } else {
      doc.resize(width - 32, height + 32, "se");
      samples.push(performance.now() - start);
      await untilPresented(el);
      presented.push(performance.now() - start);
      const resized = doc.peekCel(layer, frame);
      if (resized.get(0, 0) !== 0 || resized.get(0, 32) !== OPAQUE ||
          resized.get(width - 33, height + 31) !== TRANSLUCENT) throw new Error("Incorrect resize");
      const undoStart = performance.now();
      doc.history.undo();
      await untilPresented(el);
      undo.push(performance.now() - undoStart);
      if (doc.width !== width || doc.height !== height ||
          doc.peekCel(layer, frame).get(width - 1, height - 1) !== TRANSLUCENT) throw new Error("Resize undo failed");
    }
  }
  return { samples, metrics: { presented, undo } };
}

export async function teardown(ctx) {
  ctx.state.edit?.cancel();
  ctx.state.el?.remove();
  await nextTask();
}
