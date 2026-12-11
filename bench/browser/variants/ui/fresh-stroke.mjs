import { docToClient, libUrl, loadLib, mountEditor, nextTask, pointer, stage, untilPresented, workspace } from "./_editor.mjs";
import { RES } from "./_hd.mjs";

export const meta = { description: "First pencil input on a newly allocated cel" };

export async function setup(params, ctx) {
  const { lib } = await loadLib(libUrl(import.meta.url, params));
  const [width, height] = RES[params.res ?? 2160];
  const el = await mountEditor(lib, ctx.root, { options: { width, height } });
  const editor = workspace(el).editor;
  const canvas = stage(el);
  await untilPresented(el);
  Object.assign(ctx.state, { el, editor, canvas, x: width / 2, y: height / 2 });
}

export async function run(n, ctx) {
  const { el, editor, canvas, x, y } = ctx.state;
  const { doc, activeLayerId: layer, activeFrameId: frame } = editor;
  const samples = [];
  for (let i = 0; i < n; i++) {
    if (doc.hasCel(layer, frame)) throw new Error("Expected a fresh cel before stroke");
    const point = docToClient(el, x, y);
    const start = performance.now();
    pointer(canvas, "pointerdown", point.x, point.y);
    samples.push(performance.now() - start);
    pointer(canvas, "pointerup", point.x, point.y);
    if (doc.peekCel(layer, frame)?.get(x, y) !== editor.primary) throw new Error("Missing first pencil mark");
    await untilPresented(el);
    editor.undo();
    await untilPresented(el);
    if (doc.hasCel(layer, frame)) throw new Error("Undo did not restore the unallocated cel");
  }
  return { samples };
}

export async function teardown(ctx) {
  ctx.state.el?.remove();
  await nextTask();
}
