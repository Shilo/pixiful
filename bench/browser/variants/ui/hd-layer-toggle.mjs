// HD: toggle visibility of layers (eye button) on a full-coverage HD document with 8 layers
// (Layers panel open): full recomposite plus layer and frame thumbnails.
import { defineHdVariant } from "./_hd.mjs";
import { settle } from "./_editor.mjs";

export const meta = { description: "HD layer visibility toggle" };
export const { setup, run, teardown } = defineHdVariant(import.meta.url, {
  async prepare(s) {
    await settle(2);
    s.keys = [...s.el.shadowRoot.querySelectorAll('[data-key$=":eye"]')].map((b) => b.dataset.key);
    if (s.keys.length < 2) throw new Error(`Layers panel shows ${s.keys.length} eye buttons; pass layers=8`);
  },
  before(s, i) {
    const key = s.keys[i % s.keys.length];
    const button = s.el.shadowRoot.querySelector(`[data-key="${key}"]`);
    return { key, button, label: button.getAttribute("aria-label") };
  },
  fire: (_s, a) => a.button.click(),
  check(s, a) {
    const now = s.el.shadowRoot.querySelector(`[data-key="${a.key}"]`)?.getAttribute("aria-label");
    if (!now || now === a.label) throw new Error(`eye click did not toggle ${a.key}`);
  },
});
