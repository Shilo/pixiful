/** Unit regressions for iteration 6 (docs/iterations/iteration-6/). */
import { describe, expect, it } from "vitest";
import { Editor } from "../../src/editor/editor.js";
import { DEFAULT_PALETTE, PixelBuffer, PixelDocument, Selection, deserializeProject, projectToJSON, rgba, toHex } from "../../src/core/index.js";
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
  it("onion skin starts off (owner decision after iteration 6); the user turns it on", () => {
    expect(new Editor(new PixelDocument({ width: 4, height: 4 })).onionSkin).toBe(false);
  });

  it("the default palette leads with twelve distinct basics, starting with the ink and the paper color", () => {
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
    expect(zoomLabel(13.333)).toBe("13.3×");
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

// ---------------------------------------------------------------- engine regressions (engineering.md, section C)

const red = rgba(255, 0, 0);
const blue = rgba(0, 0, 255);
const setup = (w = 8, h = 8) => {
  const ed = new Editor(new PixelDocument({ width: w, height: h }));
  ed.setPrimary(red);
  const cel = () => ed.doc.cel(ed.activeLayerId, ed.activeFrameId);
  const count = () => {
    const b = ed.doc.peekCel(ed.activeLayerId, ed.activeFrameId);
    let n = 0;
    if (b) for (const v of b.data) if (v >>> 24) n++;
    return n;
  };
  return { ed, cel, count };
};

describe("undo and redo during a stroke", () => {
  it("C1: redo is ignored while a stroke is open, so the stroke keeps its own pixels", () => {
    const { ed, cel } = setup();
    ed.pointerDown(P(1, 1));
    ed.pointerUp(P(1, 1)); // A
    ed.undo();
    ed.setPrimary(blue);
    ed.pointerDown(P(3, 3)); // B, still held
    ed.redo();
    ed.pointerUp(P(3, 3));
    expect(cel().get(3, 3)).toBe(blue);
    expect(cel().get(1, 1)).toBe(0); // A was not redone into B
    ed.undo();
    expect(cel().isEmpty()).toBe(true);
    ed.redo();
    expect(cel().get(3, 3)).toBe(blue);
  });

  it("undo during a stroke takes back that stroke only", () => {
    const { ed, cel } = setup();
    ed.pointerDown(P(1, 1));
    ed.pointerUp(P(1, 1));
    ed.pointerDown(P(4, 4));
    ed.pointerMove(P(6, 4));
    ed.undo();
    expect(ed.stroking).toBe(false);
    expect(cel().get(4, 4)).toBe(0);
    expect(cel().get(1, 1)).toBe(red); // the earlier step is still there
    expect(ed.doc.history.size).toBe(1);
  });

  it("undo during a floating drag ends the drag", () => {
    const { ed, cel } = setup();
    ed.pointerDown(P(2, 2));
    ed.pointerUp(P(2, 2));
    ed.setTool("move");
    ed.pointerDown(P(2, 2));
    ed.pointerMove(P(4, 4));
    ed.undo();
    expect(ed.stroking).toBe(false);
    expect(ed.floating).toBeNull();
    expect(cel().get(2, 2)).toBe(red);
    ed.pointerUp(P(4, 4)); // the late release changes nothing
    expect(cel().get(2, 2)).toBe(red);
  });
});

describe("transforms never cut pixels at the canvas edge", () => {
  it("C2: four rotations of a block at the top edge keep every pixel", () => {
    const { ed, cel, count } = setup();
    for (let y = 0; y <= 1; y++) for (let x = 2; x <= 5; x++) cel().set(x, y, red);
    ed.setTool("select");
    ed.setSelection(Selection.rect(8, 8, { x: 2, y: 0, w: 4, h: 2 }));
    for (let i = 0; i < 4; i++) ed.transform("rotate");
    ed.commitFloating();
    expect(count()).toBe(8);
    for (let y = 0; y <= 1; y++) for (let x = 2; x <= 5; x++) expect(cel().get(x, y)).toBe(red);
  });

  it("a transform that stays inside the canvas is still placed at once", () => {
    const { ed, cel } = setup();
    cel().set(3, 3, red);
    cel().set(4, 3, blue);
    ed.setTool("select");
    ed.setSelection(Selection.rect(8, 8, { x: 3, y: 3, w: 2, h: 1 }));
    ed.transform("flipH");
    expect(ed.floating).toBeNull();
    expect(cel().get(3, 3)).toBe(blue);
    expect(ed.doc.history.size).toBe(1);
  });

  it("turning a floating paste does not place it", () => {
    const { ed } = setup();
    const buf = new PixelBuffer(2, 1);
    buf.set(0, 0, red);
    ed.paste(buf);
    ed.transform("rotate");
    expect(ed.floating).not.toBeNull();
    expect(ed.doc.history.size).toBe(0);
    ed.commitFloating();
    expect(ed.doc.history.size).toBe(1);
  });
});

describe("held tools", () => {
  it("C4: a key released in the middle of a drag gives the tool back when the drag ends", () => {
    const { ed } = setup();
    ed.holdTool("picker");
    ed.pointerDown(P(1, 1));
    ed.releaseTool();
    expect(ed.tool).toBe("picker"); // still dragging
    ed.pointerUp(P(1, 1));
    expect(ed.tool).toBe("pencil");
    expect(ed.isHolding).toBe(false);
  });
});

describe("reading an empty layer", () => {
  it("C5: Move, the wand and Copy never allocate a cel or enter history", () => {
    const ed = new Editor(new PixelDocument({ width: 64, height: 64 }));
    const bytes = () => ed.doc.liveBytes();
    ed.setTool("move");
    ed.pointerDown(P(5, 5));
    ed.pointerUp(P(5, 5));
    ed.setTool("select");
    ed.updateSettings({ selectMode: "wand" });
    ed.pointerDown(P(5, 5));
    ed.pointerUp(P(5, 5));
    expect(ed.selection).not.toBeNull(); // the wand still selects the empty area
    ed.deselect();
    expect(ed.copy()?.isEmpty()).toBe(true);
    expect(bytes()).toBe(0);
    expect(ed.doc.history.size).toBe(0);
  });

  it("C5: a Move click on an empty layer does not throw when the pixel budget is full", () => {
    const doc = new PixelDocument({ width: 16, height: 16, maxLiveBytes: 16 * 16 * 4 });
    const ed = new Editor(doc);
    ed.pointerDown(P(1, 1));
    ed.pointerUp(P(1, 1)); // the one cel the budget allows
    ed.addLayer();
    ed.setTool("move");
    expect(() => {
      ed.pointerDown(P(2, 2));
      ed.pointerUp(P(2, 2));
    }).not.toThrow();
  });
});

describe("a nudge under any tool", () => {
  it("is kept when the tool changes", () => {
    const { ed, cel } = setup();
    ed.pointerDown(P(2, 2));
    ed.pointerUp(P(2, 2));
    ed.selectAll();
    ed.nudge(1, 0); // lifts the selection while the Pencil is active
    ed.setTool("eraser");
    expect(ed.floating).toBeNull();
    expect(cel().get(3, 2)).toBe(red);
    expect(cel().get(2, 2)).toBe(0);
  });
});

describe("cut", () => {
  it("does nothing, and says so, with nothing selected", () => {
    const { ed, cel } = setup();
    cel().set(1, 1, red);
    const notices: string[] = [];
    ed.events.on("notice", (n) => notices.push(n.message));
    expect(ed.cut()).toBeNull();
    expect(cel().get(1, 1)).toBe(red);
    expect(notices).toEqual(["Select an area first, then cut it."]);
    ed.selectAll();
    expect(ed.cut()?.get(1, 1)).toBe(red);
    expect(cel().get(1, 1)).toBe(0);
  });
});

describe("shapes", () => {
  it("a modifier pressed before the pointer moves previews from this press, not the last shape", () => {
    const { ed, cel } = setup(16, 16);
    ed.setTool("shape");
    ed.updateSettings({ shapeKind: "line" });
    ed.pointerDown(P(0, 0));
    ed.pointerMove(P(10, 0));
    ed.pointerUp(P(10, 0));
    ed.pointerDown(P(2, 8));
    ed.updateModifiers({ shift: true, alt: false });
    // Only the pressed pixel is drawn so far; nothing reaches toward (10, 0).
    expect(cel().get(2, 8)).toBe(red);
    expect(cel().get(6, 4)).toBe(0);
    ed.pointerUp(P(2, 8));
  });
});

describe("input validation", () => {
  it("C6: a frame time that is not a number is ignored", () => {
    const doc = new PixelDocument({ width: 4, height: 4 });
    const id = doc.frames[0]!.id;
    doc.setFrameDuration(id, Number.NaN);
    expect(doc.frames[0]!.duration).toBe(100);
    doc.setFrameDuration(id, Number.POSITIVE_INFINITY);
    expect(doc.frames[0]!.duration).toBe(100);
    expect(doc.history.size).toBe(0);
  });

  it("C6: a project with a layer name that is not text loads with a default name", async () => {
    const file = JSON.parse(await projectToJSON(new PixelDocument({ width: 4, height: 4 })));
    file.layers[0].name = { toString: null };
    const doc = await deserializeProject(JSON.stringify(file));
    expect(doc.layers[0]!.name).toBe("Layer");
  });
});
