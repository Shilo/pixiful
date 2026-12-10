/**
 * WebGPU backend, loaded lazily (its own chunk) and created asynchronously: the editor draws with
 * the next backend of its chain until the device and pipeline are ready, then swaps (viewport.ts).
 * It paints the same pixel layer as WebGL 2 with the same shader in WGSL: bed, analytic artboard
 * shadow, checker, onion, artwork, pixel grid and edge hairline, from the same uniform block and
 * device-pixel lookup (`gpu-shared.ts`).
 *
 * Exactness: the composite is written as straight `rgba8unorm` (not sRGB) with `writeTexture`, read
 * with `textureLoad` (no sampler, no filtering) and written to an `alphaMode: "opaque"` canvas in a
 * non-sRGB 8-bit format, so opaque artwork reaches the screen byte for byte. The document pixel under
 * each device pixel comes from the hit-testing formula through the lookup texture, as in WebGL 2.
 *
 * One `GPUDevice` serves every editor on the page, whatever copy of Pixiful created it: it lives in
 * a registry at `globalThis[Symbol.for("pixiful.webgpu-device")]`. WebGPU has no per-page context
 * cap, so WebGPU editors do not count against the WebGL budget. The device is destroyed once no
 * editor uses it: at once while the page is hidden, after `DEVICE_IDLE_MS` otherwise (a re-inserted
 * editor reuses it). A lost device demotes every editor on it at once (`onLost`).
 *
 * Nothing here waits for the GPU in the frame path; only the test and diagnostic readback
 * (`readPixels`) awaits `mapAsync`. Results: docs/research/stack-refactor/15-webgpu-backend.md.
 */
import type { Rect } from "../../core/index.js";
import { BackendRefused, fitsTexture, softwareRenderer, type BackendHost, type GpuBackend, type OnionLayer } from "./backend.js";
import { DeviceMap, packUniforms, snapshot } from "./gpu-shared.js";
import { samePixels, type FramePlan } from "./plan.js";

// WebGPU flag values (the GPU* namespaces are absent where WebGPU is, e.g. Node tests).
const TEX_COPY_SRC = 0x01, TEX_COPY_DST = 0x02, TEX_BINDING = 0x04, TEX_RENDER = 0x10;
const BUF_MAP_READ = 0x01, BUF_COPY_DST = 0x08, BUF_UNIFORM = 0x40;
const STAGE_FRAGMENT = 0x2;
const MAP_READ = 0x1;
const UNIFORM_BYTES = 11 * 16;
const SCRATCH_MAX = 4 << 20;
/** Uploads at least this share of the full width as whole rows (no packing): the extra bytes cost less than the copy. */
const WHOLE_ROWS_SHARE = 0.75;
/** One uncaptured WebGPU error is reported per page. */
let errorReported = false;
/** Devices whose uncaptured errors are watched (once per device, not per editor on it). */
const watched = new WeakSet<GPUDevice>();

/**
 * An error no scope caught (out of memory, a validation error in an upload or draw) leaves some
 * editor's screen wrong or blank, and an error cannot be traced to the editor that caused it: the
 * shared device is destroyed, once, so every editor on it takes the device-loss path (each demotes
 * at once and asks for a new device, as after a GPU reset). Reported once per page.
 */
function watchErrors(device: GPUDevice): void {
  if (watched.has(device)) return;
  watched.add(device);
  const onError = (e: Event) => {
    device.removeEventListener("uncapturederror", onError);
    const error = (e as Event & { error?: { message?: string } }).error;
    if (!errorReported) {
      errorReported = true;
      console.warn(`Pixiful: WebGPU error, drawing with another backend: ${error?.message ?? "unknown"}`);
    }
    device.destroy();
  };
  device.addEventListener("uncapturederror", onError);
}

