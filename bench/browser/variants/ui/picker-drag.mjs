// B3: eyedropper drag across 4 px stripes of two colors (setPrimary on every move).
import { defineUiVariant } from "./_editor.mjs";
import { drag } from "./_stroke.mjs";

export const meta = { description: "Picker drag: per-move script, frame and DOM writes across two-color stripes" };
const base = defineUiVariant(import.meta.url, {
  doc: { size: 64, layers: 1, pattern: "stripes" },
  prepare(s) {
    s.el.setTool("picker");
    // Untimed reset to white, so the drag must pick from the stripes.
    s.beforeStroke = (s2) => s2.el.setColor("#ffffff");
    s.checkStroke = (s2) => {
      if (/^#ffffff/i.test(s2.el.getState().primary)) throw new Error("picker drag did not change the primary color");
    };
  },
  fire() {},
});
export const { setup, teardown } = base;
// 120 moves, half a document pixel apart, so the picked color changes every 8 moves.
export const run = (n, ctx) => drag(ctx.state, n, { moves: 120, path: (i) => [2 + i / 2, 32] });
