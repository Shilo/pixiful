import { key, nextTask, stage, untilPresented } from "./_editor.mjs";
import * as clip from "./host-play-sequence.mjs";

// Exercise the controller's repeated clip through the actual keyboard and panel path.
export async function setup(params, ctx) {
  await clip.setup({ ...params, lib: new URL(import.meta.url).searchParams.get("lib") ?? params.lib }, ctx);
  const s = ctx.state;
  s.canvas = stage(s.el);
  await untilPresented(s.el);
  s.tiles = [...s.el.shadowRoot.querySelectorAll(".frame[data-occ]")];
  if (s.tiles.length !== s.length) throw new Error("Missing filmstrip positions");
  const count = s.length / 2;
  for (const [i, tile] of s.tiles.entries()) {
    const repeat = i >= count ? ", the same frame as " + (i - count + 1) : "";
    const name = "Loop, " + (i + 1) + " of " + s.length + ": frame " + (((i * 13) % count) + 1) + repeat;
    if (tile.getAttribute("aria-label") !== name || tile.classList.contains("frame-repeat") !== i >= count) {
      throw new Error("Incorrect repeat or label: " + tile.getAttribute("aria-label"));
    }
  }
}

export async function run(n, ctx) {
  const { el, tiles, canvas, editor } = ctx.state;
  const samples = [],
    frameTask = [];
  for (let i = 0; i < n; i++) {
    const next = (editor.activeOccurrence + 1) % tiles.length;
    const start = performance.now();
    key(canvas, ".");
    await nextTask();
    samples.push(performance.now() - start);
    await untilPresented(el);
    frameTask.push(performance.now() - start);
    const selected = el.shadowRoot.querySelectorAll('.frame[aria-selected="true"]');
    if (
      selected.length !== 1 ||
      selected[0] !== tiles[next] ||
      tiles[next].tabIndex !== 0 ||
      editor.activeOccurrence !== next ||
      editor.activeFrameId !== tiles[next].dataset.id
    ) {
      throw new Error("Wrong clip occurrence after step");
    }
  }
  return { samples, metrics: { frameTask } };
}

export const teardown = clip.teardown;