// The WebGL 2 shader in WGSL (see webgl2.ts for the uniform layout). u[10].xy is the screen pixel
// of the target's top-left pixel: (0, 0) on screen, the rectangle's corner for a readback; u[10].zw
// the lookup offsets of entry 0 (DeviceMap.lo).
const WGSL = /* wgsl */ `
@group(0) @binding(0) var<uniform> u: array<vec4f, 11>;
@group(0) @binding(1) var art: texture_2d<f32>;
@group(0) @binding(2) var on0: texture_2d<f32>;
@group(0) @binding(3) var on1: texture_2d<f32>;
@group(0) @binding(4) var map: texture_2d<i32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
fn erf1(x: f32) -> f32 { let a = 0.147; let x2 = x * x; return sign(x) * sqrt(1.0 - exp(-x2 * (1.2732395 + a * x2) / (1.0 + a * x2))); }
fn box(x: f32, a: f32, b: f32, s: f32) -> f32 { let k = 0.70710678 / s; return 0.5 * (erf1((b - x) * k) - erf1((a - x) * k)); }
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let pan = u[0].zw; let D = u[1].xy; let z = u[1].z;
  let p = vec2i(floor(pos.xy)) + vec2i(u[10].xy);
  let c = vec2f(p) + 0.5;
  let m = p - vec2i(pan) - vec2i(u[10].zw); let n = i32(textureDimensions(map).x);
  var d = vec2i(-1, -1);
  if (m.x >= 0 && m.x < n) { d.x = textureLoad(map, vec2i(m.x, 0), 0).r; }
  if (m.y >= 0 && m.y < n) { d.y = textureLoad(map, vec2i(m.y, 1), 0).r; }
  var col = u[4].rgb;
  if (d.x >= 0 && d.y >= 0) {
    let k = d / i32(u[1].w);
    col = select(u[6].rgb, u[5].rgb, ((k.x + k.y) & 1) == 0);
    if (u[2].y > 0.0) { let n = textureLoad(on0, d, 0); col = mix(col, n.rgb, n.a * u[2].y); }
    if (u[3].y > 0.0) { let n = textureLoad(on1, d, 0); col = mix(col, n.rgb, n.a * u[3].y); }
    let a = textureLoad(art, d, 0); col = mix(col, a.rgb, a.a);
    if (u[2].x > 0.0) {
      let q = c - 0.5 - pan; let g = ceil(q / z);
      if (g.x * z < q.x + 1.0 && g.x >= 1.0 && g.x < D.x) { col = mix(col, u[7].rgb, u[7].a); }
      if (g.y * z < q.y + 1.0 && g.y >= 1.0 && g.y < D.y) { col = mix(col, u[7].rgb, u[7].a); }
    }
  } else if (u[3].z > 0.0) {
    let lo = pan; let hi = pan + D * z; let s = u[2].w; let e = u[2].z; let r = 3.0 * s; let oy = u[3].x;
    if (c.x > lo.x - r && c.x < hi.x + r && c.y > lo.y + oy - r && c.y < hi.y + oy + r) {
      col = mix(col, u[9].rgb, u[9].a * box(c.x, lo.x, hi.x, s) * box(c.y, lo.y + oy, hi.y + oy, s));
    }
    if (all(c >= lo - vec2f(e)) && all(c < hi + vec2f(e))) { col = mix(col, u[8].rgb, u[8].a); }
  }
  return vec4f(col, 1.0);
}`;

// ------------------------------------------------------------ the page-wide device

/** What every editor on the page shares: the device and what its adapter reported. */
export interface SharedDevice {
  device: GPUDevice;
  /** A fallback (software) adapter: refused for `auto`. */
  fallback: boolean;
  /** `maxTextureDimension2D` of the device (the adapter's own limit is requested). */
  maxTexture: number;
  /** The canvas format the browser prefers (8-bit, non-sRGB). */
  format: GPUTextureFormat;
}

/**
 * The page-wide device registry, stored on `globalThis` under a `Symbol.for` key so every copy of
 * Pixiful on the page (separate bundles, versions) shares one device.
 */
export interface DeviceRegistry {
  /** The device being requested or in use; null before the first request and after a loss. */
  request: Promise<SharedDevice> | null;
  /** Editors (and backends being created) that use the device. */
  readonly users: Set<object>;
  /** The pending idle release, if any. */
  timer: ReturnType<typeof setTimeout> | null;
}

