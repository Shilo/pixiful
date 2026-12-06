/**
 * WebGL2Backend against a recording fake context (Node has no WebGL): slot cleanup when creation
 * fails, the renderer-name lookup, screen limits, lookup and onion uploads that reuse storage, and
 * playback frames copied into the artwork texture.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { contextRegistry } from "../../src/ui/render/backend.js";
import { makePlan, type PixelTheme } from "../../src/ui/render/plan.js";
import { BackendRefused, WebGL2Backend } from "../../src/ui/render/webgl2.js";

interface FakeGl {
  calls: Array<[string, unknown[]]>;
  params: Record<string, unknown>;
  linkOk: boolean;
  drawingBufferWidth: number;
  drawingBufferHeight: number;
  extensions: string[];
  lost: boolean;
}

const RENDERER = 0x1f01;
const MAX_TEXTURE_SIZE = 0x0d33;
const MAX_VIEWPORT_DIMS = 0x0d3a;
const UNMASKED_RENDERER_WEBGL = 0x9246;

let fake: FakeGl;

/** A context that records every call; constants are their names, objects are fresh tokens. */
function fakeContext(canvas: { width: number; height: number }): unknown {
  const target = {
    RENDERER, MAX_TEXTURE_SIZE, MAX_VIEWPORT_DIMS,
    getParameter: (p: number) => fake.params[p],
    getProgramParameter: () => fake.linkOk,
    getProgramInfoLog: () => "broken",
    isContextLost: () => fake.lost,
    getExtension: (name: string) => {
      fake.extensions.push(name);
      if (name === "WEBGL_debug_renderer_info") return { UNMASKED_RENDERER_WEBGL };
      if (name === "WEBGL_lose_context") return { loseContext: () => fake.calls.push(["loseContext", []]) };
      return null;
    },
    get drawingBufferWidth() { return Math.min(canvas.width, fake.drawingBufferWidth); },
    get drawingBufferHeight() { return Math.min(canvas.height, fake.drawingBufferHeight); },
  };
  return new Proxy(target, {
    get(t, prop) {
      if (prop in t) return (t as Record<PropertyKey, unknown>)[prop];
      if (typeof prop === "string" && /^[A-Z0-9_]+$/.test(prop)) return prop;
      return (...args: unknown[]) => {
        fake.calls.push([String(prop), args]);
        return { token: String(prop) };
      };
    },
  });
}

function element(tag: string): Record<string, unknown> {
  const el: Record<string, unknown> = {
    tagName: tag, width: 300, height: 150, style: {},
    setAttribute() {}, remove() {}, addEventListener() {}, removeEventListener() {},
    attachShadow: () => ({ append() {} }),
  };
  if (tag === "canvas") {
    el.getContext = (type: string) => {
      if (type === "webgl2") return fakeContext(el as { width: number; height: number });
      // The color parser's 2D context: echoes hex colors.
      const ctx = { fillStyle: "#000000", clearRect() {}, fillRect() {}, getImageData: () => ({ data: [0, 0, 0, 255] }) };
      return ctx;
    };
  }
  return el;
}

const host = () => ({ canvas: { after() {} } as unknown as HTMLCanvasElement, stage: {} as HTMLElement });
const THEME: PixelTheme = { bed: "#555555", checkA: "#cccccc", checkB: "#aaaaaa", shadow: "#000000", grid: "#000000", edge: "#000000" };
const plan = (over: Partial<Parameters<typeof makePlan>[0]> = {}) =>
  makePlan({ width: 200, height: 100, dpr: 1, zoom: 2, panX: 10, panY: 5, docWidth: 40, docHeight: 30, grid: false, onion: false, theme: THEME, ...over });

function create(opts: { refuseCaveat?: boolean; docWidth?: number; docHeight?: number } = {}) {
  const registry = contextRegistry({});
  const backend = new WebGL2Backend(host(), () => ({}) as CanvasRenderingContext2D, {
    refuseCaveat: opts.refuseCaveat ?? false, registry, docWidth: opts.docWidth ?? 40, docHeight: opts.docHeight ?? 30,
  });
  return { backend, registry };
}

const names = () => fake.calls.map(([n]) => n);

beforeEach(() => {
  fake = {
    calls: [], linkOk: true, drawingBufferWidth: Infinity, drawingBufferHeight: Infinity, extensions: [], lost: false,
    params: { [RENDERER]: "WebKit WebGL", [MAX_TEXTURE_SIZE]: 4096, [MAX_VIEWPORT_DIMS]: [4096, 4096], [UNMASKED_RENDERER_WEBGL]: "ANGLE (NVIDIA GeForce)" },
  };
  (globalThis as Record<string, unknown>).document = { createElement: element };
});

afterEach(() => {
  delete (globalThis as Record<string, unknown>).document;
});

