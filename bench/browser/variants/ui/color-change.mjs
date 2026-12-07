// Bc: color change by clicking a quick swatch, alternating between two swatches (64x64, 8 layers).
// Bs (param same=1): click the swatch of the current color again, a no-op the editor drops.
import { defineUiVariant } from "./_editor.mjs";

export const meta = { description: "Quick swatch click: color change (or same color with same=1)" };
export const { setup, run, teardown } = defineUiVariant(import.meta.url, {
  doc: { size: 64, layers: 8 },
  async prepare(s, params) {
    s.same = Number(params.same ?? 0) === 1;
    s.swatches = [...s.el.shadowRoot.querySelectorAll(".quick .swatch")];
    if (s.swatches.length < 6) throw new Error(`swatch strip shows ${s.swatches.length} swatches`);
    if (s.same) s.swatches[4].click();
  },
  before: (s, i) => (s.same ? s.swatches[4] : s.swatches[i % 2 ? 3 : 5]),
  fire: (_s, button) => button.click(),
  check(s, button) {
    const primary = s.el.getState().primary.slice(0, 7).toLowerCase();
    if (primary !== button.dataset.hex.slice(0, 7).toLowerCase()) throw new Error(`primary is ${primary}, expected ${button.dataset.hex}`);
  },
});
