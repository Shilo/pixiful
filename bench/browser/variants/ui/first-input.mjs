// B7: time from mounting <pixiful-editor> (library chunk already cached) to the first pencil input
// handled and its frame rendered, on a 64x64 (param size), 8-layer (param layers) project passed as options.project.
// sample = ready time + pointerdown/up script time + work in the first frame after the input
// (idle time waiting for vsync is excluded). The first, cold mount of each page is in metrics.coldMs.
// ?renderer= on the variant name forces a render backend (set only while each editor mounts).
import { docToClient, libUrl, loadLib, makeProject, measureEvent, nextTask, pointer, rendererOf, rendererQuery, stage, settle, usePointer } from "./_editor.mjs";

export const meta = { description: "Mount to first pencil input (warm chunk); cold mount in metrics" };

async function once(s, root) {
  const t0 = performance.now();
  const el = document.createElement("pixiful-editor");
  el.options = { project: s.project };
  el.style.cssText = "display:block;width:100%;height:100%";
  const forced = rendererQuery(import.meta.url);
  if (forced) localStorage.setItem("pixiful-renderer", forced);
  try {
    root.append(el);
    await el.ready;
  } finally {
    if (forced) localStorage.removeItem("pixiful-renderer");
  }
  const readyMs = performance.now() - t0;
  const canvas = stage(el);
  const p = docToClient(el, 20, 20);
  const m = await measureEvent(() => {
    pointer(canvas, "pointerdown", p.x, p.y);
    pointer(canvas, "pointerup", p.x, p.y);
  }, { frames: 1 });
  await settle(2);
  const renderer = rendererOf(el);
  el.remove();
  await nextTask();
  return { readyMs, inputMs: m.scriptMs, frameMs: m.frameMs, total: readyMs + m.scriptMs + m.frameMs, renderer };
}

export async function setup(params, ctx) {
  usePointer(params);
  const { lib, core } = await loadLib(libUrl(import.meta.url, params));
  ctx.state.project = await makeProject(core, { size: Number(params.size ?? 64), layers: Number(params.layers ?? 8) });
  ctx.state.cold = await once(ctx.state, ctx.root);
}

export async function run(n, ctx) {
  const samples = [];
  const metrics = { readyMs: [], inputMs: [], frameMs: [], coldMs: ctx.state.cold.total, coldReadyMs: ctx.state.cold.readyMs, renderer: ctx.state.cold.renderer };
  for (let i = 0; i < n; i++) {
    const r = await once(ctx.state, ctx.root);
    samples.push(r.total);
    metrics.readyMs.push(r.readyMs);
    metrics.inputMs.push(r.inputMs);
    metrics.frameMs.push(r.frameMs);
  }
  return { samples, metrics };
}
