// B8 (timing half): one cycle = append <pixiful-editor> on a 64x64, 8-layer project, await ready,
// remove it and let the deferred teardown run. Leak counts (DOM nodes, listeners, heap) come from
// bench/browser/ui-leaks.mjs, which drives the same cycle with CDP between checkpoints.
import { libUrl, loadLib, makeProject, nextTask } from "./_editor.mjs";

export const meta = { description: "Mount/unmount cycle time" };

export async function cycle(project, root) {
  const el = document.createElement("pixiful-editor");
  el.options = { project };
  el.style.cssText = "display:block;width:100%;height:100%";
  root.append(el);
  await el.ready;
  globalThis.__cycleHook?.(el);
  el.remove();
  await nextTask();
}

export async function setup(params, ctx) {
  const { core } = await loadLib(libUrl(import.meta.url, params));
  ctx.state.project = await makeProject(core, { size: 64, layers: Number(params.layers ?? 8) });
  await cycle(ctx.state.project, ctx.root);
}

export async function run(n, ctx) {
  const samples = [];
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    await cycle(ctx.state.project, ctx.root);
    samples.push(performance.now() - t0);
  }
  return { samples };
}
