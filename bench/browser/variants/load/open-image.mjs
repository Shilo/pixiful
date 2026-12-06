// L3: open an image file as a new document in a mounted editor: decode -> document -> first complete
// frame (time-sliced recomposites finished). Params: format = png | jpeg | webp | gif,
// res = 256 | 1080 (1920x1080) | 2160 (3840x2160). The image is the layer-0 HD field (smooth
// gradients plus noise, 1 pixel in 5 at alpha 160; GIF: opaque, quantized to 256 colors).
// sample = el.open(file) until presented. metrics: openMs (the open promise alone).
import { dims, imageFile, loadLib, libUrl, mountBlank, settle, untilPresented } from "./_load.mjs";

export const meta = { description: "Open PNG/JPEG/WebP/GIF to first frame" };

export async function setup(params, ctx) {
  const { core } = await loadLib(libUrl(import.meta.url));
  const [w, h] = dims(params);
  ctx.state.file = await imageFile(String(params.format ?? "png"), w, h, core);
  ctx.state.size = [w, h];
  ctx.state.el = await mountBlank(ctx.root);
}

export async function run(n, ctx) {
  const { el, file, size } = ctx.state;
  const samples = [];
  const openMs = [];
  for (let i = 0; i < n; i++) {
    await el.newDocument(8, 8);
    await settle(2);
    const t0 = performance.now();
    await el.open(file);
    openMs.push(performance.now() - t0);
    await untilPresented(el);
    samples.push(performance.now() - t0);
    const doc = el.ws.editor.doc;
    if (doc.width !== size[0] || doc.height !== size[1]) throw new Error(`Opened ${doc.width}x${doc.height}, expected ${size}`);
  }
  return { samples, metrics: { openMs, bytes: file.size } };
}

export async function teardown(ctx) {
  ctx.state.el?.remove();
}
