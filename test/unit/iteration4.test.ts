import { describe, expect, it } from "vitest";
import { Editor } from "../../src/editor/editor.js";
import { PixelDocument, deserializeProject, projectToJSON, rgba, sheetColumns } from "../../src/core/index.js";

const red = rgba(255, 0, 0);
const P = (x: number, y: number) => ({ x: x + 0.5, y: y + 0.5, button: 0, shift: false, alt: false, ctrl: false });

function setup(w = 32, h = 32) {
  const ed = new Editor(new PixelDocument({ width: w, height: h }));
  ed.setPrimary(red);
  const cel = () => ed.doc.cel(ed.activeLayerId, ed.activeFrameId);
  return { ed, cel };
}

describe("iteration 4 regressions", () => {
  it("pixel-perfect keeps mirrored pixels when a stroke crosses the symmetry axis", () => {
    const { ed, cel } = setup();
    ed.updateSettings({ pixelPerfect: true, mirrorX: true });
    ed.pointerDown(P(15, 2));
    ed.pointerMove(P(16, 2));
    ed.pointerMove(P(16, 3));
    ed.pointerUp();
    for (const [x, y] of [[15, 2], [16, 2], [15, 3], [16, 3]] as const) expect(cel().get(x, y)).toBe(red);
  });

  it("pixel-perfect still drops elbows on both mirrored halves away from the axis", () => {
    const { ed, cel } = setup();
    ed.updateSettings({ pixelPerfect: true, mirrorX: true });
    ed.pointerDown(P(2, 2));
    ed.pointerMove(P(3, 2));
    ed.pointerMove(P(3, 3));
    ed.pointerUp();
    expect(cel().get(3, 2)).toBe(0);
    expect(cel().get(31 - 3, 2)).toBe(0);
    expect(cel().get(2, 2)).toBe(red);
    expect(cel().get(31 - 2, 2)).toBe(red);
    expect(cel().get(31 - 3, 3)).toBe(red);
  });

  it("pixel-perfect never erases a pixel the stroke painted earlier", () => {
    const { ed, cel } = setup();
    ed.updateSettings({ pixelPerfect: true });
    ed.pointerDown(P(4, 4));
    ed.pointerMove(P(5, 4));
    ed.pointerMove(P(6, 4));
    ed.pointerMove(P(6, 5));
    ed.pointerMove(P(5, 5));
    ed.pointerMove(P(5, 4)); // revisit
    ed.pointerMove(P(4, 4)); // revisit (the elbow at 5,4 was painted before)
    ed.pointerUp();
    expect(cel().get(4, 4)).toBe(red);
  });

  it("sprite sheets default to one row when it fits, else a near-square grid", () => {
    const frames = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i) }));
    expect(sheetColumns({ width: 32, height: 32, frames: frames(10) } as never)).toBe(10);
    expect(sheetColumns({ width: 1024, height: 1024, frames: frames(64) } as never)).toBe(8);
    expect(sheetColumns({ width: 1024, height: 1024, frames: frames(64) } as never, 4)).toBe(4);
  });

  it("transparency lock paints only non-transparent pixels and survives a project round trip", async () => {
    const { ed, cel } = setup(8, 8);
    ed.updateSettings({ pixelPerfect: false });
    ed.pointerDown(P(1, 1));
    ed.pointerUp();
    ed.doc.updateLayer(ed.activeLayerId, { alphaLocked: true });
    const blue = rgba(0, 0, 255);
    ed.setPrimary(blue);
    ed.pointerDown(P(0, 1));
    ed.pointerMove(P(3, 1));
    ed.pointerUp();
    expect(cel().get(1, 1)).toBe(blue);
    expect(cel().get(2, 1)).toBe(0);
    ed.setTool("fill");
    ed.pointerDown(P(5, 5));
    ed.pointerUp();
    expect(cel().get(5, 5)).toBe(0);
    const back = await deserializeProject(await projectToJSON(ed.doc));
    expect(back.layers[0]!.alphaLocked).toBe(true);
  });

  it("resolves transparency lock per sample and mirrors a filled shape across both axes", () => {
    const { ed, cel } = setup(9, 9);
    const blue = rgba(0, 0, 255);
    const pixels = cel().data;
    for (let i = 0; i < pixels.length; i++) if (i % 2 === 0) pixels[i] = blue;
    const original = pixels.slice();
    ed.doc.updateLayer(ed.activeLayerId, { alphaLocked: true });
    ed.updateSettings({ mirrorX: true, mirrorY: true, shapeKind: "rect", shapeFilled: true });
    ed.setTool("shape");
    ed.pointerDown(P(1, 1));
    ed.pointerMove(P(4, 3));
    ed.pointerUp(P(4, 3));
    for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) {
      const i = y * 9 + x;
      const hit = x >= 1 && x <= 7 && y >= 1 && y <= 7 && y !== 4;
      expect(cel().data[i]).toBe(hit && original[i] ? red : original[i]);
    }
    ed.undo();
    expect(cel().data).toEqual(original);
    ed.setTool("eraser");
    ed.updateSettings({ eraserSize: 3 });
    ed.pointerDown(P(2, 2));
    ed.pointerUp();
    for (const y of [2, 6]) for (const x of [2, 6]) expect(cel().get(x, y)).toBe(0);
  });

  it("a committed snapshot leaves out an edit still in progress", () => {
    const { ed } = setup(8, 8);
    ed.updateSettings({ pixelPerfect: false });
    ed.pointerDown(P(2, 2)); // stroke still open
    expect(ed.doc.snapshot().cel(ed.activeLayerId, ed.activeFrameId).get(2, 2)).toBe(red);
    expect(ed.doc.snapshot({ committed: true }).cel(ed.activeLayerId, ed.activeFrameId).get(2, 2)).toBe(0);
    ed.pointerUp();
    expect(ed.doc.snapshot({ committed: true }).cel(ed.activeLayerId, ed.activeFrameId).get(2, 2)).toBe(red);
  });
});
