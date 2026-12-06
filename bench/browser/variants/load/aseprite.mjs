// L6: Aseprite open and save. Params: op = open | save, res (default 1080), layers (default 4).
//   save  sample = el.exportImage({ format: "aseprite" }) on a full-coverage document.
//   open  sample = el.open(file.aseprite) until presented. The file is written in setup by the
//         build under test from the same document.
import { adoptFilled, dims, layerCount, loadLib, libUrl, mountBlank, settle, untilPresented } from "./_load.mjs";

export const meta = { description: "Aseprite open (to first frame) or save" };

export async function setup(params, ctx) {
  await loadLib(libUrl(import.meta.url));
  const [w, h] = dims(params);
  const layers = layerCount(params, 4);
  const el = (ctx.state.el = await mountBlank(ctx.root));
  ctx.state.op = String(params.op ?? "open");
  ctx.state.size = [w, h, layers];
  await adoptFilled(el, w, h, layers);
  if (ctx.state.op === "open") {
    const blob = await el.exportImage({ format: "aseprite" });
    ctx.state.file = new File([blob], "fixture.aseprite", { type: "application/x-aseprite" });
  }
}

export async function run(n, ctx) {
  const { el, op, file, size } = ctx.state;
  const samples = [];
  const metrics = { bytes: 0 };
  for (let i = 0; i < n; i++) {
    if (op === "save") {
      const t0 = performance.now();
      const blob = await el.exportImage({ format: "aseprite" });
      samples.push(performance.now() - t0);
      metrics.bytes = blob.size;
      await settle(1);
    } else {
      await el.newDocument(8, 8);
      await settle(2);
      const t0 = performance.now();
      await el.open(file);
      await untilPresented(el);
      samples.push(performance.now() - t0);
      const d = el.ws.editor.doc;
      if (d.width !== size[0] || d.height !== size[1] || d.layers.length !== size[2]) throw new Error("Opened the wrong document");
      metrics.bytes = file.size;
    }
  }
  return { samples, metrics };
}

export async function teardown(ctx) {
  ctx.state.el?.remove();
}
