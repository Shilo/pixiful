// L2: embedded mount from an already-loaded host page to the first pencil input, library not yet
// loaded (each sample is a new same-origin iframe with its own module map; with --network reference
// the HTTP cache is disabled, so every module is fetched over the reference connection).
// sample = host calls import(lib) -> definePixelEditor -> <pixiful-editor> ready with a size x size
// blank document -> pencil click -> end of the next frame. metrics: readyMs.
// Params: size (default 256, the budget's document).
import { click, frameIn, iframe, libUrl, taskIn, until } from "./_load.mjs";

export const meta = { description: "Embedded element cold mount to first pencil input" };

export async function setup(params, ctx) {
  ctx.state.lib = new URL(libUrl(import.meta.url), location.href).href;
  ctx.state.size = Number(params.size ?? 256);
}

async function once(ctx, i) {
  const f = iframe(ctx.root, `/bench/browser/page/host.html?r=${ctx.round}-${i}-${Math.random().toString(36).slice(2)}`);
  try {
    await until(() => typeof f.contentWindow?.__mount === "function" && f.contentDocument.readyState === "complete");
    const win = f.contentWindow;
    await frameIn(win);
    await taskIn(win);
    const t0 = performance.now();
    const el = await win.__mount(ctx.state.lib, ctx.state.size, ctx.state.size);
    const readyMs = performance.now() - t0;
    click(el, 1, 1);
    await frameIn(win);
    await taskIn(win);
    const total = performance.now() - t0;
    if (!el.dirty) throw new Error("The pencil click did not change the document");
    return { total, readyMs };
  } finally {
    f.remove();
  }
}

export async function run(n, ctx) {
  const samples = [];
  const readyMs = [];
  for (let i = 0; i < n; i++) {
    const r = await once(ctx, i);
    samples.push(r.total);
    readyMs.push(r.readyMs);
  }
  return { samples, metrics: { readyMs } };
}
