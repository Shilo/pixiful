/**
 * WebGPU selection, the async swap ticket, the page-wide device registry and the backend's frame
 * path, against a fake GPU (Node has no WebGPU). The real device runs in the e2e suite
 * (render-backends.spec.ts, Edge) and the benchmarks (15-webgpu-backend.md).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BackendRefused, PendingBackend, wantsWebGPU } from "../../src/ui/render/backend.js";
import { makePlan, type PixelTheme } from "../../src/ui/render/plan.js";
import {
  acquireDevice, createWebGPU, DEVICE_IDLE_MS, DEVICE_REGISTRY_KEY, deviceRegistry, releaseDevice, type DeviceRegistry,
} from "../../src/ui/render/webgpu.js";

// ------------------------------------------------------------ fakes

interface Log { calls: string[]; data?: Uint8Array[] }

function fakeTexture(log: Log, name: string, width = 1, height = 1) {
  return { name, width, height, destroyed: false, destroy() { this.destroyed = true; log.calls.push(`destroy ${name}`); }, createView: () => ({ of: name }) };
}

function fakeDevice(max: number, log: Log) {
  let lose!: (info: { reason: string; message: string }) => void;
  let n = 0;
  const device = {
    limits: { maxTextureDimension2D: max },
    lost: new Promise<{ reason: string; message: string }>((r) => (lose = r)),
    destroyed: false,
    destroy() {
      device.destroyed = true;
      lose({ reason: "destroyed", message: "" });
    },
    /** Simulates a GPU reset (the browser's loss, not ours). */
    reset() {
      lose({ reason: "unknown", message: "reset" });
    },
    /** Errors the next popped scope reports (filter → error), and the uncaptured-error listeners. */
    scopeErrors: new Map<string, { message: string }>(),
    scopes: [] as string[],
    pushErrorScope(filter: string) {
      device.scopes.push(filter);
    },
    async popErrorScope() {
      const filter = device.scopes.pop()!;
      const error = device.scopeErrors.get(filter) ?? null;
      device.scopeErrors.delete(filter);
      return error;
    },
    listeners: new Set<(e: Event) => void>(),
    addEventListener(_type: string, fn: (e: Event) => void) {
      device.listeners.add(fn);
    },
    removeEventListener(_type: string, fn: (e: Event) => void) {
      device.listeners.delete(fn);
    },
    /** Simulates an error no scope caught. */
    uncaptured(message: string) {
      for (const fn of [...device.listeners]) fn(Object.assign(new Event("uncapturederror"), { error: { message } }));
    },
    createBindGroupLayout: () => ({}),
    createShaderModule: () => ({}),
    createPipelineLayout: () => ({}),
    createRenderPipelineAsync: async () => ({ pipeline: true }),
    createRenderPipeline: () => ({ pipeline: true }),
    createBindGroup: () => ({}),
    createTexture: (d: { size: number[]; format: string }) => fakeTexture(log, `${d.format}#${++n}`, d.size[0], d.size[1]),
    createBuffer: (d: { size: number }) => ({
      size: d.size,
      destroy() {},
      mapAsync: async () => log.calls.push("mapAsync"),
      getMappedRange: () => new ArrayBuffer(d.size),
      unmap() {},
    }),
    createCommandEncoder: () => ({
      beginRenderPass: () => ({ setPipeline() {}, setBindGroup() {}, draw: () => log.calls.push("draw"), end() {} }),
      copyTextureToTexture: () => log.calls.push("copyTextureToTexture"),
      copyTextureToBuffer: () => log.calls.push("copyTextureToBuffer"),
      finish: () => ({}),
    }),
    queue: {
      writeTexture: (dst: { origin?: number[] }, data: Uint8Array, layout: { offset?: number; bytesPerRow: number }, size: number[]) =>
        (log.data ??= []).push(new Uint8Array(data.buffer, data.byteOffset + (layout.offset ?? 0), layout.bytesPerRow * size[1]!).slice()) &&
        log.calls.push(`writeTexture ${dst.origin?.join(",") ?? "0,0"} offset ${layout.offset ?? 0} row ${layout.bytesPerRow} size ${size.join("x")}`),
      writeBuffer: () => log.calls.push("writeBuffer"),
      submit: () => log.calls.push("submit"),
      onSubmittedWorkDone: async () => log.calls.push("onSubmittedWorkDone"),
    },
  };
  return device;
}
type FakeDevice = ReturnType<typeof fakeDevice>;

