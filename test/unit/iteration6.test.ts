/** Unit regressions for iteration 6 (docs/iterations/iteration-6/). */
import { describe, expect, it } from "vitest";
import { Editor } from "../../src/editor/editor.js";
import { DEFAULT_PALETTE, PixelDocument, rgba, toHex } from "../../src/core/index.js";
import { defaultExportScale, zoomLabel } from "../../src/ui/workspace.js";

const P = (x: number, y: number, button = 0) => ({ x: x + 0.5, y: y + 0.5, button, shift: false, alt: false, ctrl: false });

describe("eyedropper", () => {
  it("ignores an empty pixel instead of making the pencil transparent", () => {
    const ed = new Editor(new PixelDocument({ width: 8, height: 8 }));
    const ink = ed.primary;
    const paper = ed.secondary;
    ed.setTool("picker");
    ed.pointerDown(P(3, 3));
    ed.pointerUp(P(3, 3));
    expect(ed.primary).toBe(ink);
    ed.pointerDown(P(3, 3, 2));
    ed.pointerUp(P(3, 3, 2));
    expect(ed.secondary).toBe(paper);
    // A real pixel is still picked, translucent ones included.
    const glass = rgba(10, 200, 30, 128);
    ed.doc.cel(ed.activeLayerId, ed.activeFrameId).set(2, 2, glass);
    ed.pointerDown(P(2, 2));
    ed.pointerUp(P(2, 2));
    expect(ed.primary).toBe(glass);
  });
});

describe("defaults", () => {
  it("onion skin starts on, so a new frame keeps the last one in view", () => {
    expect(new Editor(new PixelDocument({ width: 4, height: 4 })).onionSkin).toBe(true);
  });

  it("the default palette leads with twelve distinct basics, starting with the ink and the paper colour", () => {
    expect(DEFAULT_PALETTE.length).toBe(24);
    expect(new Set(DEFAULT_PALETTE).size).toBe(24);
    expect(DEFAULT_PALETTE.slice(0, 2).map(toHex)).toEqual(["#14121c", "#ffffff"]);
    const ed = new Editor(new PixelDocument({ width: 4, height: 4 }));
    expect(ed.primary).toBe(DEFAULT_PALETTE[0]);
    expect(ed.secondary).toBe(DEFAULT_PALETTE[1]);
  });
});

describe("zoom label", () => {
  it("reads as a multiplier of actual size", () => {
    expect(zoomLabel(20)).toBe("20×");
    expect(zoomLabel(1)).toBe("1×");
    expect(zoomLabel(0.5)).toBe("0.5×");
    expect(zoomLabel(13.333)).toBe("13×");
    expect(zoomLabel(2.6667)).toBe("2.7×");
  });
});

describe("default export scale", () => {
  const doc = (w: number, h: number, frames = 1) => {
    const d = new PixelDocument({ width: w, height: h });
    for (let i = 1; i < frames; i++) d.addFrame();
    return d;
  };

  it("offers the largest of 1×, 2×, 4×, 8× that keeps the longer side within 512 px", () => {
    expect(defaultExportScale(doc(16, 16), "png")).toBe(8);
    expect(defaultExportScale(doc(32, 32), "png")).toBe(8);
    expect(defaultExportScale(doc(64, 64), "png")).toBe(8);
    expect(defaultExportScale(doc(100, 40), "png")).toBe(4);
    expect(defaultExportScale(doc(256, 256), "png")).toBe(2);
    expect(defaultExportScale(doc(300, 300), "png")).toBe(1);
    expect(defaultExportScale(doc(2048, 2048), "png")).toBe(1);
  });

  it("measures a sprite sheet by the whole sheet", () => {
    // Eight 32 px frames in one row are 256 px wide: 2× keeps the sheet within 512 px.
    expect(defaultExportScale(doc(32, 32, 8), "spritesheet")).toBe(2);
    expect(defaultExportScale(doc(32, 32, 8), "gif")).toBe(8);
  });
});
