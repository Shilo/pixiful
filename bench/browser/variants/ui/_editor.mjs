// Shared in-page helpers for the UI scenarios (bench/browser/scenarios/ui-*.mjs).
// Results and method: docs/research/stack-refactor/06-ui-benchmarks.md
//
// The variants mount the real built library (default /dist/index.js, so run
// `npm run build:lib` first). Point a variant at another build with a query on
// the variant name, e.g. --variants "ui/tool-switch?lib=/bench/browser/builds/ca0823c/index.js,ui/tool-switch"
// for an interleaved before/after comparison. core.js is loaded from the same folder.
// More options on the variant name or as params (docs/research/stack-refactor/18-before-after.md):
//   ?renderer=canvas2d|webgl2|webgpu  the `pixiful-renderer` localStorage override, set only while
//                    the editor mounts (builds without render backends ignore it; setup throws if
//                    the editor draws with another backend)
//   pointer=touch    synthetic pointer events of type "touch" instead of "mouse"
//   sample=shown     state events: the sample is the wall time until the new picture is complete and
//                    presented (untilPresented), not the script time; for time-sliced recomposites
//   gap=<ms>         state events: idle time before each event (untimed), e.g. for idle prefetch
//
// Per event the helpers record:
//   script ms  performance.now() around the synchronous dispatch plus the
//              microtask checkpoint that follows (render() and the microtask
//              layoutChrome() run there), ended by a MessageChannel task
//   frame ms   rendering work in the next `frames` animation frames, from the
//              start of a rAF callback registered before the event to a
//              MessageChannel task after that frame (rAF callbacks, style,
//              layout, ResizeObserver callbacks, paint record)
//   writes     MutationObserver records on the shadow root (attributes,
//              childList, characterData, subtree), split into script and frame

const now = () => performance.now();

// ---------------------------------------------------------------- library

export function libUrl(moduleUrl, params = {}) {
  const q = new URL(moduleUrl).searchParams.get("lib");
  return q ?? params.lib ?? "/dist/index.js";
}

export async function loadLib(url) {
  const lib = await import(url);
  const core = await import(url.replace(/index\.js$/, "core.js"));
  lib.definePixelEditor();
  return { lib, core };
}

// ---------------------------------------------------------------- documents

/** 32-bit RGBA as the core stores it (little endian: 0xAABBGGRR). */
const px = (r, g, b, a = 255) => ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;

/** Deterministic noise like test/perf/perf.spec.ts: about a quarter of pixels set, some translucent. */
function noise(data, seed) {
  let s = seed >>> 0;
  for (let i = 0; i < data.length; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    data[i] = s & 3 ? 0 : px(s & 255, (s >> 8) & 255, (s >> 16) & 255, (s >>> 31) ? 255 : 128);
  }
}

/**
 * Builds a project JSON with the library's own core (public API), so the
 * editor loads it through loadProject like a user's file.
 * pattern: "noise" (per layer and frame) or "stripes" (two opaque colors in 4 px columns, top layer).
 */
export async function makeProject(core, { size = 64, layers = 1, frames = 1, pattern = "noise" } = {}) {
  const d = new core.PixelDocument({ width: size, height: size });
  for (let i = 1; i < layers; i++) d.addLayer();
  for (let i = 1; i < frames; i++) d.addFrame();
  let seed = 7;
  for (const l of d.layers) {
    for (const f of d.frames) {
      const c = d.cel(l.id, f.id).data;
      if (pattern === "stripes") {
        for (let i = 0; i < c.length; i++) c[i] = ((i % size) >> 2) & 1 ? px(220, 40, 40) : px(40, 80, 220);
      } else noise(c, seed++);
    }
  }
  return core.projectToJSON(d);
}

// ---------------------------------------------------------------- mounting

/** The `?renderer=` query on a variant name (a render backend to force), or null. */
export const rendererQuery = (moduleUrl) => new URL(moduleUrl).searchParams.get("renderer");

