// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { h, setAttr, setData, setProp, setStyle, setText, toggleAttr, toggleClass } from "../../src/ui/dom.js";

/** Runs `write` and returns the mutation records it queued on `el` (attributes, text, children). */
function recordsOf(el: Element, write: () => void): MutationRecord[] {
  const observer = new MutationObserver(() => {});
  observer.observe(el, { attributes: true, childList: true, characterData: true, subtree: true });
  write();
  const records = observer.takeRecords();
  observer.disconnect();
  return records;
}

describe("write-only-when-changed DOM helpers", () => {
  it("setAttr writes a changed value, removes on null, and skips an identical value", () => {
    const b = h("button", { "aria-pressed": "false" });
    expect(recordsOf(b, () => expect(setAttr(b, "aria-pressed", "false")).toBe(false))).toEqual([]);
    expect(recordsOf(b, () => expect(setAttr(b, "aria-pressed", "true")).toBe(true))).toHaveLength(1);
    expect(b.getAttribute("aria-pressed")).toBe("true");
    expect(setAttr(b, "aria-pressed", null)).toBe(true);
    expect(b.hasAttribute("aria-pressed")).toBe(false);
    expect(recordsOf(b, () => expect(setAttr(b, "aria-pressed", null)).toBe(false))).toEqual([]);
  });

  it("toggleAttr and toggleClass write only when presence changes", () => {
    const b = h("button", { class: "a" });
    expect(recordsOf(b, () => {
      expect(toggleAttr(b, "data-current", false)).toBe(false);
      expect(toggleClass(b, "a", true)).toBe(false);
      expect(toggleClass(b, "b", false)).toBe(false);
    })).toEqual([]);
    expect(toggleAttr(b, "data-current", true)).toBe(true);
    expect(b.getAttribute("data-current")).toBe("");
    expect(toggleClass(b, "a", false)).toBe(true);
    expect(b.className).toBe("");
  });

  it("setText leaves an identical text node in place", () => {
    const span = h("span", {}, "4 px");
    const node = span.firstChild;
    expect(recordsOf(span, () => expect(setText(span, "4 px")).toBe(false))).toEqual([]);
    expect(span.firstChild).toBe(node);
    expect(setText(span, "5 px")).toBe(true);
    expect(span.textContent).toBe("5 px");
  });

  it("setProp writes hidden, disabled and value only when they differ", () => {
    const b = h("button");
    const input = h("input", { type: "text" });
    input.value = "12";
    expect(recordsOf(b, () => {
      expect(setProp(b, "hidden", false)).toBe(false);
      expect(setProp(b, "disabled", false)).toBe(false);
    })).toEqual([]);
    expect(recordsOf(b, () => expect(setProp(b, "hidden", true)).toBe(true))).toHaveLength(1);
    expect(b.hidden).toBe(true);
    expect(recordsOf(b, () => expect(setProp(b, "hidden", true)).toBe(false))).toEqual([]);
    expect(setProp(input, "value", "12")).toBe(false);
    expect(setProp(input, "value", "13")).toBe(true);
    expect(input.value).toBe("13");
  });

  it("setData sets and removes data values only when they differ", () => {
    const stage = h("main", { "data-tool": "pencil" });
    expect(recordsOf(stage, () => expect(setData(stage, "tool", "pencil")).toBe(false))).toEqual([]);
    expect(setData(stage, "tool", "fill")).toBe(true);
    expect(stage.dataset.tool).toBe("fill");
    expect(setData(stage, "tool", undefined)).toBe(true);
    expect("tool" in stage.dataset).toBe(false);
    expect(setData(stage, "tool", undefined)).toBe(false);
  });

  it("setStyle compares custom and standard properties before writing", () => {
    const well = h("span", { style: "--c:#ff0000" });
    expect(recordsOf(well, () => {
      expect(setStyle(well, "--c", "#ff0000")).toBe(false);
      expect(setStyle(well, "cursor", null)).toBe(false);
    })).toEqual([]);
    expect(setStyle(well, "--c", "#00ff00")).toBe(true);
    expect(well.style.getPropertyValue("--c")).toBe("#00ff00");
    expect(setStyle(well, "cursor", "crosshair")).toBe(true);
    expect(recordsOf(well, () => expect(setStyle(well, "cursor", "crosshair")).toBe(false))).toEqual([]);
    expect(setStyle(well, "cursor", null)).toBe(true);
    expect(well.style.getPropertyValue("cursor")).toBe("");
  });
});
