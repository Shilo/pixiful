import {
  docToClient,
  libUrl,
  loadLib,
  mountEditor,
  nextTask,
  pointer,
  stage,
  untilPresented,
  usePointer,
  workspace,
} from "./_editor.mjs";

// Isolate the synchronous command from the follow-up frame task and full result verification.
export async function setup(params, ctx) {
  usePointer(params);
  const { lib, core } = await loadLib(libUrl(import.meta.url, params));
  const size = Number(params.size ?? 1024),
    op = params.op ?? "wand";
  const el = await mountEditor(lib, ctx.root);
  const doc = new core.PixelDocument({ width: size, height: size, history: { maxBytes: 128 << 20 } });
  const pixels = doc.cel(doc.layers[0].id, doc.frames[0].id).data;
  const p = Math.floor(size / 2) - 16;
  const rect = { x: p, y: p, w: 32, h: 32 };
  const color = (i) => (0xff000000 | ((i * 8191) & 0xffffff)) >>> 0;
  for (let i = 0; i < pixels.length; i++) {
    if (op === "rotate") pixels[i] = color(i);
    else if (op === "solid" || (i % size >= p && i % size < p + 32 && ((i / size) | 0) >= p && ((i / size) | 0) < p + 32))
      pixels[i] = 1;
  }
  const ws = workspace(el);
  ws.adoptDocument(doc, "Selection");
  const ed = ws.editor;
  el.setTool(op === "rotate" ? "move" : "select");
  ed.updateSettings({ selectMode: "wand" });
  await untilPresented(el);
  Object.assign(ctx.state, { el, ed, core, pixels, rect, size, op, color, canvas: stage(el) });
}

export async function run(n, ctx) {
  const { el, ed, core, pixels, rect, size, op, color, canvas } = ctx.state;
  const samples = [],
    frameTask = [];
  for (let j = 0; j < n; j++) {
    if (document.hidden) throw new Error("Hidden editor");
    ed.setSelection(op === "invert" ? core.Selection.rect(size, size, rect) : null);
    await untilPresented(el);
    const point = docToClient(el, size / 2, size / 2);
    const start = performance.now();
    if (op === "rotate") ed.transform("rotate");
    else if (op === "invert")
      canvas.dispatchEvent(
        new KeyboardEvent("keydown", { key: "I", shiftKey: true, composed: true, bubbles: true, cancelable: true }),
      );
    else {
      pointer(canvas, "pointerdown", point.x, point.y);
      pointer(canvas, "pointerup", point.x, point.y);
    }
    samples.push(performance.now() - start);
    await untilPresented(el);
    frameTask.push(performance.now() - start);
    if (op === "rotate") {
      for (let i = 0; i < pixels.length; i++) {
        if (pixels[i] !== color((size - 1 - (i % size)) * size + Math.floor(i / size))) throw new Error("Bad rotation");
      }
      ed.undo();
      for (let i = 0; i < pixels.length; i++) if (pixels[i] !== color(i)) throw new Error("Bad undo");
    } else {
      const mask = ed.selection?.mask;
      if (mask?.length !== pixels.length) throw new Error("Missing mask");
      for (let i = 0; i < pixels.length; i++)
        if (mask[i] !== (op === "invert" ? 1 - pixels[i] : pixels[i])) throw new Error("Bad mask");
    }
  }
  return { samples, metrics: { frameTask } };
}

export async function teardown(ctx) {
  ctx.state.el?.remove();
  await nextTask();
}
