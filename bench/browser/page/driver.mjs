// In-page side of the browser bench. The Node runner (bench/browser/run.mjs)
// drives it through window.__bench; one variant is loaded per page load.
//
// Variant contract (bench/browser/variants/<name>.mjs), all hooks optional
// except run:
//   export async function setup(params, ctx) {}   // build state; untimed
//   export async function run(iterations, ctx) {}  // timed; do the work `iterations` times
//   export function sync(ctx) {}                   // timed; force pending GPU/raster work to finish
//   export async function teardown(ctx) {}         // untimed
// ctx = { root, params, state, round } where root is an empty element sized
// to the viewport and state is a plain object the variant may use.
// run() may return { samples: number[] } to report its own per-sample times
// in ms (frame intervals, GPU timer queries) instead of wall time, and/or
// { metrics: Record<string, number> } for extra per-trial numbers.

const now = () => performance.now();

let mod;
let ctx;
let loaf;

function observeLongAnimationFrames() {
  const stats = { count: 0, totalMs: 0, blockingMs: 0, maxMs: 0, supported: false };
  let observer;
  try {
    observer = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        stats.count++;
        stats.totalMs += e.duration;
        stats.blockingMs += e.blockingDuration ?? 0;
        stats.maxMs = Math.max(stats.maxMs, e.duration);
      }
    });
    observer.observe({ type: "long-animation-frame", buffered: false });
    stats.supported = PerformanceObserver.supportedEntryTypes?.includes("long-animation-frame") ?? false;
  } catch {
    // Not supported in this browser.
  }
  return { stats, stop: () => observer?.disconnect() };
}

/**
 * The render backend of every Pixiful editor still mounted under `root` (also inside same-origin
 * iframes): the stage's data-renderer, or "unset" for builds without render backends (Canvas 2D).
 */
function editorRenderers(root) {
  const out = [];
  const visit = (node) => {
    for (const el of node.querySelectorAll("pixiful-editor")) out.push(el.shadowRoot?.querySelector(".stage")?.dataset.renderer ?? "unset");
    for (const f of node.querySelectorAll("iframe")) {
      try {
        if (f.contentDocument) visit(f.contentDocument);
      } catch {
        // Cross-origin frame.
      }
    }
  };
  if (root) visit(root);
  return out;
}

function timerResolution() {
  // Smallest observable non-zero step of performance.now().
  let min = Infinity;
  for (let i = 0; i < 200; i++) {
    const a = now();
    let b = now();
    while (b === a) b = now();
    min = Math.min(min, b - a);
  }
  return min;
}

async function gpuInfo() {
  const out = {};
  for (const type of ["webgl2", "webgl"]) {
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext(type);
      if (!gl) {
        out[type] = null;
        continue;
      }
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      out[type] = {
        vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
        renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        version: gl.getParameter(gl.VERSION),
        maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
        disjointTimerQuery: !!(gl.getExtension("EXT_disjoint_timer_query_webgl2") || gl.getExtension("EXT_disjoint_timer_query")),
      };
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    } catch (e) {
      out[type] = { error: String(e) };
    }
  }
  try {
    if (!navigator.gpu) out.webgpu = null;
    else {
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) out.webgpu = { adapter: null };
      else {
        const info = adapter.info ?? {};
        out.webgpu = {
          vendor: info.vendor,
          architecture: info.architecture,
          device: info.device,
          description: info.description,
          isFallbackAdapter: info.isFallbackAdapter ?? adapter.isFallbackAdapter ?? null,
          timestampQuery: adapter.features.has("timestamp-query"),
        };
      }
    }
  } catch (e) {
    out.webgpu = { error: String(e) };
  }
  return out;
}

function freshRoot() {
  const old = document.getElementById("bench-root");
  const root = document.createElement("div");
  root.id = "bench-root";
  old.replaceWith(root);
  return root;
}

async function timedTrial(iterations) {
  const t0 = now();
  const result = await mod.run(iterations, ctx);
  mod.sync?.(ctx);
  const elapsed = now() - t0;
  return { elapsed, result };
}

