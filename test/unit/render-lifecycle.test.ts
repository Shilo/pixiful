/**
 * BackendLifecycle with fake backends and providers (Node has no GPU): creation, context loss and
 * restore, a hidden page, parking out of view and returning, WebGPU arriving mid-stroke, a spare
 * context's canvas shown on adoption, the page budget, and the WebGL 2 promotion after the first frame.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BackendRefused, CONTEXT_REGISTRY_KEY, contextRegistry, type BackendKind, type GpuBackend, type GpuProvider, type ReleaseReason, type RenderBackend, type RendererPreference } from "../../src/ui/render/backend.js";
import { Canvas2DBackend } from "../../src/ui/render/canvas2d.js";
import { BackendLifecycle, type LifecycleHost } from "../../src/ui/render/lifecycle.js";

class FakeBackend implements GpuBackend {
  readonly sharesTopCanvas: boolean;
  onLost: (() => void) | null = null;
  onRestored: (() => void) | null = null;
  lost = false;
  visible: boolean | null = null;
  destroyed = false;
  maxScreen = 4096;
  maxTexture = 4096;
  constructor(readonly kind: BackendKind) {
    this.sharesTopCanvas = kind === "canvas2d";
  }
  resize() {}
  setArt() {}
  uploadArt() {}
  setOnion() {}
  drawPixels() {}
  vectorContext() {
    return {} as CanvasRenderingContext2D;
  }
  destroy() {
    this.destroyed = true;
  }
  fits(w: number, h: number) {
    return w <= this.maxTexture && h <= this.maxTexture;
  }
  fitsScreen(w: number, h: number) {
    return w <= this.maxScreen && h <= this.maxScreen;
  }
  setVisible(on: boolean) {
    this.visible = on;
  }
  readPixels() {
    return new Uint8Array(0);
  }
  readPresented() {
    return new Uint8Array(0);
  }
}

let hidden = false;
let log: string[];

/** A WebGL 2 provider with its own budget of live contexts. */
function webgl2(budget = 2) {
  const live = new Set<FakeBackend>();
  let retry: (() => void) | null = null;
  const p = {
    budget,
    made: [] as FakeBackend[],
    get live() { return live.size; },
    freeSlot: () => retry?.(),
    provider: {
      kind: "webgl2",
      create: () => {
        if (live.size >= p.budget) throw new BackendRefused("webgl2", "budget");
        const b = new FakeBackend("webgl2");
        live.add(b);
        p.made.push(b);
        return b;
      },
      release: (gpu: GpuBackend, why: ReleaseReason) => {
        log.push(`release webgl2 ${why}`);
        live.delete(gpu as FakeBackend);
        gpu.destroy();
      },
      unreserve: () => void log.push("unreserve"),
      waitForSlot: (fn: () => void) => {
        retry = fn;
        return () => void (retry = null);
      },
    } satisfies GpuProvider<"webgl2", GpuBackend>,
  };
  return p;
}

/** A WebGPU provider whose creations the test resolves. */
function webgpu() {
  const pending: Array<{ resolve: (b: GpuBackend) => void; reject: (e: unknown) => void }> = [];
  const p = {
    pending,
    ready: () => {
      const b = new FakeBackend("webgpu");
      pending.shift()!.resolve(b);
      return b;
    },
    provider: {
      kind: "webgpu",
      create: () => new Promise<GpuBackend>((resolve, reject) => pending.push({ resolve, reject })),
      release: (gpu: GpuBackend, why: ReleaseReason) => {
        log.push(`release webgpu ${why}`);
        gpu.destroy();
      },
    } satisfies GpuProvider<"webgpu", Promise<GpuBackend>>,
  };
  return p;
}

/**
 * Sets up a lifecycle; its first WebGL 2 promotion (after the first frame in a browser) runs at the
 * end unless `deferred`, then `promote()` runs it.
 */
