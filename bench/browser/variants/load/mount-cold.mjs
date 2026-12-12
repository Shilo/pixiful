// L2: embedded mount from an already-loaded host page to the first pencil input, library not yet
// loaded (each sample is a new same-origin iframe with its own module map; with --network reference
// the HTTP cache is disabled, so every module is fetched over the reference connection).
// sample = host calls import(lib) -> definePixelEditor -> <pixiful-editor> ready with a size x size
// blank document -> pencil click -> end of the next frame. metrics: readyMs, waterfall (script
// requests, start-end ms from the mount call), gpuMs (ms from the mount call until the editor draws
// with WebGL 2 or WebGPU: readyMs if it does at ready, else when `data-renderer` changes, waited for
// up to 2 s after the sample; null if it never does).
// Params: size (default 256, the budget's document). The variant query ?renderer= forces a backend
// (the `pixiful-renderer` localStorage override, shared with the same-origin iframe; removed in teardown).
import { click, frameIn, iframe, libUrl, removeFrame, rendererOf, taskIn, toParentClock, until, usePointer } from "./_load.mjs";
import { rendererQuery } from "../ui/_editor.mjs";

const forced = rendererQuery(import.meta.url);

export const meta = { description: "Embedded element cold mount to first pencil input" };

export async function setup(params, ctx) {
  usePointer(params);
  ctx.state.lib = new URL(libUrl(import.meta.url), location.href).href;
  ctx.state.size = Number(params.size ?? 256);
  if (forced) localStorage.setItem("pixiful-renderer", forced);
}

export function teardown() {
  if (forced) localStorage.removeItem("pixiful-renderer");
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
    const gpu = () => /^web/.test(rendererOf(el));
    let gpuMs = gpu() ? readyMs : null;
    const mo = new win.MutationObserver(() => {
      if (gpuMs === null && gpu()) gpuMs = performance.now() - t0;
    });
    // Builds before the render backends (ca0823c) have no `data-renderer`.
    const tagged = rendererOf(el) !== "unset";
    if (tagged) mo.observe(el.shadowRoot.querySelector(".stage"), { attributeFilter: ["data-renderer"] });
    click(el, 1, 1);
    await frameIn(win);
    await taskIn(win);
    const total = performance.now() - t0;
    if (!el.dirty) throw new Error("The pencil click did not change the document");
    if (tagged) await until(() => gpuMs !== null, win, 2000).catch(() => {});
    mo.disconnect();
    const at = (t) => Math.round(toParentClock(win, t) - t0);
    const waterfall = win.performance.getEntriesByType("resource").filter((r) => r.name.endsWith(".js"))
      .map((r) => `${r.name.split("/").pop()} ${at(r.startTime)}-${at(r.responseEnd)}`);
    return { total, readyMs, gpuMs, waterfall, renderer: rendererOf(el) };
  } finally {
    removeFrame(f);
  }
}

export async function run(n, ctx) {
  const samples = [];
  const readyMs = [];
  const gpuMs = [];
  const waterfall = [];
  const renderer = [];
  for (let i = 0; i < n; i++) {
    const r = await once(ctx, i);
    samples.push(r.total);
    readyMs.push(r.readyMs);
    gpuMs.push(r.gpuMs);
    waterfall.push(r.waterfall);
    renderer.push(r.renderer);
  }
  return { samples, metrics: { readyMs, gpuMs, waterfall, renderer } };
}