export const DEVICE_REGISTRY_KEY = Symbol.for("pixiful.webgpu-device");
/** How long an unused device is kept while the page is visible (a re-inserted editor reuses it). */
export const DEVICE_IDLE_MS = 10_000;

export function deviceRegistry(scope: object = globalThis): DeviceRegistry {
  const holder = scope as Record<symbol, DeviceRegistry | undefined>;
  let reg = holder[DEVICE_REGISTRY_KEY];
  if (!reg || !(reg.users instanceof Set)) {
    reg = { request: null, users: new Set(), timer: null };
    holder[DEVICE_REGISTRY_KEY] = reg;
  }
  return reg;
}

/** The browser's WebGPU entry point, or null where there is none. */
export function webgpuApi(): GPU | null {
  return (globalThis.navigator as Navigator | undefined)?.gpu ?? null;
}

async function requestDevice(gpu: GPU): Promise<SharedDevice> {
  const adapter = await gpu.requestAdapter({ powerPreference: "low-power" });
  if (!adapter) throw new BackendRefused("webgpu", "unsupported");
  const info = (adapter as GPUAdapter & { info?: GPUAdapterInfo }).info;
  const legacy = (adapter as unknown as { isFallbackAdapter?: boolean }).isFallbackAdapter;
  const name = info ? [info.vendor, info.architecture, info.device, info.description].join(" ") : "";
  const fallback = !!(info?.isFallbackAdapter ?? legacy) || softwareRenderer(name);
  const device = await adapter.requestDevice({ requiredLimits: { maxTextureDimension2D: adapter.limits.maxTextureDimension2D } });
  return { device, fallback, maxTexture: device.limits.maxTextureDimension2D, format: gpu.getPreferredCanvasFormat() };
}

/**
 * Takes the shared device for `owner`, requesting it on first use. Rejects with a `BackendRefused`
 * when there is no adapter; a failed request is forgotten so a later one can try again.
 */
export function acquireDevice(owner: object, gpu: GPU | null = webgpuApi(), reg: DeviceRegistry = deviceRegistry()): Promise<SharedDevice> {
  reg.users.add(owner);
  if (reg.timer !== null) {
    clearTimeout(reg.timer);
    reg.timer = null;
  }
  if (!reg.request) {
    if (!gpu) return Promise.reject(new BackendRefused("webgpu", "unsupported"));
    const p: Promise<SharedDevice> = requestDevice(gpu).then((shared) => {
      // A lost device is never reused: the next request starts over.
      void shared.device.lost.then(() => {
        if (reg.request === p) reg.request = null;
      });
      return shared;
    });
    reg.request = p;
    p.catch(() => {
      if (reg.request === p) reg.request = null;
    });
  }
  return reg.request;
}

/**
 * Gives `owner`'s use of the device back. The last user lets the device go: at once when `hidden`
 * (the page is in the background), else after `DEVICE_IDLE_MS` unless an editor takes it again.
 */
export function releaseDevice(owner: object, reg: DeviceRegistry = deviceRegistry(), hidden = pageHidden()): void {
  if (!reg.users.delete(owner) || reg.users.size || !reg.request) return;
  const drop = () => {
    reg.timer = null;
    const p = reg.request;
    if (reg.users.size || !p) return;
    reg.request = null;
    p.then((s) => s.device.destroy(), () => {});
  };
  if (reg.timer !== null) clearTimeout(reg.timer);
  reg.timer = null;
  if (hidden) drop();
  else reg.timer = setTimeout(drop, DEVICE_IDLE_MS);
}

function pageHidden(): boolean {
  return (globalThis.document as Document | undefined)?.visibilityState === "hidden";
}

// ------------------------------------------------------------ pipelines (per device)

interface Pipelines {
  layout: GPUBindGroupLayout;
  module: GPUShaderModule;
  pipelineLayout: GPUPipelineLayout;
  byFormat: Map<GPUTextureFormat, Promise<GPURenderPipeline>>;
}
const pipelinesOf = new WeakMap<GPUDevice, Pipelines>();

