// L4: paste an image file (a synthetic paste event with a DataTransfer file, like a system clipboard
// image) into a blank document of the same size: decode -> floating paste -> first complete frame.
// Params: res (default 2160), format (default png). sample = dispatch until presented.
import { dims, imageFile, loadLib, libUrl, mountBlank, settle, untilPresented, until } from "./_load.mjs";

export const meta = { description: "Paste an image to first frame" };

export async function setup(params, ctx) {
  const { core } = await loadLib(libUrl(import.meta.url));
  const [w, h] = dims({ res: params.res ?? 2160 });
  ctx.state.file = await imageFile(String(params.format ?? "png"), w, h, core);
  ctx.state.el = await mountBlank(ctx.root);
  await ctx.state.el.newDocument(w, h);
  await untilPresented(ctx.state.el);
  await settle(2);
}

export async function run(n, ctx) {
  const { el, file } = ctx.state;
  const ed = el.ws.editor;
  const samples = [];
  for (let i = 0; i < n; i++) {
    const dt = new DataTransfer();
    dt.items.add(file);
    const t0 = performance.now();
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, composed: true, cancelable: true }));
    await until(() => ed.floating);
    await untilPresented(el);
    samples.push(performance.now() - t0);
    // Cancel the floating paste (Escape), untimed.
    ed.cancelFloating();
    if (ed.selection) ed.deselect();
    await untilPresented(el);
    await settle(2);
    if (ed.floating) throw new Error("The floating paste did not clear between samples");
  }
  return { samples };
}

export async function teardown(ctx) {
  ctx.state.el?.remove();
}