function fakeGpu(opts: { adapter?: boolean; fallback?: boolean; description?: string; maxTexture?: number; failDevice?: boolean } = {}) {
  const log: Log = { calls: [] };
  const devices: FakeDevice[] = [];
  const asked: Array<{ powerPreference?: string }> = [];
  const limits: number[] = [];
  const gpu = {
    async requestAdapter(o?: { powerPreference?: string }) {
      asked.push(o ?? {});
      if (opts.adapter === false) return null;
      return {
        info: { isFallbackAdapter: !!opts.fallback, vendor: "test", architecture: "", device: "", description: opts.description ?? "" },
        limits: { maxTextureDimension2D: opts.maxTexture ?? 16384 },
        async requestDevice(d: { requiredLimits: { maxTextureDimension2D: number } }) {
          limits.push(d.requiredLimits.maxTextureDimension2D);
          if (opts.failDevice) throw new Error("DynamicLib.Open: dxcompiler.dll");
          const dev = fakeDevice(d.requiredLimits.maxTextureDimension2D, log);
          devices.push(dev);
          return dev;
        },
      };
    },
    getPreferredCanvasFormat: () => "bgra8unorm",
  };
  return { gpu: gpu as unknown as GPU, devices, asked, limits, log };
}

/** A minimal DOM for the backend's canvas: a WebGPU context and a 2D context for colors. */
function fakeDom() {
  const state = { configured: null as null | Record<string, unknown>, removed: 0, inserted: 0, screen: 0 };
  const ctx2d = { fillStyle: "", clearRect() {}, fillRect() {}, getImageData: () => ({ data: [0, 0, 0, 255] }) };
  const gpuCtx = {
    configure: (c: Record<string, unknown>) => (state.configured = c),
    unconfigure: () => (state.configured = null),
    getCurrentTexture: () => fakeTexture({ calls: [] }, `screen${++state.screen}`),
  };
  const element = () => ({
    style: { cssText: "", display: "" },
    width: 300,
    height: 150,
    setAttribute() {},
    attachShadow: () => ({ append() {} }),
    remove: () => state.removed++,
    getContext: (kind: string) => (kind === "webgpu" ? gpuCtx : ctx2d),
  });
  vi.stubGlobal("document", { createElement: element, visibilityState: "visible" });
  const host = { canvas: { after: () => state.inserted++ } as unknown as HTMLCanvasElement, stage: {} as HTMLElement };
  return { state, host };
}

const THEME: PixelTheme = { bed: "#555555", checkA: "#cccccc", checkB: "#aaaaaa", shadow: "rgba(0,0,0,0.38)", grid: "rgba(0,0,0,0.18)", edge: "rgba(0,0,0,0.18)" };
const plan = (over: Partial<Parameters<typeof makePlan>[0]> = {}) => makePlan({
  width: 200, height: 100, dpr: 1, zoom: 2.5, panX: 10, panY: 5, docWidth: 16, docHeight: 8, grid: false, onion: false, theme: THEME, ...over,
});
const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// ------------------------------------------------------------ selection

describe("WebGPU selection", () => {
  it("explicit webgpu always loads it; auto only when WebGL 2 was refused; never without navigator.gpu", () => {
    expect(wantsWebGPU("webgpu", "webgl2", true)).toBe(true);
    expect(wantsWebGPU("webgpu", "canvas2d", true)).toBe(true);
    expect(wantsWebGPU("auto", "webgl2", true)).toBe(false);
    expect(wantsWebGPU("auto", "canvas2d", true)).toBe(true);
    expect(wantsWebGPU("webgl2", "canvas2d", true)).toBe(false);
    expect(wantsWebGPU("canvas2d", "canvas2d", true)).toBe(false);
    for (const p of ["auto", "webgpu"] as const) expect(wantsWebGPU(p, "canvas2d", false)).toBe(false);
    expect(wantsWebGPU("webgpu", "webgl2", true, ["webgl2", "canvas2d"])).toBe(false);
  });
});