function pipelines(device: GPUDevice): Pipelines {
  let p = pipelinesOf.get(device);
  if (!p) {
    const texture = (binding: number, sampleType: GPUTextureSampleType): GPUBindGroupLayoutEntry => ({ binding, visibility: STAGE_FRAGMENT, texture: { sampleType } });
    const layout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: STAGE_FRAGMENT, buffer: { type: "uniform" } },
        texture(1, "unfilterable-float"), texture(2, "unfilterable-float"), texture(3, "unfilterable-float"), texture(4, "sint"),
      ],
    });
    p = { layout, module: device.createShaderModule({ code: WGSL }), pipelineLayout: device.createPipelineLayout({ bindGroupLayouts: [layout] }), byFormat: new Map() };
    pipelinesOf.set(device, p);
  }
  return p;
}

function pipelineDescriptor(p: Pipelines, format: GPUTextureFormat): GPURenderPipelineDescriptor {
  return {
    layout: p.pipelineLayout,
    vertex: { module: p.module, entryPoint: "vs" },
    fragment: { module: p.module, entryPoint: "fs", targets: [{ format }] },
    primitive: { topology: "triangle-list" },
  };
}

/** The pipeline for a target format, compiled off the main thread where the browser can. */
function pipelineAsync(device: GPUDevice, format: GPUTextureFormat): Promise<GPURenderPipeline> {
  const p = pipelines(device);
  let pipe = p.byFormat.get(format);
  if (!pipe) {
    pipe = device.createRenderPipelineAsync(pipelineDescriptor(p, format));
    p.byFormat.set(format, pipe);
    pipe.catch(() => p.byFormat.delete(format));
  }
  return pipe;
}

// ------------------------------------------------------------ the backend

export interface WebGPUOptions {
  /** Refuse a fallback (software) adapter: true for `auto`. */
  refuseFallback: boolean;
  /** The document size the backend must be able to show. */
  docWidth: number;
  docHeight: number;
  gpu?: GPU | null;
  registry?: DeviceRegistry;
}

/**
 * Creates the WebGPU backend once the shared device and its pipeline are ready. Rejects with a
 * `BackendRefused` (unsupported, caveat for a refused fallback adapter, texture-size for a document
 * past `maxTextureDimension2D`, lost) and then holds nothing: no device use, no canvas. A screen
 * past it is the façade's to handle (`fitsScreen`: Canvas 2D shows it while WebGPU stands by).
 */
export async function createWebGPU(host: BackendHost, vector: () => CanvasRenderingContext2D, opts: WebGPUOptions): Promise<WebGPUBackend> {
  const reg = opts.registry ?? deviceRegistry();
  const owner = {};
  let device: GPUDevice | null = null;
  try {
    const shared = await acquireDevice(owner, opts.gpu === undefined ? webgpuApi() : opts.gpu, reg);
    if (opts.refuseFallback && shared.fallback) throw new BackendRefused("webgpu", "caveat");
    if (!fitsTexture(shared.maxTexture, opts.docWidth, opts.docHeight)) throw new BackendRefused("webgpu", "texture-size");
    device = shared.device;
    let lost = false;
    void device.lost.then(() => (lost = true));
    const pipeline = await pipelineAsync(device, shared.format);
    if (lost) throw new BackendRefused("webgpu", "lost");
    // Creation errors the calls above do not throw (out of memory, validation) surface here. Scopes
    // are per device: both are pushed and popped in this one task (no await in between), so
    // creations of other editors on the shared device cannot nest inside them.
    device.pushErrorScope("out-of-memory");
    device.pushErrorScope("validation");
    let backend: WebGPUBackend | null = null;
    let thrown: unknown = null;
    try {
      backend = new WebGPUBackend(host, vector, shared, pipeline, owner, reg);
    } catch (error) {
      thrown = error;
    }
    const scopes = [device.popErrorScope(), device.popErrorScope()];
    const [validation, memory] = await Promise.all(scopes);
    if (thrown instanceof BackendRefused) throw thrown;
    if (thrown || validation || memory || lost) {
      backend?.destroy();
      // A validation error is a bug or an unusable implementation: not asked again. Running out of
      // memory or losing the device may pass: it counts as a loss (asked again, a few times).
      throw new BackendRefused("webgpu", validation && !memory && !lost ? "unsupported" : "lost");
    }
    return backend!;
  } catch (error) {
    releaseDevice(owner, reg);
    if (error instanceof BackendRefused) throw error;
    // A failure once a device was obtained (it was lost, or a call on it failed) may pass: a loss.
    throw Object.assign(new BackendRefused("webgpu", device ? "lost" : "unsupported"), { cause: error });
  }
}