window.__bench = {
  ready: true,

  async env() {
    return {
      userAgent: navigator.userAgent,
      crossOriginIsolated: globalThis.crossOriginIsolated === true,
      timerResolutionMs: timerResolution(),
      hardwareConcurrency: navigator.hardwareConcurrency,
      deviceMemory: navigator.deviceMemory ?? null,
      devicePixelRatio: devicePixelRatio,
      viewport: { width: innerWidth, height: innerHeight },
      gc: typeof globalThis.gc === "function",
      longAnimationFrame: PerformanceObserver.supportedEntryTypes?.includes("long-animation-frame") ?? false,
      measureUserAgentSpecificMemory: typeof performance.measureUserAgentSpecificMemory === "function",
      gpu: await gpuInfo(),
    };
  },

  /** Fixed CPU workload; its time per round tracks machine load and throttling. */
  calibrate() {
    const xs = [];
    for (let k = 0; k < 7; k++) {
      const t0 = now();
      let h = 2166136261;
      for (let i = 0; i < 300_000; i++) h = Math.imul(h ^ i, 16777619);
      xs.push(now() - t0 + (h === 42 ? 1e-9 : 0));
    }
    xs.sort((a, b) => a - b);
    return xs[3];
  },

  async load(url) {
    mod = await import(url);
    if (typeof mod.run !== "function") throw new Error(`variant ${url} has no run() export`);
    return { meta: mod.meta ?? null };
  },

  async setup(params, round) {
    globalThis.gc?.();
    ctx = { root: freshRoot(), params, state: {}, round };
    const t0 = now();
    await mod.setup?.(params, ctx);
    mod.sync?.(ctx);
    return { setupMs: now() - t0 };
  },

  /**
   * Pick an iteration count so the work in one trial takes about targetMs,
   * beating timer quantization. The fixed per-trial cost (sync, readback) is
   * estimated from 1-iteration trials and excluded, so a slow sync cannot
   * shrink the count to 1.
   */
  async autoIterations(targetMs, max = 1_000_000) {
    const med = async (n) => {
      const xs = [];
      for (let i = 0; i < 3; i++) xs.push((await timedTrial(n)).elapsed);
      return xs.sort((a, b) => a - b)[1];
    };
    await med(1); // warm
    const fixed = await med(1);
    let n = 2;
    let t = await med(n);
    while (t - fixed < targetMs / 2 && n < max) {
      n = Math.min(max, n * 2);
      t = await med(n);
    }
    const perIteration = Math.max((t - fixed) / (n - 1), 1e-6);
    return Math.max(1, Math.min(max, Math.ceil(targetMs / perIteration)));
  },

  async warmup(iterations, trials) {
    for (let i = 0; i < trials; i++) await timedTrial(iterations);
  },

  async trials(iterations, trials) {
    globalThis.gc?.();
    loaf = observeLongAnimationFrames();
    const samples = [];
    const metrics = {};
    let custom = false;
    for (let i = 0; i < trials; i++) {
      const { elapsed, result } = await timedTrial(iterations);
      if (result && Array.isArray(result.samples)) {
        custom = true;
        samples.push(...result.samples);
      } else samples.push(elapsed / iterations);
      if (result && result.metrics) for (const [k, v] of Object.entries(result.metrics)) (metrics[k] ??= []).push(v);
    }
    // Let the frame that contained the trials finish so its long-animation-frame entry arrives.
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 50)));
    loaf.stop();
    return { samples, custom, metrics, loaf: loaf.stats, info: { renderers: editorRenderers(ctx.root) } };
  },

  async memory() {
    if (typeof performance.measureUserAgentSpecificMemory !== "function" || !globalThis.crossOriginIsolated) return null;
    const m = await performance.measureUserAgentSpecificMemory();
    return m.bytes;
  },

  async teardown() {
    await mod.teardown?.(ctx);
    ctx = undefined;
  },
};
