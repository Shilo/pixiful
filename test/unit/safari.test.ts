/**
 * Fallbacks for what Safari lacks or does differently, with the missing APIs stubbed out:
 * no `requestIdleCallback`, no `getCoalescedEvents`/`getPredictedEvents` (before Safari 18.2),
 * trackpad pinch as gesture events, the user-gesture rule of the async clipboard, the iOS file
 * chooser, and its canvas-memory cap.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { browserIdle, IDLE_FALLBACK_MS, type IdleDeadlineLike } from "../../src/ui/render/frame-source.js";
import { ViewportInput, type InputOwner } from "../../src/ui/render/input.js";
import { Canvas2DBackend } from "../../src/ui/render/canvas2d.js";
import type { Editor } from "../../src/editor/editor.js";
import { copyImageToClipboard, pickFile } from "../../src/io/browser.js";
import { PixelBuffer } from "../../src/core/index.js";

const g = globalThis as Record<string, unknown>;

/** Sets globals for one test; `undefined` deletes one. Restored after each test. */
const saved: Array<[string, PropertyDescriptor | undefined]> = [];
function stub(name: string, value: unknown): void {
  saved.push([name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  if (value === undefined) delete g[name];
  else Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}
afterEach(() => {
  for (const [name, d] of saved.reverse()) {
    if (d) Object.defineProperty(globalThis, name, d);
    else delete g[name];
  }
  saved.length = 0;
  vi.useRealTimers();
});

describe("browserIdle without requestIdleCallback (Safari)", () => {
  it("runs the work after a short timeout with a fixed budget, and can be cancelled", () => {
    vi.useFakeTimers();
    stub("requestIdleCallback", undefined);
    stub("cancelIdleCallback", undefined);
    const idle = browserIdle();
    const ran: number[] = [];
    idle((d: IdleDeadlineLike) => ran.push(d.timeRemaining()));
    const cancel = idle(() => ran.push(-1));
    cancel();
    vi.advanceTimersByTime(49);
    expect(ran).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(ran.length).toBe(1);
    expect(ran[0]).toBeGreaterThan(0);
    expect(ran[0]).toBeLessThanOrEqual(IDLE_FALLBACK_MS);
  });
});

/** A canvas that records its listeners, and an input router over it with a stub editor. */
function router(zoom = 4) {
  const listeners = new Map<string, (e: Event) => void>();
  const canvas = {
    addEventListener: (t: string, fn: (e: Event) => void) => listeners.set(t, fn),
    removeEventListener() {},
    getBoundingClientRect: () => ({ left: 10, top: 20, width: 400, height: 300 }),
    focus() {},
    setPointerCapture() {},
    hasPointerCapture: () => false,
  } as unknown as HTMLCanvasElement;
  const zooms: Array<[number, number | undefined, number | undefined]> = [];
  const steps: number[] = [];
  const view = { zoom, dpr: 2, originX: 0, originY: 0 };
  const owner = {
    canvas, view,
    request() {}, reportView() {}, fit() {}, panBy() {},
    setZoom: (z: number, ax?: number, ay?: number) => { zooms.push([z, ax, ay]); view.zoom = z; },
    zoomStep: (dir: 1 | -1) => steps.push(dir),
    toDoc: (x: number, y: number) => ({ x, y }),
    onMultiTap: null, onPlaybackTap: null, onHostError: null,
  } as unknown as InputOwner;
  const moves: Array<{ x: number; y: number }> = [];
  const editor = {
    tool: "pencil", playing: false, stroking: false, hostTool: null,
    pointerDown() {}, pointerUp() {}, cancelStroke() {}, setHover() {},
    pointerMove: (p: { x: number; y: number }) => moves.push({ x: p.x, y: p.y }),
  } as unknown as Editor;
  const input = new ViewportInput(owner, editor);
  const fire = (type: string, init: Record<string, unknown> = {}) => {
    let prevented = false;
    listeners.get(type)!({ type, preventDefault: () => (prevented = true), ...init } as unknown as Event);
    return prevented;
  };
  return { input, fire, zooms, steps, moves, view, canvas, editor };
}

const pointer = (init: Record<string, unknown>) => ({ pointerId: 1, pointerType: "mouse", button: 0, buttons: 1, clientX: 50, clientY: 60, timeStamp: 0, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...init });

describe("Safari trackpad pinch (gesture events)", () => {
  it("zooms by the gesture's scale to crisp levels around the pointer and keeps the page from zooming", () => {
    const { fire, zooms } = router(4);
    expect(fire("gesturestart", { scale: 1 })).toBe(true);
    expect(fire("gesturechange", { scale: 1.02, clientX: 110, clientY: 70 })).toBe(true);
    expect(zooms).toEqual([]); // still the nearest level
    fire("gesturechange", { scale: 2, clientX: 110, clientY: 70 });
    expect(zooms).toEqual([[8, 200, 100]]);
    fire("gesturechange", { scale: 0.5, clientX: 110, clientY: 70 });
    expect(zooms.at(-1)).toEqual([2, 200, 100]);
    expect(fire("gestureend", { scale: 0.5 })).toBe(true);
    fire("gesturechange", { scale: 4 });
    expect(zooms.length).toBe(2); // the gesture is over
  });

  it("ignores a ctrl+wheel during the gesture, so a pinch never zooms twice", () => {
    const { fire, steps } = router();
    fire("gesturestart", { scale: 1 });
    fire("wheel", { ctrlKey: true, deltaY: -3, deltaX: 0, deltaMode: 0, clientX: 50, clientY: 60 });
    expect(steps).toEqual([]);
    fire("gestureend", { scale: 1 });
    fire("wheel", { ctrlKey: true, deltaY: -100, deltaX: 0, deltaMode: 0, clientX: 50, clientY: 60 });
    expect(steps).toEqual([1]);
  });

  it("leaves a touch pinch to the pointer events (iOS sends both)", () => {
    const { fire, zooms } = router(4);
    fire("pointerdown", pointer({ pointerType: "touch" }));
    expect(fire("gesturestart", { scale: 1 })).toBe(true);
    fire("gesturechange", { scale: 3, clientX: 50, clientY: 60 });
    expect(zooms).toEqual([]);
  });
});

describe("pointer input without coalesced or predicted events (Safari before 18.2)", () => {
  it.each(["pencil", "eraser"] as const)("commits %s without reading layout on release", (tool) => {
    const { fire, canvas, editor } = router();
    editor.tool = tool;
    const rect = vi.spyOn(canvas, "getBoundingClientRect");
    const up = vi.spyOn(editor, "pointerUp");
    fire("pointerdown", pointer({}));
    rect.mockClear();
    fire("pointerup", pointer({ buttons: 0 }));
    expect(up).toHaveBeenCalledTimes(1);
    expect(rect).not.toHaveBeenCalled();
  });

  it.each(["shape", "select", "move"] as const)("passes final coordinates and modifiers to %s", (tool) => {
    const { fire, editor } = router();
    editor.tool = tool;
    const up = vi.spyOn(editor, "pointerUp");
    fire("pointerdown", pointer({}));
    fire("pointerup", pointer({ buttons: 0, clientX: 72, clientY: 95, shiftKey: true }));
    expect(up).toHaveBeenCalledWith(expect.objectContaining({ x: 72, y: 95, shift: true }));
  });

  it("draws from the event itself", () => {
    const { fire, moves } = router();
    fire("pointerdown", pointer({ pointerType: "pen" }));
    fire("pointermove", pointer({ pointerType: "pen", clientX: 70, clientY: 80 }));
    expect(moves).toEqual([{ x: 70, y: 80 }]);
  });
});

describe("async clipboard (Safari's user-gesture rule)", () => {
  it("hands the item over in the same task, with the PNG still a promise", async () => {
    stub("CompressionStream", undefined); // the canvas encoder, as in Safari before 16.4
    const writes: unknown[] = [];
    let sync = true;
    class Item {
      constructor(readonly items: Record<string, unknown>) {}
    }
    class Offscreen {
      width: number;
      height: number;
      constructor(w: number, h: number) { this.width = w; this.height = h; }
      getContext() { return { putImageData() {} }; }
      convertToBlob() { return Promise.resolve(new Blob(["png"], { type: "image/png" })); }
    }
    const canvases: Offscreen[] = [];
    stub("ClipboardItem", Item);
    stub("ImageData", class { constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {} });
    stub("OffscreenCanvas", class extends Offscreen { constructor(w: number, h: number) { super(w, h); canvases.push(this); } });
    stub("navigator", { clipboard: { write: async (items: Item[]) => { expect(sync).toBe(true); writes.push(...items); } } });
    const done = copyImageToClipboard(new PixelBuffer(2, 2));
    sync = false;
    expect(await done).toBe(true);
    const png = (writes[0] as Item).items["image/png"];
    expect(png).toBeInstanceOf(Promise);
    expect(await png).toBeInstanceOf(Blob);
    // The scratch canvas is given back at once (Safari's canvas-memory cap).
    expect(canvases.map((c) => [c.width, c.height])).toEqual([[0, 0]]);
  });

  it("copies without a canvas where CompressionStream exists, still in the same task", async () => {
    const writes: unknown[] = [];
    let sync = true;
    stub("ClipboardItem", class { constructor(readonly items: Record<string, unknown>) {} });
    stub("OffscreenCanvas", class { constructor() { throw new Error("no canvas expected"); } });
    stub("navigator", { clipboard: { write: async (items: unknown[]) => { expect(sync).toBe(true); writes.push(...items); } } });
    const done = copyImageToClipboard(new PixelBuffer(2, 2));
    sync = false;
    expect(await done).toBe(true);
    const png = await (writes[0] as { items: Record<string, Promise<Blob>> }).items["image/png"];
    expect(new Uint8Array(await png!.arrayBuffer()).subarray(1, 4)).toEqual(new Uint8Array([80, 78, 71]));
  });
});

describe("PNG over iOS Safari's canvas area limit", () => {
  it("encodes without a canvas, losslessly (straight alpha kept)", async () => {
    const { encodePngPortable } = await import("../../src/io/png.js");
    const { inflateSync, crc32 } = await import("node:zlib");
    const buf = new PixelBuffer(3, 2);
    const px = buf.bytes();
    px.set([255, 0, 0, 255, 1, 2, 3, 4, 0, 0, 0, 0, 255, 0, 0, 255, 9, 8, 7, 128, 200, 100, 50, 1]);
    const png = new Uint8Array(await (await encodePngPortable(buf)).arrayBuffer());
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const view = new DataView(png.buffer);
    const chunks: Record<string, Uint8Array> = {};
    for (let o = 8; o < png.length;) {
      const len = view.getUint32(o);
      const type = String.fromCharCode(...png.subarray(o + 4, o + 8));
      expect(view.getUint32(o + 8 + len), type).toBe(crc32(png.subarray(o + 4, o + 8 + len)));
      chunks[type] = png.subarray(o + 8, o + 8 + len);
      o += 12 + len;
    }
    expect([...chunks.IHDR!]).toEqual([0, 0, 0, 3, 0, 0, 0, 2, 8, 6, 0, 0, 0]);
    expect(chunks.IEND!.length).toBe(0);
    const raw = inflateSync(chunks.IDAT!);
    const stride = 12;
    const out = new Uint8Array(stride * 2);
    for (let y = 0; y < 2; y++) {
      const f = raw[y * (stride + 1)]!;
      for (let i = 0; i < stride; i++) {
        const v = raw[y * (stride + 1) + 1 + i]!;
        out[y * stride + i] = f === 2 ? (v + out[(y - 1) * stride + i]!) & 255 : v;
      }
    }
    expect([...out]).toEqual([...px]);
  });

  it("is what encodePng uses past 4096 × 4096 pixels", async () => {
    stub("OffscreenCanvas", class { constructor() { throw new Error("no canvas this large"); } });
    const blob = await (await import("../../src/io/browser.js")).encodePng(new PixelBuffer(4097, 4096));
    expect(blob.type).toBe("image/png");
  });
});

describe("file chooser on iOS and iPadOS", () => {
  function chooser(touchWebKit: boolean): string {
    let made: { accept: string } | undefined;
    stub("GestureEvent", touchWebKit ? class {} : undefined);
    stub("navigator", { maxTouchPoints: touchWebKit ? 5 : 0 });
    stub("document", {
      createElement: () => (made = { accept: "", style: {}, addEventListener() {}, click() {}, remove() {} } as unknown as { accept: string }),
      body: { append() {} },
    });
    void pickFile(".pxproj,image/png");
    return made!.accept;
  }

  it("lists no types on touch WebKit, which would grey out .pixiful, .pxproj and .aseprite files", () => {
    expect(chooser(true)).toBe("");
  });

  it("filters elsewhere, including Mac Safari", () => {
    expect(chooser(false)).toBe(".pxproj,image/png");
  });
});

describe("Canvas 2D memory (Safari's canvas-memory cap)", () => {
  it("frees replaced and dropped scratch canvases at once instead of waiting for collection", () => {
    const made: HTMLCanvasElement[] = [];
    const canvas = () => {
      const c = { width: 300, height: 150, getContext: () => new Proxy({}, { get: () => () => {} }), addEventListener() {}, removeEventListener() {} } as unknown as HTMLCanvasElement;
      made.push(c);
      return c;
    };
    const b = new Canvas2DBackend(canvas(), canvas);
    b.keepFrame("a");
    const first = made.at(-1)!;
    b.keepFrame("a");
    expect(first.width).toBe(0);
    const second = made.at(-1)!;
    b.dropFrames();
    expect(second.width).toBe(0);
    b.setOnion([]);
    const [onion, scratch] = made.slice(-2);
    expect(scratch!.width).toBe(0);
    expect(onion!.width).toBeGreaterThan(0);
    b.setOnion(null);
    expect(onion!.width).toBe(0);
    b.destroy();
    expect(made.slice(1).every((c) => c.width === 0 && c.height === 0)).toBe(true);
  });
});