export class WebGPUBackend implements GpuBackend {
  readonly kind = "webgpu" as const;
  readonly sharesTopCanvas = false;
  onLost: (() => void) | null = null;
  onRestored: (() => void) | null = null;
  readonly maxTextureSize: number;
  private readonly device: GPUDevice;
  private readonly layer: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly context: GPUCanvasContext;
  private readonly vector: () => CanvasRenderingContext2D;
  private vectorCtx: CanvasRenderingContext2D | null = null;
  private readonly uniforms = new Float32Array(UNIFORM_BYTES / 4);
  private readonly ubo: GPUBuffer;
  private readonly empty: GPUTexture;
  private readonly emptyInt: GPUTexture;
  private group: GPUBindGroup | null = null;
  private art: GPUTexture | null = null;
  /** The texture shown as the artwork: `art`, or a kept playback frame. */
  private shown: GPUTexture | null = null;
  private onion: GPUTexture[] = [];
  private onionAlpha: number[] = [];
  private map: GPUTexture | null = null;
  private readonly lookup = new DeviceMap();
  private kept = new Map<string, GPUTexture>();
  private bytes: Uint8ClampedArray | null = null;
  private docW = 0;
  private docH = 0;
  /** The context or device was lost: it draws nothing until restored (WebGL 2) or replaced. */
  lost = false;
  private destroyed = false;
  /** The last plan drawn, and whether anything changed since (null plan: draw). */
  private plan: FramePlan | null = null;
  private dirty = true;
  private readback: GPURenderPipeline | null = null;
  /** Packs narrow dirty rectangles for `writeTexture` (grown as needed, kept between strokes). */
  private scratch = new Uint8Array(0);

  constructor(
    host: BackendHost,
    vector: () => CanvasRenderingContext2D,
    shared: SharedDevice,
    private readonly pipeline: GPURenderPipeline,
    private readonly owner: object,
    private readonly registry: DeviceRegistry,
  ) {
    this.vector = vector;
    const device = (this.device = shared.device);
    this.maxTextureSize = shared.maxTexture;
    const layer = document.createElement("div");
    layer.setAttribute("aria-hidden", "true");
    layer.style.cssText = "position:absolute;inset:0;z-index:-1;pointer-events:none";
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    layer.attachShadow({ mode: "closed" }).append(canvas);
    const context = canvas.getContext("webgpu") as GPUCanvasContext | null;
    if (!context) throw new BackendRefused("webgpu", "unsupported");
    const made: Array<GPUBuffer | GPUTexture> = [];
    try {
      context.configure({ device, format: shared.format, alphaMode: "opaque", colorSpace: "srgb", usage: TEX_RENDER });
      made.push((this.ubo = device.createBuffer({ size: UNIFORM_BYTES, usage: BUF_UNIFORM | BUF_COPY_DST })));
      made.push((this.empty = device.createTexture({ size: [1, 1], format: "rgba8unorm", usage: TEX_BINDING })));
      made.push((this.emptyInt = device.createTexture({ size: [1, 1], format: "r32sint", usage: TEX_BINDING })));
    } catch (error) {
      // Nothing is left behind: createWebGPU releases the device use.
      for (const r of made) r.destroy();
      context.unconfigure();
      throw error;
    }
    this.layer = layer;
    this.canvas = canvas;
    this.context = context;
    void device.lost.then(() => this.fail());
    watchErrors(device);
    host.canvas.after(layer);
  }

