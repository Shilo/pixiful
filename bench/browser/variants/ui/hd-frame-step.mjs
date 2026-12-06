// HD: next frame ('.') through an animation of full-coverage HD frames (params frames, layers).
import { defineHdVariant } from "./_hd.mjs";
import { key } from "./_editor.mjs";

export const meta = { description: "HD frame step via '.' shortcut" };
export const { setup, run, teardown } = defineHdVariant(import.meta.url, {
  prepare(s) {
    if (!s.el.shadowRoot.querySelector(".frame-current")) throw new Error("Timeline not open; pass frames>=2");
  },
  fire: (s) => key(s.canvas, "."),
  check(s) {
    const cur = s.el.shadowRoot.querySelector(".frame-current");
    if (cur === s.lastTile) throw new Error("frame did not change");
    s.lastTile = cur;
  },
});
