// B1: tool switch by keyboard shortcut (B, E, G, I, U, M, V) on a 64x64, 8-layer document.
// `?zen=1` on the variant name runs it in zen mode (scenario ui-zen-tool-switch).
import { defineUiVariant, key, workspace } from "./_editor.mjs";

export const meta = { description: "Tool switch via keyboard shortcut; per-event script, frame, DOM writes" };
const KEYS = ["b", "e", "g", "i", "u", "m", "v"];
const TOOLS = ["pencil", "eraser", "fill", "picker", "shape", "select", "move"];
const zen = new URL(import.meta.url).searchParams.get("zen") === "1";
export const { setup, run, teardown } = defineUiVariant(import.meta.url, {
  doc: (p) => ({ size: 64, layers: Number(p.layers ?? 8) }),
  prepare: zen ? (s) => workspace(s.el).setZenMode(true) : undefined,
  fire: (s, _arg, i) => key(s.canvas, KEYS[i % KEYS.length]),
  check(s, _arg, i) {
    const want = TOOLS[i % KEYS.length];
    if (s.el.getState().tool !== want) throw new Error(`tool is ${s.el.getState().tool}, expected ${want}`);
  },
});
