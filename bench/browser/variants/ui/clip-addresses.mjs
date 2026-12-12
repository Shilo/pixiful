import { libUrl, loadLib, mountEditor, nextTask, workspace } from "./_editor.mjs";

export const meta = { description: "Validate a host clip collection and check its positions after a structural edit" };

export async function setup(params, ctx) {
  const { lib } = await loadLib(libUrl(import.meta.url, params));
  const el = await mountEditor(lib, ctx.root);
  const controller = await el.getController();
  const frames = Array.from({ length: Number(params.frames ?? 1024) }, (_, i) => ({ key: String(i) }));
  const ids = controller.load({ width: 1, height: 1, layers: [{ key: "art" }], frames }).frames;
  const positions = Number(params.positions ?? 31);
  const index = (i, j) => {
    if (params.pattern === "ordered") return (i * positions + j) % frames.length;
    if (params.pattern === "front") return (i + j) % Math.min(4, frames.length);
    return frames.length - 1 - (i + j) % Math.min(64, frames.length);
  };
  const clips = Array.from({ length: Number(params.clips ?? 256) }, (_, i) => ({
    key: String(i), name: "Loop",
    occurrences: Array.from({ length: positions }, (_, j) => ({
      frameId: ids[String(index(i, j))],
    })),
  }));
  controller.setClips(clips);
  controller.setActiveClip("0");
  Object.assign(ctx.state, { controller, el, clips, editor: workspace(el).editor });
  await nextTask();
}

export function run(n, ctx) {
  const { controller, clips, editor } = ctx.state;
  const samples = [], prune = [];
  for (let i = 0; i < n; i++) {
    const start = performance.now();
    controller.setClips(clips);
    const installed = performance.now();
    // Isolate the same validity scan as a structural edit, without timing the edit or a redraw.
    editor.pruneClips();
    const checked = performance.now();
    samples.push(installed - start);
    prune.push(checked - installed);
  }
  if (editor.clips.length !== clips.length || editor.clips.some((c, i) =>
    c.key !== clips[i].key || c.occurrences.length !== clips[i].occurrences.length ||
    c.occurrences.some((o, j) => o.frameId !== clips[i].occurrences[j].frameId))) {
    throw new Error("Clip address changed");
  }
  return { samples, metrics: { prune } };
}

export async function teardown(ctx) {
  ctx.state.el?.remove();
  await nextTask();
}