  /** The device was lost or reported an error: drawing stops and the façade demotes (`onLost`). */
  private fail(): void {
    if (this.destroyed || this.lost) return;
    this.lost = true;
    this.forget();
    this.onLost?.();
  }

  fits(width: number, height: number): boolean {
    return fitsTexture(this.maxTextureSize, width, height);
  }

  /** The canvas texture and the lookup (as wide as the longer side) are limited per side alike. */
  fitsScreen(width: number, height: number): boolean {
    return fitsTexture(this.maxTextureSize, width, height);
  }

  private texture(width: number, height: number, usage = TEX_BINDING | TEX_COPY_DST | TEX_COPY_SRC): GPUTexture {
    return this.device.createTexture({ size: [width, height], format: "rgba8unorm", usage });
  }

  /** Drops every texture (the device is gone or the backend is destroyed). */
  private forget(): void {
    this.art?.destroy();
    for (const t of this.onion) t.destroy();
    for (const t of this.kept.values()) t.destroy();
    this.map?.destroy();
    this.art = this.shown = this.map = this.group = null;
    this.onion = [];
    this.onionAlpha = [];
    this.kept.clear();
    this.lookup.reset();
    this.docW = this.docH = 0;
    this.plan = null;
    this.dirty = true;
  }

  resize(width: number, height: number): void {
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    this.dirty = true;
  }

  setVisible(on: boolean): void {
    this.layer.style.display = on ? "" : "none";
    if (!on) this.canvas.width = this.canvas.height = 1;
    this.dirty = true;
  }

  private show(t: GPUTexture | null): void {
    if (this.shown !== t) {
      this.shown = t;
      this.group = null;
    }
    this.dirty = true;
  }

  setArt(bytes: Uint8ClampedArray, width: number, height: number): void {
    this.bytes = bytes;
    this.dropFrames();
    this.setOnion(null);
    if (this.lost) return;
    if (width !== this.docW || height !== this.docH || !this.art) {
      this.art?.destroy();
      this.art = this.texture(width, height);
      this.docW = width;
      this.docH = height;
      this.shown = null;
    }
    this.show(this.art);
  }

  uploadArt(rect: Rect | null): void {
    const bytes = this.bytes;
    if (this.lost || !bytes || !this.art) return;
    const w = this.docW;
    const r = rect ?? { x: 0, y: 0, w, h: this.docH };
    if (r.w <= 0 || r.h <= 0) return;
    const row = r.w * 4;
    if (r.w >= w * WHOLE_ROWS_SHARE || r.h === 1) {
      // Nearly whole rows (sent whole), or one row: straight out of the full-width buffer, no JS copy.
      const x = r.h === 1 ? r.x : 0;
      const width = r.h === 1 ? r.w : w;
      this.device.queue.writeTexture({ texture: this.art, origin: [x, r.y] }, bytes as Uint8ClampedArray<ArrayBuffer>, { offset: (r.y * w + x) * 4, bytesPerRow: w * 4 }, [width, r.h]);
    } else {
      // A narrow rectangle (a brush stroke): writeTexture copies every byte from the first to the
      // last texel it reads, full-width rows included, so pack just the rectangle first, in chunks
      // of rows that fit the scratch buffer (at most 4 MiB, kept between strokes).
      const rowsPer = Math.max(1, Math.floor(SCRATCH_MAX / row));
      const want = Math.min(r.h, rowsPer) * row;
      if (this.scratch.length < want) this.scratch = new Uint8Array(Math.min(Math.max(want, this.scratch.length * 2), Math.max(want, SCRATCH_MAX)));
      const packed = this.scratch;
      for (let y0 = 0; y0 < r.h; y0 += rowsPer) {
        const n = Math.min(rowsPer, r.h - y0);
        for (let y = 0; y < n; y++) {
          const from = ((r.y + y0 + y) * w + r.x) * 4;
          packed.set(bytes.subarray(from, from + row), y * row);
        }
        // writeTexture copies the data before it returns, so the scratch buffer is free again.
        this.device.queue.writeTexture({ texture: this.art, origin: [r.x, r.y + y0] }, packed as Uint8Array<ArrayBuffer>, { bytesPerRow: row }, [r.w, n]);
      }
    }
    this.show(this.art);
  }

