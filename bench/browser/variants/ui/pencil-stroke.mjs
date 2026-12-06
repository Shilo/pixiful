// B2: pencil strokes of 120 pointer moves on a 64x64, 8-layer document (Layers panel open).
import { defineUiVariant } from "./_editor.mjs";
import { drag } from "./_stroke.mjs";

export const meta = { description: "Pencil stroke: per-move script, frame and DOM writes (down/up in metrics)" };
const COLORS = ["#ff0044", "#00cc66"];
const base = defineUiVariant(import.meta.url, {
  doc: (p) => ({ size: 64, layers: Number(p.layers ?? 8) }),
  prepare(s) {
    s.el.setTool("pencil");
    // Alternate colors between strokes so every move changes pixels.
    s.beforeStroke = (s2) => {
      s2.el.markSaved(); // untimed; the stroke must make the document dirty again
      s2.el.setColor(COLORS[(s2.stroke = (s2.stroke ?? 0) + 1) % 2]);
    };
    s.checkStroke = (s2) => {
      if (!s2.el.dirty) throw new Error("pencil stroke did not change the document");
    };
  },
  fire() {},
});
export const { setup, teardown } = base;
// A zigzag over fresh pixels: 120 moves, one document pixel apart.
export const run = (n, ctx) => drag(ctx.state, n, { moves: 120, path: (i) => [4 + (i % 56), 8 + 2 * Math.floor(i / 56) + (i % 2)] });