describe("WebGL2Backend", () => {
  it("frees its context and budget slot when setting up fails", () => {
    fake.linkOk = false;
    const registry = contextRegistry({});
    expect(() => new WebGL2Backend(host(), () => ({}) as CanvasRenderingContext2D, { refuseCaveat: false, registry, docWidth: 8, docHeight: 8 }))
      .toThrow(/program/);
    expect(registry.live.size).toBe(0);
    expect(names()).toContain("loseContext");
  });

  it("frees its slot when it refuses a document too large for a texture", () => {
    const registry = contextRegistry({});
    let error: unknown;
    try {
      new WebGL2Backend(host(), () => ({}) as CanvasRenderingContext2D, { refuseCaveat: false, registry, docWidth: 5000, docHeight: 8 });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(BackendRefused);
    expect((error as BackendRefused).reason).toBe("texture-size");
    expect(registry.live.size).toBe(0);
  });

  it("reads RENDERER first and asks for the debug extension only when it is generic", () => {
    fake.params[RENDERER] = "ANGLE (NVIDIA, NVIDIA GeForce GTX 980 Direct3D11 vs_5_0 ps_5_0), or similar";
    create({ refuseCaveat: true });
    expect(fake.extensions).not.toContain("WEBGL_debug_renderer_info");
    fake.extensions.length = 0;
    fake.params[RENDERER] = "WebKit WebGL";
    fake.params[UNMASKED_RENDERER_WEBGL] = "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)";
    expect(() => create({ refuseCaveat: true })).toThrow(BackendRefused);
    expect(fake.extensions).toContain("WEBGL_debug_renderer_info");
  });

  it("reports screens beyond the texture or viewport limit, and a drawing buffer the browser clamped", () => {
    fake.params[MAX_VIEWPORT_DIMS] = [4096, 2048];
    const { backend } = create();
    expect(backend.fitsScreen(4096, 2048)).toBe(true);
    expect(backend.fitsScreen(4097, 100)).toBe(false);
    expect(backend.fitsScreen(100, 2049)).toBe(false);
    fake.drawingBufferWidth = 3000;
    backend.resize(3500, 1000);
    expect(backend.fitsScreen(3500, 1000)).toBe(false);
    expect(backend.fitsScreen(3000, 1000)).toBe(true);
  });

  it("treats a clamp that shrinks both sides as an area limit, so a smaller but taller screen fits again", () => {
    const { backend } = create();
    // Firefox-style: 4000×1200 asked, about 3650×1095 given (same aspect, capped area).
    fake.drawingBufferWidth = 3650;
    fake.drawingBufferHeight = 1095;
    backend.resize(4000, 1200);
    expect(backend.fitsScreen(4000, 1200)).toBe(false);
    expect(backend.fitsScreen(2700, 1200)).toBe(true);
  });

  it("rewrites the lookup rows in place on pan and zoom, reallocating only for a new screen size", () => {
    const { backend } = create();
    backend.resize(200, 100);
    backend.setArt(new Uint8ClampedArray(40 * 30 * 4), 40, 30);
    fake.calls.length = 0;
    backend.drawPixels(plan());
    const mapUpload = () => fake.calls.filter(([n, a]) => (n === "texImage2D" || n === "texSubImage2D") && a[6] === "RED_INTEGER").map(([n]) => n);
    expect(mapUpload()).toEqual(["texImage2D"]);
    fake.calls.length = 0;
    backend.drawPixels(plan({ panX: 11 }));
    backend.drawPixels(plan({ panX: 11, zoom: 3 }));
    expect(mapUpload()).toEqual(["texSubImage2D", "texSubImage2D"]);
    fake.calls.length = 0;
    backend.drawPixels(plan({ panX: 11, zoom: 3 })); // unchanged: nothing
    expect(names()).not.toContain("drawArrays");
    backend.resize(300, 100);
    backend.drawPixels(plan({ width: 300 }));
    expect(mapUpload()).toEqual(["texImage2D"]);
  });

  it("maps device pixels with the hit-testing formula", () => {
    const { backend } = create();
    backend.resize(200, 100);
    backend.setArt(new Uint8ClampedArray(40 * 30 * 4), 40, 30);
    fake.calls.length = 0;
    backend.drawPixels(plan({ zoom: 2.5, panX: 10, panY: 5 }));
    const [, args] = fake.calls.find(([n]) => n === "texImage2D")!;
    const map = args[8] as Int32Array;
    const w = 200;
    for (const x of [0, 9, 10, 11, 12, 13, 109, 110, 199]) {
      const d = Math.floor((x + 0.5 - 10) / 2.5);
      expect(map[x], `column ${x}`).toBe(d >= 0 && d < 40 ? d : -1);
    }
    for (const y of [0, 4, 5, 6, 79, 80, 99]) {
      const d = Math.floor((y + 0.5 - 5) / 2.5);
      expect(map[w + y], `row ${y}`).toBe(d >= 0 && d < 30 ? d : -1);
    }
  });

  it("reuses onion textures while the count holds", () => {
    const { backend } = create();
    backend.setArt(new Uint8ClampedArray(40 * 30 * 4), 40, 30);
    const layer = { bytes: new Uint8ClampedArray(40 * 30 * 4), alpha: 0.3 };
    fake.calls.length = 0;
    backend.setOnion([layer, layer]);
    expect(names().filter((n) => n === "createTexture")).toHaveLength(2);
    fake.calls.length = 0;
    backend.setOnion([layer, layer]);
    expect(names().filter((n) => n === "createTexture")).toHaveLength(0);
    expect(names().filter((n) => n === "texSubImage2D")).toHaveLength(2);
    backend.setOnion([layer]);
    expect(names().filter((n) => n === "deleteTexture")).toHaveLength(1);
  });

  it("shows a kept playback frame by copying it into the artwork texture, as Canvas 2D does", () => {
    const { backend } = create();
    backend.setArt(new Uint8ClampedArray(40 * 30 * 4), 40, 30);
    expect(backend.keepFrame("f1")).toBe(true);
    fake.calls.length = 0;
    expect(backend.showFrame("f1")).toBe(true);
    expect(names()).toContain("blitFramebuffer");
    // A later dirty upload writes into that same texture.
    const attached = fake.calls.filter(([n]) => n === "framebufferTexture2D").map(([, a]) => a[3]);
    fake.calls.length = 0;
    backend.uploadArt({ x: 1, y: 1, w: 2, h: 2 });
    const bound = fake.calls.filter(([n]) => n === "bindTexture").map(([, a]) => a[1]);
    expect(bound).toContain(attached[1]);
  });
});