/** The backend an editor draws with (the stage's data-renderer), or "unset" for builds without render backends (Canvas 2D only). */
export const rendererOf = (el) => el?.shadowRoot?.querySelector(".stage")?.dataset.renderer ?? "unset";

/**
 * Mounts <pixiful-editor> filling `root` and resolves once ready.
 * Synthetic pointer events have no active pointer to capture, so capture
 * calls on the stage canvas are made non-throwing (they are no-ops for the
 * measured work).
 * renderer: a backend to force through the `pixiful-renderer` localStorage override, which the
 * viewport reads once when it is built. It is removed again once the editor is ready, so it never
 * leaks into the next page of the same browser context.
 */
export async function mountEditor(lib, root, { project, options = {}, renderer = null } = {}) {
  // Frozen builds from before the rename register <pixel-editor>.
  const el = document.createElement(lib.DEFAULT_TAG);
  el.options = options;
  el.style.cssText = "display:block;width:100%;height:100%";
  if (renderer) localStorage.setItem("pixiful-renderer", renderer);
  try {
    root.append(el);
    await el.ready;
  } finally {
    if (renderer) localStorage.removeItem("pixiful-renderer");
  }
  if (project) await el.loadProject(project);
  await settle();
  // Since ec25589 a mount without a spare context draws its first frame with Canvas 2D and promotes
  // WebGL 2 in idle time after it: waited for by the clock, not in frames (a headless page can run
  // hundreds of frames before its idle time comes, and a phone takes longer than settle()). Timer
  // polling leaves the idle time free. WebGPU swaps in later from its stand-in (ui/vp-backend waits).
  const want = renderer && renderer !== "webgpu" && renderer !== "auto" && rendererOf(el) !== "unset" ? renderer : null;
  for (const end = performance.now() + 10_000; want && rendererOf(el) !== want && performance.now() < end;) {
    await new Promise((r) => setTimeout(r, 20));
  }
  if (want && rendererOf(el) !== want) {
    throw new Error(`asked for renderer ${renderer}, editor uses ${rendererOf(el)}`);
  }
  return el;
}

export function stage(el) {
  const canvas = el.shadowRoot.querySelector(".stage canvas");
  if (!canvas) throw new Error("No .stage canvas in the editor's shadow root");
  for (const name of ["setPointerCapture", "releasePointerCapture"]) {
    const orig = HTMLElement.prototype[name];
    canvas[name] = function (id) {
      try {
        return orig.call(this, id);
      } catch {
        return undefined;
      }
    };
  }
  return canvas;
}

/** The internal workspace (TypeScript-private field `ws` on the element). Used for coordinates and profiling only. */
export function workspace(el) {
  const ws = el.ws;
  if (!ws) throw new Error("el.ws not reachable: update bench/browser/variants/ui/_editor.mjs for the refactored element");
  return ws;
}

/** Document pixel center to client coordinates. */
export function docToClient(el, x, y) {
  const vp = workspace(el).viewport;
  if (typeof vp?.toClient !== "function") throw new Error("viewport.toClient not reachable: update _editor.mjs");
  return vp.toClient(x + 0.5, y + 0.5);
}

// ---------------------------------------------------------------- events

const channel = new MessageChannel();
const waiting = [];
channel.port1.onmessage = () => waiting.shift()?.();
/** Resolves in a new task, after the current microtask checkpoint has fully drained. */
export const nextTask = () => new Promise((r) => {
  waiting.push(r);
  channel.port2.postMessage(0);
});
export const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

/** Waits for pending layout passes (observer frames, refits) to settle. */
export async function settle(frames = 3) {
  for (let i = 0; i < frames; i++) {
    await nextFrame();
    await nextTask();
  }
}

/**
 * Waits until the editor has presented the current document: one animation frame and a task after
 * it, then more frames while a time-sliced full recomposite is still running (the art is complete).
 * Depends on the viewport's private `source.busy` (`frameSource.busy` in some builds). A build
 * without it composites inside the first frame's draw, so it gets the same single frame: an extra
 * frame there would add about one frame interval to that build only.
 */
