// B4s: select a layer by clicking its row, alternating between two rows, on a 64x64, 32-layer document (Layers panel open).
import { defineUiVariant } from "./_editor.mjs";

export const meta = { description: "Select a layer (row click) with 32 layers" };
export const { setup, run, teardown } = defineUiVariant(import.meta.url, {
  doc: (p) => ({ size: 64, layers: Number(p.layers ?? 32) }),
  prepare(s) {
    s.rows = [...s.el.shadowRoot.querySelectorAll("li.layer .layer-select")];
    if (s.rows.length < 6) throw new Error(`Layers panel shows ${s.rows.length} rows; expected the panel open`);
  },
  before: (s, i) => s.rows[i % 2 ? 3 : 5],
  fire: (_s, row) => row.click(),
  check(_s, row) {
    if (!row.closest("li.layer")?.classList.contains("selected")) throw new Error("the clicked row is not selected");
  },
});
