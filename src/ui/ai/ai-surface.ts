/**
 * The Generate tool (docs/research/ai/ux-decision.md): the prompt in the
 * options bar, the ▾ popover (model, More actions, colors), the run states,
 * the result preview over the canvas, and Keep / Discard.
 *
 * Loaded by import() from workspace.ts the first time AI is used. The
 * workspace passes an AiHost with exactly what this module needs, the way the
 * host controller gets a ControllerHost.
 */
import type { Editor } from "../../editor/editor.js";
import type { Viewport } from "../viewport.js";
import type {
  AiActionInfo, AiCost, AiEditorOption, AiModelInfo, AiOptionInfo, AiOptions, AiProgress, AiProviderDefinition,
} from "../../ai/types.js";
import { AiRuntime, failureMessage, type AiRunHandle, type AiRunOutcome, type AiStartParams } from "../../ai/ai-runtime.js";
import { h, tip } from "../dom.js";
import { icon } from "../icons.js";
import { confirmNotice, openSetup } from "./ai-dialogs.js";
import { adoptAiStyles } from "./ai-styles.js";

type DialogAction = { label: string; primary?: boolean; danger?: boolean; run: (event: MouseEvent) => boolean | void | Promise<boolean | void> };
type DialogOptions = {
  focus?: (dialog: HTMLDialogElement) => HTMLElement | null | undefined; busy?: () => boolean;
  pendingFocus?: () => HTMLElement; onEscape?: () => boolean; onClose?: () => void;
};

/** What the workspace lends the AI surface. */
export interface AiHost {
  readonly editor: Editor;
  readonly viewport: Viewport;
  readonly root: ShadowRoot;
  readonly app: HTMLElement;
  readonly stage: HTMLElement;
  readonly option: AiEditorOption;
  notify(message: string, tone?: "info" | "error"): void;
  announce(message: string): void;
  dialog(title: string, body: HTMLElement, actions: DialogAction[], options?: DialogOptions): HTMLDialogElement;
  popover(anchor: HTMLElement, content: HTMLElement, where?: "below" | "above"): void;
  closePopover(): void;
  describe(scope: ParentNode): void;
  /** Rebuild the options bar and rail state. */
  render(): void;
  layout(): void;
  /** The Generate rail button, when built. */
  rail(): HTMLElement | null;
  /** Show or hide the Generate tool; `select` also makes it the current tool. */
  setShown(on: boolean, select: boolean): void;
}

export interface AiSurface {
  /** The options bar (`full` false) or the ▾ popover (`full` true) while Generate is the tool. */
  fill(o: HTMLElement, full: boolean): void;
  /** Canvas keys while Generate is the tool; true when handled. */
  key(ev: KeyboardEvent): boolean;
  /** Generate became (or stopped being) the current tool. */
  activate(on: boolean): void;
  /** The "AI providers" dialog. */
  setup(): void;
  destroy(): void;
}

/**
 * The Workspace members the surface reaches. Workspace keeps them private and
 * passes itself, so the eager hook stays a single call; the names here must
 * match Workspace's (the e2e suite drives every one of them).
 */
interface AiWorkspace {
  readonly editor: Editor;
  readonly viewport: Viewport;
  readonly root: ShadowRoot;
  readonly app: HTMLElement;
  readonly els: { readonly stage: HTMLElement; readonly rail: HTMLElement };
  readonly aiOpt: AiEditorOption;
  lastOptionsKey: string;
  notify(message: string, tone?: "info" | "error"): void;
  announce(message: string): void;
  dialog(title: string, body: HTMLElement, actions: DialogAction[], options?: DialogOptions): HTMLDialogElement;
  openPopover(anchor: HTMLElement, content: HTMLElement, where?: "below" | "above"): void;
  closePopover(): void;
  describeTips(scope: ParentNode): void;
  queueRender(): void;
  layoutChrome(): void;
  showAi(on: boolean, select: boolean): void;
}

export function createAiSurface(workspace: object): AiSurface {
  const w = workspace as AiWorkspace;
  return new Surface({
    editor: w.editor, viewport: w.viewport, root: w.root, app: w.app, stage: w.els.stage, option: w.aiOpt,
    notify: (m, t) => w.notify(m, t),
    announce: (m) => w.announce(m),
    dialog: (title, body, actions, options) => w.dialog(title, body, actions, options),
    popover: (anchor, content, where) => w.openPopover(anchor, content, where),
    closePopover: () => w.closePopover(),
    describe: (scope) => w.describeTips(scope),
    render: () => {
      w.lastOptionsKey = "";
      w.queueRender();
    },
    layout: () => w.layoutChrome(),
    rail: () => w.els.rail.querySelector<HTMLElement>('[data-tool="generate"]'),
    setShown: (on, select) => w.showAi(on, select),
  });
}

type Phase = "idle" | "running" | "results";
interface Choice { def: AiProviderDefinition; model: AiModelInfo }
interface Entry { outcome: AiRunOutcome; index: number }
interface Problem { text: string; detail?: string; fix?: "key" | "retry" | "console"; def: AiProviderDefinition }

/** Results kept for ‹ n of N › (the oldest drops off). */
const MAX_RESULTS = 8;