export async function untilPresented(el, start) {
  const vp = el.ws?.viewport;
  const busy = () => vp?.source?.busy ?? vp?.frameSource?.busy ?? false;
  // The longest interval between post-frame tasks includes the wait for refresh.
  // It is a responsiveness proxy, not a measurement of CPU time.
  let longest = 0;
  for (let i = 0; i <= 2000; i++) {
    await nextFrame();
    await nextTask();
    if (start !== undefined) {
      const end = now();
      longest = Math.max(longest, end - start);
      start = end;
    }
    if (!busy()) return longest;
  }
  throw new Error("Recomposite did not finish within 2000 additional frames");
}

let pointerKind = "mouse";
/** Pointer type of the synthetic pointer events: params.pointer = "touch" (mobile runs) or "mouse" (default). */
export function usePointer(params) {
  pointerKind = params?.pointer === "touch" ? "touch" : "mouse";
}
export const pointerType = () => pointerKind;

export function pointer(target, type, x, y, buttons = type === "pointerup" ? 0 : 1) {
  const init = { clientX: x, clientY: y, pointerId: 1, pointerType: pointerKind, isPrimary: true, button: type === "pointermove" ? -1 : 0, buttons, bubbles: true, composed: true, cancelable: true };
  target.dispatchEvent(new PointerEvent(type, init));
}

export function prepareMove(count) {
  return (target, previous, point, buttons) => {
    const event = (fraction) => new PointerEvent("pointermove", {
      clientX: previous.x + (point.x - previous.x) * fraction,
      clientY: previous.y + (point.y - previous.y) * fraction,
      pointerId: 1, pointerType: pointerKind, isPrimary: true,
      button: -1, buttons, bubbles: true, composed: true, cancelable: true,
    });
    const parent = event(1);
    if (count > 1) {
      const samples = Array.from({ length: count }, (_, index) => event((index + 1) / count));
      Object.defineProperty(parent, "getCoalescedEvents", { value: () => samples });
    }
    return () => target.dispatchEvent(parent);
  };
}

export function coalescedMove(count) {
  if (count <= 1) return undefined;
  const prepare = prepareMove(count);
  return (...args) => prepare(...args)();
}

export function key(target, k, opts = {}) {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, composed: true, cancelable: true, ...opts }));
  target.dispatchEvent(new KeyboardEvent("keyup", { key: k, bubbles: true, composed: true, cancelable: true, ...opts }));
}

/** Counts DOM mutations in the editor's shadow root. */
export function mutationCounter(el) {
  // Records delivered to the callback (at a microtask checkpoint) leave the queue, so count both.
  let delivered = 0;
  const mo = new MutationObserver((records) => (delivered += records.length));
  mo.observe(el.shadowRoot, { subtree: true, attributes: true, childList: true, characterData: true });
  return {
    take: () => {
      const n = delivered + mo.takeRecords().length;
      delivered = 0;
      return n;
    },
    stop: () => mo.disconnect(),
  };
}

/**
 * Measures one event. `fire` runs synchronously (it may return a promise for
 * async host calls, which is awaited inside the script window).
 */
export async function measureEvent(fire, { counter, frames = 2, profiler, shown } = {}) {
  counter?.take();
  if (shown) {
    // Wall time from the event until the new picture is complete and presented. scriptMs is the
    // synchronous part (dispatch and microtasks), kept as a metric.
    const t0 = now();
    const r = fire();
    if (r && typeof r.then === "function") await r;
    await nextTask();
    const scriptMs = now() - t0;
    const writes = counter?.take() ?? 0;
    const maxGapMs = await untilPresented(shown, t0);
    return { scriptMs: now() - t0, syncMs: scriptMs, maxGapMs, frameMs: 0, writes, frameWrites: counter?.take() ?? 0 };
  }
  const frameStarts = [];
  const frameEnds = [];
  let frameWrites = 0;
  // Registered before the event so this callback runs first in the next frame;
  // each callback registers the next frame's mark first, too.
  let framesDone;
  const allFrames = new Promise((r) => (framesDone = r));
  let k = 0;
  const mark = () => {
    frameStarts.push(now());
    if (++k < frames) requestAnimationFrame(mark);
    nextTask().then(() => {
      frameEnds.push(now());
      if (frameEnds.length === frames) framesDone();
    });
  };
  if (frames > 0) requestAnimationFrame(mark);
  else framesDone();
  profiler?.begin("script");
  const t0 = now();
  const r = fire();
  if (r && typeof r.then === "function") await r;
  await nextTask();
  const scriptMs = now() - t0;
  profiler?.begin("frame");
  const writes = counter?.take() ?? 0;
  await allFrames;
  profiler?.end();
  frameWrites = counter?.take() ?? 0;
  let frameMs = 0;
  for (let i = 0; i < frames; i++) frameMs += frameEnds[i] - frameStarts[i];
  return { scriptMs, frameMs, writes, frameWrites };
}

