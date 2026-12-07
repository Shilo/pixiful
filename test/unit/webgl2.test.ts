/**
 * WebGL2Backend against a recording fake context (Node has no WebGL): slot cleanup when creation
 * fails, the renderer-name lookup, screen limits, lookup and onion uploads that reuse storage, and
 * playback frames copied into the artwork texture.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BackendRefused, CONTEXT_REGISTRY_KEY, contextRegistry, reserveContext, type ContextRegistry } from "../../src/ui/render/backend.js";
import { makePlan, type PixelTheme } from "../../src/ui/render/plan.js";
import { releaseSpareContext, WebGL2Backend, webgl2Provider } from "../../src/ui/render/webgl2.js";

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
/** `visibilitychange` listeners on the fake document. */
let onVisibility: Array<() => void> = [];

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

function create(opts: { refuseCaveat?: boolean; docWidth?: number; docHeight?: number; registry?: ContextRegistry; key?: object; inView?: boolean } = {}) {
  const registry = opts.registry ?? contextRegistry({});
  const backend = new WebGL2Backend(host(), () => ({}) as CanvasRenderingContext2D, {
    refuseCaveat: opts.refuseCaveat ?? false, registry, docWidth: opts.docWidth ?? 40, docHeight: opts.docHeight ?? 30, key: opts.key, inView: opts.inView,
  });
  return { backend, registry };
}

const names = () => fake.calls.map(([n]) => n);

beforeEach(() => {
  fake = {
    calls: [], linkOk: true, drawingBufferWidth: Infinity, drawingBufferHeight: Infinity, extensions: [], lost: false,
    params: { [RENDERER]: "WebKit WebGL", [MAX_TEXTURE_SIZE]: 4096, [MAX_VIEWPORT_DIMS]: [4096, 4096], [UNMASKED_RENDERER_WEBGL]: "ANGLE (NVIDIA GeForce)" },
  };
  onVisibility = [];
  (globalThis as Record<string, unknown>).document = {
    createElement: element,
    addEventListener: (type: string, fn: () => void) => void (type === "visibilitychange" && onVisibility.push(fn)),
  };
});