function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
}

function costText(cost: AiCost | undefined, def: AiProviderDefinition): string | null {
  if (!cost) return null;
  const parts: string[] = [];
  if (cost.usd !== undefined) parts.push(`${cost.estimated ? "about " : ""}$${cost.usd < 0.1 ? cost.usd.toFixed(3) : cost.usd.toFixed(2)}`);
  else if (cost.units) parts.push(`${cost.units.amount.toLocaleString("en-US")} ${cost.units.unit}`);
  if (!parts.length) return null;
  return `Last result: ${parts.join(" ")}, ${def.costLabel ?? cost.note ?? `billed by ${def.label}`}.`;
}

class Surface implements AiSurface {
  private readonly host: AiHost;
  private readonly ready: Promise<AiRuntime | null>;
  private runtime: AiRuntime | null = null;
  private options: AiOptions | null = null;
  private active = false;
  private phase: Phase = "idle";
  private catalog: Array<{ def: AiProviderDefinition; models: readonly AiModelInfo[] }> = [];
  private choice: Choice | null = null;
  private action: AiActionInfo | null = null;
  private values: Record<string, boolean | number | string> = {};
  private palette: "document" | "keep" = "document";
  private entries: Entry[] = [];
  private at = 0;
  private resultPrompt = "";
  private run: { handle: AiRunHandle; started: number; def: AiProviderDefinition; progress?: AiProgress } | null = null;
  private lastParams: AiStartParams | null = null;
  private problem: Problem | null = null;
  private hint: string | null = null;
  private lastCost: string | null = null;
  private moreOpen = false;
  private readonly accounts = new Map<string, string>();
  private timer = 0;
  private placeholderFrame = 0;
  private readonly disposers: Array<() => void> = [];
  private overlayOff: (() => void) | null = null;
  private previewCache: { raster: unknown; canvas: HTMLCanvasElement } | null = null;
  private pop: HTMLElement | null = null;
  /** The options bar has no room (tiny hosts): the bar itself leads the ▾ popover. */
  private barInPop = false;
  private activeOff: Array<() => void> = [];
  private destroyed = false;

  readonly bar: HTMLDivElement;
  readonly input: HTMLInputElement;
  private readonly rest: HTMLSpanElement;
  private readonly pill: HTMLDivElement;

