// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { h, setTip, tip } from "../../src/ui/dom.js";
import { bindTips } from "../../src/ui/tooltips.js";
import type { Workspace } from "../../src/ui/workspace.js";

describe("tooltips", () => {
  it("waits for movement after each press and keeps touch drags free of hover tips", () => {
    const button = h("button", { "data-tip": "Brush" });
    const label = h("div", { hidden: true });
    const app = document.body.appendChild(h("div", {}, button, label));
    const disposers: (() => void)[] = [];
    const send = (type: string, clientX: number, pointerType = "mouse") => {
      button.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType, clientX }));
      vi.advanceTimersByTime(600);
    };
    vi.useFakeTimers();
    try {
      bindTips({ app, els: { tip: label, feedback: h("div") }, disposers } as unknown as Workspace);
      for (const x of [10, 60]) {
        send("pointerdown", x);
        send("pointerover", x);
        send("pointermove", x + 2);
        expect(label.hidden).toBe(true);
        send("pointermove", x + 3);
        expect(label.hidden).toBe(false);
      }
      send("pointerdown", 60, "touch");
      send("pointermove", 100, "touch");
      expect(label.hidden).toBe(true);
    } finally {
      for (const dispose of disposers) dispose();
      app.remove();
      vi.useRealTimers();
    }
  });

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