afterEach(() => {
  releaseSpareContext();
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

  it("uploads the lookup only when a pan leaves its window, and only the rows that changed", () => {
    const { backend } = create();
    backend.resize(200, 100);
    backend.setArt(new Uint8ClampedArray(40 * 30 * 4), 40, 30);
    fake.calls.length = 0;
    backend.drawPixels(plan());
    const mapUpload = () => fake.calls.filter(([n, a]) => (n === "texImage2D" && a[6] === "RED_INTEGER") || (n === "texSubImage2D" && a[6] === "RED_INTEGER"))
      .map(([n, a]) => (n === "texImage2D" ? n : `row ${a[3]}`));
    // A 200-px screen: tables 600 entries wide (one screen of margin each side).
    expect(mapUpload()).toEqual(["texImage2D"]);
    expect(fake.calls.find(([n, a]) => n === "texImage2D" && a[6] === "RED_INTEGER")![1][3]).toBe(600);
    // The first pan refills both axes with margins; pans within them upload nothing.
    fake.calls.length = 0;
    backend.drawPixels(plan({ panX: 11, panY: 6 }));
    expect(mapUpload()).toEqual(["row 0", "row 1"]);
    fake.calls.length = 0;
    for (let i = 1; i <= 150; i++) backend.drawPixels(plan({ panX: 11 + i, panY: 6 - i / 2 }));
    expect(names().filter((n) => n === "drawArrays")).toHaveLength(150);
    expect(mapUpload()).toEqual([]);
    // Past the margin: only the column table is refilled.
    backend.drawPixels(plan({ panX: 11 + 260, panY: 6 - 75 }));
    expect(mapUpload()).toEqual(["row 0"]);
    // A zoom rewrites both; nothing for an unchanged plan; a new screen size reallocates.
    fake.calls.length = 0;
    backend.drawPixels(plan({ panX: 11, zoom: 3 }));
    expect(mapUpload()).toEqual(["row 0", "row 1"]);
    fake.calls.length = 0;
    backend.drawPixels(plan({ panX: 11, zoom: 3 }));
    expect(names()).not.toContain("drawArrays");
    backend.resize(300, 100);
    backend.drawPixels(plan({ width: 300 }));
    expect(mapUpload()).toEqual(["texImage2D"]);
  });

  it("maps device pixels with the hit-testing formula through the windowed lookup", () => {
    const { backend } = create();
    backend.resize(200, 100);
    backend.setArt(new Uint8ClampedArray(40 * 30 * 4), 40, 30);
    fake.calls.length = 0;
    const uniforms = () => fake.calls.filter(([n]) => n === "uniform4fv").at(-1)![1][1] as Float32Array;
    // The table as the shader reads it: entry device - pan - lo, -1 outside the texture.
    const check = (zoom: number, panX: number, panY: number) => {
      backend.drawPixels(plan({ zoom, panX, panY }));
      const up = fake.calls.filter(([n, a]) => (n === "texImage2D" || n === "texSubImage2D") && a[6] === "RED_INTEGER");
      const map = up.at(-1)![1][8] as Int32Array;
      const u = uniforms();
      const w = map.length / 2;
      const read = (row: number, dev: number, pan: number) => {
        const i = dev - pan - u[42 + row]!;
        return i >= 0 && i < w ? map[row * w + i] : -1;
      };
      for (let x = 0; x < 200; x++) {
        const d = Math.floor((x + 0.5 - panX) / zoom);
        expect(read(0, x, panX), `column ${x} at ${zoom}, ${panX}`).toBe(d >= 0 && d < 40 ? d : -1);
      }
      for (let y = 0; y < 100; y++) {
        const d = Math.floor((y + 0.5 - panY) / zoom);
        expect(read(1, y, panY), `row ${y} at ${zoom}, ${panY}`).toBe(d >= 0 && d < 30 ? d : -1);
      }
    };
    check(2.5, 10, 5);
    for (const [px, py] of [[13, 2], [80, -40], [-120, 70], [-121, 71], [190, -9], [400, 300]]) check(2.5, px!, py!);
    check(1 / 3, -7, 12);
    check(7.3, -300, -200);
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
  it("keeps a removed editor's context and program for the next editor, then loses it", () => {
    const registry = contextRegistry({});
    const first = create({ registry });
    first.backend.resize(200, 100);
    first.backend.setArt(new Uint8ClampedArray(40 * 30 * 4), 40, 30);
    first.backend.drawPixels(plan());
    fake.calls.length = 0;
    first.backend.destroy();
    // The artwork texture goes; the context stays, and its slot in the budget stays counted.
    expect(names()).toContain("deleteTexture");
    expect(names()).not.toContain("loseContext");
    expect(registry.live.size).toBe(1);
    expect(registry.spares?.size).toBe(1);
    fake.calls.length = 0;
    // The next editor adopts it in that slot.
    const second = create({ registry });
    expect(names()).not.toContain("createProgram");
    expect(names()).not.toContain("linkProgram");
    expect(registry.live.size).toBe(1);
    expect(registry.live.has(second.backend)).toBe(true);
    expect(registry.spares?.size).toBe(0);
    // It draws like a new one: the lookup texture is allocated again for its screen.
    second.backend.resize(200, 100);
    second.backend.setArt(new Uint8ClampedArray(40 * 30 * 4), 40, 30);
    second.backend.drawPixels(plan());
    expect(names()).toContain("texStorage2D");
    expect(names().filter((n) => n === "texImage2D")).toHaveLength(1);
    expect(names()).toContain("drawArrays");
    // Removed again and not taken: lost when released (after SPARE_CONTEXT_MS, or now).
    second.backend.destroy();
    fake.calls.length = 0;
    releaseSpareContext();
    expect(names()).toEqual(["loseContext"]);
    expect(registry.live.size).toBe(0);
    // The next one creates its own.
    create({ registry });
    expect(names()).toContain("createProgram");
  });

  it("does not keep a lost context, a context of a hidden page or one released without keeping, or reuse one created to other terms", () => {
    const registry = contextRegistry({});
    const a = create({ registry });
    fake.lost = true;
    a.backend.destroy();
    expect(names()).toContain("loseContext");
    fake.lost = false;
    fake.calls.length = 0;
    create({ registry }).backend.destroy();
    (globalThis as { document: { visibilityState?: string } }).document.visibilityState = "hidden";
    create({ registry }).backend.destroy(); // takes the spare, then loses it: the page is hidden
    expect(names().filter((n) => n === "loseContext")).toHaveLength(1);
    expect(registry.live.size).toBe(0);
    delete (globalThis as { document: { visibilityState?: string } }).document.visibilityState;
    // Released without keeping it (a parked, suspended or replaced editor; see `webgl2Provider`).
    const parked = create({ registry });
    fake.calls.length = 0;
    parked.backend.destroy(false);
    expect(names()).toContain("loseContext");
    expect(registry.spares?.size ?? 0).toBe(0);
    create({ registry }).backend.destroy();
    fake.calls.length = 0;
    create({ refuseCaveat: true, registry });
    expect(names()).toContain("createProgram");
  });

  it("counts the spare against the page budget: an editor needing the last slot loses the spare first", () => {
    const registry = contextRegistry({}); // budget 2
    const host2 = create({ registry, refuseCaveat: true }); // another editor keeps drawing
    create({ registry }).backend.destroy(); // removed: its context is kept spare, in its slot
    expect(registry.live.size).toBe(2);
    fake.calls.length = 0;
    // An editor created to other terms cannot adopt it, but needs a slot: the spare is lost for it.
    const third = create({ registry, refuseCaveat: true });
    expect(names()).toContain("loseContext");
    expect(names()).toContain("createProgram");
    expect(registry.live.size).toBe(2);
    expect(registry.live.has(third.backend)).toBe(true);
    expect(registry.live.has(host2.backend)).toBe(true);
    expect(registry.spares?.size).toBe(0);
    // Nothing is freed for the spare's sake when no slot is free: a new editor is refused, as before.
    expect(() => create({ registry })).toThrow(BackendRefused);
  });

  it("keeps no spare of a canvas standing by hidden, and shows a spare it adopts", () => {
    const registry = contextRegistry({});
    // Standing by under Canvas 2D (a screen too large for it): hidden and shrunk to 1 × 1.
    const standing = create({ registry });
    standing.backend.setVisible(false);
    fake.calls.length = 0;
    standing.backend.destroy();
    expect(names()).toContain("loseContext");
    expect(registry.spares?.size ?? 0).toBe(0);
    expect(registry.live.size).toBe(0);
    // A spare whose layer was hidden after it was kept is shown again by the editor adopting it.
    const removed = create({ registry });
    removed.backend.destroy();
    expect(registry.spares?.size).toBe(1);
    const layer = (removed.backend as unknown as { layer: { style: { display?: string } } }).layer;
    layer.style.display = "none";
    const next = create({ registry });
    expect((next.backend as unknown as { layer: unknown }).layer).toBe(layer);
    expect(layer.style.display).toBe("");
  });

  it("loses the spare when the page hides, whichever editors remain", () => {
    const registry = contextRegistry({});
    create({ registry }); // an editor that stays (on WebGPU or Canvas 2D it would not release anything)
    create({ registry }).backend.destroy();
    expect(registry.spares?.size).toBe(1);
    fake.calls.length = 0;
    (globalThis as { document: { visibilityState?: string } }).document.visibilityState = "hidden";
    for (const fn of onVisibility) fn();
    expect(names()).toEqual(["loseContext"]);
    expect(registry.spares?.size).toBe(0);
    expect(registry.live.size).toBe(1);
  });

  it("provider: keeps a spare only for a removed editor, and reserves a parked editor's slot before freeing its context", () => {
    const registry = contextRegistry(); // the provider uses the page's registry
    const key = {};
    const provider = webgl2Provider(host(), () => ({}) as CanvasRenderingContext2D, false, key);
    for (const why of ["park", "suspend", "replaced"] as const) {
      const gpu = provider.create(40, 30, true);
      fake.calls.length = 0;
      provider.release(gpu, why);
      expect(names()).toContain("loseContext");
      expect(registry.spares?.size ?? 0).toBe(0);
      expect(registry.reserved?.has(key) ?? false).toBe(why === "park");
      provider.unreserve!();
    }
    expect(registry.live.size).toBe(0);
    provider.release(provider.create(40, 30, true), "remove");
    expect(registry.spares?.size).toBe(1);
    releaseSpareContext();
    delete (globalThis as Record<symbol, unknown>)[CONTEXT_REGISTRY_KEY];
  });

  it("gives the spare's slot to a parked editor returning to a full budget", () => {
    const registry = contextRegistry({});
    registry.budget = 3;
    const key = {};
    const drawing = create({ registry, refuseCaveat: true });
    const parked = create({ registry, key });
    const removed = create({ registry });
    reserveContext(key, registry); // parked: its slot is reserved, its context released
    parked.backend.destroy(false);
    removed.backend.destroy(); // kept spare
    registry.budget = 2; // a host lowers the budget: the drawing editor and the spare fill it
    expect(registry.live.size).toBe(2);
    expect(registry.spares?.size).toBe(1);
    // A newcomer out of view is refused for the parked editor's reservation; the spare stays.
    expect(() => create({ registry, inView: false })).toThrow(BackendRefused);
    expect(registry.spares?.size).toBe(1);
    fake.calls.length = 0;
    // The parked editor returns (created to other terms, so it cannot adopt): the spare is lost for it.
    const back = create({ registry, key, refuseCaveat: true });
    expect(names()).toContain("loseContext");
    expect(registry.live.has(back.backend)).toBe(true);
    expect(registry.live.has(drawing.backend)).toBe(true);
    expect(registry.live.size).toBe(2);
    expect(registry.spares?.size).toBe(0);
    expect(registry.reserved!.size).toBe(0);
  });
});