describe("async swap ticket", () => {
  const backend = () => ({ destroyed: false, destroy() { this.destroyed = true; } });

  it("delivers a backend that arrives while its ticket stands", async () => {
    const job = new PendingBackend<ReturnType<typeof backend>>();
    const got: unknown[] = [];
    const b = backend();
    job.start(async () => b, (x) => got.push(x), () => got.push("failed"));
    expect(job.pending).toBe(true);
    await flush();
    expect(got).toEqual([b]);
    expect(job.pending).toBe(false);
    expect(b.destroyed).toBe(false);
  });

  it("destroys a backend whose ticket was voided (page hidden, editor removed) instead of showing it", async () => {
    const job = new PendingBackend<ReturnType<typeof backend>>();
    const got: unknown[] = [];
    const b = backend();
    job.start(async () => b, (x) => got.push(x), () => got.push("failed"));
    job.cancel();
    expect(job.pending).toBe(false);
    await flush();
    expect(got).toEqual([]);
    expect(b.destroyed).toBe(true);
  });

  it("a newer start voids the older one; failures of voided tickets are ignored", async () => {
    const job = new PendingBackend<ReturnType<typeof backend>>();
    const got: unknown[] = [];
    const [a, b] = [backend(), backend()];
    let release!: () => void;
    job.start(() => new Promise((r) => (release = () => r(a))), (x) => got.push(x), () => got.push("failed a"));
    job.start(async () => b, (x) => got.push(x), () => got.push("failed b"));
    release();
    await flush();
    expect(got).toEqual([b]);
    expect(a.destroyed).toBe(true);
    job.start(() => Promise.reject(new Error("x")), (x) => got.push(x), () => got.push("failed c"));
    job.cancel();
    job.start(() => Promise.reject(new BackendRefused("webgpu", "caveat")), (x) => got.push(x), (e) => got.push((e as BackendRefused).reason));
    await flush();
    expect(got).toEqual([b, "caveat"]);
  });
});

// ------------------------------------------------------------ device registry

describe("page-wide WebGPU device", () => {
  let reg: DeviceRegistry;
  beforeEach(() => {
    reg = deviceRegistry({});
  });

  it("is shared through a Symbol.for key, so separate bundles see one device", () => {
    const scope = {};
    const r = deviceRegistry(scope);
    expect(DEVICE_REGISTRY_KEY).toBe(Symbol.for("pixiful.webgpu-device"));
    expect((scope as Record<symbol, unknown>)[DEVICE_REGISTRY_KEY]).toBe(r);
    expect(deviceRegistry(scope)).toBe(r);
  });

  it("requests one low-power device with the adapter's texture limit for every editor", async () => {
    const f = fakeGpu({ maxTexture: 8192 });
    const owners = [{}, {}, {}, {}, {}, {}];
    const shared = await Promise.all(owners.map((o) => acquireDevice(o, f.gpu, reg)));
    expect(new Set(shared.map((s) => s.device)).size).toBe(1);
    expect(f.asked).toEqual([{ powerPreference: "low-power" }]);
    expect(f.limits).toEqual([8192]);
    expect(shared[0]).toMatchObject({ fallback: false, maxTexture: 8192, format: "bgra8unorm" });
    expect(reg.users.size).toBe(6);
  });

  it("flags fallback and software adapters", async () => {
    expect((await acquireDevice({}, fakeGpu({ fallback: true }).gpu, deviceRegistry({}))).fallback).toBe(true);
    expect((await acquireDevice({}, fakeGpu({ description: "SwiftShader Device (Subzero)" }).gpu, deviceRegistry({}))).fallback).toBe(true);
    expect((await acquireDevice({}, fakeGpu({ description: "NVIDIA GeForce RTX 3070 Ti" }).gpu, deviceRegistry({}))).fallback).toBe(false);
  });

  it("keeps an unused device for a while when visible, and drops it at once when hidden", async () => {
    vi.useFakeTimers();
    const f = fakeGpu();
    const a = {}, b = {};
    await acquireDevice(a, f.gpu, reg);
    releaseDevice(a, reg, false);
    vi.advanceTimersByTime(DEVICE_IDLE_MS - 1);
    // Taken again in time (a re-inserted editor): the same device, nothing destroyed.
    await acquireDevice(b, f.gpu, reg);
    vi.advanceTimersByTime(DEVICE_IDLE_MS);
    expect(f.devices[0]!.destroyed).toBe(false);
    releaseDevice(b, reg, false);
    vi.advanceTimersByTime(DEVICE_IDLE_MS);
    await Promise.resolve();
    expect(f.devices[0]!.destroyed).toBe(true);
    expect(reg.request).toBeNull();
    // Hidden page: the last user's release destroys it at once.
    await acquireDevice(a, f.gpu, reg);
    releaseDevice(a, reg, true);
    await Promise.resolve();
    expect(f.devices[1]!.destroyed).toBe(true);
    expect(f.devices).toHaveLength(2);
  });

  it("never reuses a lost device, and forgets a failed request so a later one can retry", async () => {
    const f = fakeGpu();
    const first = await acquireDevice({}, f.gpu, reg);
    (first.device as unknown as FakeDevice).reset();
    await flush();
    expect(reg.request).toBeNull();
    const second = await acquireDevice({}, f.gpu, reg);
    expect(second.device).not.toBe(first.device);

    const bad = fakeGpu({ failDevice: true });
    const r2 = deviceRegistry({});
    await expect(acquireDevice({}, bad.gpu, r2)).rejects.toThrow("dxcompiler");
    await flush();
    expect(r2.request).toBeNull();
    await expect(acquireDevice({}, null, deviceRegistry({}))).rejects.toMatchObject({ reason: "unsupported" });
  });
});

