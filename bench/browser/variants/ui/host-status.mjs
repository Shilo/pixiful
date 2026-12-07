// B6: host chrome update that changes only the status text (PixelDoll pattern), via the host controller.
import { defineUiVariant } from "./_editor.mjs";

export const meta = { description: "controller.setHostChrome with a status-only change" };
export const { setup, run, teardown } = defineUiVariant(import.meta.url, {
  doc: { size: 64, layers: 8 },
  async prepare(s) {
    s.ctl = await s.el.getController();
    s.controls = [
      { id: "save", kind: "button", label: "Save", icon: "check", onClick() {} },
      { id: "variant", kind: "select", label: "Variant", value: "a", options: [{ value: "a", label: "Idle" }, { value: "b", label: "Walk" }], onChange() {} },
    ];
    s.ctl.setHostChrome({ controls: s.controls, status: { text: "Ready" } });
  },
  fire: (s, _arg, i) => s.ctl.setHostChrome({ controls: s.controls, status: { text: `Autosaved ${i % 2 ? "draft" : "copy"} ${i}` } }),
  check(s, _arg, i) {
    if (!s.el.shadowRoot.textContent.includes(`Autosaved ${i % 2 ? "draft" : "copy"} ${i}`)) throw new Error("status text not shown");
  },
});
