// HD: zoom in and out with the + and - shortcuts (4 steps each way) on a full-coverage HD document.
import { defineHdVariant } from "./_hd.mjs";
import { key } from "./_editor.mjs";

export const meta = { description: "HD zoom step via +/- shortcut" };
export const { setup, run, teardown } = defineHdVariant(import.meta.url, {
  fire: (s, _a, i) => key(s.canvas, i % 8 < 4 ? "+" : "-"),
});