/**
 * Runs `n` events and packs the per-trial result for the harness.
 * opts.prepare(i) runs untimed before event i (for example to find the button to click).
 */
export async function runEvents(n, fireAt, opts) {
  const samples = [];
  const frame = [];
  const writes = [];
  const frameWrites = [];
  const sync = [];
  const gaps = [];
  opts.profiler?.reset();
  for (let i = 0; i < n; i++) {
    // Untimed; may be async (an idle gap before the event).
    const arg = opts.prepare ? await opts.prepare(i) : i;
    const m = await measureEvent(() => fireAt(arg, i), opts);
    opts.check?.(arg, i);
    samples.push(m.scriptMs);
    frame.push(m.frameMs);
    writes.push(m.writes);
    frameWrites.push(m.frameWrites);
    if (m.syncMs !== undefined) sync.push(m.syncMs);
    if (m.maxGapMs !== undefined) gaps.push(m.maxGapMs);
  }
  const metrics = { events: n, frameMs: frame, writes, frameWrites };
  if (sync.length) metrics.syncMs = sync;
  if (gaps.length) metrics.maxGapMs = gaps;
  if (opts.profiler) metrics.profile = opts.profiler.snapshot();
  return { samples, metrics };
}

/** Cost of the measurement scaffolding itself (empty event). */
export async function nullEventMs(n = 20) {
  const xs = [];
  for (let i = 0; i < n; i++) xs.push((await measureEvent(() => {}, { frames: 0 })).scriptMs);
  xs.sort((a, b) => a - b);
  return xs[n >> 1];
}

// ---------------------------------------------------------------- profiler

/** Workspace methods timed by the breakdown (inclusive and self time). Names are the current code's. */
export const PROFILED = [
  "render", "layoutChrome", "refitChrome", "describeTips", "renderOptions", "renderColors", "renderQuick", "renderLayers",
  "renderFrames", "renderStatus", "renderCoords", "renderSaveButton", "syncPanels", "queuePanelLayout", "layoutPanels",
  "layoutFeedback", "syncQuickFade", "restoreFocus", "drawThumbs", "setHostChrome", "revealFrame", "fitLayerPanelOnce",
];

/**
 * Wraps prototype methods of the workspace class with self/inclusive timers.
 * Calls are attributed to the event phase they ran in: "script" (dispatch and
 * microtasks) or "frame" (the measured animation frames). Calls outside an
 * event are not counted.
 */
