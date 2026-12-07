// B8 (timing half): one cycle = append <pixiful-editor> on a 64x64, 8-layer project, await ready,
// remove it and let the deferred teardown run. Leak counts (DOM nodes, listeners, heap) come from
// bench/browser/ui-leaks.mjs, which drives the same cycle with CDP between checkpoints.
// ?renderer= on the variant name forces a render backend (set only while each editor mounts).
import { libUrl, loadLib, makeProject, nextTask, rendererOf, rendererQuery } from "./_editor.mjs";

export const meta = { description: "Mount/unmount cycle time" };

const forced = rendererQuery(import.meta.url);

export async function cycle(project, root, renderer = forced) {
  const el = document.createElement("pixiful-editor");
  el.options = { project };
  el.style.cssText = "display:block;width:100%;height:100%";
  if (renderer) localStorage.setItem("pixiful-renderer", renderer);
  try {
    root.append(el);
    await el.ready;
  } finally {
    if (renderer) localStorage.removeItem("pixiful-renderer");
  }
  globalThis.__cycleHook?.(el);
  const used = rendererOf(el);
  el.remove();
  await nextTask();
  return used;
}

export async function setup(params, ctx) {
  const { core } = await loadLib(libUrl(import.meta.url, params));
  ctx.state.project = await makeProject(core, { size: 64, layers: Number(params.layers ?? 8) });
  ctx.state.renderer = await cycle(ctx.state.project, ctx.root);
}

export async function run(n, ctx) {
  const samples = [];
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    await cycle(ctx.state.project, ctx.root);
    samples.push(performance.now() - t0);
  }
  return { samples, metrics: { renderer: ctx.state.renderer } };
}
