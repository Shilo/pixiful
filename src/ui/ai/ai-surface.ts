/**
 * The Generate tool (docs/research/ai/ux-decision.md): the prompt in the
 * options bar, the ▾ popover (model, More actions, colors), the run states,
 * the result preview over the canvas, and Keep / Discard.
 *
 * Loaded by import() from workspace.ts the first time AI is used. The
 * workspace builds an AiHost with exactly what this module needs, the way the
 * host controller gets a ControllerHost, so a rename fails to compile.
 */
import type { Editor } from "../../editor/editor.js";
import type { Viewport } from "../viewport.js";
import type {
  AiActionInfo, AiCost, AiEditorOption, AiModelInfo, AiOptionInfo, AiOptions, AiProgress, AiProviderDefinition, AiScope,
} from "../../ai/types.js";
import { AiRuntime, failureMessage, type AiRunHandle, type AiRunOutcome, type AiStartParams } from "../../ai/ai-runtime.js";
import { h, tip } from "../dom.js";
import { Toast } from "../toast.js";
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
  /** The toast lane. */
  readonly feedback: HTMLElement;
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
  /** Re-place the toast lane after its content changed. */
  layoutFeedback(): void;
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
  /** Setup from Edit › Generate with AI… or P: the "Generate with AI" dialog. */
  setup(): void;
  destroy(): void;
}

export function createAiSurface(host: AiHost): AiSurface {
  return new Surface(host);
}

type Phase = "idle" | "running" | "results";
interface Choice { def: AiProviderDefinition; model: AiModelInfo }
interface Entry { outcome: AiRunOutcome; index: number }
interface Problem { text: string; detail?: string; fix?: "key" | "retry" | "console"; def: AiProviderDefinition }

/** Lucide triangle-alert: a failure is not a question, so not the help icon. */
const WARN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>';
/** How long "Drag to choose where" shows after the tool is first picked. */
const HINT_MS = 5000;

/** The More list, grouped by what an action does (labels and ids come from the provider). */
const GROUPS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["Fix", ["remove-background", "clean-up", "reduce-colors", "pixelate", "unzoom"]],
  ["Redraw", ["rotate", "resize", "match-style"]],
  ["Frames", ["animate", "rotations", "edit-frames"]],
];

function actionGroup(a: AiActionInfo): string {
  return GROUPS.find(([, ids]) => ids.includes(a.id))?.[0] ?? (a.output === "frames" || a.input === "frames" ? "Frames" : "Redraw");
}