export function installProfiler(el, names = PROFILED, { deep = false } = {}) {
  const ws = workspace(el);
  const stats = { script: {}, frame: {} };
  const stack = [];
  let active = null;
  const missing = [];
  // deep: every method of the workspace, viewport, editor and document prototypes (diagnosis only;
  // the wrappers cost more than the default list).
  const targets = deep
    ? [ws, ws.viewport, ws.editor, ws.editor?.doc].filter(Boolean).flatMap((o) => {
      const proto = Object.getPrototypeOf(o);
      const label = proto.constructor?.name || "?";
      return Object.getOwnPropertyNames(proto)
        .filter((n) => n !== "constructor" && typeof Object.getOwnPropertyDescriptor(proto, n).value === "function")
        .map((n) => [proto, n, `${label}.${n}`]);
    })
    : names.map((n) => [Object.getPrototypeOf(ws), n, n]);
  for (const [proto, name, statName] of targets) {
    const orig = proto[name];
    if (typeof orig !== "function") {
      missing.push(name);
      continue;
    }
    if (orig.__benchWrapped) continue;
    const wrapped = function (...args) {
      if (!active) return orig.apply(this, args);
      const frame = { name: statName, t0: now(), child: 0 };
      stack.push(frame);
      try {
        return orig.apply(this, args);
      } finally {
        stack.pop();
        const incl = now() - frame.t0;
        const s = (stats[active ?? "frame"][statName] ??= { calls: 0, inclMs: 0, selfMs: 0, topMs: 0 });
        s.calls++;
        s.selfMs += incl - frame.child;
        // Inclusive time only when not nested in another call of the same method.
        if (!stack.some((f) => f.name === statName)) s.inclMs += incl;
        if (stack.length) stack[stack.length - 1].child += incl;
        else s.topMs += incl;
      }
    };
    wrapped.__benchWrapped = true;
    proto[name] = wrapped;
  }
  return {
    missing,
    begin: (phase) => (active = phase),
    end: () => (active = null),
    reset: () => {
      stats.script = {};
      stats.frame = {};
    },
    snapshot: () => JSON.parse(JSON.stringify(stats)),
  };
}

// ---------------------------------------------------------------- variant factory

/**
 * Builds the setup/run/teardown exports of a state-event UI variant.
 *   doc      makeProject options (size, layers, frames, pattern)
 *   prepare  async (state) => void, untimed, after mount (open panels, pick a tool, get the controller)
 *   before   (state, i) => any, untimed before event i; its result is passed to fire
 *   fire     (state, arg, i) => void | Promise, the measured event
 *   check    (state, arg, i) => void, untimed after event i; throws if the event did not do its job
 *   frames   animation frames measured after each event (default 2)
 * Params: lib (library URL; the variant query ?lib= wins), profile (1 = method breakdown),
 * pointer, sample, gap (see the top of this file). The variant query ?renderer= forces a backend.
 */
export function defineUiVariant(moduleUrl, { doc, prepare, before, fire, check, frames = 2 }) {
  return {
    async setup(params, ctx) {
      usePointer(params);
      const { lib, core } = await loadLib(libUrl(moduleUrl, params));
      const project = await makeProject(core, typeof doc === "function" ? doc(params) : doc);
      const el = await mountEditor(lib, ctx.root, { project, renderer: rendererQuery(moduleUrl) });
      const s = Object.assign(ctx.state, { el, lib, core, canvas: stage(el), i: 0 });
      await prepare?.(s, params);
      await settle();
      s.counter = mutationCounter(el);
      s.profiler = Number(params.profile) ? installProfiler(el, PROFILED, { deep: Number(params.profile) > 1 }) : null;
      s.nullMs = await nullEventMs();
    },
    async run(n, ctx) {
      const s = ctx.state;
      const p = ctx.params ?? {};
      const gap = Number(p.gap ?? 0);
      let idx = 0;
      const prepareEvent = before || gap ? async () => {
        if (gap) await new Promise((r) => setTimeout(r, gap));
        return before ? before(s, s.i) : undefined;
      } : undefined;
      const r = await runEvents(n, (arg) => fire(s, arg, (idx = s.i++)), {
        counter: s.counter, frames, profiler: s.profiler, prepare: prepareEvent,
        check: check ? (arg) => check(s, arg, idx) : undefined,
        shown: p.sample === "shown" ? s.el : null,
      });
      r.metrics.nullMs = s.nullMs;
      r.metrics.renderer = rendererOf(s.el);
      if (s.profiler?.missing.length) r.metrics.profileMissing = s.profiler.missing;
      return r;
    },
    async teardown(ctx) {
      const s = ctx.state;
      s.counter?.stop();
      s.el?.remove();
      await nextTask();
    },
  };
}
