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
import { blendOver } from "../../core/color.js";
import { Selection } from "../../core/selection.js";
import { checkerStep, paintChecker } from "../transparency.js";
import { Toast } from "../toast.js";
import { icon } from "../icons.js";
import { readHistory, remember, visibleCost } from "./ai-hints.js";
import type { Suggest } from "./ai-suggest.js";
import type { Strip } from "./ai-strip.js";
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
  /** The Generate keys, for the shortcut sheet. */
  shortcuts(): Array<[string, string]>;
  destroy(): void;
}

export function createAiSurface(host: AiHost): AiSurface {
  return new Surface(host);
}

type Phase = "idle" | "running" | "results";
interface Choice { def: AiProviderDefinition; model: AiModelInfo }
interface Entry { outcome: AiRunOutcome; index: number }
interface Problem {
  text: string; code?: string; detail?: string; fix?: "key" | "retry" | "console"; def: AiProviderDefinition;
  /** A wording tip for the canvas hint, after a refusal or an empty result. */
  tip?: string;
  /** When Try again may run (a rate limit that said how long to wait). */
  retryAt?: number;
}

/** Lucide triangle-alert: a failure is not a question, so not the help icon. */
const WARN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>';
/** How long "Drag to choose where" shows after the tool is first picked. */
const HINT_MS = 5000;
/** How long a press on the count, the hint or a result must last to show the picture before. */
const HOLD_MS = 350;
/** A touch screen, as the editor tells (no hover, a coarse pointer): no key names in hints. */
const touch = () => matchMedia("(pointer: coarse)").matches;
/** The key dialog and the first-send notice: needed once, so they load on their own the first time one opens. */
const dialogs = () => import("./ai-dialogs.js");

/** The tip after a refusal or an empty result. */
const WORDING_TIP = "Try naming the object and a color, for example “a blue shield”.";

/** The More list, grouped by what an action does (labels and ids come from the provider). */
const GROUPS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["Fix", ["remove-background", "clean-up", "reduce-colors", "pixelate", "unzoom"]],
  ["Redraw", ["rotate", "resize", "match-style"]],
  ["Frames", ["animate", "rotations", "edit-frames"]],
];