/** Results kept for ‹ n of N › (the oldest drops off). */
const MAX_RESULTS = 64;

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
  /** Every model but each provider's first (recommended) one, folded. */
  private otherOpen = false;
  /** Frame results: the frame shown when stepping, and whether they loop. */
  private frameAt = 0;
  private playing = false;
  private loopTimer = 0;
  private offerToast: Toast | null = null;
  /** The phase the bar last showed (the popover closes as a run starts). */
  private shownPhase: Phase = "idle";
  private barWatch: ResizeObserver | null = null;
  /** The model's own settings (style, view…), folded under Options in the popover. */
  private modelValues: Record<string, boolean | number | string> = {};
  private optionsOpen = false;
  /** Providers with a key that failed to load, and why. */
  private broken: Array<{ def: AiProviderDefinition; text: string }> = [];
  /** The last discarded results, until Undo or the next run. */
  private discarded: { entries: Entry[]; at: number; resultPrompt: string } | null = null;
  private hideOffer: (() => void) | null = null;
  private dragHintUntil = -1;
  private placeholderTimer = 0;
  private watch: MutationObserver | null = null;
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
  private starting = false;

  readonly bar: HTMLDivElement;
  readonly input: HTMLInputElement;
  /** The picked More action, as a chip before the prompt; × goes back to Draw from words. */
  private readonly act: HTMLSpanElement;
  private readonly rest: HTMLSpanElement;
  private readonly pill: HTMLDivElement;

  constructor(host: AiHost) {
    this.host = host;
    this.disposers.push(adoptAiStyles(host.root));
    this.input = h("input", {
      type: "text", class: "ai-prompt", "aria-label": "What to draw", autocomplete: "off", spellcheck: "true", maxlength: 1000, enterkeyhint: "go",
    });
    this.input.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && this.phase === "results") {
        // Leave the field for the canvas, where Esc (again) discards and Enter keeps.
        ev.preventDefault();
        ev.stopPropagation();
        this.host.stage.querySelector("canvas")?.focus({ preventScroll: true });
        return;
      }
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
    this.act = h("span", { class: "ai-act", role: "group", hidden: true });
    this.bar = h("div", { class: "ai-bar" }, this.act, this.input, this.rest);
    this.pill = h("div", { class: "ai-pill", "aria-hidden": "true", hidden: true });
    host.stage.append(this.pill);
    this.disposers.push(() => this.pill.remove());
    // A different drawing makes results meaningless (the runtime also checks at Keep).
    this.disposers.push(host.editor.events.on("document", () => {
      this.forgetDiscarded();
      if (!this.entries.length) return;
      this.clearResults();
      host.notify("The drawing changed, so the AI result was dropped.");
    }));
    // While a job runs or results wait, no press (mouse, pen or touch) may move the box out from under
    // them. The canvas still takes focus, so Enter and Esc work at once; pinch and panning still work.
    host.viewport.inertInput = () => {
      if (!this.active || this.phase === "idle" || host.editor.isHolding) return false;
      if (this.phase === "results") this.flashPill();
      return true;
    };
    this.disposers.push(() => void (host.viewport.inertInput = null));
    this.ready = this.init();
  }

  // ---------------------------------------------------------------- setup and catalog

  private async init(): Promise<AiRuntime | null> {
    try {
      const opt = this.host.option;
      // The loader form: no providers, a load function.
      const options = !opt.providers && typeof opt.load === "function" ? await opt.load() : (opt as AiOptions);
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
    // Every provider at once: one slow or failing service never holds up the others.
    const loaded = await Promise.all(rt.definitions().map(async (def) => {
      if (!(await rt.hasKey(def).catch(() => false))) return null;
      try {
        const models = await rt.models(def);
        return models.length ? { def, models } : { def, text: `${def.label} has no models available right now.` };
      } catch (e) {
        const f = e as { code?: string; message?: string };
        return { def, text: f?.message || failureMessage({ code: f?.code ?? "unavailable" }, def.label) };
      }
    }));
    const catalog = loaded.filter((x): x is { def: AiProviderDefinition; models: readonly AiModelInfo[] } => !!x && "models" in x);
    this.broken = loaded.filter((x): x is { def: AiProviderDefinition; text: string } => !!x && "text" in x);
    this.catalog = catalog;
    const find = (pid?: string | null, mid?: string | null): Choice | null => {
      const entry = catalog.find((c) => c.def.id === pid);
      const model = entry?.models.find((m) => m.id === mid);
      return entry && model ? { def: entry.def, model } : null;
    };
    const saved = (await rt.getPreference("model").catch(() => null))?.split("/") ?? [];
    const first = catalog[0];
    const before = this.choice?.model;
    this.choice = (this.choice && find(this.choice.def.id, this.choice.model.id))
      ?? find(saved[0], saved.slice(1).join("/"))
      ?? find(this.options?.defaultModel?.provider, this.options?.defaultModel?.model)
      ?? (first ? { def: first.def, model: first.models[0]! } : null);
    if (this.choice?.model !== before) this.resetModelValues();
    if (this.action && !this.choice?.model.actions?.some((a) => a.id === this.action!.id)) this.setAction(null);
  }

  setup(initial?: AiProviderDefinition, title = "Generate with AI"): void {
    void this.ready.then((rt) => {
      if (!rt || !this.options) return;
      // Edit › Generate with AI while the tool is hidden: a usable provider (host, no key, or a saved key) just turns it on.
      if (!initial && this.catalog.length && this.host.rail()?.hidden !== false) {
        this.host.setShown(true, true);
        setTimeout(() => this.focusPrompt(), 0);
        return;
      }
      // Host-run providers need no key, so there is nothing to set up: Edit › Generate just turns the tool on.
      if (this.hostOnly) {
        if (!this.catalog.length) return this.host.notify(this.broken[0]?.text ?? "AI isn't available right now.", "error");
        this.host.setShown(true, true);
        setTimeout(() => this.focusPrompt(), 0);
        return;
      }
      void openSetup({
        host: this.host, runtime: rt, options: this.options, accounts: this.accounts, initial, title,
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
        removed: () => void this.refresh().then(() => this.renderAll()),
        off: () => {
          this.stop();
          this.clearResults();
          this.forgetDiscarded();
          this.catalog = [];
          this.broken = [];
          this.choice = null;
          this.host.setShown(false, false);
          this.host.notify("AI is off. Edit › Generate with AI turns it on again.");
        },
      }).catch((e: unknown) => this.host.notify(e instanceof Error ? e.message : String(e), "error"));
    });
  }

  private get hostOnly(): boolean {
    const defs = this.runtime?.definitions() ?? [];
    return defs.length > 0 && defs.every((d) => d.auth !== "key");
  }

  private choose(choice: Choice): void {
    const changed = this.choice?.model !== choice.model;
    this.choice = choice;
    if (changed) {
      this.resetModelValues();
      this.lastParams = null;
    }
    if (this.action && !choice.model.actions?.some((a) => a.id === this.action!.id)) this.setAction(null);
    void this.runtime?.setPreference("model", `${choice.def.id}/${choice.model.id}`).catch(() => {});
    this.renderAll();
  }

  private setAction(action: AiActionInfo | null): void {
    this.action = action;
    this.values = {};
    for (const o of action?.options ?? []) if (o.default !== undefined) this.values[o.id] = o.default;
  }

  /** The model's own options at their defaults (a different model has different ones). */
  private resetModelValues(): void {
    this.modelValues = {};
    for (const o of this.choice?.model.options ?? []) if (o.default !== undefined) this.modelValues[o.id] = o.default;
  }

  private get allowActions(): boolean {
    return this.options?.allow?.actions !== false;
  }

  // ---------------------------------------------------------------- tool lifecycle

  activate(on: boolean): void {
    if (this.active === on) return;
    this.active = on;
    this.host.app.classList.toggle("ai-on", on);
    for (const off of this.activeOff.splice(0)) off();
    if (on) {
      // Providers may have come or gone (a host's list, a key removed elsewhere) since the last look.
      if (this.runtime && this.phase === "idle") void this.refresh().then(() => this.renderAll());
      const ed = this.host.editor;
      // Pixel events come per stroke step: the target rescan waits for a pause.
      this.activeOff.push(ed.events.on("state", () => this.queuePlaceholder()), ed.events.on("pixels", () => this.queuePlaceholder(250)));
      if (this.dragHintUntil < 0) {
        this.dragHintUntil = performance.now() + HINT_MS;
        const t = setTimeout(() => this.syncPill(), HINT_MS + 20);
        this.disposers.push(() => clearTimeout(t));
      }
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

  /** Everything before the paid call: the guard and the first-send notice. Null when nothing should be sent. */
  private async prepareRun(again: boolean): Promise<{ rt: AiRuntime; params: AiStartParams } | null> {
    const rt = await this.ready;
    if (!rt || this.destroyed) return null;
    const choice = this.choice;
    if (!choice) return this.setup(), null;
    const prompt = this.input.value.trim();
    if (!again && !prompt && this.promptMode() === "required") {
      this.hint = "Describe what you want first.";
      this.renderBar();
      this.input.focus();
      return null;
    }
    const scope = this.scope();
    const params: AiStartParams = again && this.lastParams ? this.lastParams : {
      provider: choice.def, model: choice.model, prompt: this.promptMode() === "none" ? "" : prompt, palette: this.palette,
      ...(scope && { scope }),
      ...(this.action ? { action: this.action, options: { ...this.values } }
        : Object.keys(this.modelValues).length ? { options: { ...this.modelValues } } : {}),
    };
    try {
      const refused = rt.check(params);
      if (refused) return this.fail(refused, params), null;
      // A store that can't be read asks again; one that can't be written only means asking next time.
      if (await rt.needsNotice(params.provider).catch(() => true)) {
        if (!(await confirmNotice(this.host, this.options!, params.provider))) return null;
        await rt.acceptNotice(params.provider).catch(() => {});
      }
    } catch (e) {
      return this.fail(e, params), null;
    }
    return { rt, params };
  }

  private async generate(again: boolean): Promise<void> {
    // One start at a time: a second Enter while the first waits (loading, the notice) does nothing.
    if (this.phase === "running" || this.starting) return;
    this.starting = true;
    let go: { rt: AiRuntime; params: AiStartParams } | null;
    try {
      go = await this.prepareRun(again);
    } finally {
      this.starting = false;
    }
    if (!go || this.destroyed) return;
    const { rt, params } = go;
    this.forgetDiscarded();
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
      this.at = Math.max(0, this.entries.length - added.length);
      this.resetFrames();
      this.resultPrompt = params.prompt;
      this.lastCost = costText(outcome.cost, params.provider);
      this.phase = "results";
      const warnings = outcome.warnings.map((w) => w.message).filter(Boolean);
      if (warnings.length) this.host.notify(warnings.join(" "));
      const what = outcome.output === "frames" ? `${outcome.candidates.length} frames ready` : `Result ${this.at + 1} of ${this.entries.length}`;
      this.host.announce(this.active ? `${what}. Enter keeps, Escape discards.` : "AI result ready");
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
    // The whole message goes to the toast lane (announced); the bar keeps a short line that doesn't move the artwork.
    this.host.notify(text, "error");
    this.renderAll();
  }

  private stop(): void {
    this.run?.handle.stop();
  }

  /** The frame count of the result shown, 0 for a picture. */
  private framesShown(): number {
    const e = this.entries[this.at];
    return e?.outcome.output === "frames" ? e.outcome.candidates.length : 0;
  }

  /** ‹ › step through a frame result's frames (the loop stops), else through the results. */
  private page(step: number): void {
    const frames = this.framesShown();
    if (frames > 1) {
      this.playing = false;
      this.frameAt = (this.frameAt + step + frames) % frames;
      this.host.announce(`Frame ${this.frameAt + 1} of ${frames}`);
    } else {
      if (this.entries.length < 2) return;
      this.at = (this.at + step + this.entries.length) % this.entries.length;
      this.resetFrames();
      this.host.announce(`Result ${this.at + 1} of ${this.entries.length}`);
    }
    this.syncPreview();
    this.renderBar();
  }

  /** Frames loop at the drawing's frame time, or stand on the first with reduced motion. */
  private resetFrames(): void {
    this.frameAt = 0;
    this.playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  private keep(): void {
    const e = this.entries[this.at];
    const rt = this.runtime;
    if (!e || !rt || this.phase !== "results") return;
    const r = rt.commit(e.outcome, e.index, e.outcome.output === "frames" ? "frames" : undefined);
    if (!r.ok) {
      // Paid results stay: the reason shows, and the person can fix it (unlock, add a layer) or Discard.
      this.host.notify(r.message, "error");
      return;
    }
    this.setAction(null);
    this.clearResults();
    this.host.announce(r.label);
    this.focusPrompt();
  }

  private discard(): void {
    if (this.phase !== "results") return;
    // Paid results are one click from coming back.
    const kept = { entries: this.entries, at: this.at, resultPrompt: this.resultPrompt };
    this.setAction(null);
    this.clearResults();
    this.discarded = kept;
    this.hideOffer = this.offer("Results discarded", "Undo", () => this.restoreDiscarded());
  }

  private restoreDiscarded(): void {
    const d = this.discarded;
    this.discarded = null;
    this.hideOffer = null;
    if (!d || this.phase !== "idle" || this.destroyed) return;
    this.entries = d.entries;
    this.at = d.at;
    this.resetFrames();
    this.resultPrompt = d.resultPrompt;
    this.phase = "results";
    if (!this.active) this.host.setShown(true, true);
    this.syncPreview();
    this.renderAll();
    this.host.announce(`Result ${this.at + 1} of ${this.entries.length}. Enter keeps, Escape discards.`);
    this.host.stage.querySelector("canvas")?.focus({ preventScroll: true });
  }

  /** A toast with one button (Undo), announced, like the recovery notice (the plain notice is aria-hidden). */
  private offer(message: string, label: string, run: () => void): () => void {
    const toast = this.offerToast ??= new Toast(h("div", { class: "ai-offer" }), () => this.host.layoutFeedback());
    if (!toast.element.isConnected) this.host.feedback.prepend(toast.element);
    toast.element.replaceChildren(h("span", {}, message), h("button", { type: "button", onclick: () => (toast.hide(), run()) }, label));
    toast.show(8000);
    this.host.announce(message);
    return () => toast.hide();
  }

  private forgetDiscarded(): void {
    this.discarded = null;
    this.hideOffer?.();
    this.hideOffer = null;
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
    if (show && !this.overlayOff) this.overlayOff = this.host.viewport.addOverlay({ order: 40, seq: 0, under: true, render: (v) => this.drawPreview(v) });
    else if (!show && this.overlayOff) {
      this.overlayOff();
      this.overlayOff = null;
      clearTimeout(this.loopTimer);
    } else if (show) this.host.viewport.request();
    this.syncPill();
    this.syncRail();
  }

  private drawPreview(v: { ctx: CanvasRenderingContext2D; zoom: number; panX: number; panY: number }): void {
    const e = this.entries[this.at];
    if (!e) return;
    clearTimeout(this.loopTimer);
    let index = e.index;
    const frames = this.framesShown();
    if (frames) {
      index = this.frameAt;
      if (this.playing && frames > 1) {
        const ms = Math.max(20, this.host.editor.doc.frame(this.host.editor.activeFrameId)?.duration ?? 100);
        const now = performance.now();
        index = Math.floor(now / ms) % frames;
        this.loopTimer = window.setTimeout(() => this.host.viewport.request(), ms - (now % ms));
      }
    }
    const raster = e.outcome.candidates[index]?.raster;
    if (!raster) return;
    if (this.previewCache?.raster !== raster) {
      const canvas = document.createElement("canvas");
      canvas.width = raster.width;
      canvas.height = raster.height;
      canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(raster.data), raster.width, raster.height), 0, 0);
      this.previewCache = { raster, canvas };
    }
    const w = e.outcome.target.window;
    // A result of another size (Resize) sits centered on the window, as Keep places it.
    const x = w.x + ((w.width - raster.width) >> 1), y = w.y + ((w.height - raster.height) >> 1);
    v.ctx.imageSmoothingEnabled = false;
    v.ctx.drawImage(this.previewCache.canvas, v.panX + x * v.zoom, v.panY + y * v.zoom, raster.width * v.zoom, raster.height * v.zoom);
  }

  private syncPill(): void {
    const text = !this.active ? null
      : this.phase === "results" ? `Enter to ${this.keepLabel() === "Add frames" ? "add frames" : "keep"} · Esc to discard`
      : this.phase === "idle" && this.choice && !this.host.editor.selection && performance.now() < this.dragHintUntil ? "Drag to choose where"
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

  private queuePlaceholder(delay = 0): void {
    if (this.placeholderFrame || this.placeholderTimer) return;
    const run = () => {
      this.placeholderTimer = 0;
      this.placeholderFrame = requestAnimationFrame(() => {
        this.placeholderFrame = 0;
        this.syncPlaceholder();
        this.syncPill();
      });
    };
    if (delay) this.placeholderTimer = window.setTimeout(run, delay);
    else run();
  }

  private syncPlaceholder(): void {
    let text = this.action?.promptHint;
    if (!text && this.runtime) {
      try {
        const t = this.runtime.target();
        const scope = this.scope() ?? t.scope;
        text = t.selection ? "Describe what goes in the box" : scope === "layer" ? "Describe a change to this layer"
          : scope === "create" ? "Describe what to draw" : "Describe a change to the whole picture";
      } catch {
        text = "Describe what to draw";
      }
    }
    text ??= "Describe what to draw";
    if (this.promptMode() === "optional" && !/optional/i.test(text)) text += " (optional)";
    if (this.input.placeholder !== text) this.input.placeholder = text;
  }

  /**
   * The scope to send when it differs from the runtime's inference: with no box and an empty active
   * layer over other art, a description changes the whole picture as seen (the visible composite),
   * kept as a new layer, rather than drawing from nothing. Actions read the scope as inferred.
   */
  private scope(): AiScope | undefined {
    const rt = this.runtime;
    if (!rt || this.action || this.choice?.model.edit === "none") return undefined;
    try {
      const t = rt.target();
      return t.scope === "create" && t.hasPixels ? "selection" : undefined;
    } catch {
      return undefined;
    }
  }

  /** "Add frames" for a frame result that adds frames, else "Keep". */
  private keepLabel(): string {
    const e = this.entries[this.at];
    return this.framesShown() && e?.outcome.action?.input !== "frames" ? "Add frames" : "Keep";
  }

  // ---------------------------------------------------------------- the bar

  fill(o: HTMLElement, full: boolean): void {
    if (full) {
      const ctx = this.host.app.querySelector<HTMLElement>(".bar.ctx");
      this.barInPop = !ctx?.offsetWidth;
      this.barWatch?.disconnect();
      this.barWatch = null;
      if (this.barInPop && ctx) {
        // The window grew while the bar sat in the popover: it goes back to the options bar.
        const watch = this.barWatch = new ResizeObserver(() => {
          if (!this.barInPop || !ctx.offsetWidth) return;
          watch.disconnect();
          this.barInPop = false;
          this.host.closePopover();
          this.host.render();
        });
        watch.observe(ctx);
      }
      this.moreOpen = this.optionsOpen = this.otherOpen = false;
      this.pop = h("div", { class: "ai-pop" });
      o.replaceChildren(this.pop);
      this.renderPop();
      return;
    }
    const keep = this.root().activeElement === this.input;
    if (this.bar.parentElement !== o || o.childElementCount !== 1) o.replaceChildren(this.bar);
    if (this.barInPop) {
      this.barInPop = false;
      this.barWatch?.disconnect();
    }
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
    // A run starting closes the ▾ popover so the bar shows what is happening (unless the bar lives in it).
    if (this.shownPhase === "idle" && phase !== "idle" && this.pop?.isConnected && !this.barInPop) this.host.closePopover();
    this.shownPhase = phase;
    const a = this.action;
    this.act.hidden = !a || noKey || phase !== "idle";
    if (a && !this.act.hidden && this.act.dataset.id !== a.id) {
      this.act.dataset.id = a.id;
      this.act.setAttribute("aria-label", `Action: ${a.label}`);
      this.act.replaceChildren(h("span", {}, a.label), h("button", { type: "button", class: "icon", "aria-label": "Clear",
        "data-tip": tip("Clear", undefined, "Back to Draw from words"), html: icon("close"),
        onclick: () => { this.pickAction(null); this.focusPrompt(); } }));
    } else if (!a) delete this.act.dataset.id;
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
        h("span", { class: "dropdown-content" }, choice.model.label), h("span", { class: "dropdown-chevron", "aria-hidden": "true", html: icon("chevronDown") }));
      b.dataset.tip = tip(choice.model.label, undefined, `Sends to ${choice.def.label} · ${this.costLine()}`);
      b.addEventListener("click", () => {
        if (b.getAttribute("aria-expanded") === "true") return this.host.closePopover();
        const box = h("div", { class: "options-pop", role: "dialog", "aria-label": "Generate options", tabindex: -1 });
        this.fill(box, true);
        this.host.popover(b, box, "below");
        b.setAttribute("aria-expanded", "true");
        this.watch?.disconnect();
        const watch = this.watch = new MutationObserver(() => {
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
      const broken = this.broken[0];
      if (broken) {
        parts.push(status(broken.text, "ai-error", h("span", { html: WARN, "aria-hidden": "true" })));
        if (!this.hostOnly) parts.push(this.button("Fix key", "ai-plain", () => this.setup(broken.def, "AI providers")));
      } else {
        parts.push(status(this.hostOnly ? "AI isn't available right now." : "Add a key to start."));
        if (!this.hostOnly) parts.push(this.button("Add key", "primary", () => this.setup()));
      }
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
      const frames = this.framesShown();
      const n = frames || this.entries.length;
      const keepLabel = this.keepLabel();
      const what = frames ? "frame" : "result";
      // One result needs no ‹ 1 of 1 ›; frames always say how many.
      if (n > 1 || frames) {
        const step = (dir: -1 | 1, name: string, key: string) => n > 1
          ? h("button", { type: "button", class: `icon ai-${dir < 0 ? "prev" : "next"}`, "aria-label": `${name} ${what}`, "data-tip": tip(`${name} ${what}`, key), html: icon("chevronDown"), onclick: () => this.page(dir) })
          : null;
        parts.push(h("span", { class: "ai-nav", role: "group", "aria-label": frames ? "Frames" : "Results" },
          step(-1, "Previous", "←"),
          h("span", { class: "ai-count", "aria-live": "polite" }, frames ? (this.playing || frames < 2 ? `${frames} frames` : `Frame ${this.frameAt + 1} of ${frames}`) : `${this.at + 1} of ${n}`),
          step(1, "Next", "→")));
      }
      const again = h("button", { type: "button", class: "ai-plain ai-again", "aria-label": "Try again", "data-tip": tip("Try again", undefined, "Ask for another result with the same words"), onclick: () => void this.generate(true), html: icon("rotate") }, h("span", { class: "ai-label" }, "Try again"));
      parts.push(again);
      parts.push(this.button("Discard", "ai-plain ai-discard", () => this.discard(), { "data-tip": tip("Discard", "Esc") }));
      parts.push(this.button(keepLabel, "primary ai-keep", () => this.keep(), { "data-tip": tip(keepLabel, "Enter") }));
    } else {
      const p = this.problem;
      if (this.hint) parts.push(status(this.hint));
      else if (p) {
        parts.push(status(p.text, "ai-error", h("span", { html: WARN, "aria-hidden": "true" })));
        if (p.fix === "key") parts.push(this.button("Fix key", "ai-plain", () => this.setup(p.def, "AI providers")));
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
    const focused = this.root().activeElement as HTMLElement | null;
    const focusedLabel = focused?.getAttribute("aria-label");
    const focusedId = focused && pop.contains(focused) ? focused.id : "";
    const rt = this.runtime;
    const out: Array<HTMLElement | null> = [h("span", { class: "tool-name" }, "Generate")];
    const radio = (label: string, checked: boolean, about: string | undefined, facts: string | undefined, run: () => void) =>
      h("button", { type: "button", class: "ai-row", role: "radio", "aria-checked": String(checked), "aria-label": label, onclick: run },
        h("span", { class: "ai-row-text" }, h("span", { class: "ai-row-label" }, label),
          about ? h("span", { class: "ai-row-about" }, about) : null, facts ? h("span", { class: "ai-row-facts ai-cost" }, facts) : null),
        h("span", { class: "ai-check", html: icon("check") }));
    if (!rt) out.push(h("p", { class: "ai-note" }, "Getting ready…"));
    else if (!this.catalog.length) out.push(h("p", { class: "ai-note" }, this.broken[0]?.text ?? (this.hostOnly ? "AI isn't available right now." : "Add a key to start.")));
    else {
      out.push(h("div", { class: "ai-section", id: "ai-models" }, "Model"));
      const group = h("div", { role: "radiogroup", "aria-labelledby": "ai-models", class: "ai-pop" });
      const row = (def: AiProviderDefinition, m: AiModelInfo) => {
        const facts = h("span", {}, [m.kind === "pixel" ? "Made as pixel art" : "Converted to pixels", m.edit !== "none" ? "edits a selection" : null].filter(Boolean).join(" · ") + " · ",
          h("span", { class: "ai-cost" }, def.costLabel ?? m.costHint ?? `Billed by ${def.label}`));
        const b = radio(this.catalog.length > 1 ? `${def.label} · ${m.label}` : m.label, this.choice?.def === def && this.choice.model === m, m.description, undefined,
          () => this.choose({ def, model: m }));
        b.querySelector(".ai-row-text")!.append(h("span", { class: "ai-row-facts" }, facts));
        return b;
      };
      // Each provider's first model is the one to use; the rest (and why) are one fold away.
      const other: Array<{ def: AiProviderDefinition; m: AiModelInfo }> = [];
      for (const { def, models } of this.catalog) {
        models.forEach((m, i) => {
          if (i === 0 || (this.choice?.def === def && this.choice.model === m)) group.append(row(def, m));
          else other.push({ def, m });
        });
      }
      out.push(group);
      if (other.length) {
        const open = this.otherOpen;
        out.push(h("button", { type: "button", class: "ai-more", id: "ai-other", "aria-expanded": String(open),
          onclick: () => { this.otherOpen = !open; this.renderPop(); } },
          h("span", { class: "ai-row-text" }, h("span", { class: "ai-row-label", id: "ai-other-label" }, "Other models")),
          h("span", { class: "ai-more-chevron", html: icon("chevronDown") })));
        if (open) {
          const more = h("div", { role: "radiogroup", "aria-labelledby": "ai-other-label", class: "ai-pop" });
          let last: AiProviderDefinition | null = null;
          for (const { def, m } of other) {
            if (this.catalog.length > 1 && def !== last) more.append(h("div", { class: "ai-group", "aria-hidden": "true" }, def.label));
            last = def;
            more.append(row(def, m));
          }
          out.push(more);
        }
      }
      const modelOptions = this.choice?.model.options ?? [];
      if (modelOptions.length) {
        // The model's settings stay folded: most people only describe what they want.
        const open = this.optionsOpen;
        out.push(h("button", { type: "button", class: "ai-more", id: "ai-options", "aria-expanded": String(open),
          onclick: () => { this.optionsOpen = !open; this.renderPop(); } },
          h("span", { class: "ai-row-text" }, h("span", { class: "ai-row-label" }, "Options"),
            open ? null : h("span", { class: "ai-row-about" }, modelOptions.slice(0, 3).map((o) => o.label).join(", ") + (modelOptions.length > 3 ? "…" : ""))),
          h("span", { class: "ai-more-chevron", html: icon("chevronDown") })));
        if (open) out.push(this.optionControls(modelOptions, this.modelValues));
      }
      // Actions change what is there: none on an empty canvas, and Edit all frames only with frames to edit.
      let target: { hasPixels: boolean; frameCount: number } | null = null;
      try {
        target = rt.target();
      } catch {
        target = null;
      }
      const actions = this.allowActions && target?.hasPixels
        ? (this.choice?.model.actions ?? []).filter((a) => a.input !== "frames" || target!.frameCount > 1) : [];
      if (actions.length) {
        // More stays folded until asked for: the common case is just a description.
        // Folding only hides the list: the chosen action stays chosen, and the folded row names it.
        const open = this.moreOpen;
        out.push(h("hr", { class: "ai-sep" }), h("button", { type: "button", class: "ai-more", id: "ai-more", "aria-expanded": String(open),
          onclick: () => { this.moreOpen = !open; this.renderPop(); } },
          h("span", { class: "ai-row-text" }, h("span", { class: "ai-row-label", id: "ai-more-label" }, "More"),
            open ? null : h("span", { class: "ai-row-about" }, this.action ? this.action.label
              : actions.slice(0, 3).map((a) => a.label).join(", ") + (actions.length > 3 ? "…" : ""))),
          h("span", { class: "ai-more-chevron", html: icon("chevronDown") })));
      }
      if (actions.length && this.moreOpen) {
        const list = h("div", { role: "radiogroup", "aria-labelledby": "ai-more-label", class: "ai-pop" });
        list.append(radio("Draw from words", !this.action, "Describe something and AI draws it.", undefined, () => this.pickAction(null)));
        for (const [name] of [...GROUPS, ["Other"]] as const) {
          const known = GROUPS.find(([g]) => g === name)?.[1];
          const members = actions.filter((a) => actionGroup(a) === name)
            .sort((x, y) => (known ? known.indexOf(x.id) - known.indexOf(y.id) : 0));
          if (!members.length) continue;
          list.append(h("div", { class: "ai-group", "aria-hidden": "true" }, name));
          for (const a of members) {
            list.append(radio(a.label, this.action?.id === a.id, a.description, a.costHint, () => this.pickAction(a)));
            if (this.action?.id === a.id && a.options?.length) list.append(this.optionControls(a.options, this.values));
          }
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
      out.push(h("hr", { class: "ai-sep" }), h("button", { type: "button", class: "op-act", "aria-label": "AI providers…", onclick: () => this.setup(undefined, "AI providers") },
        h("span", { html: icon("sliders") }), h("span", {}, "AI providers…")));
    }
    if (this.barInPop) out.splice(1, 0, this.bar);
    pop.replaceChildren(...out.filter((x): x is HTMLElement => !!x));
    this.host.describe(pop);
    // The rebuilt popover keeps focus on the same control (the folds have ids, not labels).
    if (focusedId) pop.querySelector<HTMLElement>(`#${focusedId}`)?.focus();
    else if (focusedLabel) [...pop.querySelectorAll<HTMLElement>("[aria-label]")].find((el) => el.getAttribute("aria-label") === focusedLabel)?.focus();
  }

  private pickAction(a: AiActionInfo | null): void {
    this.setAction(a);
    this.lastParams = null;
    this.renderAll();
    this.queuePlaceholder();
  }

  private optionControls(list: readonly AiOptionInfo[], values: Record<string, boolean | number | string>): HTMLElement {
    const box = h("div", { class: "ai-opts" });
    for (const o of list) {
      const value = values[o.id] ?? o.default;
      const set = (v: boolean | number | string) => {
        values[o.id] = v;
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
    clearTimeout(this.loopTimer);
    this.barWatch?.disconnect();
    this.offerToast?.element.remove();
    this.host.app.classList.remove("ai-on");
    cancelAnimationFrame(this.placeholderFrame);
    clearTimeout(this.placeholderTimer);
    this.watch?.disconnect();
    this.forgetDiscarded();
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
