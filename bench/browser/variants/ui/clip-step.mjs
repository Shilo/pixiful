import { key, nextTask, stage, untilPresented } from "./_editor.mjs";
import * as clip from "./host-play-sequence.mjs";

// Exercise a repeated clip through keyboard stepping or a public setClips replacement.
export async function setup(params, ctx) {
  if (Number(params.probe)) {
    const put = CanvasRenderingContext2D.prototype.putImageData;
    ctx.state.writes = 0;
    ctx.state.painted = !!Number(params.painted);
    CanvasRenderingContext2D.prototype.putImageData = function (...args) {
      if (this.canvas.dataset.frame) ctx.state.writes++;
      return put.apply(this, args);
    };
    ctx.state.restore = () => {
      CanvasRenderingContext2D.prototype.putImageData = put;
    };
  }
  await clip.setup({ ...params, lib: new URL(import.meta.url).searchParams.get("lib") ?? params.lib }, ctx);
  const s = ctx.state;
  s.canvas = stage(s.el);
  await untilPresented(s.el);
  s.tiles = [...s.el.shadowRoot.querySelectorAll(".frame[data-occ]")];
  if (s.tiles.length !== s.length) throw new Error("Missing filmstrip positions");
  if (Number(params.replace)) {
    s.controller = await s.el.getController();
    s.occurrences = s.editor.activeClip.occurrences.map((o, i, all) => ({
      ...o, alternateFrameId: all[(i + 1) % all.length].frameId,
    }));
  }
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
  const { el, tiles, canvas, editor, controller, occurrences } = ctx.state;
  const samples = [],
    call = [],
    frameTask = [];
  for (let i = 0; i < n; i++) {
    const next = controller ? editor.activeOccurrence : (editor.activeOccurrence + 1) % tiles.length;
    const name = editor.activeClip.name === "Loop" ? "Walk" : "Loop";
    const start = performance.now();
    if (controller) {
      controller.setClips([{ key: "loop", name, occurrences }]);
      call.push(performance.now() - start);
    } else key(canvas, ".");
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
    if (controller) {
      const positions = editor.activeClip.occurrences;
      if (positions.length !== tiles.length || tiles.some((tile, j) =>
        !tile.getAttribute("aria-label")?.startsWith(name + ", " + (j + 1) + " of ") ||
        tile.dataset.id !== occurrences[j].frameId ||
        positions[j].alternateFrameId !== occurrences[j].alternateFrameId
      )) throw new Error("Host clip replacement lost a label, frame or alternate");
    }
  }
  if (ctx.state.restore) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    const count = tiles.length / 2;
    for (const [i, tile] of tiles.entries()) {
      const rgba = tile.querySelector("canvas").getContext("2d").getImageData(0, 0, 1, 1).data;
      const expected = ctx.state.painted ? [((i * 13) % count) % 256, 40, 200, 255] : [0, 0, 0, 0];
      if (String(rgba) !== String(expected)) throw new Error("Wrong thumbnail at " + i);
    }
  }
  return { samples, metrics: { frameTask, call, writes: ctx.state.writes ?? 0 } };
}

export async function teardown(ctx) {
  ctx.state.restore?.();
  await clip.teardown(ctx);
}