function setup(opts: { preference?: RendererPreference; gl?: ReturnType<typeof webgl2> | null; gpu?: ReturnType<typeof webgpu> | null; deferred?: boolean; canvas2d?: () => RenderBackend } = {}) {
  const gl = opts.gl === undefined ? webgl2() : opts.gl;
  const gpu = opts.gpu ?? null;
  const state = { busy: false, adopted: [] as string[], draws: 0, prefetch: true, released: 0, size: { width: 300, height: 200 }, doc: { width: 8, height: 8 } };
  const host: LifecycleHost = {
    canvas: { getContext: () => ({}) } as unknown as HTMLCanvasElement,
    stage: { getBoundingClientRect: () => state.size } as unknown as HTMLElement,
    doc: () => state.doc,
    screen: () => ({ width: 300, height: 200 }),
    busy: () => state.busy,
    adopt: (b) => void state.adopted.push(b.kind),
    draw: () => void state.draws++,
    setPrefetch: (on) => void (state.prefetch = on),
    releaseCaches: () => void state.released++,
    clearKept: () => {},
    rebind: () => {},
  };
  let scheduled: (() => void) | null = null;
  const life = new BackendLifecycle(host, {
    preference: opts.preference ?? "auto", key: {},
    providers: { webgl2: gl?.provider ?? null, webgpu: gpu?.provider ?? null, canvas2d: opts.canvas2d ?? (() => new FakeBackend("canvas2d")) },
    promote: (fn) => void (scheduled = fn),
  });
  life.start();
  const promote = () => {
    const fn = scheduled;
    scheduled = null;
    fn?.();
  };
  if (!opts.deferred) promote();
  return { life, gl: gl!, gpu: gpu!, state, promote, scheduled: () => !!scheduled };
}

const setHidden = (life: BackendLifecycle, on: boolean) => {
  hidden = on;
  life.visibilityChanged();
};

const flush = () => new Promise<void>((done) => setTimeout(done, 0));

beforeEach(() => {
  hidden = false;
  log = [];
  delete (globalThis as Record<symbol, unknown>)[CONTEXT_REGISTRY_KEY];
  (globalThis as Record<string, unknown>).document = { get visibilityState() { return hidden ? "hidden" : "visible"; } };
});

afterEach(() => {
  vi.useRealTimers();
  delete (globalThis as Record<string, unknown>).document;
  delete (globalThis as Record<symbol, unknown>)[CONTEXT_REGISTRY_KEY];
});

