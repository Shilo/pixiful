// B5: step through a 64-frame animation with the "." shortcut (timeline open).
import { defineUiVariant, key } from "./_editor.mjs";

export const meta = { description: "Next frame via '.' shortcut with 64 frames" };
export const { setup, run, teardown } = defineUiVariant(import.meta.url, {
  doc: (p) => ({ size: 64, layers: 1, frames: Number(p.frames ?? 64) }),
  prepare(s) {
    if (!s.el.shadowRoot.querySelector(".frame-current")) throw new Error("Timeline not open (no .frame-current tile)");
  },
  fire: (s) => key(s.canvas, "."),
  check(s) {
    const cur = s.el.shadowRoot.querySelector(".frame-current");
    if (cur === s.lastTile && cur?.dataset.key === s.lastKey) throw new Error("frame did not change");
    s.lastTile = cur;
    s.lastKey = cur?.dataset.key;
  },
});