  constructor(host: AiHost) {
    this.host = host;
    this.disposers.push(adoptAiStyles(host.root));
    this.input = h("input", {
      type: "text", class: "ai-prompt", "aria-label": "What to draw", autocomplete: "off", spellcheck: "true", maxlength: 1000, enterkeyhint: "go",
    });
    this.input.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" || ev.isComposing) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (this.phase === "results" && this.input.value.trim() === this.resultPrompt) this.keep();
      else void this.generate(false);
    });
    this.input.addEventListener("input", () => {
      if (this.hint) {
        this.hint = null;
        this.renderBar();
      }
    });
    this.rest = h("span", { class: "ai-rest" });
    this.bar = h("div", { class: "ai-bar" }, this.input, this.rest);
    this.pill = h("div", { class: "ai-pill", "aria-hidden": "true", hidden: true });
    host.stage.append(this.pill);
    this.disposers.push(() => this.pill.remove());
    // A different drawing makes results meaningless (the runtime also checks at Keep).
    this.disposers.push(host.editor.events.on("document", () => {
      if (!this.entries.length) return;
      this.clearResults();
      host.notify("The drawing changed, so the AI result was dropped.");
    }));
    // While a job runs or results wait, a drag must not move the box out from under them.
    const block = (ev: PointerEvent) => {
      if (!this.active || this.phase === "idle" || ev.button !== 0 || ev.pointerType === "touch" || host.editor.isHolding) return;
      if (!(ev.target as Element | null)?.matches?.("canvas")) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (this.phase === "results") this.flashPill();
    };
    host.stage.addEventListener("pointerdown", block, true);
    this.disposers.push(() => host.stage.removeEventListener("pointerdown", block, true));
    this.ready = this.init();
  }

  // ---------------------------------------------------------------- setup and catalog

  private async init(): Promise<AiRuntime | null> {
    try {
      const opt = this.host.option;
      const options = "load" in opt ? await opt.load() : opt;
      if (this.destroyed) return null;
      this.options = options;
      this.runtime = new AiRuntime({ editor: this.host.editor, options });
      this.palette = (await this.runtime.getPreference("palette").catch(() => null)) === "keep" ? "keep" : "document";
      await this.refresh();
      return this.runtime;
    } catch (e) {
      this.host.notify(`AI couldn't start. ${e instanceof Error ? e.message : String(e)}`, "error");
      return null;
    } finally {
      this.renderAll();
    }
  }

  /** Providers with a key (or the host's own), and the model to use. */
  private async refresh(): Promise<void> {
    const rt = this.runtime;
    if (!rt) return;
    const catalog: typeof this.catalog = [];
    for (const def of rt.definitions()) {
      if (!(await rt.hasKey(def).catch(() => false))) continue;
      const models = await rt.models(def).catch(() => [] as readonly AiModelInfo[]);
      if (models.length) catalog.push({ def, models });
    }
    this.catalog = catalog;
    const find = (pid?: string | null, mid?: string | null): Choice | null => {
      const entry = catalog.find((c) => c.def.id === pid);
      const model = entry?.models.find((m) => m.id === mid);
      return entry && model ? { def: entry.def, model } : null;
    };
    const saved = (await rt.getPreference("model").catch(() => null))?.split("/") ?? [];
    const first = catalog[0];
    this.choice = (this.choice && find(this.choice.def.id, this.choice.model.id))
      ?? find(saved[0], saved.slice(1).join("/"))
      ?? find(this.options?.defaultModel?.provider, this.options?.defaultModel?.model)
      ?? (first ? { def: first.def, model: first.models[0]! } : null);
    if (this.action && !this.choice?.model.actions?.some((a) => a.id === this.action!.id)) this.setAction(null);
  }

  setup(initial?: AiProviderDefinition): void {
    void this.ready.then((rt) => {
      if (!rt || !this.options) return;
      void openSetup({
        host: this.host, runtime: rt, options: this.options, accounts: this.accounts, initial,
        saved: async (def) => {
          const first = !this.catalog.length;
          await this.refresh();
          if (first || !this.choice || this.choice.def.id !== def.id) {
            const entry = this.catalog.find((c) => c.def.id === def.id);
            if (entry) this.choose({ def, model: entry.models[0]! });
          }
          this.host.closePopover();
          const wasShown = this.host.rail()?.hidden === false;
          this.host.setShown(true, true);
          if (!wasShown) {
            const button = this.host.rail();
            button?.classList.add("ai-reveal");
            button?.addEventListener("animationend", () => button.classList.remove("ai-reveal"), { once: true });
            this.host.notify("AI is ready. Generate is at the end of your tools (P).");
          }
          this.renderAll();
          // The dialog returns focus to its opener as it closes; the prompt takes it after.
          setTimeout(() => this.focusPrompt(), 0);
        },
        off: () => {
          this.stop();
          this.clearResults();
          this.catalog = [];
          this.choice = null;
          this.host.setShown(false, false);
          this.host.notify("AI is off. Edit › Generate with AI turns it on again.");
        },
      }).catch((e: unknown) => this.host.notify(e instanceof Error ? e.message : String(e), "error"));
    });
  }

  private get hostOnly(): boolean {
    const defs = this.runtime?.definitions() ?? [];
    return defs.length > 0 && defs.every((d) => d.auth === "host");
  }

  private choose(choice: Choice): void {
    this.choice = choice;
    if (this.action && !choice.model.actions?.some((a) => a.id === this.action!.id)) this.setAction(null);
    void this.runtime?.setPreference("model", `${choice.def.id}/${choice.model.id}`).catch(() => {});
    this.renderAll();
  }

  private setAction(action: AiActionInfo | null): void {
    this.action = action;
    this.values = {};
    for (const o of action?.options ?? []) if (o.default !== undefined) this.values[o.id] = o.default;
  }

  private get allowActions(): boolean {
    return this.options?.allow?.actions !== false;
  }

  // ---------------------------------------------------------------- tool lifecycle

  activate(on: boolean): void {
    if (this.active === on) return;
    this.active = on;
    for (const off of this.activeOff.splice(0)) off();
    if (on) {
      const ed = this.host.editor;
      const changed = () => this.queuePlaceholder();
      this.activeOff.push(ed.events.on("state", changed), ed.events.on("pixels", changed));
    }
    this.syncPreview();
    this.renderAll();
  }

  private focusPrompt(): void {
    if (!this.active || this.input.hidden || !this.input.isConnected) return;
    this.input.focus({ preventScroll: true });
    this.input.select();
  }

  key(ev: KeyboardEvent): boolean {
    if (this.phase === "results") {
      if (ev.key === "Enter") return this.keep(), true;
      if (ev.key === "Escape") return this.discard(), true;
      if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") return this.page(ev.key === "ArrowLeft" ? -1 : 1), true;
      return ev.key === "Delete" || ev.key === "Backspace" || ev.key.startsWith("Arrow");
    }
    if (this.phase === "running") {
      // Esc never stops a paid request; the box stays put while it runs.
      return ev.key === "Escape" || ev.key === "Enter" || ev.key === "Delete" || ev.key === "Backspace" || ev.key.startsWith("Arrow");
    }
    return false;
  }

  // ---------------------------------------------------------------- generate

  private promptMode(): "required" | "optional" | "none" {
    return this.action?.prompt ?? "required";
  }

  /** What is sent, for the notice ("the selection (24×18)"); null for a fresh picture from words alone. */
  private scopeText(params: AiStartParams): string | null {
    const t = this.runtime!.target(params.scope);
    const size = `${t.window.width}×${t.window.height}`;
    if (this.action?.input === "frames") return "the current layer in every frame";
    if (t.scope === "create" && this.action?.input !== "image") return null;
    return t.scope === "selection" ? `the selection (${size})` : `the whole picture (${size})`;
  }

  private async generate(again: boolean): Promise<void> {
    if (this.phase === "running") return;
    const rt = await this.ready;
    if (!rt || this.destroyed) return;
    const choice = this.choice;
    if (!choice) return this.setup();
    const prompt = this.input.value.trim();
    if (!again && !prompt && this.promptMode() === "required") {
      this.hint = "Describe what you want first.";
      this.renderBar();
      this.input.focus();
      return;
    }
    const params: AiStartParams = again && this.lastParams ? this.lastParams : {
      provider: choice.def, model: choice.model, prompt: this.promptMode() === "none" ? "" : prompt, palette: this.palette,
      ...(this.action && { action: this.action, options: { ...this.values } }),
    };
    const refused = rt.check(params);
    if (refused) return this.fail(refused, params);
    if (await rt.needsNotice(params.provider)) {
      if (!(await confirmNotice(this.host, this.options!, params.provider, this.scopeText(params)))) return;
      await rt.acceptNotice(params.provider);
      if (this.phase !== "idle" && this.phase !== "results") return;
    }
    this.problem = null;
    this.hint = null;
    this.lastParams = params;
    let handle: AiRunHandle;
    try {
      handle = rt.start(params, (p) => {
        if (!this.run) return;
        const was = this.run.progress?.queuePosition;
        this.run.progress = p;
        if (p.queuePosition && p.queuePosition !== was) this.host.announce(`${ordinal(p.queuePosition)} in line`);
        this.renderBar();
      });
    } catch (e) {
      return this.fail(e, params);
    }
    const run = this.run = { handle, started: performance.now(), def: params.provider };
    this.phase = "running";
    this.timer = window.setInterval(() => this.renderBar(), 1000);
    this.host.announce(`Generating with ${params.provider.label}`);
    this.renderAll();
    try {
      const outcome = await handle.done;
      if (this.run !== run || this.destroyed) return;
      const added = outcome.output === "frames" ? [{ outcome, index: 0 }] : outcome.candidates.map((_, index) => ({ outcome, index }));
      this.entries = [...this.entries, ...added].slice(-MAX_RESULTS);
      this.at = this.entries.length - added.length;
      this.resultPrompt = params.prompt;
      this.lastCost = costText(outcome.cost, params.provider);
      this.phase = "results";
      const warnings = outcome.warnings.map((w) => w.message).filter(Boolean);
      if (warnings.length) this.host.notify(warnings.join(" "));
      this.host.announce(this.active ? `Result ${this.at + 1} of ${this.entries.length}. Enter keeps it, Escape discards.` : "AI result ready");
    } catch (e) {
      if (this.run !== run || this.destroyed) return;
      const f = e as { code?: string; message?: string };
      this.phase = this.entries.length ? "results" : "idle";
      if (f?.code === "cancelled") this.host.notify(failureMessage({ code: "cancelled", message: f.message }, params.provider.label));
      else if (f?.code === "stale") {
        this.clearResults();
        this.host.notify(f.message || "The drawing changed, so the AI result was dropped.");
      } else this.fail(e, params);
    } finally {
      if (this.run === run) {
        this.run = null;
        clearInterval(this.timer);
        if (this.phase === "running") this.phase = this.entries.length ? "results" : "idle";
        this.syncPreview();
        this.renderAll();
        if (this.phase === "results" && this.active && !this.root().activeElement) this.host.stage.querySelector("canvas")?.focus({ preventScroll: true });
      }
    }
  }

  private root(): ShadowRoot {
    return this.host.root;
  }

  private fail(e: unknown, params: AiStartParams): void {
    const f = (e && typeof e === "object" ? e : { code: "unavailable", message: String(e) }) as { code?: string; message?: string; retryAfterMs?: number; detail?: string };
    const model = params.action ?? params.model;
    const limit = params.model.editLimits ?? params.model.limits;
    // Runtime failures already carry the plain §10 message; anything else gets one here.
    const text = f.message || failureMessage({ code: f.code ?? "unavailable", retryAfterMs: f.retryAfterMs },
      params.provider.label, { model: model.label, ...(limit && { limit: { width: limit.maxWidth, height: limit.maxHeight } }) });
    const fix = f.code === "auth" ? "key" as const
      : f.code === "quota" && params.provider.links?.console ? "console" as const
      : ["rate-limit", "network", "timeout", "unavailable", "bad-response"].includes(f.code ?? "") ? "retry" as const : undefined;
    this.problem = { text, detail: f.detail, fix, def: params.provider };
    if (this.phase === "results") this.host.notify(text, "error");
    this.host.announce(text);
    this.renderAll();
  }

  private stop(): void {
    this.run?.handle.stop();
  }

  private page(step: number): void {
    if (!this.entries.length) return;
    this.at = (this.at + step + this.entries.length) % this.entries.length;
    this.host.announce(`Result ${this.at + 1} of ${this.entries.length}`);
    this.syncPreview();
    this.renderBar();
  }

  private keep(): void {
    const e = this.entries[this.at];
    const rt = this.runtime;
    if (!e || !rt || this.phase !== "results") return;
    const r = rt.commit(e.outcome, e.index, e.outcome.output === "frames" ? "frames" : undefined);
    if (!r.ok) {
      if (r.code === "stale") this.clearResults();
      this.host.notify(r.message, r.code === "stale" ? "info" : "error");
      return;
    }
    this.clearResults();
    this.host.announce(r.label);
    this.focusPrompt();
  }

  private discard(): void {
    if (this.phase !== "results") return;
    this.clearResults();
    this.host.announce("Results discarded");
  }

  private clearResults(): void {
    this.entries = [];
    this.at = 0;
    this.previewCache = null;
    if (this.phase === "results") this.phase = "idle";
    this.syncPreview();
    this.renderAll();
  }

  private async setPalette(palette: "document" | "keep"): Promise<void> {
    if (this.palette === palette) return;
    this.palette = palette;
    if (this.lastParams) this.lastParams = { ...this.lastParams, palette };
    void this.runtime?.setPreference("palette", palette === "keep" ? "keep" : null).catch(() => {});
    this.renderAll();
    const rt = this.runtime;
    if (!rt || !this.entries.length) return;
    // The results on screen are re-processed here, with no new request.
    const done = new Map<AiRunOutcome, Promise<AiRunOutcome>>();
    for (const e of this.entries) if (!done.has(e.outcome)) done.set(e.outcome, rt.repalette(e.outcome, palette));
    try {
      const next = new Map<AiRunOutcome, AiRunOutcome>();
      for (const [from, p] of done) next.set(from, await p);
      if (this.palette !== palette) return;
      this.entries = this.entries.map((e) => ({ outcome: next.get(e.outcome) ?? e.outcome, index: e.index }));
      this.previewCache = null;
      this.syncPreview();
    } catch (e) {
      this.host.notify(e instanceof Error ? e.message : String(e), "error");
    }
  }

  // ---------------------------------------------------------------- preview over the canvas

  private syncPreview(): void {
    const show = this.active && this.phase === "results" && !!this.entries[this.at];
    if (show && !this.overlayOff) this.overlayOff = this.host.viewport.addOverlay({ order: 40, seq: 0, render: (v) => this.drawPreview(v) });
    else if (!show && this.overlayOff) {
      this.overlayOff();
      this.overlayOff = null;
    } else if (show) this.host.viewport.request();
    this.syncPill();
    this.syncRail();
  }

  private drawPreview(v: { ctx: CanvasRenderingContext2D; zoom: number; panX: number; panY: number }): void {
    const e = this.entries[this.at];
    if (!e) return;
    const raster = e.outcome.candidates[e.index]?.raster;
    if (!raster) return;
    if (this.previewCache?.raster !== raster) {
      const canvas = document.createElement("canvas");
      canvas.width = raster.width;
      canvas.height = raster.height;
      canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(raster.data), raster.width, raster.height), 0, 0);
      this.previewCache = { raster, canvas };
    }
    const w = e.outcome.target.window;
    v.ctx.imageSmoothingEnabled = false;
    v.ctx.drawImage(this.previewCache.canvas, v.panX + w.x * v.zoom, v.panY + w.y * v.zoom, raster.width * v.zoom, raster.height * v.zoom);
  }

  private syncPill(): void {
    const text = !this.active ? null
      : this.phase === "results" ? "Enter to keep · Esc to discard"
      : this.phase === "idle" && this.choice && !this.host.editor.selection ? "Drag to choose where"
      : null;
    this.pill.hidden = !text;
    if (text && this.pill.textContent !== text) this.pill.textContent = text;
  }

  private flashPill(): void {
    this.pill.classList.remove("ai-flash");
    void this.pill.offsetWidth;
    this.pill.classList.add("ai-flash");
  }

  /** A progress ring while a job runs, then a dot while a result waits elsewhere. */
  private syncRail(): void {
    const b = this.host.rail();
    if (!b) return;
    if (!b.querySelector(".ai-badge")) b.append(h("span", { class: "ai-badge", "aria-hidden": "true" }));
    const state = this.phase === "running" ? "running" : this.phase === "results" && !this.active ? "ready" : null;
    if (state) b.dataset.aiState = state;
    else delete b.dataset.aiState;
    b.setAttribute("aria-label", state === "running" ? "Generate (working)" : state === "ready" ? "Generate (result ready)" : "Generate");
  }

  private queuePlaceholder(): void {
    if (this.placeholderFrame) return;
    this.placeholderFrame = requestAnimationFrame(() => {
      this.placeholderFrame = 0;
      this.syncPlaceholder();
      this.syncPill();
    });
  }

  private syncPlaceholder(): void {
    let text = this.action?.promptHint;
    if (!text && this.runtime) {
      try {
        const t = this.runtime.target();
        text = t.selection ? "Describe what goes in the box" : t.scope === "create" ? "Describe what to draw" : "Describe a change to the whole picture";
      } catch {
        text = "Describe what to draw";
      }
    }
    text ??= "Describe what to draw";
    if (this.promptMode() === "optional" && !/optional/i.test(text)) text += " (optional)";
    if (this.input.placeholder !== text) this.input.placeholder = text;
  }

  // ---------------------------------------------------------------- the bar

  fill(o: HTMLElement, full: boolean): void {
    if (full) {
      this.barInPop = !this.host.app.querySelector<HTMLElement>(".bar.ctx")?.offsetWidth;
      this.pop = h("div", { class: "ai-pop" });
      o.replaceChildren(this.pop);
      this.renderPop();
      return;
    }
    const keep = this.root().activeElement === this.input;
    if (this.bar.parentElement !== o || o.childElementCount !== 1) o.replaceChildren(this.bar);
    if (keep && this.root().activeElement !== this.input) this.input.focus({ preventScroll: true });
    this.renderBar();
  }

  private renderAll(): void {
    this.renderBar();
    if (this.pop?.isConnected) this.renderPop();
    this.syncPill();
    this.syncRail();
  }

  private button(label: string, cls: string, run: () => void, extra: Record<string, string> = {}): HTMLButtonElement {
    return h("button", { type: "button", class: cls, onclick: run, ...extra }, label);
  }

  private renderBar(): void {
    const rt = this.runtime;
    const phase = this.phase;
    const choice = this.choice;
    const loaded = !!rt;
    const noKey = loaded && !choice;
    const mode = this.promptMode();
    this.input.hidden = noKey || mode === "none";
    this.input.readOnly = phase === "running";
    this.bar.dataset.phase = noKey ? "nokey" : phase;
    this.syncPlaceholder();
    const parts: Array<HTMLElement | null> = [];
    const status = (text: string, cls = "", lead?: HTMLElement) => h("span", { class: `ai-status ${cls}`.trim(), title: text }, lead ?? null, h("span", {}, text));
    const verb = this.action?.label ?? "Generate";
    const go = () => {
      const b = h("button", { type: "button", class: "primary ai-go", "aria-label": verb, onclick: () => void this.generate(false), html: icon("up") }, h("span", { class: "ai-label" }, verb));
      b.dataset.tip = tip(verb, "Enter", this.costLine());
      return b;
    };
    const chip = () => {
      if (!choice) return null;
      const b = h("button", { type: "button", class: "dropdown-trigger ai-chip", "aria-haspopup": "dialog", "aria-expanded": "false",
        "aria-label": `Model: ${choice.def.label} ${choice.model.label}` },
        h("span", { class: "dropdown-content" }, choice.def.label), h("span", { class: "dropdown-chevron", "aria-hidden": "true", html: icon("chevronDown") }));
      b.dataset.tip = tip(choice.def.label, undefined, `${choice.model.label} · ${choice.def.costLabel ?? `billed by ${choice.def.label}`}`);
      b.addEventListener("click", () => {
        if (b.getAttribute("aria-expanded") === "true") return this.host.closePopover();
        const box = h("div", { class: "options-pop", role: "dialog", "aria-label": "Generate options", tabindex: -1 });
        this.fill(box, true);
        this.host.popover(b, box, "below");
        b.setAttribute("aria-expanded", "true");
        const watch = new MutationObserver(() => {
          if (box.isConnected) return;
          b.setAttribute("aria-expanded", "false");
          watch.disconnect();
        });
        watch.observe(this.host.app, { childList: true });
      });
      return b;
    };
    const deselect = () => this.host.editor.selection && phase === "idle"
      ? h("button", { type: "button", class: "icon ai-deselect", "aria-label": "Deselect", "data-tip": tip("Deselect", "Esc"), html: icon("close"), onclick: () => this.host.editor.deselect() })
      : null;
    if (!loaded) parts.push(status("Getting ready…", "", h("span", { class: "ai-spin", "aria-hidden": "true" })));
    else if (noKey) {
      parts.push(status(this.hostOnly ? "AI isn't available right now." : "Add a key to start."));
      if (!this.hostOnly) parts.push(this.button("Add key", "primary", () => this.setup()));
    } else if (phase === "running") {
      const run = this.run;
      const seconds = run ? Math.floor((performance.now() - run.started) / 1000) : 0;
      const p = run?.progress;
      const text = p?.stage === "queued" && p.queuePosition ? `${ordinal(p.queuePosition)} in line · ${seconds} s`
        : p?.stage === "queued" ? `Waiting in line… ${seconds} s`
        : p?.fraction !== undefined ? `Drawing… ${Math.round(p.fraction * 100)}%`
        : p?.stage === "sending" && seconds < 1 ? "Sending…"
        : `Drawing… ${seconds} s`;
      parts.push(status(text, "", h("span", { class: "ai-spin", "aria-hidden": "true" })));
      parts.push(this.button("Stop", "secondary ai-stop", () => this.stop()));
    } else if (phase === "results") {
      const n = this.entries.length;
      const e = this.entries[this.at];
      const frames = e?.outcome.output === "frames" ? e.outcome.candidates.length : 0;
      parts.push(h("span", { class: "ai-nav", role: "group", "aria-label": "Results" },
        h("button", { type: "button", class: "icon ai-prev", "aria-label": "Previous result", "data-tip": tip("Previous result", "←"), html: icon("chevronDown"), disabled: n < 2, onclick: () => this.page(-1) }),
        h("span", { class: "ai-count", "aria-live": "polite" }, frames ? `${frames} frames` : `${this.at + 1} of ${n}`),
        h("button", { type: "button", class: "icon ai-next", "aria-label": "Next result", "data-tip": tip("Next result", "→"), html: icon("chevronDown"), disabled: n < 2, onclick: () => this.page(1) })));
      const again = h("button", { type: "button", class: "ai-plain ai-again", "aria-label": "Try again", "data-tip": tip("Try again", undefined, "Ask for another result with the same words"), onclick: () => void this.generate(true), html: icon("rotate") }, h("span", { class: "ai-label" }, "Try again"));
      parts.push(again);
      parts.push(this.button("Discard", "ai-plain ai-discard", () => this.discard(), { "data-tip": tip("Discard", "Esc") }));
      parts.push(this.button(frames ? "Add frames" : "Keep", "primary ai-keep", () => this.keep(), { "data-tip": tip(frames ? "Add frames" : "Keep", "Enter") }));
    } else {
      const p = this.problem;
      if (this.hint) parts.push(status(this.hint));
      else if (p) {
        parts.push(status(p.text, "ai-error", h("span", { html: icon("help"), "aria-hidden": "true" })));
        if (p.fix === "key") parts.push(this.button("Fix key", "ai-plain", () => this.setup(p.def)));
        else if (p.fix === "console") parts.push(h("a", { class: "ai-plain", href: p.def.links!.console!, target: "_blank", rel: "noopener noreferrer" }, `Open ${p.def.label}`));
        if (p.detail) parts.push(this.button("Details", "ai-plain", () => this.showDetails(p)));
      }
      if (this.palette === "keep") {
        parts.push(h("button", { type: "button", class: "toggle ai-own", "aria-pressed": "true", "aria-label": "Its own colors",
          "data-tip": tip("Its own colors", undefined, "Results keep their colors. Press to use your palette."),
          onclick: () => void this.setPalette("document") }, h("span", { html: icon("palette") }), h("span", { class: "label-text" }, "Own colors")));
      }
      parts.push(chip(), go(), deselect());
    }
    this.rest.replaceChildren(...parts.filter((x): x is HTMLElement => !!x));
    this.host.describe(this.bar);
    this.host.layout();
  }

  private costLine(): string {
    const c = this.choice;
    if (!c) return "";
    return c.def.costLabel ?? this.action?.costHint ?? c.model.costHint ?? `Billed by ${c.def.label}`;
  }

  private showDetails(p: Problem): void {
    this.host.dialog("Details", h("p", { style: "margin:0;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text" }, p.detail ?? ""), [{ label: "Close", primary: true, run: () => {} }]);
  }

  // ---------------------------------------------------------------- the ▾ popover

  private renderPop(): void {
    const pop = this.pop;
    if (!pop) return;
    const focusedLabel = (this.root().activeElement as HTMLElement | null)?.getAttribute("aria-label");
    const rt = this.runtime;
    const out: Array<HTMLElement | null> = [h("span", { class: "tool-name" }, "Generate")];
    const radio = (label: string, checked: boolean, about: string | undefined, facts: string | undefined, run: () => void) =>
      h("button", { type: "button", class: "ai-row", role: "radio", "aria-checked": String(checked), "aria-label": label, onclick: run },
        h("span", { class: "ai-row-text" }, h("span", { class: "ai-row-label" }, label),
          about ? h("span", { class: "ai-row-about" }, about) : null, facts ? h("span", { class: "ai-row-facts" }, facts) : null),
        h("span", { class: "ai-check", html: icon("check") }));
    if (!rt) out.push(h("p", { class: "ai-note" }, "Getting ready…"));
    else if (!this.catalog.length) out.push(h("p", { class: "ai-note" }, this.hostOnly ? "AI isn't available right now." : "Add a key to start."));
    else {
      out.push(h("div", { class: "ai-section", id: "ai-models" }, "Model"));
      const group = h("div", { role: "radiogroup", "aria-labelledby": "ai-models", class: "ai-pop" });
      for (const { def, models } of this.catalog) {
        if (this.catalog.length > 1) group.append(h("div", { class: "ai-group", "aria-hidden": "true" }, def.label));
        for (const m of models) {
          const facts = [m.output === "pixel" ? "Pixel-native" : "Converted to pixels", m.edit !== "none" ? "edits a selection" : null,
            def.costLabel ?? m.costHint ?? `billed by ${def.label}`].filter(Boolean).join(" · ");
          group.append(radio(this.catalog.length > 1 ? `${def.label} · ${m.label}` : m.label, this.choice?.def === def && this.choice.model === m, m.description, facts,
            () => this.choose({ def, model: m })));
        }
      }
      out.push(group);
      const actions = this.allowActions ? this.choice?.model.actions ?? [] : [];
      if (actions.length) {
        // More stays folded until asked for: the common case is just a description.
        const open = this.moreOpen || !!this.action;
        out.push(h("hr", { class: "ai-sep" }), h("button", { type: "button", class: "ai-more", id: "ai-more", "aria-expanded": String(open),
          onclick: () => { this.moreOpen = !open; if (open) this.pickAction(null); else this.renderPop(); } },
          h("span", { class: "ai-row-text" }, h("span", { class: "ai-row-label", id: "ai-more-label" }, "More"),
            open ? null : h("span", { class: "ai-row-about" }, actions.slice(0, 3).map((a) => a.label).join(", ") + (actions.length > 3 ? "…" : ""))),
          h("span", { class: "ai-more-chevron", html: icon("chevronDown") })));
      }
      if (actions.length && (this.moreOpen || this.action)) {
        const list = h("div", { role: "radiogroup", "aria-labelledby": "ai-more-label", class: "ai-pop" });
        list.append(radio("Draw from words", !this.action, "Describe something and AI draws it", undefined, () => this.pickAction(null)));
        for (const a of actions) {
          list.append(radio(a.label, this.action?.id === a.id, a.description, a.output === "frames" ? "Adds frames" : a.costHint, () => this.pickAction(a)));
          if (this.action?.id === a.id && a.options?.length) list.append(this.optionControls(a.options));
        }
        out.push(list);
      }
      out.push(h("hr", { class: "ai-sep" }));
      out.push(h("div", { class: "op-row" }, h("span", { class: "op-label" }, "Colors"), h("span", { class: "op-ctl" },
        h("div", { class: "seg", role: "radiogroup", "aria-label": "Colors" },
          ...([["document", "My palette", "Snap results to your palette"], ["keep", "Its own colors", "Keep the colors the AI chose"]] as const).map(([value, text, about]) =>
            h("button", { type: "button", role: "radio", "aria-checked": String(this.palette === value), "aria-label": text, "data-tip": tip(text, undefined, about),
              onclick: () => void this.setPalette(value) }, text))))));
      out.push(h("p", { class: "ai-note" }, this.palette === "document" ? "Uses only colors in your palette." : "Keeps up to 16 of its own colors. Your palette stays the same."));
      if (this.lastCost) out.push(h("p", { class: "ai-note" }, this.lastCost));
    }
    if (rt && !this.hostOnly) {
      out.push(h("hr", { class: "ai-sep" }), h("button", { type: "button", class: "op-act", "aria-label": "AI providers…", onclick: () => this.setup() },
        h("span", { html: icon("sliders") }), h("span", {}, "AI providers…")));
    }
    if (this.barInPop) out.splice(1, 0, this.bar);
    pop.replaceChildren(...out.filter((x): x is HTMLElement => !!x));
    this.host.describe(pop);
    if (focusedLabel) [...pop.querySelectorAll<HTMLElement>("[aria-label]")].find((el) => el.getAttribute("aria-label") === focusedLabel)?.focus();
  }

  private pickAction(a: AiActionInfo | null): void {
    this.setAction(a);
    this.lastParams = null;
    this.renderAll();
    this.queuePlaceholder();
  }

  private optionControls(list: readonly AiOptionInfo[]): HTMLElement {
    const box = h("div", { class: "ai-opts" });
    for (const o of list) {
      const value = this.values[o.id] ?? o.default;
      const set = (v: boolean | number | string) => {
        this.values[o.id] = v;
        this.lastParams = null;
      };
      if (o.type === "boolean") {
        const on = value === true;
        box.append(h("button", { type: "button", class: "op-switch", role: "switch", "aria-checked": String(on), "aria-label": o.label,
          onclick: () => (set(!on), this.renderPop()) },
          h("span", { class: "op-text" }, h("span", { class: "op-label" }, o.label), o.hint ? h("span", { class: "op-about" }, o.hint) : null),
          h("span", { class: "sw", "aria-hidden": "true" })));
        continue;
      }
      let control: HTMLElement;
      if (o.type === "choice" && o.choices) {
        if (o.choices.length <= 3) {
          control = h("div", { class: "seg", role: "radiogroup", "aria-label": o.label }, ...o.choices.map((c) =>
            h("button", { type: "button", role: "radio", "aria-checked": String(c.value === value), "aria-label": c.label, onclick: () => (set(c.value), this.renderPop()) }, c.label)));
        } else {
          const select = h("select", { "aria-label": o.label }, ...o.choices.map((c) => h("option", { value: c.value, selected: c.value === value }, c.label)));
          select.addEventListener("change", () => set(select.value));
          control = h("span", { class: "select-box" }, select, h("span", { class: "dropdown-chevron", "aria-hidden": "true", html: icon("chevronDown") }));
        }
      } else {
        const input = h("input", { type: o.type === "number" ? "number" : "text", "aria-label": o.label, value: value === undefined ? "" : String(value),
          min: o.min, max: o.max, step: o.step });
        input.addEventListener("change", () => {
          if (o.type !== "number") return set(input.value);
          const n = Number(input.value);
          if (Number.isFinite(n)) set(Math.min(o.max ?? n, Math.max(o.min ?? n, n)));
        });
        control = input;
      }
      box.append(h("div", { class: "op-row" }, h("span", { class: "op-label" }, o.label), h("span", { class: "op-ctl" }, control)));
      if (o.hint) box.append(h("div", { class: "ai-opt-hint" }, o.hint));
    }
    return box;
  }

  destroy(): void {
    this.destroyed = true;
    clearInterval(this.timer);
    cancelAnimationFrame(this.placeholderFrame);
    for (const off of this.activeOff.splice(0)) off();
    this.overlayOff?.();
    this.overlayOff = null;
    this.run = null;
    // Aborts running jobs (PixelLab gets its DELETE) and drops connected providers and keys.
    this.runtime?.destroy();
    for (const d of this.disposers.splice(0)) d();
    const b = this.host.rail();
    b?.querySelector(".ai-badge")?.remove();
    if (b) delete b.dataset.aiState;
  }
}
