// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { h, setTip, tip } from "../../src/ui/dom.js";

describe("tooltips", () => {
  it("a control created with a tooltip is described by its shortcut and line", () => {
    const b = h("button", { "aria-label": "Fill", "data-tip": tip("Fill", "G", "Fill an area with your color") });
    expect(b.dataset.tip).toBe("Fill|G|Fill an area with your color");
    expect(b.getAttribute("aria-description")).toBe("G. Fill an area with your color");
    expect(h("button", { "data-tip": "Hide" }).hasAttribute("aria-description")).toBe(false);
  });

  it("a changed tooltip updates the description, and an unchanged one writes nothing", async () => {
    const b = h("button", { "data-tip": tip("Undo", "Ctrl+Z") });
    expect(b.getAttribute("aria-description")).toBe("Ctrl+Z");
    setTip(b, tip("Lock", undefined, "Protect this layer from changes"));
    expect(b.getAttribute("aria-description")).toBe("Protect this layer from changes");
    setTip(b, "Unlock");
    expect(b.hasAttribute("aria-description")).toBe(false);
    const records: MutationRecord[] = [];
    const observer = new MutationObserver((r) => records.push(...r));
    observer.observe(b, { attributes: true });
    setTip(b, "Unlock");
    await Promise.resolve();
    records.push(...observer.takeRecords());
    observer.disconnect();
    expect(records).toEqual([]);
  });
});
