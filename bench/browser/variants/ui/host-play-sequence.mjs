import { libUrl, loadLib, mountEditor, nextTask, workspace } from "./_editor.mjs";

export const meta = { description: "Build the step sequence for a repeated host clip" };

export async function setup(params, ctx) {
  const { lib } = await loadLib(libUrl(import.meta.url, params));
  const el = await mountEditor(lib, ctx.root);
  const controller = await el.getController();
  const count = Number(params.frames ?? 256);
  const frames = Array.from({ length: count }, (_, i) => ({ key: "frame-" + i, duration: 80 + i % 90 }));
  const cels = Number(params.painted) ? frames.map(({ key }, i) => {
    const data = new Uint8ClampedArray(8 * 8 * 4);
    data.set([i % 256, 40, 200, 255]);
    return { layer: "art", frame: key, width: 8, height: 8, data };
  }) : [];
  const ids = controller.load({
    width: 8, height: 8, layers: [{ key: "art" }], frames, cels,
    policy: { preset: "fixed-structure" },
  });
  const occurrences = Array.from({ length: count * 2 }, (_, i) => ({
    frameId: ids.frames[frames[(i * 13) % count].key],
    ...(i % 3 === 0 ? { duration: 40 } : {}),
  }));
  controller.setClips([{ key: "loop", name: "Loop", occurrences }]);
  controller.setActiveClip("loop");
  const editor = workspace(el).editor;
  const steps = editor.playSequence();
  if (steps.length !== occurrences.length || steps.some((step, i) =>
    step.frameId !== occurrences[i].frameId || step.occurrence !== i ||
    step.duration !== (occurrences[i].duration ?? frames[(i * 13) % count].duration))) {
    throw new Error("Unexpected playback order or duration");
  }
  Object.assign(ctx.state, { el, editor, length: steps.length });
}

export async function run(n, ctx) {
  const { editor, length } = ctx.state;
  let positions = 0;
  const start = performance.now();
  for (let i = 0; i < n; i++) positions += editor.playSequence().length;
  const ms = performance.now() - start;
  if (positions !== n * length) throw new Error("Playback lost positions");
  return { samples: [ms / n] };
}

export async function teardown(ctx) {
  ctx.state.el?.remove();
  await nextTask();
}