describe("BackendLifecycle", () => {
  it("draws the first frame with Canvas 2D and promotes to WebGL 2 after it, showing its canvas (an adopted spare context may have stood by hidden)", () => {
    const { life, gl, state, promote } = setup({ deferred: true });
    expect(life.backend.kind).toBe("canvas2d");
    expect(gl.made.length).toBe(0);
    promote();
    expect(life.backend.kind).toBe("webgl2");
    expect(life.backend).toBe(life.gpu);
    expect(state.adopted).toEqual(["webgl2"]);
    expect(gl.made[0]!.visible).toBe(true);
  });

  it("draws with WebGL 2 from mount when a removed editor's context is spare (adopting it is cheap)", () => {
    contextRegistry().spares = new Map([[{}, () => {}]]);
    const { life, gl, scheduled } = setup({ deferred: true });
    expect(life.backend.kind).toBe("webgl2");
    expect(gl.made[0]!.visible).toBe(true);
    expect(scheduled()).toBe(false);
  });

  it("puts the first promotion off during a gesture, and takes no context for an editor that parks, hides or is removed before it", () => {
    vi.useFakeTimers();
    const busy = setup({ deferred: true });
    busy.state.busy = true;
    busy.promote();
    expect(busy.life.backend.kind).toBe("canvas2d");
    expect(busy.scheduled()).toBe(true);
    busy.state.busy = false;
    busy.promote();
    expect(busy.life.backend.kind).toBe("webgl2");

    const parked = setup({ deferred: true });
    parked.life.intersection(true);
    vi.advanceTimersByTime(3000);
    parked.promote();
    expect(parked.life.backend.kind).toBe("canvas2d");
    expect(parked.gl.made.length).toBe(0);
    // Back in view: it takes WebGL 2 then, after a frame.
    parked.life.intersection(false);
    expect(parked.gl.made.length).toBe(0);
    parked.promote();
    expect(parked.life.backend.kind).toBe("webgl2");

    const removed = setup({ deferred: true });
    removed.life.destroy();
    removed.promote();
    expect(removed.gl.made.length).toBe(0);

    const hiddenFirst = setup({ deferred: true });
    setHidden(hiddenFirst.life, true);
    hiddenFirst.promote();
    expect(hiddenFirst.gl.made.length).toBe(0);
    // Shown again: WebGL 2 after its first frame, as after any hidden page.
    setHidden(hiddenFirst.life, false);
    expect(hiddenFirst.life.backend.kind).toBe("canvas2d");
    hiddenFirst.promote();
    expect(hiddenFirst.life.backend.kind).toBe("webgl2");
  });

  it("runs only the latest promotion when the page hides and shows again before an earlier one ran", () => {
    const scheduled: Array<() => void> = [];
    const gl = webgl2();
    const life = new BackendLifecycle({
      canvas: { getContext: () => ({}) } as unknown as HTMLCanvasElement,
      stage: { getBoundingClientRect: () => ({ width: 300, height: 200 }) } as unknown as HTMLElement,
      doc: () => ({ width: 8, height: 8 }), screen: () => ({ width: 300, height: 200 }), busy: () => false,
      adopt: () => {}, draw: () => {}, setPrefetch: () => {}, releaseCaches: () => {}, clearKept: () => {}, rebind: () => {},
    }, { preference: "auto", key: {}, providers: { webgl2: gl.provider, webgpu: null, canvas2d: () => new FakeBackend("canvas2d") }, promote: (fn) => void scheduled.push(fn) });
    setHidden(life, true);
    setHidden(life, false);
    expect(scheduled.length).toBe(2);
    // The mount's promotion, overtaken by the show: it takes no context.
    scheduled[0]!();
    expect(gl.made.length).toBe(0);
    scheduled[1]!();
    expect(life.backend.kind).toBe("webgl2");
    expect(gl.made.length).toBe(1);
  });

  it("auto: never starts WebGPU, with WebGL 2 or refused it", async () => {
    const gpu = webgpu();
    const { life, promote } = setup({ gpu, deferred: true });
    expect(gpu.pending.length).toBe(0);
    promote();
    expect(life.backend.kind).toBe("webgl2");
    expect(gpu.pending.length).toBe(0);
    // Refused for the page budget: Canvas 2D draws, and takes the slot once one frees.
    const full = webgpu();
    const gl = webgl2(0);
    const refused = setup({ gl, gpu: full });
    await flush();
    expect(refused.life.backend.kind).toBe("canvas2d");
    expect(full.pending.length).toBe(0);
    // Out of WebGL 2 retries after losses: Canvas 2D stays.
    const lost = webgpu();
    const worn = setup({ gpu: lost });
    for (let round = 0; round < 3; round++) {
      worn.gl.made[0]!.onLost!();
      if (round < 2) worn.gl.made[0]!.onRestored!();
    }
    await flush();
    expect(worn.life.backend.kind).toBe("canvas2d");
    expect(lost.pending.length).toBe(0);
  });

  it("demotes to Canvas 2D at once on a loss and promotes back on a restore, at most twice", () => {
    const { life, gl, state } = setup();
    const ctx = gl.made[0]!;
    for (let round = 0; round < 3; round++) {
      ctx.onLost!();
      expect(life.backend.kind).toBe("canvas2d");
      expect(state.adopted.at(-1)).toBe("canvas2d");
      if (round < 2) {
        expect(ctx.visible).toBe(false); // standing by for the restore
        ctx.onRestored!();
        expect(life.backend).toBe(ctx);
        expect(ctx.visible).toBe(true);
      }
    }
    // Out of retries: the context is released and never asked for again.
    expect(life.gpu).toBe(null);
    expect(log).toEqual(["release webgl2 replaced"]);
  });

  it("lets a lost context standing by go when the document grows past its textures, and creates none it cannot use on the restore", () => {
    const { life, gl, state } = setup();
    const ctx = gl.made[0]!;
    ctx.maxTexture = 64;
    ctx.onLost!();
    // A new context refuses the size too.
    gl.provider.create = () => {
      throw new BackendRefused("webgl2", "texture-size");
    };
    state.doc = { width: 100, height: 8 };
    life.documentChanged();
    ctx.onRestored!();
    expect(life.backend.kind).toBe("canvas2d");
    expect(life.gpu).toBe(null);
    expect(log.filter((l) => l.startsWith("release"))).toEqual(["release webgl2 replaced"]);
  });

  it("gets WebGL 2 back on show after a loss with no restore while the page was hidden", () => {
    const { life, gl, promote } = setup();
    gl.made[0]!.onLost!();
    expect(life.backend.kind).toBe("canvas2d");
    setHidden(life, true);
    expect(life.suspended).toBe(true);
    expect(log).toEqual(["release webgl2 suspend"]);
    setHidden(life, false);
    promote();
    expect(life.backend.kind).toBe("webgl2");
    expect(life.backend).toBe(gl.made[1]);
  });

  it("releases the GPU backend and the caches on a hidden page, draws at once with Canvas 2D on show and takes WebGL 2 back after that frame", () => {
    const { life, gl, state, promote } = setup();
    const draws = state.draws;
    setHidden(life, true);
    expect(life.gpu).toBe(null);
    expect(gl.live).toBe(0);
    expect(log).toEqual(["release webgl2 suspend"]);
    expect(state.released).toBe(1);
    expect(state.prefetch).toBe(false);
    setHidden(life, false);
    // The first frame never waits for a context: none is created in the task that shows the page.
    expect(life.backend.kind).toBe("canvas2d");
    expect(gl.made.length).toBe(1);
    expect(state.prefetch).toBe(true);
    expect(state.draws).toBe(draws + 1);
    promote();
    expect(life.backend.kind).toBe("webgl2");
    expect(life.backend).toBe(gl.made[1]);
    expect(log.at(-1)).toBe("unreserve");
  });

  it("adopts a spare context at once on show and on return to view (no context is created)", () => {
    vi.useFakeTimers();
    const shown = setup();
    setHidden(shown.life, true);
    contextRegistry().spares = new Map([[{}, () => {}]]);
    setHidden(shown.life, false);
    expect(shown.life.backend.kind).toBe("webgl2");
    expect(shown.scheduled()).toBe(false);

    const back = setup();
    back.life.intersection(true);
    vi.advanceTimersByTime(3000);
    expect(back.life.backend.kind).toBe("canvas2d");
    back.life.intersection(false);
    expect(back.life.backend.kind).toBe("webgl2");
    expect(back.scheduled()).toBe(false);
  });

  it("parks out of view after offscreenMs, keeping the picture with Canvas 2D, and takes WebGL 2 back after a frame on return", () => {
    vi.useFakeTimers();
    const { life, gl, state, promote } = setup();
    life.intersection(true);
    vi.advanceTimersByTime(2999);
    expect(life.backend.kind).toBe("webgl2");
    vi.advanceTimersByTime(1);
    expect(life.backend.kind).toBe("canvas2d");
    expect(state.adopted.at(-1)).toBe("canvas2d");
    expect(log).toEqual(["release webgl2 park"]);
    expect(state.prefetch).toBe(false);
    life.intersection(false);
    // No context is created in the task that scrolls it back: its slot stays kept until the promotion.
    expect(life.backend.kind).toBe("canvas2d");
    expect(gl.made.length).toBe(1);
    expect(log).toEqual(["release webgl2 park"]);
    promote();
    expect(life.backend.kind).toBe("webgl2");
    expect(life.backend).toBe(gl.made[1]);
    expect(log.at(-1)).toBe("unreserve");
    // A quick scroll past releases nothing.
    life.intersection(true);
    vi.advanceTimersByTime(1000);
    life.intersection(false);
    vi.advanceTimersByTime(5000);
    expect(life.backend).toBe(gl.made[1]);
  });

  it("does not park during a gesture, and defers a promotion asked for during one to its end", () => {
    vi.useFakeTimers();
    const { life, gl, state } = setup();
    state.busy = true;
    life.intersection(true);
    vi.advanceTimersByTime(3000);
    expect(life.backend.kind).toBe("webgl2");
    life.intersection(false);
    // A loss mid-stroke demotes at once; the restore waits for the pointer to lift.
    gl.made[0]!.onLost!();
    expect(life.backend.kind).toBe("canvas2d");
    gl.made[0]!.onRestored!();
    expect(life.backend.kind).toBe("canvas2d");
    state.busy = false;
    life.gestureEnded();
    expect(life.backend).toBe(gl.made[0]);
  });

  it("holds a WebGPU backend that arrives mid-stroke and swaps it in when the gesture ends, freeing the stand-in", async () => {
    const gpu = webgpu();
    const { life, gl, state } = setup({ preference: "webgpu", gpu });
    // Canvas 2D stands in: the WebGL 2 promotion takes no context while WebGPU is on its way.
    expect(life.backend.kind).toBe("canvas2d");
    expect(gl.made.length).toBe(0);
    expect(gpu.pending.length).toBe(1);
    state.busy = true;
    const ready = gpu.ready();
    await flush();
    expect(life.backend.kind).toBe("canvas2d");
    state.busy = false;
    life.gestureEnded();
    expect(life.backend).toBe(ready);
    expect(life.gpu).toBe(ready);
    expect(log).toEqual([]);
  });

  it("asks for a new WebGPU device when the one it holds for a stroke's end is lost", async () => {
    const gpu = webgpu();
    const { life, state } = setup({ preference: "webgpu", gpu });
    state.busy = true;
    const first = gpu.ready();
    await flush();
    first.onLost!();
    expect(log).toEqual(["release webgpu replaced"]);
    expect(gpu.pending.length).toBe(1);
    const second = gpu.ready();
    await flush();
    state.busy = false;
    life.gestureEnded();
    expect(life.backend).toBe(second);
  });

  it("refused for a full page budget, draws with Canvas 2D and takes a slot once one frees", () => {
    const { life, gl, promote } = setup();
    // Other editors take every slot while the page is hidden.
    setHidden(life, true);
    gl.budget = 0;
    setHidden(life, false);
    promote();
    expect(life.backend.kind).toBe("canvas2d");
    gl.budget = 1;
    gl.freeSlot();
    expect(life.backend.kind).toBe("webgl2");
    expect(life.backend).toBe(gl.made[1]);
  });

  it("refused for the budget at its first promotion, takes a slot once one frees", () => {
    const gl = webgl2(0);
    const { life } = setup({ gl });
    expect(life.backend.kind).toBe("canvas2d");
    gl.budget = 1;
    gl.freeSlot();
    expect(life.backend.kind).toBe("webgl2");
  });

  it("refused for the budget and then parked, takes a slot freed while parked once back in view", () => {
    vi.useFakeTimers();
    const gl = webgl2(0);
    const { life, promote } = setup({ gl });
    expect(life.backend.kind).toBe("canvas2d");
    life.intersection(true);
    vi.advanceTimersByTime(3000);
    // A slot frees while it is parked: the retry cannot take it then.
    gl.budget = 1;
    gl.freeSlot();
    expect(gl.made.length).toBe(0);
    life.intersection(false);
    promote();
    expect(life.backend.kind).toBe("webgl2");
  });

  it("demoted for a document too large and then parked, asks for WebGL 2 again on its return once the document fits", () => {
    vi.useFakeTimers();
    const { life, gl, state, promote } = setup();
    gl.made[0]!.maxTexture = 64;
    state.doc = { width: 100, height: 8 };
    life.documentChanged();
    expect(life.backend.kind).toBe("canvas2d");
    life.intersection(true);
    vi.advanceTimersByTime(3000);
    // Shrunk back while parked (an undo of the resize): nothing is created out of view.
    state.doc = { width: 8, height: 8 };
    life.documentChanged();
    expect(gl.made.length).toBe(1);
    life.intersection(false);
    promote();
    expect(life.backend.kind).toBe("webgl2");
  });

  it("keeps no reservation once back in view and refused for the budget at the gesture's end", () => {
    vi.useFakeTimers();
    const { life, gl, state, promote } = setup();
    life.intersection(true);
    vi.advanceTimersByTime(3000);
    expect(log).toEqual(["release webgl2 park"]);
    gl.budget = 0;
    state.busy = true;
    life.intersection(false);
    // The promotion is put off while the gesture lasts: the slot stays kept.
    promote();
    expect(log).not.toContain("unreserve");
    state.busy = false;
    promote();
    expect(life.backend.kind).toBe("canvas2d");
    expect(log).toContain("unreserve");
  });

  it("keeps its slot when it parks again before the promotion of its return ran", () => {
    vi.useFakeTimers();
    const { life, gl, promote } = setup();
    life.intersection(true);
    vi.advanceTimersByTime(3000);
    life.intersection(false);
    life.intersection(true);
    vi.advanceTimersByTime(3000);
    promote();
    expect(gl.made.length).toBe(1);
    expect(log).toEqual(["release webgl2 park"]);
    life.intersection(false);
    promote();
    expect(life.backend).toBe(gl.made[1]);
  });

  it("goes back to the GPU after a screen-size demotion only at the end of a gesture", () => {
    const { life, gl, state } = setup();
    const ctx = gl.made[0]!;
    ctx.maxScreen = 100;
    expect(life.screenResized()).toBe(true);
    expect(life.backend.kind).toBe("canvas2d");
    ctx.maxScreen = 4096;
    state.busy = true;
    expect(life.screenResized()).toBe(false);
    expect(life.backend.kind).toBe("canvas2d");
    state.busy = false;
    life.gestureEnded();
    expect(life.backend).toBe(ctx);
  });

  it("creates no context at mount for a spare it cannot adopt (another copy's, or one made unlike it)", () => {
    contextRegistry().spares = new Map([[{}, () => {}]]);
    const gl = webgl2();
    (gl.provider as GpuProvider<"webgl2", GpuBackend>).hasSpare = () => false;
    const { life, scheduled } = setup({ gl, deferred: true });
    expect(life.backend.kind).toBe("canvas2d");
    expect(gl.made.length).toBe(0);
    expect(scheduled()).toBe(true);
  });

  it("refused for software rendering at its first promotion, never asks again", () => {
    const gl = webgl2();
    let asked = 0;
    gl.provider.create = () => {
      asked++;
      throw new BackendRefused("webgl2", "caveat");
    };
    const { life } = setup({ gl });
    expect(life.backend.kind).toBe("canvas2d");
    life.documentChanged();
    expect(asked).toBe(1);
  });

  it("draws the Canvas 2D stand-in lean (no screen-sized caches) until the promotion, and with its caches when it stays", () => {
    const canvas = () => ({ getContext: () => ({}), addEventListener() {}, removeEventListener() {} }) as unknown as HTMLCanvasElement;
    const made: Canvas2DBackend[] = [];
    const canvas2d = () => {
      made.push(new Canvas2DBackend(canvas(), canvas));
      return made.at(-1)!;
    };
    const promoted = setup({ deferred: true, canvas2d });
    expect(made[0]!.lean).toBe(true);
    promoted.promote();
    expect(promoted.life.backend.kind).toBe("webgl2");

    const gl = webgl2();
    gl.provider.create = () => {
      throw new BackendRefused("webgl2", "caveat");
    };
    const refused = setup({ gl, deferred: true, canvas2d });
    expect(made[1]!.lean).toBe(true);
    refused.promote();
    expect(refused.life.backend).toBe(made[1]);
    expect(made[1]!.lean).toBe(false);

    // A gesture puts the promotion off: the stand-in draws its frames with its caches meanwhile.
    const gesture = setup({ deferred: true, canvas2d });
    const standIn = made.at(-1)!;
    gesture.state.busy = true;
    gesture.promote();
    expect([gesture.life.backend, standIn.lean, gesture.scheduled()]).toEqual([standIn, false, true]);
    gesture.state.busy = false;
    gesture.promote();
    expect(gesture.life.backend.kind).toBe("webgl2");
    // A Canvas 2D backend made later (a loss, a park, a screen too large) is never lean.
    expect(made.slice(2).every((b) => !b.lean)).toBe(true);
  });

  it("shows a screen too large for the GPU with Canvas 2D, and the GPU backend again once it fits", () => {
    const { life, gl } = setup();
    const ctx = gl.made[0]!;
    ctx.maxScreen = 100;
    expect(life.screenResized()).toBe(true);
    expect(life.backend.kind).toBe("canvas2d");
    expect(ctx.visible).toBe(false);
    ctx.maxScreen = 4096;
    expect(life.screenResized()).toBe(true);
    expect(life.backend).toBe(ctx);
  });

  it("falls back to Canvas 2D when the document no longer fits the GPU texture, and takes the GPU back once it fits", () => {
    const { life, gl, state } = setup();
    const ctx = gl.made[0]!;
    ctx.maxTexture = 16;
    state.doc = { width: 32, height: 8 };
    const draws = state.draws;
    life.documentChanged();
    expect(life.backend.kind).toBe("canvas2d");
    expect(state.adopted.at(-1)).toBe("canvas2d");
    expect(state.draws).toBeGreaterThan(draws); // the art is drawn by the stand-in
    expect(log).toEqual(["release webgl2 replaced"]);
    expect(life.gpu).toBe(null);
    state.doc = { width: 16, height: 16 };
    life.documentChanged();
    expect(life.backend.kind).toBe("webgl2");
    expect(life.backend).toBe(gl.made[1]);
  });

  it("keeps Canvas 2D after a too-large screen shrinks when the document does not fit the texture", () => {
    const { life, gl, state } = setup();
    const ctx = gl.made[0]!;
    ctx.maxScreen = 100;
    expect(life.screenResized()).toBe(true);
    expect(life.backend.kind).toBe("canvas2d");
    // The screen fits again, but the document is larger than the texture limit: no swap, nothing drawn.
    ctx.maxScreen = 4096;
    ctx.maxTexture = 16;
    state.doc = { width: 32, height: 32 };
    const draws = state.draws;
    expect(life.screenResized()).toBe(false);
    expect(life.backend.kind).toBe("canvas2d");
    expect(state.draws).toBe(draws);
    // Once the document fits, the GPU backend is back.
    state.doc = { width: 16, height: 16 };
    expect(life.screenResized()).toBe(true);
    expect(life.backend).toBe(ctx);
  });

  it("releases its GPU backend for removal when destroyed", () => {
    const { life } = setup();
    life.destroy();
    expect(log).toEqual(["unreserve", "release webgl2 remove"]);
  });
});
