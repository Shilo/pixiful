// B4: toggle layer visibility by clicking the eye button, on a 64x64, 32-layer document (Layers panel open).
import { defineUiVariant, settle } from "./_editor.mjs";

export const meta = { description: "Toggle layer visibility (eye click) with 32 layers" };
export const { setup, run, teardown } = defineUiVariant(import.meta.url, {
  doc: (p) => ({ size: 64, layers: Number(p.layers ?? 32) }),
  async prepare(s) {
    await settle();
    s.keys = [...s.el.shadowRoot.querySelectorAll('[data-key$=":eye"]')].map((b) => b.dataset.key);
    if (s.keys.length < 2) throw new Error(`Layers panel shows ${s.keys.length} eye buttons; expected the panel open`);
  },
  // Cycle over the layers; each layer is hidden on one pass and shown on the next.
  before(s, i) {
    const key = s.keys[i % s.keys.length];
    const button = s.el.shadowRoot.querySelector(`[data-key="${key}"]`);
    return { key, button, label: button.getAttribute("aria-label") };
  },
  fire: (_s, a) => a.button.click(),
  check(s, a) {
    const now = s.el.shadowRoot.querySelector(`[data-key="${a.key}"]`)?.getAttribute("aria-label");
    if (!now || now === a.label) throw new Error(`eye click did not toggle ${a.key} (${a.label})`);
  },
});
