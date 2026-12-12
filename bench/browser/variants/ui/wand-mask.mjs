import { libUrl, loadLib } from "./_editor.mjs";

export const meta = { description: "Select matching pixels with the magic wand" };

export async function setup(params, ctx) {
  const { core } = await loadLib(libUrl(import.meta.url, params));
  const width = 3840, height = 2160;
  const buffer = new core.PixelBuffer(width, height);
  const x = width / 2, y = height / 2;
  const solid = params.pattern === "solid";
  if (!solid) {
    for (let row = y; row < y + 32; row++) buffer.data.fill(1, row * width + x, row * width + x + 32);
  }
  const check = core.Selection.wand(buffer, x, y);
  if (!check || check.mask.length !== buffer.data.length ||
      check.mask.some((bit, i) => bit !== (solid ? 1 : buffer.data[i]))) {
    throw new Error("Magic wand mask did not match the fixture");
  }
  Object.assign(ctx.state, { buffer, x, y, solid, Selection: core.Selection });
}

export async function run(n, ctx) {
  const { buffer, x, y, solid, Selection } = ctx.state;
  const samples = [];
  for (let i = 0; i < n; i++) {
    const start = performance.now();
    const selection = Selection.wand(buffer, x, y);
    samples.push(performance.now() - start);
    const bounds = selection?.bounds;
    if (!bounds || selection.mask.length !== buffer.data.length || !selection.contains(x, y) ||
        !selection.contains(x + 31, y + 31) || selection.contains(0, 0) !== solid ||
        bounds.x !== (solid ? 0 : x) || bounds.y !== (solid ? 0 : y) ||
        bounds.w !== (solid ? buffer.width : 32) || bounds.h !== (solid ? buffer.height : 32)) {
      throw new Error("Magic wand returned the wrong mask");
    }
  }
  return { samples };
}