// ------------------------------------------------------------ creation and the frame path

describe("WebGPU backend", () => {
  it("refuses what auto must not use and holds no device use then", async () => {
    const { host } = fakeDom();
    const create = (gpu: GPU | null, over: Partial<Parameters<typeof createWebGPU>[2]> = {}) => {
      const registry = deviceRegistry({});
      return { registry, done: createWebGPU(host, () => ({}) as CanvasRenderingContext2D, { refuseFallback: true, docWidth: 64, docHeight: 64, gpu, registry, ...over }) };
    };
    for (const [gpu, over, reason] of [
      [fakeGpu({ adapter: false }).gpu, {}, "unsupported"],
      [fakeGpu({ failDevice: true }).gpu, {}, "unsupported"],
      [fakeGpu({ fallback: true }).gpu, {}, "caveat"],
      [fakeGpu({ maxTexture: 4096 }).gpu, { docWidth: 4097 }, "texture-size"],
      [null, {}, "unsupported"],
    ] as const) {
      const { registry, done } = create(gpu, over);
      await expect(done).rejects.toMatchObject({ kind: "webgpu", reason });
      expect(registry.users.size).toBe(0);
    }
    // An explicit `webgpu` accepts a fallback adapter.
    const { registry, done } = create(fakeGpu({ fallback: true }).gpu, { refuseFallback: false });
    await expect(done).resolves.toMatchObject({ kind: "webgpu" });
    expect(registry.users.size).toBe(1);
  });

  it("a creation that fails midway leaves nothing behind: no configured canvas, no device use", async () => {
    const { host, state } = fakeDom();
    const f = fakeGpu();
    const registry = deviceRegistry({});
    await acquireDevice({}, f.gpu, registry); // the device exists; make its next buffer fail
    const device = f.devices[0]!;
    device.createBuffer = () => {
      throw new Error("out of memory");
    };
    // A failure once a device was obtained may pass (memory pressure): it counts as a loss, which
    // the editor asks again for a few times, not as "unsupported", which it never asks again.
    await expect(createWebGPU(host, () => ({}) as CanvasRenderingContext2D, { refuseFallback: true, docWidth: 16, docHeight: 8, gpu: f.gpu, registry }))
      .rejects.toMatchObject({ reason: "lost" });
    expect(state.configured).toBeNull();
    expect(state.inserted).toBe(0);
    expect(registry.users.size).toBe(1); // only the other owner
    expect(device.scopes).toEqual([]);
  });

  it("reports creation errors from error scopes: out of memory as a loss, a validation error as unsupported", async () => {
    for (const [filter, reason] of [["out-of-memory", "lost"], ["validation", "unsupported"]] as const) {
      const { host, state } = fakeDom();
      const f = fakeGpu();
      const registry = deviceRegistry({});
      await acquireDevice({}, f.gpu, registry);
      f.devices[0]!.scopeErrors.set(filter, { message: filter });
      await expect(createWebGPU(host, () => ({}) as CanvasRenderingContext2D, { refuseFallback: true, docWidth: 16, docHeight: 8, gpu: f.gpu, registry }))
        .rejects.toMatchObject({ reason });
      // The backend made in between is gone again.
      expect(state.removed).toBe(state.inserted);
      expect(state.configured).toBeNull();
      expect(registry.users.size).toBe(1);
      // Only the device's own error watcher, never one per backend.
      expect(f.devices[0]!.listeners.size).toBeLessThanOrEqual(1);
    }
  });

  it("pops both creation error scopes in the task that pushed them, so concurrent creations do not nest", async () => {
    const { host } = fakeDom();
    const f = fakeGpu();
    const registry = deviceRegistry({});
    await acquireDevice({}, f.gpu, registry);
    const device = f.devices[0]!;
    const log: string[] = [];
    const push = device.pushErrorScope;
    const pop = device.popErrorScope;
    device.pushErrorScope = (filter: string) => (log.push(`push ${filter}`), push(filter));
    device.popErrorScope = () => (log.push("pop"), pop());
    const make = () => createWebGPU(host, () => ({}) as CanvasRenderingContext2D, { refuseFallback: true, docWidth: 16, docHeight: 8, gpu: f.gpu, registry });
    const [a, b] = await Promise.all([make(), make()]);
    expect(log).toEqual(["push out-of-memory", "push validation", "pop", "pop", "push out-of-memory", "push validation", "pop", "pop"]);
    a.destroy();
    b.destroy();
  });

  it("handles an uncaptured error once per device: reported once, the device is replaced, every editor on it demotes once", async () => {
    const { host } = fakeDom();
    const f = fakeGpu();
    const registry = deviceRegistry({});
    const make = () => createWebGPU(host, () => ({}) as CanvasRenderingContext2D, { refuseFallback: true, docWidth: 16, docHeight: 8, gpu: f.gpu, registry });
    const [a, b] = [await make(), await make()];
    const device = f.devices[0]!;
    expect(device.listeners.size).toBe(1);
    let lost = 0;
    a.onLost = b.onLost = () => lost++;
    const warn = console.warn;
    const warnings: unknown[] = [];
    console.warn = (...w: unknown[]) => void warnings.push(w);
    try {
      device.uncaptured("Out of memory");
      device.uncaptured("again");
      await Promise.resolve();
      await Promise.resolve();
    } finally {
      console.warn = warn;
    }
    expect(device.destroyed).toBe(true);
    expect(lost).toBe(2);
    expect(warnings.length).toBeLessThanOrEqual(1);
    expect(device.listeners.size).toBe(0);
    // The next editor gets a new device.
    const c = await make();
    expect(f.devices.length).toBe(2);
    a.destroy();
    b.destroy();
    c.destroy();
  });

  it("draws opaque, uploads dirty rectangles, skips unchanged frames and never waits for the GPU", async () => {
    const { host, state } = fakeDom();
    const f = fakeGpu();
    const registry = deviceRegistry({});
    const gpu = await createWebGPU(host, () => ({}) as CanvasRenderingContext2D, { refuseFallback: true, docWidth: 16, docHeight: 8, gpu: f.gpu, registry });
    expect(state.inserted).toBe(1);
    expect(state.configured).toMatchObject({ alphaMode: "opaque", format: "bgra8unorm" });
    expect(gpu.fits(16384, 1)).toBe(true);
    expect(gpu.fits(16385, 1)).toBe(false);
    expect(gpu.fitsScreen(16384, 9000)).toBe(true);
    expect(gpu.fitsScreen(1, 16385)).toBe(false);
    const bytes = new Uint8ClampedArray(16 * 8 * 4).map((_, i) => i & 255);
    gpu.resize(200, 100);
    gpu.setArt(bytes, 16, 8);
    gpu.uploadArt(null);
    gpu.uploadArt({ x: 3, y: 2, w: 4, h: 5 });
    const log = f.log.calls;
    expect(log.filter((c) => c.startsWith("writeTexture") && c.includes("size 16x8"))).toEqual(["writeTexture 0,0 offset 0 row 64 size 16x8"]);
    // A narrow rectangle is packed (writeTexture would copy the full-width rows in between).
    expect(log).toContain("writeTexture 3,2 offset 0 row 16 size 4x5");
    const packed = f.log.data!.at(-1)!;
    for (let y = 0; y < 5; y++) for (let i = 0; i < 16; i++) expect(packed[y * 16 + i]).toBe(bytes[((2 + y) * 16 + 3) * 4 + i]);
    // Whole rows come straight out of the full-width buffer.
    gpu.uploadArt({ x: 0, y: 6, w: 16, h: 2 });
    expect(log).toContain(`writeTexture 0,6 offset ${6 * 16 * 4} row 64 size 16x2`);
    // Nearly whole rows (at least 3/4 of the width) are sent whole too, rather than packed.
    gpu.uploadArt({ x: 1, y: 1, w: 13, h: 2 });
    expect(log).toContain(`writeTexture 0,1 offset ${16 * 4} row 64 size 16x2`);
    log.length = 0;
    gpu.drawPixels(plan());
    expect(log.filter((c) => c === "draw")).toHaveLength(1);
    expect(log).toContain("submit");
    // The same plan with nothing uploaded: the canvas keeps its last frame.
    gpu.drawPixels(plan());
    expect(log.filter((c) => c === "draw")).toHaveLength(1);
    gpu.uploadArt({ x: 0, y: 0, w: 1, h: 1 });
    gpu.drawPixels(plan());
    gpu.drawPixels(plan({ panX: 11 }));
    expect(log.filter((c) => c === "draw")).toHaveLength(3);
    expect(log).not.toContain("onSubmittedWorkDone");
    expect(log).not.toContain("mapAsync");
    // Playback: a kept frame is a GPU copy, shown without an upload.
    expect(gpu.keepFrame("f1")).toBe(true);
    expect(log).toContain("copyTextureToTexture");
    expect(gpu.showFrame("f1")).toBe(true);
    expect(gpu.showFrame("nope")).toBe(false);
    gpu.dropFrames();
    // The test readback renders offscreen and maps a buffer (asynchronously).
    const px = await gpu.readPixels(0, 0, 3, 2);
    expect(px).toHaveLength(24);
    expect(log).toContain("mapAsync");
    gpu.destroy();
    expect(state.configured).toBeNull();
    expect(state.removed).toBe(1);
    expect(registry.users.size).toBe(0);
  });

  it("packs a large narrow rectangle in chunks of at most 4 MiB, reuses onion textures, and shows a kept frame by copying it into the artwork", async () => {
    const { host } = fakeDom();
    const f = fakeGpu();
    const registry = deviceRegistry({});
    const gpu = await createWebGPU(host, () => ({}) as CanvasRenderingContext2D, { refuseFallback: true, docWidth: 4000, docHeight: 1500, gpu: f.gpu, registry });
    const bytes = new Uint8ClampedArray(4000 * 1500 * 4);
    gpu.setArt(bytes, 4000, 1500);
    const log = f.log.calls;
    log.length = 0;
    f.log.data = [];
    // 2000 px wide (half the width): 8000 bytes a row, 524 rows per 4 MiB chunk.
    gpu.uploadArt({ x: 1000, y: 0, w: 2000, h: 1200 });
    const writes = log.filter((c) => c.startsWith("writeTexture"));
    expect(writes).toEqual([
      "writeTexture 1000,0 offset 0 row 8000 size 2000x524",
      "writeTexture 1000,524 offset 0 row 8000 size 2000x524",
      "writeTexture 1000,1048 offset 0 row 8000 size 2000x152",
    ]);
    expect(Math.max(...f.log.data.map((d) => d.byteLength))).toBeLessThanOrEqual(4 << 20);
    // Onion textures of the same document are written again, not made again.
    const layer = { bytes, alpha: 0.24 };
    gpu.setOnion([layer, layer]);
    log.length = 0;
    gpu.setOnion([layer, layer]);
    expect(log.filter((c) => c.startsWith("destroy"))).toEqual([]);
    gpu.setOnion([layer]);
    expect(log.filter((c) => c.startsWith("destroy"))).toHaveLength(1);
    // A kept frame is copied into the artwork texture, so a later dirty upload lands on it.
    expect(gpu.keepFrame("f1")).toBe(true);
    log.length = 0;
    expect(gpu.showFrame("f1")).toBe(true);
    expect(log).toEqual(["copyTextureToTexture", "submit"]);
    gpu.destroy();
  });

  it("reports a lost device once and stops drawing; a destroyed backend reports nothing", async () => {
    const { host } = fakeDom();
    const f = fakeGpu();
    const registry = deviceRegistry({});
    const opts = { refuseFallback: true, docWidth: 16, docHeight: 8, gpu: f.gpu, registry };
    const a = await createWebGPU(host, () => ({}) as CanvasRenderingContext2D, opts);
    const b = await createWebGPU(host, () => ({}) as CanvasRenderingContext2D, opts);
    const lost: string[] = [];
    a.onLost = () => lost.push("a");
    b.onLost = () => lost.push("b");
    b.destroy();
    f.devices[0]!.reset();
    await flush();
    // Every editor on the device demotes; the removed one does not.
    expect(lost).toEqual(["a"]);
    f.log.calls.length = 0;
    a.setArt(new Uint8ClampedArray(16 * 8 * 4), 16, 8);
    a.drawPixels(plan());
    expect(f.log.calls).not.toContain("draw");
    expect(registry.request).toBeNull();
  });
});