  setOnion(layers: readonly OnionLayer[] | null): void {
    // The editor shows at most two neighbours (previous, next); they blend in order under the art.
    const want = layers && !this.lost && this.docW ? Math.min(2, layers.length) : 0;
    // Textures are document-sized (setArt drops them on a new size): reuse what is there, as WebGL 2 does.
    for (const t of this.onion.splice(want)) {
      t.destroy();
      this.group = null;
    }
    this.onionAlpha = [];
    this.dirty = true;
    for (let i = 0; i < want; i++) {
      const { bytes, alpha } = layers![i]!;
      let t = this.onion[i];
      if (!t) {
        t = this.texture(this.docW, this.docH, TEX_BINDING | TEX_COPY_DST);
        this.onion.push(t);
        this.group = null;
      }
      this.device.queue.writeTexture({ texture: t }, bytes as Uint8ClampedArray<ArrayBuffer>, { bytesPerRow: this.docW * 4 }, [this.docW, this.docH]);
      this.onionAlpha.push(alpha);
    }
  }

  keepFrame(id: string): boolean {
    if (this.lost || !this.art) return false;
    const t = this.texture(this.docW, this.docH);
    // Copy on the GPU, after the uploads queued before it: no second upload of the frame.
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToTexture({ texture: this.art }, { texture: t }, [this.docW, this.docH]);
    this.device.queue.submit([enc.finish()]);
    this.kept.get(id)?.destroy();
    this.kept.set(id, t);
    return true;
  }

  showFrame(id: string): boolean {
    const t = this.kept.get(id);
    if (!t || this.lost || !this.art) return false;
    // Into the artwork texture, as WebGL 2 and Canvas 2D do: a later dirty-rectangle upload then
    // lands on the frame shown, not on whatever was uploaded before.
    const enc = this.device.createCommandEncoder();
    enc.copyTextureToTexture({ texture: t }, { texture: this.art }, [this.docW, this.docH]);
    this.device.queue.submit([enc.finish()]);
    this.show(this.art);
    return true;
  }

  dropFrames(): void {
    const shown = this.shown;
    for (const t of this.kept.values()) t.destroy();
    this.kept.clear();
    if (shown !== this.art) this.show(this.art);
  }

  /** The column and row lookup (`DeviceMap`), uploaded when the view changes. */
  private updateMap(p: FramePlan): void {
    const lookup = this.lookup;
    const change = lookup.update(p, this.device.limits.maxTextureDimension2D);
    if (change === "same" && this.map) return;
    const { width, data } = lookup;
    if (!this.map || this.map.width !== width) {
      // The shader bounds its reads by the texture's width: it must be exactly the tables' width.
      this.map?.destroy();
      this.map = this.device.createTexture({ size: [width, 2], format: "r32sint", usage: TEX_BINDING | TEX_COPY_DST });
      this.group = null;
      this.device.queue.writeTexture({ texture: this.map }, data as Int32Array<ArrayBuffer>, { bytesPerRow: width * 4 }, [width, 2]);
      return;
    }
    // Only the filled entries of the rewritten rows.
    for (const a of [0, 1] as const) {
      if (change !== "fresh" && change !== "xy" && change !== (a ? "y" : "x")) continue;
      const n = change === "fresh" ? width : lookup.len[a]!;
      this.device.queue.writeTexture({ texture: this.map, origin: [0, a] }, data as Int32Array<ArrayBuffer>, { offset: a * width * 4, bytesPerRow: n * 4 }, [n, 1]);
    }
  }

  private bindGroup(ubo: GPUBuffer): GPUBindGroup {
    return this.device.createBindGroup({
      layout: pipelines(this.device).layout,
      entries: [
        { binding: 0, resource: { buffer: ubo } },
        { binding: 1, resource: (this.shown ?? this.empty).createView() },
        { binding: 2, resource: (this.onion[0] ?? this.empty).createView() },
        { binding: 3, resource: (this.onion[1] ?? this.empty).createView() },
        { binding: 4, resource: (this.map ?? this.emptyInt).createView() },
      ],
    });
  }

