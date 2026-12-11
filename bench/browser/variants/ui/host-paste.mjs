import { libUrl, loadLib, mountEditor, nextTask, untilPresented, workspace } from "./_editor.mjs";

export const meta = { description: "Lift and place a floating paste inside a host write boundary" };

export async function setup(params, ctx) {
  const { lib, core } = await loadLib(libUrl(import.meta.url, params));
  const el = await mountEditor(lib, ctx.root);
  const controller = await el.getController();
  const width = 1920, height = 1080;
  const ids = controller.load({
    width, height, layers: [{ key: "art" }], frames: [{ key: "first" }],
    cels: [{ layer: "art", frame: "first", width, height, data: new Uint8ClampedArray(width * height * 4) }],
    policy: { preset: "fixed-structure" },
  });
  const editor = workspace(el).editor;
  const cel = editor.doc.peekCel(ids.layers.art, ids.frames.first);
  if (!cel) throw new Error("Paste fixture should start with an allocated cel");
  const buffer = params.size === "small" ? new core.PixelBuffer(16, 16) : new core.PixelBuffer(width, height);
  const color = core.rgba(147, 67, 219, 128);
  buffer.data.fill(color);
  Object.assign(ctx.state, { el, editor, cel, buffer, color, metric: params.metric ?? "paste" });
  await untilPresented(el);
}

export async function run(n, ctx) {
  const { el, editor, cel, buffer, color, metric } = ctx.state;
  const samples = [];
  const paste = [], place = [];
  for (let i = 0; i < n; i++) {
    const history = editor.doc.history.size;
    const start = performance.now();
    editor.paste(buffer, { x: 0, y: 0 });
    paste.push(performance.now() - start);
    if (!editor.floating || editor.floatingOverhangs) throw new Error("A fitting paste should stay floating");
    await untilPresented(el);
    const placing = performance.now();
    const placed = editor.placeFloating();
    place.push(performance.now() - placing);
    const pastedRows = cel.width * buffer.height;
    if (!placed || editor.doc.history.size !== history + 1 || cel.data.some((word, i) =>
      word !== (i < pastedRows && i % cel.width < buffer.width ? color : 0))) {
      throw new Error("Host paste did not place its exact pixels in one edit");
    }
    editor.undo();
    await untilPresented(el);
    if (editor.doc.history.size !== history || !cel.isEmpty()) {
      throw new Error("Host paste undo did not restore the cel");
    }
    samples.push((metric === "place" ? place : paste).at(-1));
  }
  return { samples, metrics: { paste, place } };
}

export async function teardown(ctx) {
  ctx.state.el?.remove();
  await nextTask();
}