function actionGroup(a: AiActionInfo): string {
  return (GROUPS.find(([g]) => g === a.group) ?? GROUPS.find(([, ids]) => ids.includes(a.id)))?.[0] ?? (a.output === "frames" || a.input === "frames" ? "Frames" : "Redraw");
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

/** A result's pixels on a canvas of their own size (the preview and the strip scale it, unsmoothed). */
function rasterCanvas(raster: { width: number; height: number; data: ArrayLike<number> }): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = raster.width;
  canvas.height = raster.height;
  canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(raster.data), raster.width, raster.height), 0, 0);
  return canvas;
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
  /** `paper`: the canvas is the layer stack with the result inserted, drawn on fresh paper. */
  private previewCache: { raster: unknown; canvas: HTMLCanvasElement; paper: boolean } | null = null;
  private pop: HTMLElement | null = null;
  /** The options bar has no room (tiny hosts): the bar itself leads the ▾ popover. */
  private barInPop = false;
  private activeOff: Array<() => void> = [];
  private destroyed = false;
  private starting = false;
  /** Sent prompts, newest first (↑ / ↓ and Recent); `historyAt` -1 is the draft being typed. */
  private history: string[] = [];
  private historyAt = -1;
  private draft = "";
  /** Starter examples or recent prompts under the empty field, and the one ↓ highlights. */
  private suggest: Suggest | null = null;
  private suggestLoad: Promise<void> | null = null;
  private suggestDismissed = false;
  private quiet = false;
  /** The result thumbnails (two or more results). */
  private strip: Strip | null = null;
  private stripLoad: Promise<void> | null = null;
  private stripEntries: Entry[] | null = null;
  private stripRasters: ReadonlyArray<AiRunOutcome["candidates"][number]["raster"] | undefined> = [];
  private placeWatch: ResizeObserver | null = null;
  /** Hold \ (or press and hold) to see the picture before. */
  private comparing = false;
  /** The box or picture is outside the model's limits: the refusal Generate would give, before it is pressed. */
  private limit: string | null = null;
  private retryTimer = 0;
  /** Each action's own words; "" is Draw from words (create, box and edit share it). */
  private readonly drafts = new Map<string, string>();
  /** What the field would change now ("box", "layer"…): a new one clears words already sent. */
  private scopeKey = "";
  /** The layer each result was captured from: its preview sits where Keep puts it. */
  private readonly sources = new WeakMap<AiRunOutcome, string>();
  /** The area a run works on, outlined while it runs (a box shows its own outline). */
  private runBox: { x: number; y: number; width: number; height: number } | null = null;
  private outlineOff: (() => void) | null = null;
  private outlineTimer = 0;
  /** ids for aria-describedby in the popover. */
  private ids = 0;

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
      // ↓ in the empty field opens the list again after Esc (or after focus the editor gave).
      const reopen = ev.key === "ArrowDown" && !this.input.value && this.suggestDismissed;
      if (reopen) {
        this.suggestDismissed = false;
        this.syncSuggest();
      }
      if (reopen || this.suggest?.key(ev) || this.historyKey(ev)) {
        if (ev.key === "Escape") this.suggestDismissed = true;
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }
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
      // What is typed becomes the draft ↓ comes back to; an emptied field lists again.
      this.historyAt = -1;
      if (!this.input.value) this.suggestDismissed = false;
      // A changed prompt is a new request: the last failure no longer applies.
      if (this.problem || this.hint) {
        this.problem = this.hint = null;
        this.renderBar();
        this.syncPill();
      }
      this.syncSuggest();
    });
    this.input.addEventListener("focus", () => {
      // Focus the person gives (a tab, a press) lists again; focus the editor gives does not.
      if (!this.quiet) this.suggestDismissed = false;
      this.syncSuggest();
    });
    this.input.addEventListener("pointerdown", () => {
      this.suggestDismissed = false;
      this.syncSuggest();
    });
    this.input.addEventListener("blur", () => this.suggest?.close());
    this.rest = h("span", { class: "ai-rest" });
    this.act = h("span", { class: "ai-act", role: "group", hidden: true });
    this.bar = h("div", { class: "ai-bar" }, this.act, this.input, this.rest);
    this.pill = h("div", { class: "ai-pill", "aria-hidden": "true", hidden: true });
    host.stage.append(this.pill);
    this.disposers.push(() => this.pill.remove());
    this.holdToCompare(this.pill);
    // Hold \ to see the picture before: the key down arrives through key(); its release ends it anywhere.
    const release = (ev: Event) => {
      if (ev.type !== "keyup" || (ev as KeyboardEvent).key === "\\") this.setCompare(false);
    };
    host.root.addEventListener("keyup", release);
    window.addEventListener("blur", release);
    this.disposers.push(() => {
      host.root.removeEventListener("keyup", release);
      window.removeEventListener("blur", release);
    });
    // The examples and the result strip follow the bar when the editor's box changes size.
    if (typeof ResizeObserver === "function") {
      this.placeWatch = new ResizeObserver(() => {
        this.suggest?.place();
        this.strip?.place();
      });
      this.placeWatch.observe(host.app);
    }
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
      this.history = readHistory(await this.runtime.getPreference("prompts").catch(() => null));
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
      const options = this.options;
      if (!rt || !options) return;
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
      void dialogs().then(({ openSetup }) => openSetup({
        host: this.host, runtime: rt, options, accounts: this.accounts, initial, title,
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
            this.host.notify(`AI is ready. Generate is at the end of your tools${touch() ? "" : " (P)"}.`);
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
          this.history = [];
          this.historyAt = -1;
          this.host.setShown(false, false);
          this.host.notify("AI is off. Edit › Generate with AI turns it on again.");
        },
      })).catch((e: unknown) => this.host.notify(e instanceof Error ? e.message : String(e), "error"));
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
      this.problem = this.hint = null;
    }
    if (this.action && !choice.model.actions?.some((a) => a.id === this.action!.id)) this.setAction(null);
    void this.runtime?.setPreference("model", `${choice.def.id}/${choice.model.id}`).catch(() => {});
    this.renderAll();
  }

  private setAction(action: AiActionInfo | null): void {
    if (this.action !== action) {
      // Each action keeps its own words: one with a prompt of its own starts empty, with its own placeholder.
      this.drafts.set(this.action?.id ?? "", this.input.value);
      this.input.value = this.drafts.get(action?.id ?? "") ?? "";
      this.problem = this.hint = null;
      this.historyAt = -1;
    }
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
      // Undo and Redo change what the field would change, and the layers a preview sits among.
      const changed = (delay = 0) => () => {
        this.previewCache = null;
        this.queuePlaceholder(delay);
      };
      this.activeOff.push(ed.events.on("state", changed()), ed.events.on("history", changed()), ed.events.on("pixels", changed(250)));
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
    // Focus given by the editor (after setup or Keep) opens no list over the canvas; a press in the field or ↓ does.
    this.suggestDismissed = true;
    this.focusQuietly();
    this.input.select();
  }

  private focusQuietly(): void {
    if (this.root().activeElement === this.input) return;
    this.quiet = true;
    this.input.focus({ preventScroll: true });
    this.quiet = false;
  }

  key(ev: KeyboardEvent): boolean {
    if (this.phase === "results") {
      if (ev.key === "\\") return ev.repeat || this.setCompare(true), true;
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
    const params: AiStartParams = again && this.lastParams ? this.lastParams : this.params(choice, prompt);
    try {
      const refused = rt.check(params);
      if (refused) return this.fail(refused, params), null;
      // A store that can't be read asks again; one that can't be written only means asking next time.
      if (await rt.needsNotice(params.provider).catch(() => true)) {
        if (!(await (await dialogs()).confirmNotice(this.host, this.options!, params.provider))) return null;
        await rt.acceptNotice(params.provider).catch(() => {});
      }
    } catch (e) {
      return this.fail(e, params), null;
    }
    return { rt, params };
  }

  /** What Generate sends now with these words (or what `a` would send, with its defaults). */
  private params(choice: Choice, prompt: string, a = this.action): AiStartParams {
    const scope = a ? undefined : this.scope();
    const values = a === this.action ? this.values : Object.fromEntries((a?.options ?? []).flatMap((o) => o.default === undefined ? [] : [[o.id, o.default]]));
    return {
      provider: choice.def, model: choice.model, prompt: a?.prompt === "none" ? "" : prompt, palette: this.palette,
      ...(scope && { scope }),
      ...(a ? { action: a, options: { ...values } }
        : Object.keys(this.modelValues).length ? { options: { ...this.modelValues } } : {}),
    };
  }

  /** Why `a` can't run on this canvas or box (its limits, or nothing to change), before it is pressed. */
  private refusal(a: AiActionInfo): string | null {
    const rt = this.runtime;
    const c = this.choice;
    if (!rt || !c || this.phase !== "idle") return null;
    try {
      const f = rt.check(this.params(c, "x", a));
      return f && (f.code === "too-large" || f.code === "empty") ? f.message : null;
    } catch {
      return null;
    }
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
    // Where the result will land: the layer it is captured from, and the area outlined while it runs.
    const layerId = this.host.editor.activeLayerId;
    try {
      const t = rt.target(params.scope);
      this.runBox = t.selection ? null : t.window;
    } catch {
      this.runBox = null;
    }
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
    if (params.prompt) this.rememberPrompt(params.prompt);
    this.suggest?.close();
    const run = this.run = { handle, started: performance.now(), def: params.provider };
    this.phase = "running";
    this.timer = window.setInterval(() => this.renderBar(), 1000);
    this.host.announce(`Generating with ${params.provider.label}`);
    this.syncPreview();
    this.renderAll();
    try {
      const outcome = await handle.done;
      if (this.run !== run || this.destroyed) return;
      this.sources.set(outcome, layerId);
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
      } else this.fail(e, params, true);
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

  /** `ran`: the request reached the provider (a wording tip can help); otherwise it was refused before sending. */
  private fail(e: unknown, params: AiStartParams, ran = false): void {
    const f = (e && typeof e === "object" ? e : { code: "unavailable", message: String(e) }) as { code?: string; message?: string; retryAfterMs?: number; detail?: string };
    const model = params.action ?? params.model;
    const limit = params.model.editLimits ?? params.model.limits;
    // Runtime failures already carry the plain §10 message; anything else gets one here.
    const text = f.message || failureMessage({ code: f.code ?? "unavailable", retryAfterMs: f.retryAfterMs },
      params.provider.label, { model: model.label, ...(limit && { limit: { width: limit.maxWidth, height: limit.maxHeight } }) });
    // A host provider has no key to fix: its own message says what to do.
    const fix = f.code === "auth" && params.provider.auth === "key" ? "key" as const
      : f.code === "quota" && params.provider.links?.console ? "console" as const
      : ["rate-limit", "network", "timeout", "unavailable", "bad-response"].includes(f.code ?? "") ? "retry" as const : undefined;
    const tip = ran && params.prompt && ["refused", "empty", "bad-response"].includes(f.code ?? "") ? WORDING_TIP : undefined;
    const retryAt = f.code === "rate-limit" && f.retryAfterMs ? performance.now() + Math.min(f.retryAfterMs, 10 * 60_000) : undefined;
    this.problem = { text, code: f.code, detail: f.detail, fix, def: params.provider, tip, retryAt };
    // The whole message goes to the toast lane (announced); the bar keeps a short line that doesn't move the artwork.
    this.host.notify(text, "error");
    if (tip) this.host.announce(`${text} ${tip}`);
    clearInterval(this.retryTimer);
    if (retryAt) {
      // "Try again in 12 s" counts down, then enables.
      this.retryTimer = window.setInterval(() => {
        if (this.problem?.retryAt !== retryAt || performance.now() >= retryAt) clearInterval(this.retryTimer);
        if (this.problem?.retryAt === retryAt) this.renderBar();
      }, 1000);
    }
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
      return this.pageTo(this.at + step);
    }
    this.syncPreview();
    this.renderBar();
  }

  /** Shows result `i` (wrapping), from the arrows, the keys or the strip. */
  private pageTo(i: number): void {
    const n = this.entries.length;
    if (!n || this.phase !== "results") return;
    this.at = ((i % n) + n) % n;
    this.resetFrames();
    this.host.announce(`Result ${this.at + 1} of ${n}`);
    this.syncPreview();
    this.renderBar();
  }

  /** The picture before: the preview hides while \ (or a press) is held. */
  private setCompare(on: boolean): void {
    if (on && (this.phase !== "results" || !this.active)) return;
    if (this.comparing === on) return;
    this.comparing = on;
    this.host.viewport.request();
    this.syncPill();
    if (on) this.host.announce("Before");
  }

  /** Press and hold `el` to compare; the click that ends a hold does nothing else. */
  private holdToCompare(el: HTMLElement): void {
    let timer = 0;
    let held = false;
    const end = () => {
      clearTimeout(timer);
      this.setCompare(false);
    };
    el.addEventListener("pointerdown", (ev) => {
      if (ev.button || this.phase !== "results") return;
      held = false;
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        held = true;
        this.setCompare(true);
      }, HOLD_MS);
    });
    for (const type of ["pointerup", "pointercancel", "pointerleave"]) el.addEventListener(type, end);
    el.addEventListener("click", (ev) => {
      if (!held) return;
      held = false;
      ev.stopImmediatePropagation();
      ev.preventDefault();
    }, true);
    // A long press on touch opens no menu.
    el.addEventListener("contextmenu", (ev) => ev.preventDefault());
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
    // It went another way than asked (a layer changed meanwhile): said once, like a result's warnings.
    if (r.warning) this.host.notify(r.warning);
    // The words are in Recent and ↑; the next box or picture starts with its own placeholder.
    this.input.value = "";
    this.setAction(null);
    this.clearResults();
    this.host.announce(r.warning ? `${r.label}. ${r.warning}` : r.label);
    // Focus goes back to the drawing, as after any tool's commit, so Ctrl+Z undoes the Keep.
    this.host.stage.querySelector("canvas")?.focus({ preventScroll: true });
  }

  private discard(): void {
    if (this.phase !== "results") return;
    // Paid results are one click from coming back.
    // The action stays picked, to change its options or words and run it again.
    const kept = { entries: this.entries, at: this.at, resultPrompt: this.resultPrompt };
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
    if (!show) this.comparing = false;
    if (show && !this.overlayOff) this.overlayOff = this.host.viewport.addOverlay({ order: 40, seq: 0, under: true, render: (v) => this.drawPreview(v) });
    else if (!show && this.overlayOff) {
      this.overlayOff();
      this.overlayOff = null;
      clearTimeout(this.loopTimer);
    } else if (show) this.host.viewport.request();
    const outline = this.active && this.phase === "running" && !!this.runBox;
    if (outline && !this.outlineOff) this.outlineOff = this.host.viewport.addOverlay({ order: 41, seq: 0, render: (v) => this.drawOutline(v) });
    else if (!outline && this.outlineOff) {
      this.outlineOff();
      this.outlineOff = null;
      clearTimeout(this.outlineTimer);
    }
    this.syncPill();
    this.syncRail();
  }

  /** Marching ants around the area a run works on, like the selection's own outline. */
  private drawOutline(v: { ctx: CanvasRenderingContext2D; zoom: number; dpr: number; panX: number; panY: number }): void {
    const b = this.runBox;
    clearTimeout(this.outlineTimer);
    if (!b) return;
    const ctx = v.ctx;
    const dash = Math.max(3, Math.round(4 * v.dpr));
    const rect = [v.panX + b.x * v.zoom + 0.5, v.panY + b.y * v.zoom + 0.5, b.width * v.zoom - 1, b.height * v.zoom - 1] as const;
    ctx.lineWidth = Math.max(1, Math.round(v.dpr));
    ctx.strokeStyle = "#14121c";
    ctx.strokeRect(...rect);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    ctx.setLineDash([dash, dash]);
    ctx.lineDashOffset = still ? 0 : -(Math.floor(performance.now() / 240) % 2) * dash;
    ctx.strokeStyle = "#fff";
    ctx.strokeRect(...rect);
    if (!still) this.outlineTimer = window.setTimeout(() => this.host.viewport.request(), 240);
  }

  private drawPreview(v: { ctx: CanvasRenderingContext2D; zoom: number; dpr: number; panX: number; panY: number }): void {
    const e = this.entries[this.at];
    clearTimeout(this.loopTimer);
    if (!e || this.comparing) return;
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
    const w = e.outcome.target.window;
    // A result of another size (Resize) sits centered on the window, as Keep places it.
    const x = w.x + ((w.width - raster.width) >> 1), y = w.y + ((w.height - raster.height) >> 1);
    if (this.previewCache?.raster !== raster) {
      const stack = this.stacked(e, raster, x, y);
      this.previewCache = { raster, canvas: stack ?? rasterCanvas(raster), paper: !!stack };
    }
    if (this.previewCache.paper) {
      // The stack replaces what is drawn there, so the paper (the checker, as the viewport draws it) goes first.
      const doc = this.host.editor.doc;
      const css = getComputedStyle(this.host.stage);
      const tone = (name: string, d: string) => css.getPropertyValue(name).trim() || d;
      const step = checkerStep(doc.width, doc.height);
      const x0 = Math.max(0, x), y0 = Math.max(0, y);
      const w = Math.min(doc.width, x + raster.width) - x0, hh = Math.min(doc.height, y + raster.height) - y0;
      if (w > 0 && hh > 0) {
        paintChecker(v.ctx, { x: v.panX + x0 * v.zoom, y: v.panY + y0 * v.zoom, w: w * v.zoom, h: hh * v.zoom }, v.panX, v.panY,
          step * Math.max(1, Math.ceil((8 * v.dpr) / (step * v.zoom))) * v.zoom, tone("--pixiful-canvas-check-a", "#ccc"), tone("--pixiful-canvas-check-b", "#aaa"));
      }
    }
    v.ctx.imageSmoothingEnabled = false;
    v.ctx.drawImage(this.previewCache.canvas, v.panX + x * v.zoom, v.panY + y * v.zoom, raster.width * v.zoom, raster.height * v.zoom);
  }

  /**
   * The preview where Keep puts it: a result made from the picture as seen goes on top (null: drawn as
   * is); one made from a layer sits at that layer, above it as a new layer or in its place, under
   * the layers above it. Returns the stack in the result's rectangle with the result inserted.
   */
  private stacked(e: Entry, raster: { width: number; height: number; data: ArrayLike<number> }, x: number, y: number): HTMLCanvasElement | null {
    const o = e.outcome;
    const doc = this.host.editor.doc;
    const at = this.sources.get(o);
    const picture = (o.action ? o.action.input === "image" : o.target.scope !== "create") && o.target.scope !== "layer";
    if (!at || picture || !doc.layer(at)) return null;
    const replace = o.commitModes[0] !== "new-layer";
    const { width, height } = raster;
    const out = new Uint32Array(width * height);
    const src = new Uint32Array(Uint8ClampedArray.from(raster.data).buffer);
    for (const l of doc.layers) {
      const cel = l.visible && l.opacity > 0 ? doc.peekCel(l.id, this.host.editor.activeFrameId)?.data : undefined;
      const mine = l.id === at;
      for (let row = 0; row < height; row++) {
        for (let col = 0; col < width; col++) {
          const dx = x + col, dy = y + row, i = row * width + col;
          if (dx < 0 || dy < 0 || dx >= doc.width || dy >= doc.height) continue;
          // A replace clears the layer under the result; a new layer goes right above it.
          const c = mine && replace ? 0 : cel?.[dy * doc.width + dx] ?? 0;
          if (c) out[i] = blendOver(out[i]!, c, l.opacity);
          if (mine && src[i]) out[i] = blendOver(out[i]!, src[i]!, replace ? (l.visible ? l.opacity : 0) : 1);
        }
      }
    }
    return rasterCanvas({ width, height, data: new Uint8ClampedArray(out.buffer) });
  }

  private syncPill(): void {
    const now = performance.now();
    const results = this.active && this.phase === "results";
    const idle = this.active && this.phase === "idle" && !!this.choice;
    let text: string | null = null;
    /** Results: how to compare, on wide layouts only (the keyboard key, or "Hold here" on touch). */
    let compare = false;
    if (results) {
      if (this.comparing) text = "Before";
      // Touch has no Enter or Esc: Keep and Discard are in the bar; the hint offers what only it can do.
      else if (touch()) text = "Hold here to compare";
      else {
        text = `Enter to ${this.keepLabel() === "Add frames" ? "add frames" : "keep"} · Esc to discard`;
        compare = true;
      }
    } else if (idle) {
      // Most useful first: why Generate would refuse, then a wording tip, then the first-use gesture.
      text = this.limit ?? this.problem?.tip
        ?? (!this.host.editor.selection && now < this.dragHintUntil ? "Drag to choose where" : null);
    }
    this.pill.hidden = !text;
    this.pill.classList.toggle("ai-pill-note", idle && !!text && text !== "Drag to choose where");
    // Results can be held (touch: press and hold the hint to see the picture before).
    if (results) this.pill.dataset.hold = "";
    else delete this.pill.dataset.hold;
    // A hidden pill keeps no old words (a tip that no longer applies is gone, not just out of sight).
    const key = text ? `${text}${compare}` : "";
    if (this.pill.dataset.key === key) return;
    this.pill.dataset.key = key;
    this.pill.replaceChildren(text ?? "", compare ? h("span", { class: "ai-wide" }, " · Hold \\ to compare") : "");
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
        if (this.syncLimit()) this.renderBar();
        this.syncSuggest();
        this.syncPill();
      });
    };
    if (delay) this.placeholderTimer = window.setTimeout(run, delay);
    else run();
  }

  private syncPlaceholder(): void {
    let text = this.action?.promptHint;
    let key = "";
    if (this.runtime) {
      try {
        const t = this.runtime.target();
        const scope = (this.action ? undefined : this.scope()) ?? t.scope;
        const box = this.host.editor.selection?.bounds;
        key = t.selection ? "box" : scope;
        text ??= t.selection ? `Describe what goes in the box${box ? ` (${box.w} × ${box.h})` : ""}` : scope === "layer" ? "Describe a change to this layer"
          : scope === "create" ? "Describe what to draw" : "Describe a change to the whole picture";
      } catch {
        text ??= "Describe what to draw";
      }
    }
    // Something else to change: the last failure no longer applies, and words already sent make way for the new placeholder.
    if (key !== this.scopeKey && this.phase === "idle") {
      if (this.scopeKey) {
        this.problem = this.hint = null;
        if (!this.action && this.history.includes(this.input.value.trim())) this.input.value = "";
      }
      this.scopeKey = key;
    }
    text ??= "Describe what to draw";
    if (this.promptMode() === "optional" && !/optional/i.test(text)) text += " (optional)";
    if (this.input.placeholder !== text) this.input.placeholder = text;
  }

  /**
   * The limits check Generate would make, made before it is pressed (the free guard, with the words so far):
   * true when the warning changed. A refusal for size that no longer applies goes too.
   */
  private syncLimit(): boolean {
    const rt = this.runtime;
    const choice = this.choice;
    let next: string | null = null;
    if (rt && choice && this.active && this.phase === "idle" && !this.starting) {
      const params = this.params(choice, this.input.value.trim() || "x");
      try {
        const f = rt.check(params);
        if (f?.code === "too-large") next = f.message;
      } catch {
        next = null;
      }
    }
    if (next === this.limit) return false;
    const was = this.limit;
    this.limit = next;
    if (next && next !== was) this.host.announce(next);
    if (!next && this.problem?.code === "too-large") this.problem = null;
    return true;
  }

  /**
   * The scope to send when it differs from the runtime's inference: with no box and an empty active
   * layer over other art, a description changes the whole picture as seen (the visible composite),
   * kept as a new layer, rather than drawing from nothing. Actions read the scope as inferred.
   */
  private scope(): AiScope | undefined {
    const rt = this.runtime;
    if (!rt || this.choice?.model.edit === "none") return undefined;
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
    return this.framesShown() && (e?.outcome.action?.input !== "frames" || e.outcome.action.insert) ? "Add frames" : "Keep";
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
      // More stays as it was left this session; Other models opens on a model chosen from it.
      this.optionsOpen = false;
      this.otherOpen = this.catalog.some((c) => c.def === this.choice?.def && c.models.indexOf(this.choice.model) > 0);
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
    if (keep) this.focusQuietly();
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
    // The chip stays while it runs: the bar says what is running (its × waits until it's done).
    this.act.hidden = !a || noKey || phase === "results";
    if (a && !this.act.hidden && this.act.dataset.id !== a.id) {
      this.act.dataset.id = a.id;
      this.act.setAttribute("aria-label", `Action: ${a.label}`);
      this.act.replaceChildren(h("span", {}, a.label), h("button", { type: "button", class: "icon", "aria-label": "Clear",
        "data-tip": tip("Clear", undefined, "Back to Draw from words"), html: icon("close"),
        onclick: () => { this.pickAction(null); this.focusPrompt(); } }));
    } else if (!a) delete this.act.dataset.id;
    this.syncPlaceholder();
    this.syncLimit();
    // A rebuilt control keeps focus (‹ › go on paging with the arrow keys).
    const focused = this.root().activeElement as HTMLElement | null;
    const refocus = focused && focused !== this.input && this.rest.contains(focused) ? focused.getAttribute("aria-label") ?? focused.textContent : null;
    const parts: Array<HTMLElement | null> = [];
    const status = (text: string, cls = "", lead?: HTMLElement) => h("span", { class: `ai-status ${cls}`.trim(), title: text }, lead ?? null, h("span", {}, text));
    const verb = this.action?.label ?? "Generate";
    const go = () => {
      // An expensive run (or a host's own cost label) says what it costs on the button itself.
      const cost = choice ? visibleCost(choice.def.costLabel, this.action?.costHint ?? choice.model.costHint) : null;
      const b = h("button", { type: "button", class: "primary ai-go", "aria-label": cost ? `${verb}, ${cost}` : verb, onclick: () => void this.generate(false), html: icon("up") },
        h("span", { class: "ai-label" }, verb, cost ? h("span", { class: "ai-price" }, ` · ${cost}`) : null));
      b.dataset.tip = tip(verb, "Enter", this.costLine());
      // Compact layouts show Generate as a round button: the price stands beside it.
      parts.push(cost ? h("span", { class: "ai-fee", "aria-hidden": "true" }, cost) : null);
      return b;
    };
    const chip = () => {
      if (!choice) return null;
      const b = h("button", { type: "button", class: "dropdown-trigger ai-chip", "aria-haspopup": "dialog", "aria-expanded": "false",
        "aria-label": `Model: ${choice.def.label} ${choice.model.label}` },
        h("span", { class: "dropdown-content" }, choice.model.label), h("span", { class: "dropdown-chevron", "aria-hidden": "true", html: icon("chevronDown") }));
      // The chip also holds the extras: its tip names a few, so people learn where they are.
      const extras = this.actions().map((x) => x.label.toLowerCase());
      b.dataset.tip = tip(choice.model.label, undefined, `Sends to ${choice.def.label} · ${this.costLine()}`
        + (extras.length ? `\nModel, options and more: ${extras.slice(0, 3).join(", ")}${extras.length > 3 ? "…" : ""}` : ""));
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
        if (broken.def.auth === "key") parts.push(this.button("Fix key", "ai-plain", () => this.setup(broken.def, "AI providers")));
      } else {
        parts.push(status(this.hostOnly ? "AI isn't available right now." : "Add a key to start."));
        if (!this.hostOnly) parts.push(this.button("Add key", "primary", () => this.setup()));
      }
    } else if (phase === "running") {
      const run = this.run;
      const seconds = run ? Math.floor((performance.now() - run.started) / 1000) : 0;
      // Elapsed time only (no invented ETA): "14 s", then "1:12" for long Pro jobs.
      const time = seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
      const p = run?.progress;
      const text = p?.stage === "queued" && p.queuePosition ? `${ordinal(p.queuePosition)} in line · ${time}`
        : p?.stage === "queued" ? `Waiting in line… ${time}`
        : p?.fraction !== undefined ? `Drawing… ${Math.round(p.fraction * 100)}%`
        : p?.stage === "sending" && seconds < 1 ? "Sending…"
        : `Drawing… ${time}`;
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
        const count = h("span", { class: "ai-count", "aria-live": "polite" }, frames ? (this.playing || frames < 2 ? `${frames} frames` : `Frame ${this.frameAt + 1} of ${frames}`) : `${this.at + 1} of ${n}`);
        this.holdToCompare(count);
        parts.push(h("span", { class: "ai-nav", role: "group", "aria-label": frames ? "Frames" : "Results" }, step(-1, "Previous", "←"), count, step(1, "Next", "→")));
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
        else if (p.fix === "retry") {
          const wait = p.retryAt ? Math.ceil((p.retryAt - performance.now()) / 1000) : 0;
          const label = wait > 0 ? `Try again in ${wait} s` : "Try again";
          parts.push(h("button", { type: "button", class: "ai-plain ai-again", "aria-label": label, disabled: wait > 0,
            "data-tip": tip("Try again", undefined, "Send the same request again"), onclick: () => void this.generate(true), html: icon("rotate") },
          h("span", { class: "ai-label" }, label)));
        } else if (p.fix === "console") parts.push(h("a", { class: "ai-plain", href: p.def.links!.console!, target: "_blank", rel: "noopener noreferrer" }, `Open ${p.def.label}`));
        if (p.code === "too-large") parts.push(this.sizeFix());
        else if (p.detail) parts.push(this.button("Details", "ai-plain", () => this.showDetails(p)));
      } else if (this.limit) {
        // Said before Generate is pressed; the hint under the artwork has the whole sentence.
        const small = /at least/.test(this.limit);
        parts.push(status(small ? "Area too small" : "Area too large", "ai-error ai-limit", h("span", { html: WARN, "aria-hidden": "true" })));
        parts[parts.length - 1]!.title = this.limit;
        if (!small) parts.push(this.sizeFix());
      }
      if (this.palette === "keep") {
        parts.push(h("button", { type: "button", class: "toggle ai-own", "aria-pressed": "true", "aria-label": "Its own colors",
          "data-tip": tip("Its own colors", undefined, "Results keep their colors. Press to use your palette."),
          onclick: () => void this.setPalette("document") }, h("span", { html: icon("palette") }), h("span", { class: "label-text" }, "Own colors")));
      }
      parts.push(this.styleChip(), chip());
      parts.push(go(), deselect());
    }
    this.rest.replaceChildren(...parts.filter((x): x is HTMLElement => !!x));
    if (refocus) [...this.rest.querySelectorAll<HTMLElement>("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === refocus)?.focus({ preventScroll: true });
    this.host.describe(this.bar);
    this.host.layout();
    this.syncSuggest();
    this.syncStrip();
  }

  /**
   * One click past a box or picture that's too large: another model whose limits fit, else
   * shrinking the box to the largest size the model takes.
   */
  private sizeFix(): HTMLElement | null {
    const rt = this.runtime;
    const c = this.choice;
    if (!rt || !c) return null;
    const words = this.input.value.trim() || "x";
    for (const { def, models } of this.catalog) {
      for (const model of models) {
        const a = this.action && model.actions?.find((x) => x.id === this.action!.id);
        if (model === c.model || (this.action && !a)) continue;
        let fits = false;
        try {
          fits = !rt.check(this.params({ def, model }, words, a || null));
        } catch { /* not this one */ }
        if (fits) return this.button(`Use ${model.label}`, "ai-plain ai-fix", () => this.choose({ def, model }));
      }
    }
    const ed = this.host.editor;
    const b = ed.selection?.bounds;
    const limit = this.action?.limits ?? c.model.editLimits ?? c.model.limits;
    if (!b || !limit) return null;
    let w = Math.min(b.w, limit.maxWidth), hh = Math.min(b.h, limit.maxHeight);
    if (limit.maxArea && w * hh > limit.maxArea) {
      const k = Math.sqrt(limit.maxArea / (w * hh));
      w = Math.floor(w * k);
      hh = Math.floor(hh * k);
    }
    if (w === b.w && hh === b.h) return null;
    return this.button(`Shrink box to ${w} × ${hh}`, "ai-plain ai-fix", () => {
      ed.setSelection(Selection.rect(ed.doc.width, ed.doc.height, { x: b.x + ((b.w - w) >> 1), y: b.y + ((b.h - hh) >> 1), w, h: hh }));
      this.problem = null;
      this.renderBar();
    });
  }

  /** Model options changed from their defaults, as one chip ("Side · No outline ×"); × puts them back. */
  private styleChip(): HTMLElement | null {
    const set = (this.choice?.model.options ?? []).flatMap((o) => {
      const v = this.modelValues[o.id];
      if (v === undefined || v === o.default) return [];
      if (o.type === "boolean") return v === true ? [o.label] : [];
      return [o.type === "choice" ? o.choices?.find((c) => c.value === v)?.label ?? String(v) : `${o.label} ${v}`];
    });
    if (!set.length) return null;
    const text = set.join(" · ");
    return h("span", { class: "ai-act ai-style", role: "group", "aria-label": `Options: ${set.join(", ")}`, title: text }, h("span", {}, text),
      h("button", { type: "button", class: "icon", "aria-label": "Reset options", "data-tip": tip("Reset options", undefined, "Back to the model's defaults"),
        html: icon("close"), onclick: () => {
          this.resetModelValues();
          this.lastParams = null;
          this.renderAll();
        } }));
  }

  /** The More actions that apply now: none on an empty canvas, Edit all frames only with frames to edit, and frames only where the host takes them. */
  private actions(): AiActionInfo[] {
    const rt = this.runtime;
    if (!rt || !this.allowActions) return [];
    let target: { hasPixels: boolean; frameCount: number };
    try {
      target = rt.target();
    } catch {
      return [];
    }
    const commit = this.options?.allow?.commit;
    return target.hasPixels ? (this.choice?.model.actions ?? []).filter((a) => (a.input !== "frames" || target.frameCount > 1)
      && (a.output !== "frames" || !commit || commit.includes("frames"))) : [];
  }

  private costLine(): string {
    const c = this.choice;
    if (!c) return "";
    return c.def.costLabel ?? this.action?.costHint ?? c.model.costHint ?? `Billed by ${c.def.label}`;
  }

  // ---------------------------------------------------------------- examples and recent prompts

  private rememberPrompt(prompt: string): void {
    this.history = remember(this.history, prompt);
    this.historyAt = -1;
    void this.runtime?.setPreference("prompts", JSON.stringify(this.history)).catch(() => {});
  }

  /** ↑ / ↓ in the field step through sent prompts, as a shell does; past the newest is the draft again. */
  private historyKey(ev: KeyboardEvent): boolean {
    if ((ev.key !== "ArrowUp" && ev.key !== "ArrowDown") || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.isComposing) return false;
    if (this.input.readOnly || !this.history.length) return false;
    const at = this.historyAt + (ev.key === "ArrowUp" ? 1 : -1);
    if (at < -1 || at >= this.history.length) return ev.key === "ArrowUp";
    if (this.historyAt === -1) this.draft = this.input.value;
    this.historyAt = at;
    this.input.value = at < 0 ? this.draft : this.history[at]!;
    this.input.setSelectionRange(this.input.value.length, this.input.value.length);
    if (this.hint) {
      this.hint = null;
      this.renderBar();
    }
    this.syncSuggest();
    return true;
  }

  /** Under the empty field: recent prompts once there are any, else three examples for what the field would change. */
  private syncSuggest(): void {
    if (!this.active || this.phase !== "idle" || !this.choice || this.input.hidden || this.input.value || this.barInPop
      || this.suggestDismissed || this.action?.promptHint || this.root().activeElement !== this.input) return this.suggest?.close();
    // The list's code and words load the first time the field is focused.
    if (!this.suggest) {
      this.suggestLoad ??= import("./ai-suggest.js").then((m) => {
        if (this.destroyed) return;
        const s = this.suggest = m.createSuggest(this.host.app, this.input, (text) => this.useSuggestion(text));
        this.disposers.push(() => s.close());
        this.syncSuggest();
      }).catch(() => {});
      return;
    }
    if (this.history.length) return this.suggest.show({ recent: this.history.slice(0, 5) });
    let t: { hasPixels: boolean; selection: boolean } | undefined;
    try {
      t = this.runtime?.target();
    } catch {
      t = undefined;
    }
    this.suggest.show({ scope: !t?.hasPixels ? "create" : t.selection ? "box" : "picture" });
  }

  private useSuggestion(text: string): void {
    this.input.value = text;
    this.historyAt = -1;
    this.hint = null;
    this.input.focus({ preventScroll: true });
    this.input.setSelectionRange(text.length, text.length);
    this.renderBar();
  }

  // ---------------------------------------------------------------- the result strip

  /** Two or more results: their thumbnails beside the bar (the strip's code loads with the first such run). */
  private syncStrip(): void {
    if (!this.active || this.phase !== "results" || this.entries.length < 2) {
      this.strip?.remove();
      return;
    }
    if (!this.strip) {
      this.stripLoad ??= import("./ai-strip.js").then((m) => {
        if (this.destroyed) return;
        const s = this.strip = m.createStrip({
          app: this.host.app, page: (i) => this.pageTo(i), keep: () => this.keep(), hold: (el) => this.holdToCompare(el), canvas: rasterCanvas,
          leave: () => this.host.stage.querySelector("canvas")?.focus({ preventScroll: true }),
        });
        this.disposers.push(() => s.remove());
        this.syncStrip();
      }).catch(() => {});
      return;
    }
    if (this.stripEntries !== this.entries) {
      this.stripEntries = this.entries;
      this.stripRasters = this.entries.map((e) => e.outcome.candidates[e.outcome.output === "frames" ? 0 : e.index]?.raster);
    }
    this.strip.sync(this.stripRasters, this.at);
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
    /** A model or action row; its description and price (or why it can't run) are its accessible description. */
    const radio = (label: string, checked: boolean, about: string | undefined, facts: string | HTMLElement | null | undefined, run: () => void, why?: string | null) => {
      const said: string[] = [];
      const line = (cls: string, text: string | HTMLElement | null | undefined) => {
        if (!text) return null;
        const id = `ai-d${++this.ids}`;
        said.push(id);
        return h("span", { class: cls, id }, text);
      };
      const text = h("span", { class: "ai-row-text" }, h("span", { class: "ai-row-label" }, label), line("ai-row-about", about), line("ai-row-facts", why ?? facts));
      return h("button", { type: "button", class: "ai-row", role: "radio", "aria-checked": String(checked), "aria-label": label,
        ...(said.length && { "aria-describedby": said.join(" ") }), ...(why && { "aria-disabled": "true" }),
        onclick: () => (why ? this.host.announce(why) : run()) }, text, h("span", { class: "ai-check", html: icon("check") }));
    };
    if (!rt) out.push(h("p", { class: "ai-note" }, "Getting ready…"));
    else if (!this.catalog.length) out.push(h("p", { class: "ai-note" }, this.broken[0]?.text ?? (this.hostOnly ? "AI isn't available right now." : "Add a key to start.")));
    else {
      out.push(h("div", { class: "ai-section", id: "ai-models" }, "Model"));
      const group = h("div", { role: "radiogroup", "aria-labelledby": "ai-models", class: "ai-pop" });
      const row = (def: AiProviderDefinition, m: AiModelInfo) => {
        const facts = h("span", {}, [m.kind === "pixel" ? "Made as pixel art" : "Converted to pixels", m.edit !== "none" ? "edits a selection" : null].filter(Boolean).join(" · ") + " · ",
          h("span", { class: "ai-cost" }, def.costLabel ?? m.costHint ?? `Billed by ${def.label}`));
        return radio(this.catalog.length > 1 ? `${def.label} · ${m.label}` : m.label, this.choice?.def === def && this.choice.model === m, m.description, facts,
          () => this.choose({ def, model: m }));
      };
      // Each provider's first model is the one to use; the rest (and why) are one fold away. The order never changes.
      const other: Array<{ def: AiProviderDefinition; m: AiModelInfo }> = [];
      for (const { def, models } of this.catalog) {
        models.forEach((m, i) => {
          if (i === 0) group.append(row(def, m));
          else other.push({ def, m });
        });
      }
      out.push(group);
      if (other.length) {
        const open = this.otherOpen;
        out.push(h("button", { type: "button", class: "ai-more", id: "ai-other", "aria-expanded": String(open),
          onclick: () => { this.otherOpen = !open; this.renderPop(); } },
          h("span", { class: "ai-row-text" }, h("span", { class: "ai-row-label", id: "ai-other-label" }, "Other models"),
            !open && other.some((x) => x.m === this.choice?.model) ? h("span", { class: "ai-row-about" }, this.choice!.model.label) : null),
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
      const actions = this.actions();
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
            // Ids the table doesn't know follow the known ones, in the provider's order.
            .sort((x, y) => (known ? (known.indexOf(x.id) >>> 0) - (known.indexOf(y.id) >>> 0) : 0));
          if (!members.length) continue;
          list.append(h("div", { class: "ai-group", "aria-hidden": "true" }, name));
          for (const a of members) {
            // Nothing to describe: the row runs at once (Stop still stops it); its options stay here to change and Try again.
            // One this canvas or box can't take says why instead, and does nothing.
            const now = a.prompt === "none";
            list.append(radio(a.label, this.action?.id === a.id, a.description, now ? `Runs now${a.costHint ? ` · ${a.costHint}` : ""}` : a.costHint,
              () => (now ? this.runNow(a) : this.pickAction(a)), this.refusal(a)));
            if (this.action?.id === a.id && a.options?.length) list.append(this.optionControls(a.options, this.values));
          }
        }
        out.push(list);
      }
      // An action that keeps its own colors (a normal map) has no Colors choice.
      if (this.action?.palette !== "keep") out.push(h("hr", { class: "ai-sep" }), h("div", { class: "op-row" }, h("span", { class: "op-label" }, "Colors"), h("span", { class: "op-ctl" },
        h("div", { class: "seg", role: "radiogroup", "aria-label": "Colors" },
          ...([["document", "My palette", "Snap results to your palette"], ["keep", "Its own colors", "Keep the colors the AI chose"]] as const).map(([value, text, about]) =>
            h("button", { type: "button", role: "radio", "aria-checked": String(this.palette === value), "aria-label": text, "data-tip": tip(text, undefined, about),
              onclick: () => void this.setPalette(value) }, text))))),
        h("p", { class: "ai-note" }, this.palette === "document" ? "Uses only colors in your palette." : "Keeps up to 16 of its own colors. Your palette stays the same."));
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
    // Grown or shrunk: placed again inside the window (it flips or scrolls instead of running off it).
    this.host.layout();
  }

  /** A prompt-free action, run on one click with its current options. */
  private runNow(a: AiActionInfo): void {
    if (this.phase === "running" || this.starting) return;
    if (this.action?.id !== a.id) this.setAction(a);
    this.lastParams = null;
    if (!this.barInPop) this.host.closePopover();
    this.renderAll();
    void this.generate(false);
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
        // The bar's options chip follows.
        this.renderBar();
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
        // Up to three short choices side by side; longer words ("High top-down") get a menu, never a wrapped button.
        if (o.choices.length <= 3 && o.choices.reduce((n, c) => n + c.label.length, 0) <= 18) {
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

  shortcuts(): Array<[string, string]> {
    return [["Generate / keep", "Enter"], ["Discard", "Esc"], ["Previous / next result", "← / →"], ["See the picture before (hold)", "\\"]];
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
    this.placeWatch?.disconnect();
    clearInterval(this.retryTimer);
    this.forgetDiscarded();
    for (const off of this.activeOff.splice(0)) off();
    this.overlayOff?.();
    this.overlayOff = null;
    this.outlineOff?.();
    clearTimeout(this.outlineTimer);
    this.run = null;
    // Aborts running jobs (PixelLab gets its DELETE) and drops connected providers and keys.
    this.runtime?.destroy();
    for (const d of this.disposers.splice(0)) d();
    const b = this.host.rail();
    b?.querySelector(".ai-badge")?.remove();
    if (b) delete b.dataset.aiState;
  }
}
