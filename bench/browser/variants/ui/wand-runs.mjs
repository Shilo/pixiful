import { libUrl, loadLib } from "./_editor.mjs";

// Comb teeth are one pixel wide. Every other row joins all the teeth.
// In global mode the teeth are disconnected and only Shift+Wand should find them all.
export async function setup(params, ctx) {
  const { core } = await loadLib(libUrl(import.meta.url, params));
  const size = Number(params.size ?? 1024);
  const buffer = new core.PixelBuffer(size, size);
  const global = params.pattern === "global";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) buffer.set(x, y, x % 2 && (global || y % 2) ? 2 : 1);
  }
  const original = buffer.data.slice();
  Object.assign(ctx.state, { buffer, original, global, Selection: core.Selection });
}

export function run(n, ctx) {
  const { buffer, original, global, Selection } = ctx.state;
  const samples = [];
  for (let j = 0; j < n; j++) {
    const t = performance.now();
    const result = Selection.wand(buffer, 0, 0, global);
    samples.push(performance.now() - t);
    const mask = result?.mask;
    if (mask?.length !== original.length) throw new Error("Wrong mask length");
    for (let i = 0; i < mask.length; i++) {
      if (original[i] !== buffer.data[i] || mask[i] !== Number(original[i] === 1)) throw new Error("Wrong wand region");
    }
  }
  return { samples };
}