  drawPixels(plan: FramePlan): void {
    if (this.lost || this.destroyed) return;
    // Overlay-only frames leave the GPU canvas alone: it keeps showing the last frame.
    if (!this.dirty && samePixels(this.plan, plan)) return;
    this.plan = plan;
    this.dirty = false;
    this.encode(plan, this.context.getCurrentTexture(), this.pipeline, this.ubo, 0, 0);
  }

  /** Draws the plan into `target`, whose pixel (0, 0) is screen pixel (x0, y0). Submits; never waits. */
  private encode(p: FramePlan, target: GPUTexture, pipeline: GPURenderPipeline, ubo: GPUBuffer, x0: number, y0: number): void {
    this.updateMap(p);
    const u = this.uniforms;
    packUniforms(p, this.onionAlpha, u);
    u[40] = x0;
    u[41] = y0;
    u[42] = this.lookup.lo[0]!;
    u[43] = this.lookup.lo[1]!;
    this.device.queue.writeBuffer(ubo, 0, u);
    const group = ubo === this.ubo ? (this.group ??= this.bindGroup(ubo)) : this.bindGroup(ubo);
    const enc = this.device.createCommandEncoder();
    const pass = enc.beginRenderPass({
      colorAttachments: [{ view: target.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.draw(3);
    pass.end();
    this.device.queue.submit([enc.finish()]);
  }

  /** Draws the last plan to the canvas again and reads it back in this same task, as presented (tests). */
  readPresented(x: number, y: number, width: number, height: number): Uint8Array {
    if (this.lost || !this.plan) return new Uint8Array(width * height * 4);
    this.encode(this.plan, this.context.getCurrentTexture(), this.pipeline, this.ubo, 0, 0);
    return snapshot(this.canvas, x, y, width, height);
  }

  async readPixels(x: number, y: number, width: number, height: number): Promise<Uint8Array> {
    const out = new Uint8Array(width * height * 4);
    if (this.lost || !this.plan || width <= 0 || height <= 0) return out;
    const device = this.device;
    // The canvas texture cannot be read after it was presented: draw the rectangle of the last
    // plan into an offscreen texture now (same uploads as the screen) and read that.
    this.readback ??= device.createRenderPipeline(pipelineDescriptor(pipelines(device), "rgba8unorm"));
    const tex = this.texture(width, height, TEX_RENDER | TEX_COPY_SRC);
    const ubo = device.createBuffer({ size: UNIFORM_BYTES, usage: BUF_UNIFORM | BUF_COPY_DST });
    this.encode(this.plan, tex, this.readback, ubo, x, y);
    const row = width * 4;
    const stride = Math.ceil(row / 256) * 256;
    const buf = device.createBuffer({ size: stride * height, usage: BUF_MAP_READ | BUF_COPY_DST });
    const enc = device.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: stride }, [width, height]);
    device.queue.submit([enc.finish()]);
    try {
      await buf.mapAsync(MAP_READ);
      const src = new Uint8Array(buf.getMappedRange());
      for (let r = 0; r < height; r++) out.set(src.subarray(r * stride, r * stride + row), r * row);
      buf.unmap();
    } catch {
      // The device was lost meanwhile: nothing to read.
    } finally {
      tex.destroy();
      ubo.destroy();
      buf.destroy();
    }
    return out;
  }

  vectorContext(): CanvasRenderingContext2D {
    return (this.vectorCtx ??= this.vector());
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.forget();
    this.bytes = null;
    this.scratch = new Uint8Array(0);
    try {
      this.context.unconfigure();
    } catch {
      // Already unconfigured by a lost device.
    }
    this.ubo.destroy();
    this.empty.destroy();
    this.emptyInt.destroy();
    this.layer.remove();
    releaseDevice(this.owner, this.registry);
  }
}
