/**
 * The Generate tool (docs/research/ai/ux-decision.md): the prompt in the
 * options bar, the ▾ popover (settings, then More actions), the run states,
 * one problem card beside the bar, the result preview over the canvas, and
 * Keep / Discard.
 *
 * Loaded by import() from ai-tool.ts the first time AI is used. The
 * workspace builds an AiHost with exactly what this module needs, the way the
 * host controller gets a ControllerHost, so a rename fails to compile.
 */
import type { Editor } from "../../editor/editor.js";
import type { Viewport } from "../viewport.js";
import type { FitRoom } from "../fit.js";
import type {
  AiActionInfo, AiCost, AiEditorOption, AiModelInfo, AiOptionInfo, AiOptions, AiProviderDefinition, AiRaster, AiScope, AiTierInfo,
} from "../../ai/types.js";
import { AiRuntime, enhanceFor, fitWords, type AiEnhanceHandle, type AiRunHandle, type AiRunOutcome, type AiRunProgress, type AiStartParams } from "../../ai/ai-runtime.js";
import { runParts } from "../../ai/ai-parts.js";
import { NO_CHANGES } from "../../ai/ai-commit.js";
import { blendOver } from "../../core/color.js";
import { Selection } from "../../core/selection.js";
import { browserCodec } from "../../ai/ai-codec.js";
import { h, tip, icon, Toast, checkerStep, paintChecker, encodePng, decodeImage, setKit, type AiKit } from "./ai-kit.js";
import { clock, facts, failureText, KEYS, oneClick, placeClear, price, readHistory, remember, runTime, spent, TIME_HINTS, type SentPrompt } from "./ai-hints.js";
import type { Live, Text } from "../dom.js";
import type { MessageKey, T, Vars } from "../i18n.js";
import type { PopSurface } from "./ai-pop.js";
import type { Suggest } from "./ai-suggest.js";
import type { Strip } from "./ai-strip.js";
import type { Pic, PicSurface } from "./ai-pics.js";
import { pickEffort, picturesAlone, picturesWhyText, planPictures } from "../../ai/ai-attach.js";
import { groupOf, pressTier, tierGroups, tierModel, type TierGroup } from "../../ai/ai-tiers.js";
import { adoptAiStyles } from "./ai-styles.js";

type DialogAction = { label: Text; primary?: boolean; danger?: boolean; run: (event: MouseEvent) => boolean | void | Promise<boolean | void> };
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
  /** The message in the editor's language, now: for text written on every render, a toast or an announcement. */
  readonly t: T;
  /** The message as text that follows the language, for `h()`: what is built once (a dialog). */
  l(key: MessageKey, vars?: Vars): Live;
  /** The words of a failure, warning or check result from the runtime or a provider: its catalog message when it names one, else its own text. */
  say(value: unknown): string;
  /** A text field of a provider's display data (a model's, action's or option's `label`, `description`, `hint`…): its catalog message when `keys` names one, else its own text. */
  field<F extends string>(data: { readonly keys?: Readonly<Record<string, string>> } & Readonly<Partial<Record<F, string>>>, name: F): string;
  /** An undo step's label in the editor's language. */
  historyLabel(label: string): string;
  /** The language shown, for `Intl`. */
  locale(): string;
  /** Run on every change of language, before the editor renders again. */
  readonly relocalizers: Set<() => void>;
  dialog(title: Text, body: HTMLElement, actions: DialogAction[], options?: DialogOptions): HTMLDialogElement;
  popover(anchor: HTMLElement, content: HTMLElement, where?: "below" | "above"): void;
  closePopover(): void;
  describe(scope: ParentNode): void;
  /** Rebuild the options bar and rail state. */
  render(): void;
  layout(): void;
  /** Sets (or with null clears) what runs before every refit of the artwork to the chrome. */
  beforeRefit(run: (() => void) | null): void;
  /** Asks for the editor's next chrome frame (its layout, then the artwork's refit). */
  chromeFrame(): void;
  /** Re-place the toast lane after its content changed. */
  layoutFeedback(): void;
  /** The keyboard crosshair is on the canvas (Enter then applies the tool, not the prompt). */
  crosshair(): boolean;
  /** The Generate rail button, when built. */
  rail(): HTMLElement | null;
  /** Show or hide the Generate tool; `select` also makes it the current tool. */
  setShown(on: boolean, select: boolean): void;
  /** A layer Keep added: it doesn't open the layers panel by itself (the workspace never reflows at Keep). */
  quietLayer(id: string): void;
  /** Opens the layers panel (the "Added as a new layer · Show" toast). */
  showLayers(): void;
  /** The editor's free-spot search (fit.ts), handed in so this lazy code never splits it out of the editor chunk. */
  placeFree(room: FitRoom, w: number, h: number, cx: number, cy: number): { x: number; y: number } | null;
  /** The editor's DOM helpers, toast, checkerboard and codec, handed in for the same reason (ai-kit.ts). */
  readonly kit: AiKit;
}

export interface AiSurface {
  /** The options bar (`full` false) or the ▾ popover (`full` true) while Generate is the tool. */
  fill(o: HTMLElement, full: boolean): void;
  /** Canvas keys while Generate is the tool; true when handled. */
  key(ev: KeyboardEvent): boolean;
  /** Generate became (or stopped being) the current tool. */
  activate(on: boolean): void;
  /** Main menu › AI › AI providers: the key dialog (or a host provider's sign-in). */
  setup(initial: undefined, kind: SetupKind): void;
  /** A listed provider takes a key (true until the providers are known). */
  keyed(): boolean;
  /** Use AI was turned off: offers to show Generate go. */
  hidden(): void;
  /** P chose the tool from the keyboard: the canvas keeps focus, so the next letter is still a tool (round 6, A2). */
  focus(): void;
  /** The Generate keys, for the shortcut sheet. */
  shortcuts(): Array<[string, string]>;
  /** Undo (any route) right after a Discard brings the results back: true when it did. */
  undo(): boolean;
  destroy(): void;
}

export function createAiSurface(host: AiHost): AiSurface {
  setKit(host.kit);
  return new Surface(host);
}

type Phase = "idle" | "running" | "results";
/** Who opened the key dialog: Generate ("Generate with AI", with its intro) or the menu and the popover ("AI providers"). */
export type SetupKind = "generate" | "providers";
/** A failure, check result or warning as the runtime or a provider reports it; `key` and `vars` name its catalog message (see Keyed in errors.ts). */
type Failure = { code?: string; message?: string; key?: string; vars?: Readonly<Record<string, unknown>> };
/** Display data with a name: a model, an action, an option, a choice, a tier. */
type Named = { readonly label: string; readonly keys?: Readonly<Record<string, string>> };
interface Choice { def: AiProviderDefinition; model: AiModelInfo }
interface Entry { outcome: AiRunOutcome; index: number }
interface Problem {
  /** What went wrong, in the language of the moment. */
  text: Live; code?: string; detail?: string; fix?: "key" | "sign-in" | "retry" | "console"; def: AiProviderDefinition;
  /** The same while a rate limit counts down, with the seconds left (0: it may run again). Only for the standard sentence. */
  counting?: (seconds: number) => string;
  /** A wording tip for the canvas hint, after a refusal or an empty result. */
  tip?: Live;
  /** When Try again may run (a rate limit that said how long to wait). */
  retryAt?: number;
}

/** Lucide triangle-alert: a failure is not a question, so not the help icon. */
const WARN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>';
/** Lucide arrow-up: the run button's glyph on compact bars, so it never repeats the tool's wand beside it (round 6, D11). */
const SEND = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg>';
/** Lucide type: "Change the words" where a phone's results bar has no room for them (round 6 QA, M4). */
const WORDS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/></svg>';

/** How long a press on the count or a result must last to show the picture before (Before shows it at once). */
const HOLD_MS = 350;
/** Presses on Stop are ignored this long after a run starts (it stands where Generate was). */
const STOP_GUARD_MS = 600;
/** The dialogs' code and styles, loaded the first time one is needed. */
let dialogsLoad: Promise<typeof import("./ai-dialogs.js")> | null = null;
const dialogs = (root?: ShadowRoot) => (dialogsLoad ??= import("./ai-dialogs.js")).then((m) => {
  if (root) adoptAiStyles(root, m.DIALOG_CSS);
  return m;
});

/** The ▾ popover's code and styles, loaded the first time it opens. */
let popMod: typeof import("./ai-pop.js") | null = null;
let popLoad: Promise<typeof import("./ai-pop.js")> | null = null;
const loadPop = (root: ShadowRoot) => (popLoad ??= import("./ai-pop.js")).then((m) => {
  adoptAiStyles(root, m.POP_CSS);
  return (popMod = m);
});

/** The attached pictures' code and styles, loaded the first time one is attached. */
let picsMod: typeof import("./ai-pics.js") | null = null;
const loadPics = (root: ShadowRoot) => import("./ai-pics.js").then((m) => {
  adoptAiStyles(root, m.PICS_CSS);
  return (picsMod = m);
});

/** The image files in a paste or a drop. */
const images = (d: DataTransfer | null | undefined) => [...(d?.files ?? [])].filter((f) => f.type.startsWith("image/"));

/** A place in line by the language's ordinal form: "1st in line", "2nd in line", "3rd in line", "4th in line". */
const IN_LINE: Readonly<Partial<Record<Intl.LDMLPluralRule, MessageKey>>> = { one: "ai.queue.ordinalOne", two: "ai.queue.ordinalTwo", few: "ai.queue.ordinalFew" };

/** Results kept for ‹ n of N › (the oldest drops off). */
const MAX_RESULTS = 64;

/** Options at their defaults. */
function defaults(list: readonly AiOptionInfo[] = []): Record<string, boolean | number | string> {
  const out: Record<string, boolean | number | string> = {};
  for (const o of list) if (o.default !== undefined) out[o.id] = o.default;
  return out;
}

/** Hidden copies of what a label may also read (another tier's name or price): it keeps the widest width, so switching moves nothing. */
const ghosts = (list: Array<string | null>) => list.map((t) => h("span", { class: "ai-ghost", "aria-hidden": "true" }, t));
/** The main button's widest words: Generate, Apply, Stop and a counting Retry (two digits) keep one width, so the model chip never moves (round 5). */
const slot = (t: T) => ghosts([t("ai.go.generate"), t("ai.again.retryIn", { seconds: 88 })]);

/** A bar label in two parts, so it shortens with "…" but never below its first word (round 5; see .ai-w1 in ai-styles). */
function words(text: string): HTMLElement[] {
  const i = text.search(/\s/);
  return i < 0 ? [h("span", { class: "ai-w1" }, text)] : [h("span", { class: "ai-w1" }, text.slice(0, i)), h("span", { class: "ai-wr" }, text.slice(i))];
}


/** True when any pixel of RGBA `data` is not fully transparent. */
function hasInk(data: ArrayLike<number>): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i]) return true;
  return false;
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
  /** The message in the editor's language, now (every render method here writes its text again). */
  private readonly t: T;
  private ready: Promise<AiRuntime | null>;
  /** The latest sign-in: only its press may run once it closes (a host's that never settles blocks nothing). */
  private signingIn: object | null = null;
  /** AI couldn't start (the loader or provider code failed): the bar offers Retry. */
  private failed = false;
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
  /** `preview`: the provider's picture so far, faint in `win` until results come; `slow`: "Taking longer than usual" was said. */
  private run: { handle: AiRunHandle; started: number; def: AiProviderDefinition; progress?: AiRunProgress; hint?: readonly [number, number];
    win?: { x: number; y: number; width: number; height: number }; preview?: { raster: AiRaster; canvas: HTMLCanvasElement }; slow?: boolean } | null = null;
  private lastParams: AiStartParams | null = null;
  private problem: Problem | null = null;
  /** "Describe what you want first.": said in the empty field's placeholder, in red. */
  private hint: Live | null = null;
  private moreOpen = false;
  /** The paste being typed in runs past the field's limit. */
  private pasteCut = false;
  /** A phone's results bar shows the words again for a reworded try, the results kept (round 6 QA, M4). */
  private wording = false;
  /** Every result is open from the count: a sheet above the dock (compact) or a grid by the bar (wide). */
  private sheet = false;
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
  /** Each model's option values for the session, by "provider/model" (switching back finds them as left). */
  private readonly modelValuesBy = new Map<string, Record<string, boolean | number | string>>();
  private optionsOpen = false;
  /** Providers with a key that failed to load, and why. */
  private broken: Array<{ def: AiProviderDefinition; text: Live; code?: string }> = [];
  /** The last discarded results, until Undo or the next run; `size` and `label` are the history then (Undo brings them back only while it is unchanged). */
  private discarded: { entries: Entry[]; at: number; resultPrompt: string; size: number; label: string } | null = null;
  private hideOffer: (() => void) | null = null;
  /** The "AI result ready · Show" offer, until the results are seen, kept or discarded. */
  private hideReady: (() => void) | null = null;
  /** The results a Keep took from screen and its undo step: Undo of that step brings them back (round 6, A4). */
  private kept: { entries: Entry[]; at: number; resultPrompt: string; size: number; label: string } | null = null;
  /** Whether the bar was last laid out for a compact editor (640 px or less), and for a phone (under 456 px). */
  private wasCompact = false;
  private wasNarrow = false;
  private placeholderTimer = 0;
  private readonly accounts = new Map<string, string>();
  /** Providers whose balance was asked for this session. */
  private readonly asked = new Set<string>();
  private timer = 0;
  private placeholderFrame = 0;
  private readonly disposers: Array<() => void> = [];
  private overlayOff: (() => void) | null = null;
  /** `paper`: the canvas is the layer stack with the result inserted, drawn on fresh paper. */
  private previewCache: { raster: unknown; canvas: HTMLCanvasElement; x: number; y: number; paper: boolean } | null = null;
  private pop: HTMLElement | null = null;
  /** The options bar has no room (tiny hosts): the bar itself leads the ▾ popover. */
  private barInPop = false;
  private activeOff: Array<() => void> = [];
  private destroyed = false;
  private starting = false;
  /** Sent prompts with their scope, newest first (↑ / ↓ and Recent); `historyAt` -1 is the draft being typed. */
  private history: SentPrompt[] = [];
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
  /**
   * Why Generate can't run on this box or picture (its limits, nothing to change, policy), before it is pressed.
   * `text` is the runtime's own English, which tells one reason from another; `say` is what is shown.
   */
  private limit: { code: string; text: string; say: Live } | null = null;
  /** The layer a picture action will change, named in the bar ("On: Layer 2"), when it isn't the active one. */
  private on: string | null = null;
  /** What the last invalidation saw: a different frame, layer or box clears an old failure. */
  private sig = "";
  private retryTimer = 0;
  /** Each action's own words; "" is Draw from words (create, box and edit share it). */
  private readonly drafts = new Map<string, string>();
  /** What the field would change now ("box", "layer"…): a new one clears words already sent. */
  private scopeKey = "";
  /** The layer and frame each result was captured from: its preview sits where Keep puts it. */
  private readonly sources = new WeakMap<AiRunOutcome, { layer: string; frame: string; box?: { x: number; y: number; w: number; h: number } }>();
  /** The area a run works on, outlined while it runs (a box shows its own outline). */
  private runBox: { x: number; y: number; width: number; height: number } | null = null;
  /** The art an armed action will change, outlined the same way until it runs (ruling 2). */
  private armBox: { x: number; y: number; width: number; height: number } | null = null;
  private outlineOff: (() => void) | null = null;
  private outlineTimer = 0;
  /** ids for aria-describedby in the popover. */
  private ids = 0;
  /** Pictures attached beside the prompt, for this session only (ai-pics.ts). */
  private pics: Pic[] = [];
  /**
   * The effort the person chose. Generate may run a later one while pictures are attached that only it
   * can use (`choice` is what runs); removing them, or a box that can't use them, goes back to this.
   */
  private picked: Choice | null = null;
  /** The tier chosen per provider, where tiers set options (0 = cheapest); where they are models, the model is the choice. */
  private readonly tierAt = new Map<string, number>();
  /**
   * Undo on "Switched to…", or a tier picked by hand with pictures attached: the chosen effort stays and the
   * pictures it can't use dim, until they change or the kind of request does (`heldFor`).
   */
  private held = false;
  private heldFor = "";
  /** An effort that would use the pictures but can't change this canvas or box, and why. */
  private refused: { label: string; text: string } | null = null;
  /** Whether the prompt had words when the efforts were last matched to the pictures. */
  private wordsShown = false;
  /** Providers whose connection has `enhance` (Enhance prompt), by id. */
  private readonly enhancers = new Map<string, boolean>();
  /** An Enhance prompt call in flight, and the words it rewrites. */
  private enhancing: { handle: AiEnhanceHandle; before: string; choice: Choice; action: AiActionInfo | null; started: number; what: string; doc: object } | null = null;
  /** The words the last Enhance prompt wrote, and for which model: enhancing them again waits until they change. */
  private enhanced: { words: string; model: AiModelInfo } | null = null;
  /** Enhance prompt: beside the words, at the field's end (Lucide sparkles, the wand's sparkles without the wand). */
  private readonly enhanceBtn = h("button", {
    type: "button", class: "icon ai-enhance", hidden: true, html: icon("global"),
    // A press keeps the words focused (and a phone's rewording open); the rewrite lands in them.
    onmousedown: ((ev: MouseEvent) => ev.preventDefault()) as EventListener,
    // As Stop's guard: the second click of a double-click (or a tap right after the press) never stops the rewrite it started.
    onclick: ((ev: MouseEvent) => {
      const e = this.enhancing;
      if (e && (ev.detail >= 2 || performance.now() - e.started < STOP_GUARD_MS)) return;
      void this.enhance();
    }) as EventListener,
  });
  /** Their tokens in the bar. */
  private readonly clips = h("span", { class: "ai-pics", role: "group", hidden: true });
  /** Each action's option values, kept for the session across runs and Keep (L4). */
  private readonly optionValues = new Map<string, Record<string, boolean | number | string>>();

  readonly bar: HTMLDivElement;
  /** The prompt: one line in the bar that grows to three over the canvas while focused (round 6, B6). */
  readonly input: HTMLTextAreaElement;
  /** The picked More action, as a chip before the prompt; × goes back to Draw from words. */
  private readonly act: HTMLSpanElement;
  private readonly rest: HTMLSpanElement;
  /** A 16 px ⚠ at the field's end while the card beside the bar says what is wrong. */
  private readonly warn: HTMLSpanElement;
  /** The words (or the placeholder) over the field while it isn't being typed in, so a long line ends in "…", never mid-letter (round 6 QA, M7). */
  private readonly words = h("span", { class: "ai-words", "aria-hidden": "true", hidden: true });
  /** The model chip, kept across renders so the popover it opens returns focus to it. */
  private readonly chipEl: HTMLSpanElement;
  /** The one card for a failure or a limit, with its fixes as buttons, beside the bar (ruling 5). */
  private readonly float: HTMLDivElement;
  /** A small label on the canvas: what Generate changes ("20 × 18", "Layer 2"), and while it runs, for how long (round 6, C8). */
  private readonly tag: HTMLDivElement;
  private tagOff: (() => void) | null = null;
  /** What the running request changes, as the tag names it. */
  private runScope: Live = () => "";
  /** The rail button's tip as this surface last wrote it: any other value there is the workspace's own, in the language of the moment. */
  private railTip: string | undefined;

  constructor(host: AiHost) {
    this.host = host;
    this.t = host.t;
    this.disposers.push(adoptAiStyles(host.root));
    this.input = h("textarea", {
      rows: 1, class: "ai-prompt", "aria-label": host.t("aiHints.name.draw"), autocomplete: "off", spellcheck: "true", maxlength: 1000, enterkeyhint: "go",
      // Examples and Recent open under it as a list (A4).
      role: "combobox", "aria-autocomplete": "list", "aria-expanded": "false",
    });
    this.input.addEventListener("keydown", (ev) => {
      // Undo of a rewrite: the browser's own step when it kept one, else this surface's (Firefox keeps none inside a
      // shadow root, even after insertText reports success).
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && ev.key.toLowerCase() === "z") {
        const step = this.wordUndo.at(-1);
        if (step && !step.native && this.undoWords()) {
          ev.preventDefault();
          ev.stopPropagation();
          return;
        }
        if (step?.native) setTimeout(() => { if (this.wordUndo.at(-1) === step) this.undoWords(); });
      }
      if (ev.key === "Escape" && !ev.isComposing && this.enhancing) {
        // Esc stops a rewrite before it leaves the field.
        ev.preventDefault();
        ev.stopPropagation();
        this.enhancing.handle.stop();
        return;
      }
      if (ev.key === "Escape" && !ev.isComposing) {
        // One Esc closes an open list and leaves the field for the canvas, never the page: the next tool letter
        // picks a tool instead of typing into a paid prompt (round 6 QA, F6). With results Enter keeps there.
        ev.preventDefault();
        ev.stopPropagation();
        this.suggestDismissed = true;
        this.suggest?.close();
        this.toCanvas();
        return;
      }
      // ↓ in the empty field opens the list again after Esc (or after focus the editor gave).
      const reopen = ev.key === "ArrowDown" && !this.input.value && this.suggestDismissed;
      if (reopen) {
        this.suggestDismissed = false;
        this.syncSuggest();
      }
      if (reopen || this.suggest?.key(ev) || this.historyKey(ev)) {
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }
      if (ev.key !== "Enter" || ev.isComposing) return;
      ev.preventDefault();
      ev.stopPropagation();
      this.submit();
    });
    // Enter that arrives only as a line break (some on-screen keyboards) sends too; the words never hold a newline.
    this.input.addEventListener("beforeinput", (ev) => {
      if (ev.inputType === "historyUndo" && !this.wordUndo.at(-1)?.native && this.undoWords()) {
        ev.preventDefault();
        return;
      }
      if (ev.inputType === "insertFromPaste") {
        // A paste past the field's 1,000 characters is cut there: it says so (round 6 QA, low).
        const t = this.input, pasted = ev.dataTransfer?.getData("text/plain") ?? ev.data ?? "";
        this.pasteCut = t.value.length - Math.abs((t.selectionEnd ?? 0) - (t.selectionStart ?? 0)) + pasted.length > t.maxLength;
        return;
      }
      if (ev.inputType !== "insertLineBreak" && ev.inputType !== "insertParagraph") return;
      ev.preventDefault();
      if (!ev.isComposing) this.submit();
    });
    this.input.addEventListener("input", (ev) => {
      // The person's own change ends the rewrite's undo steps (the field's own undo takes over).
      if (ev.isTrusted) this.wordUndo.length = 0;
      // Pasted lines become one: Enter sends, so a newline could never be typed.
      const t = this.input, v = t.value, one = v.replace(/\s*[\r\n]+\s*/g, " ");
      if (one !== v) {
        const at = Math.max(0, (t.selectionStart ?? v.length) - (v.length - one.length));
        t.value = one;
        t.setSelectionRange(at, at);
      }
      this.syncGrow();
      // After a paste the caret stays in view, at the end of what came in.
      if (t.selectionStart === t.value.length) t.scrollTop = t.scrollHeight;
      if (this.pasteCut) {
        this.pasteCut = false;
        this.host.notify(this.t("ai.words.cut", { max: new Intl.NumberFormat(this.host.locale()).format(this.input.maxLength) }));
      }
      // What is typed becomes the draft ↓ comes back to; an emptied field lists again.
      this.historyAt = -1;
      if (!this.input.value) this.suggestDismissed = false;
      // A changed prompt is a new request: the last failure no longer applies. Words or none may change what pictures go.
      if (this.problem || this.hint || (this.pics.length && !!this.input.value.trim() !== this.wordsShown)) {
        this.problem = this.hint = null;
        this.renderBar();
      } else this.syncEnhance();
      this.syncSuggest();
    });
    this.input.addEventListener("focus", () => {
      // Focus the person gives (a tab, a press) lists again; focus the editor gives does not.
      if (!this.quiet) this.suggestDismissed = false;
      this.syncSuggest();
      this.syncGrow();
    });
    this.input.addEventListener("pointerdown", () => {
      this.suggestDismissed = false;
      this.syncSuggest();
    });
    this.input.addEventListener("blur", () => {
      this.suggest?.close();
      this.syncGrow();
      this.input.scrollTop = 0;
      // Left without sending: back to the results (a press on Generate lands first, and starts the run).
      if (this.wording) window.setTimeout(() => this.endWording(), 250);
      // "Describe what you want first." asked once; leaving the field lets it go (round 6 QA, low).
      if (this.hint) {
        this.hint = null;
        this.renderBar();
      }
    });
    this.rest = h("span", { class: "ai-rest" });
    this.act = h("span", { class: "ai-act", role: "group", hidden: true });
    this.warn = h("span", { class: "ai-warn", role: "img", hidden: true, html: WARN });
    // The separator after the tool's ▾, as in every tool's bar.
    this.bar = h("div", { class: "ai-bar" }, h("span", { class: "sep" }), this.act, this.input, this.words, this.enhanceBtn, this.warn, this.clips, this.rest);
    // A picture pasted into the focused prompt or dropped on the bar is attached (a paste elsewhere still goes to the canvas).
    this.input.addEventListener("paste", (ev) => {
      const files = images(ev.clipboardData);
      if (!files.length) return;
      ev.preventDefault();
      void this.attach(files);
    });
    const dragging = (ev: DragEvent) => !!ev.dataTransfer?.types.includes("Files") && this.phase !== "running";
    this.bar.addEventListener("dragover", (ev) => {
      if (!dragging(ev)) return;
      ev.preventDefault();
      this.bar.classList.add("ai-drop");
    });
    this.bar.addEventListener("dragleave", () => this.bar.classList.remove("ai-drop"));
    this.bar.addEventListener("drop", (ev) => {
      this.bar.classList.remove("ai-drop");
      if (!dragging(ev)) return;
      ev.preventDefault();
      ev.stopPropagation();
      void this.attach(images(ev.dataTransfer));
    });
    this.float = h("div", { class: "ai-float", role: "group", "aria-label": host.t("ai.float.problem"), "data-keep-clear": "", hidden: true });
    this.tag = h("div", { class: "ai-tag", "aria-hidden": "true" });
    this.disposers.push(() => (this.tagOff?.(), this.tag.remove()));
    this.chipEl = this.makeChip();
    this.disposers.push(() => this.float.remove());
    // Hold \ to see the picture before: the key down arrives through key(); its release ends it anywhere.
    const release = (ev: Event) => {
      if (ev.type !== "keyup" || (ev as KeyboardEvent).key === "\\") this.setCompare(false);
    };
    host.root.addEventListener("keyup", release);
    window.addEventListener("blur", release);
    // An on-screen keyboard opening or closing changes how far a focused prompt may grow.
    const refit = () => { if (this.root().activeElement === this.input) this.syncGrow(); };
    window.visualViewport?.addEventListener("resize", refit);
    this.disposers.push(() => {
      host.root.removeEventListener("keyup", release);
      window.removeEventListener("blur", release);
      window.visualViewport?.removeEventListener("resize", refit);
    });
    // The examples and the result strip follow the bar when the editor's box changes size.
    if (typeof ResizeObserver === "function") {
      const place = (room = true) => {
        this.suggest?.place();
        this.syncDock();
        // Across the compact width the thumbnails change between a row and a sheet, and the bar with them.
        if (this.phase === "results" && (this.compact() !== this.wasCompact || this.narrow() !== this.wasNarrow)) this.renderBar();
        else this.strip?.place();
        // Again once the editor has moved the bar for the new size, so the row stays anchored to it (M8), after a re-render too.
        requestAnimationFrame(() => (this.fit(), this.strip?.place(), this.syncWords()));
        this.placeFloat();
        if (room && this.syncRoom()) host.layout();
      };
      // The bar's room is measured before every refit, so the artwork is fitted to the bar as it is now (no zoom
      // flicker when Undo and Redo join the first group at Keep). Setting it inside this observer's callback resizes
      // the options bar beside the groups it observes: a ResizeObserver loop (WebKit reports it).
      host.beforeRefit(() => {
        if (this.active && this.syncRoom()) host.layout();
      });
      this.disposers.push(() => host.beforeRefit(null));
      this.placeWatch = new ResizeObserver((entries) => {
        if (entries.some((e) => e.target === host.app)) return place();
        place(false);
        host.chromeFrame();
      });
      this.placeWatch.observe(host.app);
      // The bar's room is between the top side groups: Undo and Redo joining the first group at the first edit (Keep) narrow it.
      for (const side of host.app.querySelectorAll<HTMLElement>(":scope > :is(.bar.lead, .bar.quick-actions, .bar.end-bar)")) this.placeWatch.observe(side);
      // A message coming or going in the toast lane moves them clear of it.
      this.placeWatch.observe(host.feedback);
    }
    // A different drawing makes results meaningless (the runtime also checks at Keep).
    this.disposers.push(host.editor.events.on("document", () => {
      this.forgetDiscarded();
      this.kept = null;
      // A new canvas (a size Generate can't draw on, say) is checked again at once (M4).
      this.invalidate(true);
      if (!this.entries.length) return;
      this.clearResults();
      host.notify(this.t("ai.staleDoc"));
    }));
    // While a job runs or results wait, no press (mouse, pen or touch) may move the box out from under
    // them. The canvas still takes focus, so Enter and Esc work at once; pinch and panning still work.
    host.viewport.inertInput = () => {
      if (!this.active || this.phase === "idle" || host.editor.isHolding) return false;
      // A press on the art while results wait points at Keep.
      const k = this.rest.querySelector(".ai-keep");
      k?.classList.remove("ai-flash");
      void (k as HTMLElement | null)?.offsetWidth;
      k?.classList.add("ai-flash");
      return true;
    };
    this.disposers.push(() => void (host.viewport.inertInput = null));
    // The words this surface keeps outside its render methods, and every render again, on a change of language.
    this.relabel();
    const relocalize = () => this.relocalize();
    host.relocalizers.add(relocalize);
    this.disposers.push(() => void host.relocalizers.delete(relocalize));
    this.ready = this.init();
  }

  /** The names of the parts that are built once and that no render method writes. */
  private relabel(): void {
    this.enhanceBtn.setAttribute("aria-label", this.t("ai.enhance.label"));
    this.clips.setAttribute("aria-label", this.t("aiPics.group"));
    this.warn.setAttribute("aria-label", this.t("ai.float.problem"));
  }

  /**
   * The language changed: every word this surface shows is written again. Its render methods rebuild their
   * text from state (a failure is kept as what it says, not as the words it said), so this only empties the
   * memos that guard text and runs them all; the dialogs follow by themselves (`l` in `h()`).
   */
  private relocalize(): void {
    if (this.destroyed) return;
    this.relabel();
    // The action chip is rebuilt only for another action.
    delete this.act.dataset.id;
    this.renderAll();
    this.syncTag();
    // The workspace renders after this and may write the rail button's own name and tip again.
    queueMicrotask(() => this.destroyed || this.syncRail());
  }

  /** A provider's display name (a model, an action, an option, a choice, a tier) in the editor's language, where its `keys` name a message. */
  private name(x: Named): string {
    return this.host.field(x, "label");
  }

  /** The words of a failure from the runtime or a provider: its catalog message when it names one, else its own text, else `fallback`. */
  private sayFailure(f: Failure | null | undefined, fallback: () => string): string {
    return f && (f.message || typeof f.key === "string") ? this.host.say({ key: f.key, vars: f.vars, message: f.message || fallback() }) : fallback();
  }

  /** Said while Enhance prompt works, and by Generate while it waits for it. */
  private enhancingWords(): string {
    return this.t("ai.enhance.working", KEYS);
  }

  /** A place in the provider's line: "3rd in line". */
  private inLine(place: number): string {
    return this.t(IN_LINE[new Intl.PluralRules(this.host.locale(), { type: "ordinal" }).select(place)] ?? "ai.queue.ordinalOther", { place });
  }

  /** Things in a row, joined as the language joins them: "a, b, c" in English. */
  private list(items: readonly string[]): string {
    return new Intl.ListFormat(this.host.locale(), { style: "short", type: "unit" }).format(items);
  }

  /**
   * The model's name in the bar: a label, not a second door to the popover the tool's ▾ opens (round 6,
   * D12). Its tip has the price and, once known, the balance.
   */
  private makeChip(): HTMLSpanElement {
    return h("span", { class: "ai-chip" }, h("span", { class: "dropdown-content" }));
  }

  /** The float sits beside the bar, toward the middle of the editor, never past its edges (a long one scrolls; M3). */
  private placeFloat(): void {
    const f = this.float;
    if (f.hidden || !f.isConnected) return;
    f.style.maxHeight = "";
    placeClear(f, this.host.app, this.bar.getBoundingClientRect(), true);
    const a = this.host.app.getBoundingClientRect(), r = f.getBoundingClientRect();
    const over = Math.max(a.top + 8 - r.top, r.bottom - a.bottom + 8);
    if (over > 0) f.style.maxHeight = `${r.height - over}px`;
  }

  /**
   * One synchronous pass after a frame, layer, box, undo or redo change (H4): what the field would
   * change, its placeholder and name, a failure that no longer applies and the limits are all redone now.
   */
  private invalidate(history: boolean): void {
    this.previewCache = null;
    if (!this.active) return;
    const ed = this.host.editor;
    const b = ed.selection?.bounds;
    const sig = `${ed.activeFrameId} ${ed.activeLayerId} ${b ? `${b.x},${b.y},${b.w},${b.h}` : ""} ${ed.doc.layers.length} ${ed.doc.frames.length} ${ed.doc.width}x${ed.doc.height}`;
    const moved = sig !== this.sig;
    this.sig = sig;
    const stale = (moved || history) && this.phase === "idle" && !!(this.problem || this.hint);
    if (stale) this.problem = this.hint = null;
    // A box drawn or gone may change what pictures go and which effort uses them.
    if (stale || (moved && this.pics.length) || this.syncLimit() || this.syncOn() || history) (this.pics.length ? this.renderAll() : this.renderBar());
    else {
      this.syncPlaceholder();
      this.syncSuggest();
      this.syncEnhance();
    }
    this.syncPreview();
  }

  /** The art layer a picture action will change, named in the bar when it isn't the active one (H1): true when it changed. */
  private syncOn(): boolean {
    let next: string | null = null;
    const rt = this.runtime;
    if (rt && this.phase === "idle" && this.action) {
      const id = rt.artLayer(this.action);
      const ed = this.host.editor;
      if (id && id !== ed.activeLayerId) next = ed.doc.layer(id)?.name ?? null;
    }
    if (next === this.on) return false;
    this.on = next;
    return true;
  }

  // ---------------------------------------------------------------- setup and catalog

  private async init(): Promise<AiRuntime | null> {
    try {
      const opt = this.host.option;
      // The loader form: no providers, a load function.
      const options = !opt.providers && typeof opt.load === "function" ? await opt.load() : (opt as AiOptions);
      if (this.destroyed) return null;
      this.options = options;
      this.runtime = new AiRuntime({ editor: this.host.editor, options, codec: browserCodec({ encodePng, decodeImage }) });
      this.palette = (await this.runtime.getPreference("palette").catch(() => null)) === "keep" ? "keep" : "document";
      this.history = readHistory(await this.runtime.getPreference("prompts").catch(() => null));
      await this.refresh();
      // No key yet: Generate opens the key dialog next, so its code loads alongside.
      if (!this.catalog.length && !this.hostOnly) void dialogs().catch(() => {});
      return this.runtime;
    } catch (e) {
      this.failed = true;
      this.host.notify(this.t("ai.start.failedWhy", { reason: this.host.say(e) }), "error");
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
        return models.length ? { def, models } : { def, text: () => this.t("ai.noModels", { provider: def.label }) };
      } catch (e) {
        const f = e as Failure | null;
        return { def, text: () => this.sayFailure(f, () => failureText(this.t, { code: f?.code ?? "unavailable" }, def.label)), ...(f?.code && { code: f.code }) };
      }
    }));
    const catalog = loaded.filter((x): x is { def: AiProviderDefinition; models: readonly AiModelInfo[] } => !!x && "models" in x);
    this.broken = loaded.filter((x): x is { def: AiProviderDefinition; text: Live; code?: string } => !!x && "text" in x);
    this.catalog = catalog;
    // Whether each can enhance words: a property of its connection (no network).
    await Promise.all(catalog.map(async ({ def }) => this.enhancers.set(def.id, await rt.enhancer(def))));
    const find = (pid?: string | null, mid?: string | null): Choice | null => {
      const entry = catalog.find((c) => c.def.id === pid);
      const model = entry?.models.find((m) => m.id === mid);
      return entry && model ? { def: entry.def, model } : null;
    };
    const saved = (await rt.getPreference("model").catch(() => null))?.split("/") ?? [];
    for (const { def } of catalog) {
      const t = Number(await rt.getPreference(`tier:${def.id}`).catch(() => null) ?? NaN);
      if (Number.isInteger(t) && t >= 0 && t <= 2) this.tierAt.set(def.id, t);
    }
    const first = catalog[0];
    const before = this.choice?.model;
    this.choice = (this.choice && find(this.choice.def.id, this.choice.model.id))
      ?? find(saved[0], saved.slice(1).join("/"))
      ?? find(this.options?.defaultModel?.provider, this.options?.defaultModel?.model)
      ?? (first ? { def: first.def, model: first.models[0]! } : null);
    if (this.choice?.model !== before) this.resetModelValues();
    if (this.action && !this.choice?.model.actions?.some((a) => a.id === this.action!.id)) this.setAction(null);
  }

  /**
   * The key dialog, or a host provider's own sign-in. `then` is the press that led here (Generate): once a
   * key is checked or the host signs in, it runs once, with the words as they are then (never on a cancel).
   */
  setup(initial?: AiProviderDefinition, kind: SetupKind = "generate", then?: () => void): void {
    void this.ready.then((rt) => {
      const options = this.options;
      if (!rt || !options) return;
      // Host-run providers need no key: signed out of the host, its own sign-in is the setup.
      if (this.hostOnly) {
        const out = this.broken.find((b) => b.code === "auth" && b.def.signIn);
        if (out) return this.signIn(out.def, then);
        if (!this.catalog.length) this.host.notify(this.broken[0]?.text() ?? this.t("ai.unavailable"), "error");
        return;
      }
      this.quietToasts();
      // The press runs once a key is checked and the dialog has closed (never on Cancel, never behind it).
      let next = then, saving = false, armed = false, shut = false;
      /** Both done (a key checked, the dialog closed), whichever finished last: the press runs once. Closed with no key saved: never. */
      const go = () => {
        if (!shut || (saving && !armed)) return;
        const run = armed ? next : undefined;
        next = undefined;
        if (run && this.choice) run();
      };
      void dialogs(this.host.root).then(({ openSetup }) => openSetup({
        host: this.host, runtime: rt, options, accounts: this.accounts, initial, kind, generate: !!then,
        fee: (def) => price(def.costLabel, def.costHint),
        closed: () => {
          shut = true;
          go();
        },
        saved: async (def) => {
          saving = true;
          const first = !this.catalog.length;
          await this.refresh();
          if (first || !this.choice || this.choice.def.id !== def.id) {
            const entry = this.catalog.find((c) => c.def.id === def.id);
            if (entry) this.choose({ def, model: entry.models[0]! });
          }
          this.host.closePopover();
          // The Generate tool, selected (nothing shows it while Use AI is off).
          this.host.setShown(true, true);
          this.renderAll();
          if (next) {
            armed = true;
            return go();
          }
          // The dialog returns focus to its opener as it closes; the canvas takes it after, as after P, so a
          // tool letter typed next picks a tool and never lands in a paid prompt (round 6 QA, D2).
          setTimeout(() => this.focus(), 0);
        },
        removed: () => void this.refresh().then(() => this.renderAll()),
        cleared: () => {
          this.stop();
          this.clearResults();
          this.forgetDiscarded();
          this.catalog = [];
          this.broken = [];
          this.choice = this.picked = null;
          this.held = false;
          this.history = [];
          this.historyAt = -1;
          // As if never set up: this session's words, option values and More's open state go too.
          this.setAction(null);
          this.input.value = "";
          this.drafts.clear();
          this.optionValues.clear();
          this.modelValuesBy.clear();
          this.modelValues = {};
          this.pics = [];
          this.lastParams = null;
          this.moreOpen = this.optionsOpen = false;
          this.host.notify(this.t("aiSetup.keysRemoved"));
          // A provider that needs no key still works.
          void this.refresh().then(() => this.renderAll());
        },
      })).catch((e: unknown) => this.host.notify(this.host.say(e), "error"));
    });
  }

  /**
   * The host's own sign-in. Once it closes (a host's throw counts as closed), the providers are read again, so a
   * key it now holds is used; `then` runs only for the latest sign-in, and only if a provider is then ready.
   */
  private signIn(def: AiProviderDefinition, then?: () => void): void {
    const me = this.signingIn = {};
    void Promise.resolve().then(() => def.signIn?.()).catch(() => {}).then(async () => {
      if (this.destroyed || this.phase === "running") return;
      if (this.problem?.code === "auth") this.problem = null;
      await this.refresh();
      this.renderAll();
      if (this.choice && me === this.signingIn) then?.();
    });
  }

  hidden(): void {
    this.hideReady?.();
    this.hideReady = null;
  }

  keyed(): boolean {
    return !this.runtime || !this.hostOnly;
  }

  /** AI couldn't start: load the providers again. */
  private retry(): void {
    this.failed = false;
    this.renderBar();
    this.ready = this.init();
  }

  private get hostOnly(): boolean {
    const defs = this.runtime?.definitions() ?? [];
    return defs.length > 0 && defs.every((d) => d.auth !== "key");
  }

  private choose(choice: Choice): void {
    const changed = this.choice?.model !== choice.model;
    this.choice = this.picked = choice;
    // Picked by hand with pictures attached: it is the choice (those it can't use dim).
    if (this.pics.length) this.hold();
    if (changed) {
      this.resetModelValues();
      this.lastParams = null;
      this.problem = this.hint = null;
    }
    this.followAction(choice.model);
    void this.runtime?.setPreference("model", `${choice.def.id}/${choice.model.id}`).catch(() => {});
    this.renderAll();
  }

  /**
   * The armed action as `model` offers it (another tier may run it another way, like Make it move): its
   * values carry over where they still apply; one `model` lacks is cleared.
   */
  private followAction(model: AiModelInfo): void {
    const a = this.action;
    if (!a) return;
    const same = model.actions?.find((x) => x.id === a.id);
    if (!same) return this.setAction(null);
    if (same === a) return;
    const v: Record<string, boolean | number | string> = defaults(same.options);
    for (const o of same.options ?? []) {
      const old = this.values[o.id];
      if (old === undefined || typeof old !== typeof v[o.id] && v[o.id] !== undefined) continue;
      if (typeof old === "number" && ((o.min !== undefined && old < o.min) || (o.max !== undefined && old > o.max))) continue;
      if (o.type === "choice" && !o.choices?.some((c) => c.value === old)) continue;
      v[o.id] = old;
    }
    this.action = same;
    this.optionValues.set(same.id, v);
    this.values = v;
  }

  // ---------------------------------------------------------------- tiers

  /** The tiers of `c`'s model, the model each runs, and the one chosen; null without tiers. */
  private tierState(c: Choice | null = this.choice): { tiers: readonly AiTierInfo[]; models: Array<AiModelInfo | undefined>; at: number; byModel: boolean } | null {
    const list = c?.model.tiers;
    if (!c || !Array.isArray(list) || list.length < 2) return null;
    const tiers = list.slice(0, 3);
    const family = this.catalog.find((x) => x.def === c.def)?.models ?? [];
    const byModel = tiers.every((t) => typeof t.model === "string");
    const at = byModel ? tiers.findIndex((t) => t.model === c.model.id) : Math.min(this.tierAt.get(c.def.id) ?? 1, tiers.length - 1);
    return { tiers, models: tiers.map((t) => tierModel(family, c.model, t)), at, byModel };
  }

  /** The tiers as choices for the request Generate would send (an armed action, else the prompt). */
  private groups(c: Choice | null = this.choice, a: AiActionInfo | null = this.action): TierGroup[] | null {
    const st = this.tierState(c);
    if (!st || !c) return null;
    const rt = this.runtime;
    const why: Array<string | null> = [];
    const keys = st.tiers.map((t, i) => {
      const m = st.models[i];
      const act = a && m?.actions?.find((x) => x.id === a.id);
      if (!m || (a && !act)) return why.push(this.t("ai.tier.notHere")), null;
      // One that can't run this request on this canvas or box says why instead.
      let f: { code: string; message: string } | null = null;
      try {
        f = rt && this.phase === "idle" ? rt.check(this.params({ def: c.def, model: m }, this.input.value.trim() || "x", act || null, i)) : null;
      } catch { /* no target */ }
      if (f && (f.code === "too-large" || f.code === "empty")) return why.push(this.host.say(f) || this.t("ai.tier.cantRun")), null;
      why.push(null);
      return act ? JSON.stringify(act) : `${m.id} ${JSON.stringify(t.options ?? {})}`;
    });
    // Each choice is named by one of the tiers (tierGroups picks which, and passes its `keys` on): its name in the editor's language.
    return tierGroups(st.tiers, keys, why).map((g) => ({ ...g, label: this.name(g) }));
  }

  /** The tier choices for the popover: each its name, whether chosen, price, why not, and what a press does. */
  private tierChoices(def: AiProviderDefinition | undefined = this.choice?.def): { byModel: boolean; list: Array<{ label: string; checked: boolean; fee: string | null; why: string | null; hint: string | null; pick: () => void }> } | null {
    const entry = this.catalog.find((x) => x.def === def);
    if (!entry) return null;
    const c: Choice = this.choice?.def === def && this.choice ? this.choice : { def: entry.def, model: entry.models[0]! };
    const st = this.tierState(c);
    const gs = this.groups(c);
    if (!st || !gs) return null;
    const at = this.choice?.def === def ? st.at : -1;
    return { byModel: st.byModel, list: gs.map((g) => {
      const i = pressTier(g, at);
      const m = st.models[i];
      const a = this.action && m?.actions?.find((x) => x.id === this.action!.id);
      return {
        label: g.label, checked: at >= g.from && at <= g.to,
        fee: m ? this.fee(a || null, { def: c.def, model: m }, i) : null,
        why: g.why ?? null,
        hint: m && st.byModel ? this.picsWhy({ def: c.def, model: m }) : null,
        pick: () => this.pressTier(c, g),
      };
    }) };
  }

  /** A press on a tier choice: the stored tier stays when inside it, else its cheapest. */
  private pressTier(c: Choice, g: TierGroup): void {
    const st = this.tierState(c);
    if (!st) return;
    const next = pressTier(g, this.choice?.def === c.def ? st.at : -1);
    if (st.byModel) {
      const m = st.models[next];
      if (m) this.choose({ def: c.def, model: m });
      return;
    }
    if (this.choice?.def !== c.def) this.choose(c);
    if (this.pics.length) this.hold();
    this.tierAt.set(c.def.id, next);
    void this.runtime?.setPreference(`tier:${c.def.id}`, String(next)).catch(() => {});
    this.lastParams = null;
    this.problem = this.hint = null;
    this.renderAll();
  }

  /** The name of the tier choice Generate runs now ("Best" for Make it move on Better), else null. */
  private tierLabel(c: Choice | null = this.choice): string | null {
    const st = this.tierState(c);
    const gs = st && this.groups(c);
    const g = gs && gs.length > 1 ? gs[groupOf(gs, st!.at)] : null;
    return g?.label ?? null;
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
    let v = action && this.optionValues.get(action.id);
    if (action && !v) {
      this.optionValues.set(action.id, v = defaults(action.options));
    }
    this.values = v || {};
  }

  /** The chosen model's own option values: as last set this session, else its defaults (a different model has different ones). */
  private resetModelValues(): void {
    const c = this.choice;
    if (!c) return void (this.modelValues = {});
    const key = `${c.def.id}/${c.model.id}`;
    let v = this.modelValuesBy.get(key);
    if (!v) this.modelValuesBy.set(key, v = defaults(c.model.options));
    this.modelValues = v;
  }

  private get allowActions(): boolean {
    return this.options?.allow?.actions !== false;
  }

  // ---------------------------------------------------------------- tool lifecycle

  activate(on: boolean): void {
    if (this.active === on) return;
    this.active = on;
    this.host.app.classList.toggle("ai-on", on);
    if (!on) this.host.app.classList.remove("ai-set");
    // Undo of a Keep brings its results back only while Generate stays the tool.
    if (!on) this.kept = null;
    // Another tool: a rewrite in flight stops (it would land in words no longer shown).
    if (!on) this.enhancing?.handle.stop();
    for (const off of this.activeOff.splice(0)) off();
    if (on) {
      // Back in Generate: the way back is no longer needed.
      this.hideReady?.();
      // Providers may have come or gone (a host's list, a key removed elsewhere) since the last look.
      if (this.runtime && this.phase === "idle") void this.refresh().then(() => this.renderAll());
      const ed = this.host.editor;
      // Pixel events come per stroke step: the target rescan waits for a pause.
      // A frame, layer, box, Undo or Redo is redone at once (H4).
      this.sig = "";
      this.activeOff.push(ed.events.on("state", () => this.invalidate(false)), ed.events.on("history", () => (this.syncKept(), this.invalidate(true))), ed.events.on("pixels", () => {
        this.previewCache = null;
        this.queuePlaceholder(250);
      }));
    }
    this.syncPreview();
    this.renderAll();
  }

  /** Enter in the field: keep the result these words made, say why it can't run, or generate. */
  private submit(): void {
    if (this.phase === "results" && this.input.value.trim() === this.resultPrompt) this.keep();
    // Can't run here: Enter says why, as Generate does (its card already shows; M4).
    else if (this.phase === "idle" && this.limit) this.host.announce(this.limit.say());
    else void this.generate(false);
  }

  /**
   * While focused and idle, words wider than the field wrap onto up to three lines (two over a box
   * near the bar) drawn over the canvas, then scroll; the bar keeps its height. It grows down from a
   * bar at the top, up from one at the bottom (round 6, B6), and never past the visible page, so an
   * on-screen keyboard (checked on an Android phone) leaves every line in sight.
   */
  private syncGrow(): void {
    const t = this.input, s = t.style;
    const on = this.active && this.phase === "idle" && !this.barInPop && this.root().activeElement === t;
    t.removeAttribute("data-grow");
    t.removeAttribute("data-scroll");
    s.height = s.margin = "";
    this.syncWords();
    if (!on) return;
    const one = t.offsetHeight;
    t.setAttribute("data-grow", "");
    const lh = parseFloat(getComputedStyle(t).lineHeight) || 20;
    const pad = one - lh;
    const lines = Math.round((t.scrollHeight - pad) / lh);
    if (lines < 2) return t.removeAttribute("data-grow");
    const r = t.getBoundingClientRect(), a = this.host.app.getBoundingClientRect();
    const down = r.top - a.top < a.height / 2;
    let max = 3;
    // A box just under the field keeps its top rows in sight.
    const b = this.host.editor.selection?.bounds, art = this.artRect();
    if (down && b && art) {
      const top = art.top + (b.y * art.height) / this.host.editor.doc.height;
      if (top < r.bottom + 2 * lh + 8 && top > r.top) max = 2;
    }
    // A notice with Undo (Prompt enhanced, Shortened to fit…) stays clear: the lines stop short of it.
    const o = this.offerToast?.element;
    if (o && !o.hidden && o.isConnected && o.offsetHeight) {
      const n = o.getBoundingClientRect();
      if (n.left < r.right && n.right > r.left && (down ? n.bottom > r.top : n.top < r.bottom)) {
        max = Math.min(max, 1 + Math.floor(((down ? n.top - r.bottom : r.top - n.bottom) - 8) / lh));
      }
    }
    // The visible page (what an on-screen keyboard leaves) bounds the extra lines.
    const vv = window.visualViewport;
    if (vv) max = Math.min(max, 1 + Math.floor(((down ? vv.offsetTop + vv.height - r.bottom : r.top - vv.offsetTop) - 8) / lh));
    if (max < 2) return t.removeAttribute("data-grow");
    const grown = Math.min(lines, max) * lh + pad;
    // Past the lines shown it scrolls: its padding becomes a border the words never show through, so no
    // sliver of a line past them peeks in (round 6 QA, F8).
    t.toggleAttribute("data-scroll", lines > max);
    s.height = `${grown}px`;
    s.margin = down ? `0 0 ${one - grown}px` : `${one - grown}px 0 0`;
    t.toggleAttribute("data-up", !down);
  }

  /** Shows the field's words (or placeholder) on one line ending in "…" while it isn't focused; typing shows the field itself. */
  private syncWords(): void {
    const t = this.input, m = this.words;
    const show = this.active && !t.hidden && this.root().activeElement !== t && !!t.offsetWidth;
    t.classList.toggle("ai-mirrored", show);
    m.hidden = !show;
    if (!show) return;
    if (m.textContent !== (t.value || t.placeholder)) m.textContent = t.value || t.placeholder;
    m.classList.toggle("ai-ph", !t.value);
    m.classList.toggle("ai-need", !t.value && t.classList.contains("ai-need"));
    m.classList.toggle("ai-quiet", t.readOnly);
    // The field's own box: both are placed against the same ancestor.
    const ms = m.style;
    ms.left = `${t.offsetLeft}px`;
    ms.top = `${t.offsetTop}px`;
    ms.width = `${t.offsetWidth}px`;
    ms.height = `${t.offsetHeight}px`;
    ms.padding = getComputedStyle(t).padding;
  }

  focus(): void {
    // A tool letter typed next must pick that tool, not land in a paid prompt (round 6, A2): Enter or / opens the field.
    this.toCanvas();
    if (this.phase === "idle" && !this.input.hidden) this.host.announce(this.t("ai.announce.focus", KEYS));
  }

  /** Focus on the drawing, inside the editor: single-key tools work at once, and Ctrl+Z undoes. */
  private toCanvas(): void {
    this.host.stage.querySelector("canvas")?.focus({ preventScroll: true });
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
    if (this.enhancing && ev.key === "Escape") return this.enhancing.handle.stop(), true;
    if (this.phase === "results") {
      if (ev.key === "\\") return ev.repeat || this.setCompare(true), true;
      if (ev.key === "Enter") return this.keep(), true;
      // Esc never throws away paid results (round 6 QA, F4): it only leaves a field or a menu. Delete is Discard's own key, and Undo brings them back.
      if (ev.key === "Delete" || ev.key === "Backspace") return this.discard(), true;
      if (ev.key === "Escape") return this.host.announce(this.t("ai.announce.keys", KEYS)), true;
      if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") return this.page(ev.key === "ArrowLeft" ? -1 : 1), true;
      return ev.key.startsWith("Arrow");
    }
    if (this.phase === "idle") {
      // Enter (unless the keyboard crosshair is out) or / moves into the field: typing there is a choice, never a tool key's side effect.
      if ((ev.key === "/" || (ev.key === "Enter" && !this.host.crosshair() && !this.host.editor.floating)) && this.input.isConnected && !this.input.hidden && this.input.offsetWidth) {
        this.suggestDismissed = false;
        this.input.focus({ preventScroll: true });
        return true;
      }
      return false;
    }
    if (this.phase === "running") {
      // The results already there still step with ← → while the next one works.
      if ((ev.key === "ArrowLeft" || ev.key === "ArrowRight") && this.entries.length > 1) return this.pageTo(this.at + (ev.key === "ArrowLeft" ? -1 : 1)), true;
      // Esc never stops a paid request; the box stays put while it runs.
      return ev.key === "Escape" || ev.key === "Enter" || ev.key === "Delete" || ev.key === "Backspace" || ev.key.startsWith("Arrow");
    }
    return false;
  }

  // ---------------------------------------------------------------- generate

  private promptMode(): "required" | "optional" | "none" {
    return this.action?.prompt ?? "required";
  }

  /** Everything before the paid call: the guard, and whether the first-run notice is due. Null when nothing should be sent. */
  private async prepareRun(again: boolean): Promise<{ rt: AiRuntime; params: AiStartParams; notice: boolean } | null> {
    const rt = await this.ready;
    if (!rt || this.destroyed) return null;
    const choice = this.choice;
    // No provider ready yet: setup first, then this run, with the words kept. Without words, just setup.
    // It runs only if the words are still the ones it was pressed with, Generate is still the tool and nothing runs.
    const words = this.input.value;
    if (!choice) return this.setup(this.broken.find((b) => b.def.auth === "key")?.def, "generate",
      words.trim() ? () => void (this.active && this.phase === "idle" && !this.destroyed && this.input.value === words && this.generate(again)) : undefined), null;
    const prompt = this.input.value.trim();
    if (!again && !prompt && this.promptMode() === "required" && !(this.pics.length && !this.action && picturesAlone(choice.model, this.kind(choice.model)))) {
      // Said in the field itself, in red, with a small shake (motion only).
      this.hint = () => this.t("aiHints.needWords");
      this.host.announce(this.hint());
      this.suggestDismissed = true;
      this.renderBar();
      this.input.focus();
      const t = this.input;
      t.classList.remove("ai-shake");
      void t.offsetWidth;
      t.classList.add("ai-shake");
      window.setTimeout(() => t.classList.remove("ai-shake"), 400);
      return null;
    }
    const params: AiStartParams = again && this.lastParams ? this.lastParams : this.params(choice, prompt);
    let notice: boolean;
    try {
      const refused = rt.check(params);
      if (refused) return this.fail(refused, params), null;
      // A store that can't be read says it again: it is information, never a question.
      notice = await rt.needsNotice(params.provider).catch(() => true);
    } catch (e) {
      return this.fail(e, params), null;
    }
    return { rt, params, notice };
  }

  /** What Generate sends now with these words (or what `a` would send, with its defaults). */
  private params(choice: Choice, prompt: string, a = this.action, tier?: number): AiStartParams {
    const scope = a ? undefined : this.scope(choice.model);
    const values = a === this.action || a?.id === this.action?.id ? this.values : this.optionValues.get(a?.id ?? "") ?? defaults(a?.options);
    const st = this.tierState(choice);
    // A tier that sets options (an API quality) sends them over the model's own.
    const set = st && !st.byModel ? st.tiers[tier ?? st.at]?.options : undefined;
    const own = { ...(choice.model === this.choice?.model ? this.modelValues : this.modelValuesBy.get(`${choice.def.id}/${choice.model.id}`) ?? defaults(choice.model.options)), ...set };
    return {
      provider: choice.def, model: choice.model, prompt: a?.prompt === "none" ? "" : prompt, palette: this.palette,
      ...(scope && { scope }),
      ...(a ? { action: a, options: { ...values } }
        : Object.keys(own).length ? { options: { ...own } } : {}),
      // The runtime sends only what this model (or an action that takes pictures) takes for this request (ai-attach.ts).
      ...((!a || a.pictures) && this.pics.length && { attachments: this.pics.map((p) => ({ image: p.image, role: p.role, ...(p.note.trim() && { note: p.note.trim() }) })) }),
    };
  }

  /** Attaches image files as pictures (paste, drop, ▾ › Attach picture…). */
  private async attach(files: readonly Blob[]): Promise<void> {
    if (!files.length || this.phase === "running") return;
    try {
      await (await loadPics(this.host.root)).addPictures(this as unknown as PicSurface, files);
    } catch (e) {
      this.host.notify(this.host.say(e), "error");
    }
  }

  /** ▾ › Attach picture…: the system's picker (on a phone, also the camera). */
  private pickPicture(): void {
    const input = h("input", { type: "file", accept: "image/*", multiple: true });
    input.addEventListener("change", () => void this.attach([...(input.files ?? [])]));
    input.click();
    if (!this.barInPop) this.host.closePopover();
  }

  /** Why `a` can't run on this canvas or box (its limits, or nothing to change), before it is pressed. */
  private refusal(a: AiActionInfo): string | null {
    const rt = this.runtime;
    const c = this.choice;
    if (!rt || !c || this.phase !== "idle") return null;
    try {
      const f = rt.check(this.params(c, "x", a));
      return f && (f.code === "too-large" || f.code === "empty") ? this.host.say(f) : null;
    } catch {
      return null;
    }
  }

  private async generate(again: boolean): Promise<void> {
    // One start at a time: a second Enter while the first waits (loading, the notice) does nothing.
    if (this.phase === "running" || this.starting) return;
    // The words are being rewritten: Generate waits for them (Esc stops the rewrite).
    if (this.enhancing) return this.host.announce(this.enhancingWords());
    // A provider's rate limit holds every way in (Enter, a quick action), not only Try again, until it counts down.
    const p = this.problem;
    const wait = p?.def === this.choice?.def ? this.wait(p) : 0;
    if (wait > 0) return this.host.announce(this.t("ai.again.retryIn", { seconds: wait }));
    this.starting = true;
    let go: { rt: AiRuntime; params: AiStartParams; notice: boolean } | null;
    try {
      go = await this.prepareRun(again);
    } finally {
      this.starting = false;
    }
    if (!go || this.destroyed) return;
    const { rt, params, notice } = go;
    this.forgetDiscarded();
    this.kept = null;
    this.quietToasts();
    this.problem = null;
    this.hint = null;
    this.lastParams = params;
    // Recent keeps the words with what they changed (M11).
    const scope = this.historyScope();
    // The area outlined while it runs: the art an armed action outlined, else what it reads (M5).
    let win: { x: number; y: number; width: number; height: number } | undefined;
    try {
      const t = rt.target(params.scope);
      win = t.window;
      this.runBox = t.selection ? null : this.armArea() ?? t.window;
    } catch {
      this.runBox = null;
    }
    let handle: AiRunHandle;
    try {
      handle = rt.start(params, (p) => {
        if (!this.run) return;
        const was = this.run.progress?.queuePosition;
        this.run.progress = p;
        if (p.queuePosition && p.queuePosition !== was) this.host.announce(this.inLine(p.queuePosition));
        // A newer picture so far replaces the last one; it stays until results, Stop or an error.
        if (p.preview) this.run.preview = { raster: p.preview, canvas: rasterCanvas(p.preview) };
        this.renderBar();
        if (p.preview) this.syncPreview();
      });
    } catch (e) {
      return this.fail(e, params);
    }
    // Where the result will land: the layer and frame it was captured from (start makes a picture action's art layer active).
    const sel = this.host.editor.selection?.bounds;
    const source = { layer: this.host.editor.activeLayerId, frame: this.host.editor.activeFrameId, ...(sel && { box: { ...sel } }) };
    if (params.prompt) this.rememberPrompt(params.prompt, scope);
    this.suggest?.close();
    this.runScope = this.scopeName()[0];
    // How long it usually takes (C9): measured for a model's own create and edit, not for actions.
    const run: NonNullable<typeof this.run> = this.run = { handle, started: performance.now(), def: params.provider, hint: params.action ? undefined : TIME_HINTS[`${params.provider.id}/${params.model.id}`], win };
    this.phase = "running";
    // The words can't change while it runs: the field gives up focus (and its ring) to the drawing.
    if (this.root().activeElement === this.input) this.host.stage.querySelector("canvas")?.focus({ preventScroll: true });
    this.timer = window.setInterval(() => this.tick(), 1000);
    // The first run with a provider says once where the work goes (ai-providers §9.2): a toast, not a question.
    if (notice) this.firstRunNotice(rt, params.provider);
    else this.host.announce(this.t("ai.announce.generating", { provider: params.provider.label }));
    this.syncPreview();
    this.renderAll();
    try {
      const outcome = await handle.done;
      if (this.run !== run || this.destroyed) return;
      this.sources.set(outcome, source);
      // A fully transparent result is never offered as a success (round 6 QA, F2): left out on arrival, and when
      // nothing drawn is left, the empty-result message shows now, with what it cost, not later on Keep.
      const drawn = (c?: AiRunOutcome["candidates"][number]) => !!c && hasInk(c.raster.data);
      const added = outcome.output === "frames" ? (outcome.candidates.some(drawn) ? [{ outcome, index: 0 }] : [])
        : outcome.candidates.flatMap((c, index) => (drawn(c) ? [{ outcome, index }] : []));
      if (!added.length) {
        this.phase = this.entries.length ? "results" : "idle";
        this.fail({ code: "empty", ...(outcome.cost && { cost: outcome.cost }) }, params, true);
        return;
      }
      const blank = outcome.output === "frames" ? 0 : outcome.candidates.length - added.length;
      if (blank) this.host.notify(this.t("ai.announce.emptyLeftOut", { count: blank, total: outcome.candidates.length }));
      this.entries = [...this.entries, ...added].slice(-MAX_RESULTS);
      this.at = Math.max(0, this.entries.length - added.length);
      this.resetFrames();
      this.resultPrompt = params.prompt;
      // A sheet the person opened stays open as the next result arrives (round 6 QA, M3).
      this.phase = "results";
      const warnings = outcome.warnings.filter((w) => w.message).map((w) => this.host.say(w));
      if (warnings.length) this.host.notify(warnings.join(" "));
      if (this.active) this.host.announce(outcome.output === "frames" ? this.t("ai.announce.framesReady", { count: outcome.candidates.length - (outcome.unchanged ?? 0), ...KEYS })
        : this.t("ai.announce.resultReady", { number: this.at + 1, total: this.entries.length, ...KEYS }));
      // Another tool is in use: the rail dot, and a way back (M13).
      // Use AI turned off meanwhile: the result waits, unannounced, until AI is turned on again.
      else if (this.host.rail()?.hidden === false) this.hideReady = this.offer(this.t("ai.announce.readyElsewhere"), this.t("ai.show"), () => this.host.setShown(true, true));
    } catch (e) {
      if (this.run !== run || this.destroyed) return;
      const f = e as Failure | null;
      this.phase = this.entries.length ? "results" : "idle";
      if (f?.code === "cancelled") this.host.notify(failureText(this.t, { code: "cancelled" }, params.provider.label));
      else if (f?.code === "stale") {
        this.clearResults();
        this.host.notify(this.sayFailure(f, () => this.t("ai.staleDoc")));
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

  // ---------------------------------------------------------------- Enhance prompt

  /**
   * Enhance prompt beside the words: shown where the provider can enhance and the words can change; usable
   * (else aria-disabled, its tip saying why) with words in the field and a model or action that enhances them
   * for this request. While it works it is the way to stop it. `describe`: refresh its accessible description.
   */
  private syncEnhance(describe = true): void {
    const b = this.enhanceBtn, c = this.choice;
    const show = !!this.runtime && !!c && this.enhancers.get(c.def.id) === true && !this.input.hidden
      && (this.phase === "idle" || this.wording || !!this.enhancing);
    b.hidden = !show;
    if (!show || !c) return;
    let label: string, html: string, why: string | null = null, about: string;
    if (this.enhancing) {
      label = this.t("ai.enhance.stop");
      html = '<span class="ai-spin" aria-hidden="true"></span>';
      about = this.t("ai.enhance.stopAbout");
    } else {
      const info = enhanceFor(c.model, this.action, this.action ? undefined : this.kind(c.model));
      // Another provider or model may enhance the same words again.
      if (this.enhanced && this.enhanced.model !== c.model) this.enhanced = null;
      why = !this.input.value.trim() ? this.t("ai.enhance.needWords")
        : !info ? (this.action ? this.t("ai.enhance.cantAction", { provider: c.def.label, action: this.name(this.action) }) : this.t("ai.enhance.cantThis", { provider: c.def.label }))
        : this.input.value === this.enhanced?.words && c.model === this.enhanced.model ? this.t("ai.enhance.already") : null;
      label = this.t("ai.enhance.label");
      html = icon("global");
      // The art goes along when the request has some: an action's input, an edit, or reference pictures.
      const art = this.action ? this.action.input !== "none" || (this.action.pictures && this.pics.length > 0)
        : this.kind(c.model) !== "create" || this.pics.length > 0;
      about = why ?? facts(this.t(art ? "ai.enhance.sendsArt" : "ai.enhance.sends", { provider: c.def.label }), info?.costHint && this.host.field(info, "costHint"));
    }
    b.setAttribute("aria-label", label);
    if (b.dataset.html !== label) {
      b.dataset.html = label;
      b.innerHTML = html;
    }
    b.toggleAttribute("aria-busy", !!this.enhancing);
    if (why) b.setAttribute("aria-disabled", "true");
    else b.removeAttribute("aria-disabled");
    b.dataset.tip = tip(label, this.enhancing ? KEYS.esc : undefined, about);
    if (describe) this.host.describe(this.bar);
  }

  /** Rewrites the words with the provider's `enhance`, in place and undoable (Ctrl+Z in the field, or Undo on the notice). */
  private async enhance(): Promise<void> {
    if (this.enhancing) return this.enhancing.handle.stop();
    const b = this.enhanceBtn;
    if (b.getAttribute("aria-disabled") === "true") return this.host.announce(b.dataset.tip?.split("|")[2] ?? "");
    const rt = this.runtime, choice = this.choice;
    if (!rt || !choice || this.phase === "running" || this.starting) return;
    const before = this.input.value;
    const params = this.params(choice, before.trim());
    // The words and pixels go to the provider, as a run's do: the same first-use notice (and the host's own).
    this.starting = true;
    let notice: boolean;
    try {
      notice = await rt.needsNotice(params.provider).catch(() => true);
    } finally {
      this.starting = false;
    }
    if (this.destroyed || !this.active || this.enhancing || this.choice !== choice || this.input.value !== before) return;
    let handle: AiEnhanceHandle;
    try {
      // Never longer than the field takes.
      handle = rt.enhance(params, { max: this.input.maxLength });
    } catch (e) {
      return this.fail(e, params);
    }
    if (notice) this.firstRunNotice(rt, params.provider, true);
    const job = this.enhancing = { handle, before, choice, action: this.action, started: performance.now(), what: this.enhanceWhat(choice), doc: this.host.editor.doc };
    this.problem = this.hint = null;
    this.suggest?.close();
    this.host.announce(this.enhancingWords());
    this.renderBar();
    try {
      const out = await handle.done;
      if (this.enhancing !== job || this.destroyed) return;
      this.enhancing = null;
      this.input.readOnly = false;
      const paid = spent(out.cost);
      // A late rewrite for something no longer there is dropped: other words, model or action, another
      // drawing, frame, layer, box or kind of request, or other pictures (the field is read-only meanwhile).
      const c = this.choice;
      if (this.input.value !== before || c?.def !== choice.def || c?.model !== choice.model || this.action !== job.action
        || this.host.editor.doc !== job.doc || this.enhanceWhat(choice) !== job.what) {
        this.host.notify(facts(this.t("ai.enhance.dropped"), paid));
        return;
      }
      // Ctrl+Z steps back only where the person is typing: elsewhere the words change without taking focus
      // (no phone keyboard opens), and the notice's Undo brings them back.
      const r = this.root().activeElement;
      const typing = r === this.input || r === this.enhanceBtn;
      if (out.full) {
        // Too long: the whole rewrite first, then the cut one, so Ctrl+Z steps back through both.
        const full = fitWords(out.full, this.input.maxLength);
        this.replaceWords(full, typing);
        this.replaceWords(out.prompt, typing);
        this.enhanced = { words: out.prompt, model: choice.model };
        this.flashWords();
        this.offer(facts(this.t("ai.enhance.shortened", { count: out.max }), paid), this.t("ai.undo"), () => this.replaceWords(full));
        return;
      }
      this.replaceWords(out.prompt, typing);
      this.enhanced = { words: out.prompt, model: choice.model };
      // The old words come back with Ctrl+Z in the field, or here.
      this.offer(facts(this.t("ai.enhance.done"), paid), this.t("ai.undo"), () => this.replaceWords(before));
    } catch (e) {
      if (this.enhancing !== job || this.destroyed) return;
      this.enhancing = null;
      const f = e as { code?: string; message?: string };
      if (f?.code === "cancelled") this.host.notify(this.t("ai.enhance.stopped"));
      else {
        this.fail(e, params);
        // Try again here would repeat a paid picture, not the rewrite: the card only says what went wrong.
        const p = this.problem as Problem | null;
        if (p?.fix === "retry") this.problem = { ...p, fix: undefined };
      }
    } finally {
      if (this.enhancing === null && !this.destroyed) this.renderAll();
    }
  }

  /** The field flashes the warning color once (no motion: CSS skips it under reduced motion). */
  private flashWords(): void {
    const t = this.input;
    t.classList.remove("ai-cut");
    void t.offsetWidth;
    t.classList.add("ai-cut");
    t.addEventListener("animationend", () => t.classList.remove("ai-cut"), { once: true });
  }

  /**
   * What an enhance was for besides the words and model, as text to compare: the frame, layer, box, kind of
   * request and the attached pictures with their captions and roles.
   */
  private enhanceWhat(choice: Choice): string {
    const ed = this.host.editor, b = ed.selection?.bounds;
    return JSON.stringify([ed.activeFrameId, ed.activeLayerId, b && [b.x, b.y, b.w, b.h], ed.selection ? this.picId(ed.selection) : 0, this.kind(choice.model),
      this.pics.map((p) => [this.picId(p.image), p.note.trim(), p.role ?? ""])]);
  }

  /** A stable number for each object enhanceWhat compares by identity (a picture's pixels, the selection). */
  private readonly picIds = new WeakMap<object, number>();
  private picSeq = 0;
  private picId(o: object): number {
    let v = this.picIds.get(o);
    if (v === undefined) this.picIds.set(o, (v = ++this.picSeq));
    return v;
  }

  /**
   * The words replaced in sight. `focus` (default: when the field has focus): as one step the field's own undo
   * (Ctrl+Z) takes back, which focuses and selects it; else set directly, focus staying where it is.
   */
  /** Undo steps of rewrites (see replaceWords); newest last. `native`: the browser was asked to record it too. */
  private wordUndo: { before: string; after: string; native: boolean }[] = [];

  /** Steps back one rewrite set without native undo, while the field still holds it; false when there is none. */
  private undoWords(): boolean {
    const step = this.wordUndo.at(-1);
    if (!step || this.input.value !== step.after) {
      this.wordUndo.length = 0;
      return false;
    }
    this.wordUndo.pop();
    this.input.value = step.before;
    this.input.setSelectionRange(step.before.length, step.before.length);
    this.input.dispatchEvent(new Event("input", { bubbles: true }));
    this.syncGrow();
    return true;
  }

  private replaceWords(text: string, focus = this.root().activeElement === this.input): void {
    const t = this.input;
    const before = t.value;
    const live = focus && this.active && t.isConnected && !t.hidden && !!t.offsetWidth;
    let done = false;
    if (live) {
      this.focusQuietly();
      t.select();
      try {
        done = document.execCommand("insertText", false, text) && t.value === text;
      } catch {
        done = false;
      }
    }
    if (!done) {
      // Set directly, the browser keeps no undo step for it: this surface keeps one (undoWords).
      t.value = text;
      t.dispatchEvent(new Event("input", { bubbles: true }));
    }
    // After the input events above, which clear older steps when trusted.
    if (before !== text) this.wordUndo.push({ before, after: text, native: done });
    if (live) t.setSelectionRange(text.length, text.length);
    this.syncGrow();
  }

  /** `ran`: the request reached the provider (a wording tip can help); otherwise it was refused before sending. */
  private fail(e: unknown, params: AiStartParams, ran = false): void {
    const f = (e && typeof e === "object" ? e : { code: "unavailable", message: String(e) }) as Failure & { retryAfterMs?: number; detail?: string; status?: number; cost?: AiCost };
    const model = params.action ?? params.model;
    const limit = params.model.editLimits ?? params.model.limits;
    // Runtime failures already carry the plain §10 message; anything else gets one here.
    // A failed run that was still charged says what it cost (round 5).
    const paid = typeof f.cost?.usd === "number" ? price(undefined, `$${f.cost.usd}`) : f.cost?.units ? `${f.cost.units.amount} ${f.cost.units.unit}` : null;
    const provider = params.provider.label;
    const cost = (message: string) => (paid ? this.t("ai.failure.withCost", { message, cost: paid }) : message);
    // Kept as what it says, not as words: it is said again in another language.
    const text = () => cost(this.sayFailure(f, () => failureText(this.t, { code: f.code ?? "unavailable", retryAfterMs: f.retryAfterMs },
      provider, { model: this.name(model), ...(limit && { limit: { width: limit.maxWidth, height: limit.maxHeight } }) })));
    // A host provider has no key to fix: its own message says what to do.
    const fix = f.code === "auth" && params.provider.auth === "key" ? "key" as const
      : f.code === "auth" && params.provider.signIn ? "sign-in" as const
      : f.code === "quota" && params.provider.links?.console ? "console" as const
      : ["rate-limit", "network", "timeout", "unavailable", "bad-response"].includes(f.code ?? "") ? "retry" as const : undefined;
    // Other words only help when the words could be why: a refusal or an empty result, not a broken reply (round 5).
    const tip = ran && params.prompt && ["refused", "empty"].includes(f.code ?? "") ? () => this.t("aiHints.wordingTip") : undefined;
    const retryAt = f.code === "rate-limit" && f.retryAfterMs ? performance.now() + Math.min(f.retryAfterMs, 10 * 60_000) : undefined;
    // The standard rate-limit sentence (the runtime's, or none) counts its seconds down in any language; a provider's own words are shown as received.
    const counting = retryAt && (!f.message || typeof f.key === "string")
      ? (seconds: number) => cost(seconds > 0 ? this.t("ai.failure.rateLimitWait", { provider, seconds }) : this.t("ai.failure.rateLimitNow", { provider })) : undefined;
    // Details leads with the HTTP status when there was one.
    const detail = [typeof f.status === "number" ? `HTTP ${f.status}` : "", f.detail ?? ""].filter(Boolean).join("\n") || undefined;
    this.problem = { text, code: f.code, detail, fix, def: params.provider, tip, retryAt, counting };
    // One card beside the bar says it all (announced); under another tool, or with the bar folded into the popover, a toast.
    if (!this.active || this.barInPop) this.host.notify(text(), "error");
    else this.host.announce(tip ? this.t("ai.failure.withTip", { message: text(), tip: tip() }) : text());
    clearInterval(this.retryTimer);
    if (retryAt) {
      // "Retry in 12 s" counts down, then enables.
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
      this.host.announce(this.t("ai.frames.at", { number: this.frameAt + 1, total: frames }));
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
    if (!n || this.phase === "idle") return;
    this.at = ((i % n) + n) % n;
    this.resetFrames();
    this.host.announce(this.t("ai.results.at", { number: this.at + 1, total: n }));
    this.syncPreview();
    this.renderBar();
  }

  /** The picture before: the preview hides while \, Before (or a long press) is held. */
  private setCompare(on: boolean): void {
    if (on && (this.phase !== "results" || !this.active)) return;
    if (this.comparing === on) return;
    this.comparing = on;
    this.host.viewport.request();
    this.rest.querySelector(".ai-before")?.setAttribute("aria-pressed", String(on));
    if (on) this.host.announce(this.t("ai.results.before"));
  }

  /** Press and hold `el` to compare (after `delay`); the click that ends a hold does nothing else. */
  private holdToCompare(el: HTMLElement, delay = HOLD_MS): void {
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
        held = !!delay;
        this.setCompare(true);
      }, delay);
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
    if (delay) return;
    // Before also holds from the keyboard: Space or Enter down shows the picture before, up ends it.
    el.addEventListener("keydown", (ev) => {
      if (ev.key !== " " && ev.key !== "Enter") return;
      ev.preventDefault();
      ev.stopPropagation();
      this.setCompare(true);
    });
    el.addEventListener("keyup", end);
    el.addEventListener("blur", end);
  }

  /** ▶ / ❚❚ for frame results: the loop plays on the canvas, or stands on the frame shown. */
  private togglePlay(): void {
    const n = this.framesShown();
    if (this.playing) this.frameAt = Math.floor(performance.now() / this.frameMs()) % Math.max(1, n);
    this.playing = !this.playing;
    this.host.announce(this.playing ? this.t("ai.frames.playing") : this.t("ai.frames.paused", { number: this.frameAt + 1, total: n }));
    this.syncPreview();
    this.renderBar();
  }

  /** The drawing's frame time, which the loop plays at. */
  private frameMs(): number {
    return Math.max(20, this.host.editor.doc.frame(this.host.editor.activeFrameId)?.duration ?? 100);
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
    const had = new Set(this.host.editor.doc.layers.map((l) => l.id));
    const r = rt.commit(e.outcome, e.index, e.outcome.output === "frames" ? "frames" : undefined);
    if (!r.ok) {
      // A result that matches the drawing has nothing to keep: said plainly, and the bar is ready again.
      if (r.message === NO_CHANGES) {
        this.host.notify(this.t("ai.noChanges"));
        this.problem = null;
        this.clearResults();
        this.host.announce(this.t("ai.noChanges"));
        return;
      }
      // Paid results stay: the reason shows, and the person can fix it (unlock, add a layer) or Discard.
      this.host.notify(this.host.say(r), "error");
      return;
    }
    // It went another way than asked (a layer changed meanwhile): said once, like a result's warnings.
    const warning = r.warning ? this.host.say({ message: r.warning, key: r.warningKey }) : "";
    if (warning) this.host.notify(warning);
    // The words stay, to refine and run again (round 6, A4). The runtime made the layer the run read from the active one again (ruling 2).
    this.problem = null;
    this.hideReady?.();
    const hist = this.host.editor.doc.history;
    this.kept = { entries: this.entries, at: this.at, resultPrompt: this.resultPrompt, size: hist.size, label: hist.undoLabel ?? "" };
    this.setAction(null);
    this.clearResults();
    // A new layer doesn't open Layers or move the workspace (round 6 QA, D1): a toast says where it went, with Show.
    const added = this.host.editor.doc.layers.find((l) => !had.has(l.id));
    if (added) {
      this.host.quietLayer(added.id);
      this.offer(this.t("ai.keep.newLayer"), this.t("ai.show"), () => this.host.showLayers());
    }
    const label = this.host.historyLabel(r.label);
    this.host.announce(warning ? this.t("ai.keep.withWarning", { label, warning }) : label);
    // Focus goes back to the drawing, as after any tool's commit, so Ctrl+Z undoes the Keep.
    this.host.stage.querySelector("canvas")?.focus({ preventScroll: true });
  }

  private discard(): void {
    if (this.phase !== "results") return;
    // Paid results are one click from coming back.
    // The action stays picked, to change its options or words and run it again.
    const hist = this.host.editor.doc.history;
    const kept = { entries: this.entries, at: this.at, resultPrompt: this.resultPrompt, size: hist.size, label: hist.undoLabel ?? "" };
    this.problem = null;
    this.hideReady = null;
    this.clearResults();
    this.discarded = kept;
    this.hideOffer = this.offer(this.t("ai.results.discarded", { count: kept.entries.length }), this.t("ai.undo"), () => this.restoreDiscarded());
  }

  /** Undo of a Keep brings its results back; Redo of it takes them away again. Any other step forgets them. */
  private syncKept(): void {
    const k = this.kept;
    const hist = this.host.editor.doc.history;
    if (!k || this.phase === "running") return;
    if (this.phase === "idle" && !this.entries.length && hist.size === k.size - 1 && hist.redoLabel === k.label) this.restore(k, false);
    else if (this.phase === "results" && this.entries === k.entries && hist.size === k.size && hist.undoLabel === k.label) this.clearResults();
    else if (hist.size !== k.size) this.kept = null;
  }

  undo(): boolean {
    const d = this.discarded;
    if (!d || !this.active || this.phase !== "idle") return false;
    // Only right after the Discard: once the drawing has changed since, Undo undoes that change.
    const hist = this.host.editor.doc.history;
    if (hist.size !== d.size || (hist.undoLabel ?? "") !== d.label) {
      this.forgetDiscarded();
      return false;
    }
    this.hideOffer?.();
    this.restoreDiscarded();
    return true;
  }

  private restoreDiscarded(): void {
    const d = this.discarded;
    this.discarded = null;
    this.hideOffer = null;
    if (d) this.restore(d, true);
  }

  private restore(d: { entries: Entry[]; at: number; resultPrompt: string }, focus: boolean): void {
    if (this.phase !== "idle" || this.destroyed) return;
    this.entries = d.entries;
    this.at = d.at;
    this.resetFrames();
    this.resultPrompt = d.resultPrompt;
    this.phase = "results";
    if (!this.active) this.host.setShown(true, true);
    this.syncPreview();
    this.renderAll();
    this.host.announce(this.t("ai.announce.resultReady", { number: this.at + 1, total: this.entries.length, ...KEYS }));
    if (focus) this.host.stage.querySelector("canvas")?.focus({ preventScroll: true });
  }

  /** "Generating with PixelLab. …": calm, once per provider, with its terms one click away. Shown counts as accepted. */
  private firstRunNotice(rt: AiRuntime, def: AiProviderDefinition, enhancing = false): void {
    const own = this.options?.notice;
    const provider = def.label;
    // With a key the work goes straight to the provider, which the notice says; a host's own notice is its own words.
    const sends = typeof own !== "string" && def.auth === "key";
    const said = this.t(enhancing ? (sends ? "aiDialogs.notice.enhancingSends" : "aiDialogs.notice.enhancing") : sends ? "aiDialogs.notice.generatingSends" : "aiDialogs.notice.generating", { provider });
    const terms = typeof own === "string" ? undefined : def.links?.terms;
    this.offer(typeof own === "string" && own ? this.t("aiDialogs.notice.withNote", { message: said, note: own }) : said, terms && this.t("aiDialogs.notice.terms"), terms, 10000);
    void rt.acceptNotice(def).catch(() => {});
  }

  /**
   * A toast with one button (Undo), or a link (a URL, opened in a new tab), announced, like the
   * recovery notice (the plain notice is aria-hidden).
   */
  private offer(message: string, label?: string, run?: (() => void) | string, ms = 8000): () => void {
    // Placed, then the grown words refit around it (and grow back once it goes).
    const toast = this.offerToast ??= new Toast(h("div", { class: "ai-offer" }), () => (this.host.layoutFeedback(), this.syncGrow()));
    if (!toast.element.isConnected) this.host.feedback.prepend(toast.element);
    const act = !label || !run ? [] : [typeof run === "string" ? h("a", { href: run, target: "_blank", rel: "noopener noreferrer" }, label)
      : h("button", { type: "button", onclick: () => (toast.hide(), run()) }, label)];
    toast.element.replaceChildren(h("span", {}, message), ...act);
    toast.show(ms);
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
    this.sheet = false;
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
      this.host.notify(this.host.say(e), "error");
    }
  }

  // ---------------------------------------------------------------- preview over the canvas

  private syncPreview(): void {
    // A re-run keeps the result shown and the strip beside it (round 6, A3): paid results never leave the screen while the next one works.
    const show = this.active && this.phase !== "idle" && (!!this.entries[this.at] || !!this.run?.preview);
    if (!show) this.comparing = false;
    if (show && !this.overlayOff) this.overlayOff = this.host.viewport.addOverlay({ order: 40, seq: 0, under: true, render: (v) => this.drawPreview(v) });
    else if (!show && this.overlayOff) {
      this.overlayOff();
      this.overlayOff = null;
      clearTimeout(this.loopTimer);
    } else if (show) this.host.viewport.request();
    // While results show, the box's marching outline gives way to a quiet line outside it, so the patch's edges show.
    const box = show && this.phase === "results" && this.host.editor.selection?.bounds;
    // While it runs, the box's own outline gives way to the working one, so waiting looks unlike idle (round 6 QA, D6).
    const working = this.active && this.phase === "running" && !!this.workBox();
    this.host.viewport.hideSelection = !!box || (working && !this.runBox);
    this.armBox = this.armArea();
    const outline = this.active && (this.phase === "running" ? working : this.phase === "idle" ? !!this.armBox : !!box);
    if (outline && !this.outlineOff) this.outlineOff = this.host.viewport.addOverlay({ order: 41, seq: 0, render: (v) => this.drawOutline(v) });
    else if (!outline && this.outlineOff) {
      this.outlineOff();
      this.outlineOff = null;
      clearTimeout(this.outlineTimer);
    } else if (outline) this.host.viewport.request();
    this.syncRail();
    this.syncTag();
  }

  /** The art an armed picture action will change: its layer's drawn area in this frame (a box shows its own outline). */
  private armArea(): { x: number; y: number; width: number; height: number } | null {
    const rt = this.runtime;
    const a = this.action;
    const ed = this.host.editor;
    if (!rt || !a || !this.active || this.phase !== "idle" || ed.selection || a.input === "none") return null;
    const b = ed.doc.peekCel(rt.artLayer(a) ?? ed.activeLayerId, ed.activeFrameId)?.contentBounds();
    return b ? { x: b.x, y: b.y, width: b.w, height: b.h } : null;
  }

  /** The area a run works on: the box, or what it reads. */
  private workBox(): { x: number; y: number; width: number; height: number } | null {
    const s = this.host.editor.selection?.bounds;
    return this.runBox ?? (s ? { x: s.x, y: s.y, width: s.w, height: s.h } : null);
  }

  /**
   * Marching ants, like the selection's own outline, around the area an armed action will change; while
   * a run works, accent ants that march faster (still, but accent, under reduced motion), so waiting never
   * looks like idle; while results show, one quiet line just outside the box instead.
   */
  private drawOutline(v: { ctx: CanvasRenderingContext2D; zoom: number; dpr: number; panX: number; panY: number }): void {
    clearTimeout(this.outlineTimer);
    const ctx = v.ctx;
    const lw = Math.max(1, Math.round(v.dpr));
    ctx.lineWidth = lw;
    if (this.phase === "results") {
      const s = this.host.editor.selection?.bounds;
      if (!s || this.comparing) return;
      ctx.setLineDash([]);
      ctx.strokeStyle = getComputedStyle(this.host.stage).getPropertyValue("--pixiful-label-3").trim() || "#888";
      ctx.strokeRect(v.panX + s.x * v.zoom - lw / 2, v.panY + s.y * v.zoom - lw / 2, s.w * v.zoom + lw, s.h * v.zoom + lw);
      return;
    }
    const running = this.phase === "running";
    const b = running ? this.workBox() : this.armBox;
    if (!b) return;
    const dash = Math.max(3, Math.round(4 * v.dpr));
    const rect = [v.panX + b.x * v.zoom + 0.5, v.panY + b.y * v.zoom + 0.5, b.width * v.zoom - 1, b.height * v.zoom - 1] as const;
    const step = running ? 120 : 240;
    ctx.setLineDash([]);
    ctx.strokeStyle = running ? "#fff" : "#14121c";
    ctx.strokeRect(...rect);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    ctx.setLineDash([dash, dash]);
    ctx.lineDashOffset = still ? 0 : -(Math.floor(performance.now() / step) % 2) * dash;
    ctx.strokeStyle = running ? getComputedStyle(this.host.stage).getPropertyValue("--pixiful-accent").trim() || "#0a84ff" : "#fff";
    ctx.strokeRect(...rect);
    if (!still) this.outlineTimer = window.setTimeout(() => this.host.viewport.request(), step);
  }

  private drawPreview(v: { ctx: CanvasRenderingContext2D; zoom: number; dpr: number; panX: number; panY: number }): void {
    const e = this.entries[this.at];
    clearTimeout(this.loopTimer);
    const ghost = this.phase === "running" && this.run?.preview;
    if (ghost && this.run!.win && !this.comparing) {
      // The picture so far, faint where the result will land (centered on the window, as results are): never a result.
      const w = this.run!.win, c = ghost.canvas;
      v.ctx.imageSmoothingEnabled = false;
      v.ctx.globalAlpha = 0.6;
      v.ctx.drawImage(c, v.panX + (w.x + ((w.width - c.width) >> 1)) * v.zoom, v.panY + (w.y + ((w.height - c.height) >> 1)) * v.zoom, c.width * v.zoom, c.height * v.zoom);
      v.ctx.globalAlpha = 1;
      return;
    }
    if (!e || this.comparing) return;
    let index = e.index;
    const frames = this.framesShown();
    if (frames) {
      index = this.frameAt;
      if (this.playing && frames > 1) {
        const ms = this.frameMs();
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
      this.previewCache = stack ? { raster, ...stack, paper: true } : { raster, canvas: rasterCanvas(raster), x, y, paper: false };
    }
    const c = this.previewCache;
    if (c.paper) {
      // The stack replaces what is drawn there, so the paper (the checker, as the viewport draws it) goes first.
      const doc = this.host.editor.doc;
      const css = getComputedStyle(this.host.stage);
      const tone = (name: string, d: string) => css.getPropertyValue(name).trim() || d;
      const step = checkerStep(doc.width, doc.height);
      const x0 = Math.max(0, c.x), y0 = Math.max(0, c.y);
      const w = Math.min(doc.width, c.x + c.canvas.width) - x0, hh = Math.min(doc.height, c.y + c.canvas.height) - y0;
      if (w > 0 && hh > 0) {
        paintChecker(v.ctx, { x: v.panX + x0 * v.zoom, y: v.panY + y0 * v.zoom, w: w * v.zoom, h: hh * v.zoom }, v.panX, v.panY,
          step * Math.max(1, Math.ceil((8 * v.dpr) / (step * v.zoom))) * v.zoom, tone("--pixiful-canvas-check-a", "#ccc"), tone("--pixiful-canvas-check-b", "#aaa"));
      }
    }
    v.ctx.imageSmoothingEnabled = false;
    v.ctx.drawImage(c.canvas, v.panX + c.x * v.zoom, v.panY + c.y * v.zoom, c.canvas.width * v.zoom, c.canvas.height * v.zoom);
  }

  /**
   * The preview where Keep puts it: a result made from the picture as seen, or a layer of its own kind
   * (a normal map, on top), goes over everything (null: drawn as is); one made from a layer sits at that
   * layer, above it as a new layer or in its place, under the layers above it. A replace covers the whole
   * window, so a smaller redraw (Resize) shows the old art gone around it (L3). Returns the stack with
   * the result inserted, and where it goes.
   */
  private stacked(e: Entry, raster: { width: number; height: number; data: ArrayLike<number> }, x: number, y: number): { canvas: HTMLCanvasElement; x: number; y: number } | null {
    const o = e.outcome;
    const doc = this.host.editor.doc;
    const at = this.sources.get(o)?.layer;
    const picture = (o.action ? o.action.input === "image" : o.target.scope !== "create") && o.target.scope !== "layer";
    const replace = o.commitModes[0] !== "new-layer";
    if (!at || picture || !doc.layer(at) || (!replace && o.action?.commit === "new-layer")) return null;
    const w = o.target.window;
    const ax = replace ? Math.min(x, w.x) : x, ay = replace ? Math.min(y, w.y) : y;
    const width = (replace ? Math.max(x + raster.width, w.x + w.width) : x + raster.width) - ax;
    const height = (replace ? Math.max(y + raster.height, w.y + w.height) : y + raster.height) - ay;
    const out = new Uint32Array(width * height);
    const src = new Uint32Array(Uint8ClampedArray.from(raster.data).buffer);
    const frame = this.host.editor.activeFrameId;
    for (const l of doc.layers) {
      const cel = l.visible && l.opacity > 0 ? doc.peekCel(l.id, frame)?.data : undefined;
      const mine = l.id === at;
      for (let row = 0; row < height; row++) {
        for (let col = 0; col < width; col++) {
          const dx = ax + col, dy = ay + row, i = row * width + col;
          if (dx < 0 || dy < 0 || dx >= doc.width || dy >= doc.height) continue;
          // A replace clears the layer under the result; a new layer goes right above it.
          const c = mine && replace ? 0 : cel?.[dy * doc.width + dx] ?? 0;
          if (c) out[i] = blendOver(out[i]!, c, l.opacity);
          const rx = dx - x, ry = dy - y;
          const r = mine && rx >= 0 && ry >= 0 && rx < raster.width && ry < raster.height ? src[ry * raster.width + rx]! : 0;
          if (r) out[i] = blendOver(out[i]!, r, replace ? (l.visible ? l.opacity : 0) : 1);
        }
      }
    }
    return { canvas: rasterCanvas({ width, height, data: new Uint8ClampedArray(out.buffer) }), x: ax, y: ay };
  }

  /** Where a frame result lands (M6): "Adds 8 frames after frame 2", or "Changes all 4 frames". */
  private framesWhere(): string | null {
    const e = this.entries[this.at];
    const n = this.framesShown();
    if (!e || !n) return null;
    const o = e.outcome;
    const doc = this.host.editor.doc;
    const changed = n - (o.unchanged ?? 0);
    if (o.action?.input === "frames" && !o.action.insert) return this.t(changed === doc.frames.length ? "ai.frames.changesAll" : "ai.frames.changes", { count: changed });
    const from = this.sources.get(o);
    const k = o.action?.insert && from ? doc.frames.findIndex((f) => f.id === from.frame) + 1 : doc.frames.length;
    return this.t("ai.frames.adds", { count: n, after: k });
  }

  /** A progress ring while a job runs, then a dot while a result waits elsewhere. */
  private syncRail(): void {
    const b = this.host.rail();
    if (!b) return;
    if (!b.querySelector(".ai-badge")) b.append(h("span", { class: "ai-badge", "aria-hidden": "true" }));
    const state = this.phase === "running" ? "running" : this.phase === "results" && !this.active ? "ready" : null;
    if (state) b.dataset.aiState = state;
    else delete b.dataset.aiState;
    // Away from the tool, the time it has run (m:ss) is in the name and the tip, redone once a second at most.
    const run = this.run;
    const away = state === "running" && run && (!this.active || this.barInPop);
    const s = away ? Math.floor((performance.now() - run.started) / 1000) : 0;
    const label = away ? this.t("ai.rail.workingFor", { time: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` })
      : state === "running" ? this.t("ai.rail.working") : state === "ready" ? this.t("ai.rail.ready") : this.t("ai.generate");
    if (b.getAttribute("aria-label") !== label) b.setAttribute("aria-label", label);
    const d = b.dataset;
    // The tip the workspace gave the button: kept the first time, and again whenever it wrote another (a change of language).
    if (d.aiTip === undefined || d.tip !== this.railTip) d.aiTip = d.tip ?? "";
    const t = state ? d.aiTip.replace(/^[^|]*/, label) : d.aiTip;
    if (d.tip !== t) d.tip = t;
    this.railTip = t;
  }

  /** Once a second while it runs: the bar, the tag and the rail's time; past the usual time, said once (not each second). */
  private tick(): void {
    this.renderBar();
    this.syncRail();
    const run = this.run;
    // Said when the tag starts to say it: timed against the usual range, with no place in line, fraction or picture so far to show instead.
    const pr = run?.progress;
    if (run && !run.slow && run.hint && pr?.stage !== "queued" && pr?.fraction === undefined && !run.preview && Math.floor((performance.now() - run.started) / 1000) > run.hint[1]) {
      run.slow = true;
      this.host.announce(this.t("ai.run.slow"));
    }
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
        // The drawn area an armed action outlines may have grown.
        if (this.action) this.syncPreview();
      });
    };
    if (delay) this.placeholderTimer = window.setTimeout(run, delay);
    else run();
  }

  private syncPlaceholder(): void {
    // An action's own hint is its provider's text (in the editor's language where it names a message).
    const own = this.action?.promptHint;
    let text = own === undefined ? undefined : this.host.field(this.action!, "promptHint");
    let key = "";
    if (this.runtime) {
      try {
        const t = this.runtime.target(undefined, undefined, !!this.action);
        const scope = (this.action ? undefined : this.scope()) ?? t.scope;
        const box = this.host.editor.selection?.bounds;
        key = t.selection ? "box" : scope;
        text ??= t.selection ? (box ? this.t("aiHints.placeholder.boxSized", { width: box.w, height: box.h }) : this.t("aiHints.placeholder.box"))
          : scope === "layer" ? this.t("aiHints.placeholder.layer")
          : scope === "create" ? this.t("aiHints.placeholder.create") : this.t("aiHints.placeholder.picture");
      } catch {
        text ??= this.t("aiHints.placeholder.create");
      }
    }
    // Something else to change: the last failure no longer applies; the words typed stay (M11).
    if (key !== this.scopeKey && this.phase === "idle") {
      if (this.scopeKey) this.problem = this.hint = null;
      this.scopeKey = key;
    }
    text ??= this.t("aiHints.placeholder.create");
    // A provider's hint that already says so (in its own English) isn't told twice.
    if (this.promptMode() === "optional" && !/optional/i.test(own ?? "")) text = this.t("aiHints.placeholder.optional", { text });
    // Enter on an empty field that needs words: the placeholder itself asks for them (polish 14).
    if (this.hint) text = this.hint();
    this.input.classList.toggle("ai-need", !!this.hint);
    if (this.input.placeholder !== text) {
      this.input.placeholder = text;
      if (!this.input.value) this.syncWords();
    }
    // Its name says what the words are for (A5): an action's own hint up to its example, else its label.
    const a = this.action;
    const name = a ? ((own === undefined ? undefined : this.host.field(a, "promptHint"))?.split(/,? (?:like|for example)\b| \(/)[0]?.trim() || this.name(a))
      : key === "box" ? this.t("aiHints.name.box") : key === "layer" ? this.t("aiHints.name.layer")
      : key === "selection" ? this.t("aiHints.name.picture") : this.t("aiHints.name.draw");
    if (this.input.getAttribute("aria-label") !== name) this.input.setAttribute("aria-label", name);
  }

  /**
   * The limits check Generate would make, made before it is pressed (the free guard, with the words so far):
   * true when the warning changed. A refusal for size that no longer applies goes too.
   */
  private syncLimit(): boolean {
    const rt = this.runtime;
    const choice = this.choice;
    let next: { code: string; text: string; say: Live } | null = null;
    if (rt && choice && this.active && this.phase === "idle" && !this.starting) {
      const params = this.params(choice, this.input.value.trim() || "x");
      try {
        const f = rt.check(params);
        if (f && f.code !== "invalid" && f.code !== "busy") next = { code: f.code, text: f.message, say: () => this.host.say(f) };
      } catch {
        next = null;
      }
    }
    if (next?.text === this.limit?.text) return false;
    this.limit = next;
    if (next) this.host.announce(next.say());
    if (!next && this.problem?.code === "too-large") this.problem = null;
    return true;
  }

  /**
   * The scope to send when it differs from the runtime's inference: with no box and an empty active
   * layer over other art, a description changes the whole picture as seen (the visible composite),
   * kept as a new layer, rather than drawing from nothing. Actions read the scope as inferred.
   */
  private scope(model = this.choice?.model): AiScope | undefined {
    const rt = this.runtime;
    if (!rt || model?.edit === "none") return undefined;
    try {
      const t = rt.target();
      // A box over an empty part of the active layer draws something new there: other layers aren't context.
      return t.scope === "create" && t.hasPixels && !t.selection ? "selection" : undefined;
    } catch {
      return undefined;
    }
  }

  /** "Add 4 frames" for a frame result that adds frames, else "Keep"; `short` is "Add 4", for where the unit doesn't fit. */
  private keepLabel(): { full: string; short: string } {
    const e = this.entries[this.at];
    const n = this.framesShown();
    if (n && (e?.outcome.action?.input !== "frames" || e.outcome.action.insert)) return { full: this.t("ai.keep.addFrames", { count: n }), short: this.t("ai.keep.addShort", { count: n }) };
    return { full: this.t("ai.keep.label"), short: this.t("ai.keep.label") };
  }

  /**
   * The room between the editor's top-left and top-right groups, for the bar to take (round 6, B5):
   * the field grows into it instead of stopping near 340 px. True when it changed.
   */
  private syncRoom(): boolean {
    const app = this.host.app, bar = this.bar, ctx = bar.closest<HTMLElement>(".bar.ctx");
    const side = (sel: string) => app.querySelector<HTMLElement>(sel);
    const lead = side(".bar.lead");
    // The top-right cluster: Quick actions and the end bars beside them (Close stays when Quick actions are off).
    const trails = [...app.querySelectorAll<HTMLElement>(":scope > :is(.bar.quick-actions, .bar.end-bar)")].filter((bar) => bar.offsetWidth);
    let room = "";
    if (ctx && !this.compact() && !side(".host-controls")?.offsetHeight) {
      const a = app.getBoundingClientRect();
      const l = lead?.offsetWidth ? lead.getBoundingClientRect().right : a.left;
      const r = trails.length ? Math.min(...trails.map((bar) => bar.getBoundingClientRect().left)) : a.right;
      room = `${Math.floor(r - l - 24 - (ctx.offsetWidth - bar.offsetWidth) - 2)}px`;
    }
    if (bar.style.getPropertyValue("--ai-room") === room) return false;
    bar.style.setProperty("--ai-room", room);
    return true;
  }

  /** A compact editor (640 px or less): results stay in the bar, thumbnails open as a sheet. */
  private compact(): boolean {
    return this.host.app.clientWidth <= 640;
  }

  /**
   * The bar's widths are set by breakpoints that assume the platform's interface font. Where a wider one
   * (Linux's DejaVu Sans) still overflows it with results showing, it steps down until it fits (see the
   * data-squeeze styles). Measured only with results, when the bar shows.
   */
  private fit(): void {
    const bar = this.bar;
    const was = bar.dataset.squeeze;
    if (this.phase !== "results" || !bar.offsetWidth) {
      if (was) delete bar.dataset.squeeze;
      return;
    }
    if (was) delete bar.dataset.squeeze;
    for (const level of ["1", "2", "3"]) {
      if (bar.scrollWidth <= bar.clientWidth + 1) return;
      bar.dataset.squeeze = level;
    }
  }

  /** A phone (under 456 px): the results bar is icons, the count "1/4", and Keep (H1). */
  private narrow(): boolean {
    return this.host.app.clientWidth < 456;
  }

  /**
   * Where a sheet sits on a compact editor: just above the topmost bar of the bottom stack
   * (the options bar, the dock, the palette), as --ai-dock from the editor's bottom edge.
   */
  private syncDock(): void {
    const app = this.host.app;
    const a = app.getBoundingClientRect();
    let top = a.bottom;
    for (const el of app.querySelectorAll<HTMLElement>(":scope > .float")) {
      const r = el.getBoundingClientRect();
      if (el.offsetWidth && r.top > a.top + a.height / 2) top = Math.min(top, r.top);
    }
    app.style.setProperty("--ai-dock", `${Math.round(a.bottom - top + 8)}px`);
  }

  /** Clears messages that no longer apply: the Undo offer and the editor's notice (polish 4, ruling 5). */
  private quietToasts(): void {
    this.hideOffer?.();
    let hid = false;
    for (const el of this.host.feedback.querySelectorAll<HTMLElement>(".notice:not([hidden])")) hid = el.hidden = true;
    if (hid) this.host.layoutFeedback();
  }

  /** Settings that aren't the defaults (the colors, the model's or the armed action's options), for the dot on ▾. */
  private changed(): string[] {
    const out: string[] = [];
    if (this.palette === "keep" && this.action?.palette !== "keep") out.push(this.t("ai.pop.aiColors"));
    const a = this.action;
    const values = a ? this.values : this.modelValues;
    for (const o of (a ? a.options : this.modelOptions()) ?? []) {
      const v = values[o.id];
      if (v === undefined || v === o.default) continue;
      const label = this.name(o), choice = o.type === "choice" ? o.choices?.find((c) => c.value === v) : undefined;
      // "No outline": English writes the option's name small after "No"; another language's sentence takes the name as it is.
      out.push(o.type === "boolean" ? (v ? label : this.t("ai.changed.off", { option: /^en\b/.test(this.host.locale()) ? label.toLowerCase() : label }))
        : o.type === "choice" ? (choice ? this.name(choice) : String(v)) : this.t("ai.changed.value", { option: label, value: v }));
    }
    return out;
  }

  /** The chosen model's options that change what it would send now: one declared for other requests (`scopes`) is hidden. */
  private modelOptions(): readonly AiOptionInfo[] {
    const list = this.choice?.model.options ?? [];
    if (!list.some((o) => Array.isArray(o.scopes))) return list;
    const scope = this.kind();
    return list.filter((o) => !scope || !Array.isArray(o.scopes) || o.scopes.includes(scope));
  }

  /**
   * Matches the effort to the pictures (ai-attach.ts pickEffort): the chosen effort when it uses them,
   * else the first later one that does and fits this canvas, for as long as they stay attached.
   */
  private syncEffort(): void {
    const c = this.choice;
    const picked = this.picked?.def === c?.def && this.picked ? this.picked : (this.picked = c);
    this.refused = null;
    const words = this.wordsShown = !!this.input.value.trim();
    if (!c || !picked || this.phase !== "idle") return;
    // A held effort lasts while the request stays of the same kind (a box drawn over nothing is a create).
    if (this.held && this.heldFor !== String(this.kind(picked.model))) this.held = false;
    const models = this.catalog.find((x) => x.def === picked.def)?.models ?? [];
    let next = picked.model;
    if (this.pics.length && !this.action && !this.held) {
      const rt = this.runtime;
      const fits = (m: AiModelInfo) => {
        try {
          return rt?.check(this.params({ def: picked.def, model: m }, words ? this.input.value.trim() : "x"))?.code !== "too-large";
        } catch {
          return true;
        }
      };
      const r = pickEffort(models, picked.model, this.kind(picked.model), words, this.pics, fits);
      next = r.model;
      if (r.refused) {
        let why = "";
        try {
          const f = rt?.check(this.params({ def: picked.def, model: r.refused }, words ? this.input.value.trim() : "x"));
          why = f ? this.host.say(f) : "";
        } catch { /* no target */ }
        const model = this.name(r.refused);
        this.refused = { label: model, text: why ? this.t("aiPics.needsWhy", { model, why }) : this.t("aiPics.needs", { model }) };
      }
    }
    if (next === c.model) return;
    this.choice = { def: picked.def, model: next };
    this.resetModelValues();
    this.lastParams = null;
  }

  /** Keeps the chosen effort for this kind of request (Undo, or a pick by hand). */
  private hold(): void {
    this.held = true;
    this.heldFor = String(this.kind(this.picked?.model));
  }

  /** The pictures changed (added, removed, used as something else): a held effort is matched to them again. */
  private picsChanged(): void {
    this.held = false;
    this.lastParams = null;
    this.renderAll();
  }

  /** A caption typed: the bar stays as it is (the field keeps focus); Try again no longer repeats it. */
  private picsNoted(): void {
    this.lastParams = null;
  }

  /** Why `c` can't use the pictures attached, when another of its provider's models can (the picker shows it disabled). */
  private picsWhy(c: Choice): string | null {
    if (!this.pics.length || this.action) return null;
    const models = this.catalog.find((x) => x.def === c.def)?.models ?? [];
    const why = picturesWhyText(models, c.model, this.kind(c.model), !!this.input.value.trim(), this.pics);
    return why && this.host.say(why);
  }

  /** The kind of request Generate would send now with `model`: a whole picture without a box goes out as a layer edit (see AiOptionInfo.scopes). */
  private kind(model = this.choice?.model): AiScope | undefined {
    try {
      const t = this.runtime?.target();
      const scope = this.scope(model) ?? t?.scope;
      return scope === "selection" && (!t?.selection || model?.edit !== "mask") ? "layer" : scope;
    } catch {
      // No target (no layers): every option shows.
      return undefined;
    }
  }

  /** A model's name with its provider ("PixelLab · Fast"), unless the model's own name says it. */
  private modelName(c: Choice): string {
    return c.model.label.startsWith(c.def.label) ? this.name(c.model) : `${c.def.label} · ${this.name(c.model)}`;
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
        // (The emptied options bar itself may show, a few pixels wide: only the window counts.)
        const app = this.host.app;
        const was = app.clientWidth + app.clientHeight;
        const watch = this.barWatch = new ResizeObserver(() => {
          if (!this.barInPop || app.clientWidth + app.clientHeight <= was || !ctx.offsetWidth) return;
          watch.disconnect();
          this.barInPop = false;
          this.host.closePopover();
          this.host.render();
        });
        watch.observe(app);
      }
      // More stays as it was left this session; Options opens folded.
      this.optionsOpen = false;
      this.quietToasts();
      this.syncDock();
      this.balance();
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
    this.syncRail();
  }

  private button(label: string, cls: string, run: () => void, extra: Record<string, string> = {}): HTMLButtonElement {
    return h("button", { type: "button", class: cls, onclick: run, ...extra }, label);
  }

  private renderBar(): void {
    this.syncEffort();
    const rt = this.runtime;
    const phase = this.phase;
    const choice = this.choice;
    const loaded = !!rt;
    const noKey = loaded && !choice;
    // No key yet, or signed out of a host with its own sign-in: the bar as usual, and Generate asks for
    // a key or that sign-in first (the words stay).
    const out = this.hostOnly ? this.broken.find((b) => b.code === "auth" && b.def.signIn) : undefined;
    const connect = noKey && (out ? true : !this.broken[0] && !this.hostOnly);
    const mode = this.promptMode();
    const compact = this.wasCompact = this.compact();
    const narrow = this.wasNarrow = this.narrow();
    this.input.hidden = (noKey && !connect) || mode === "none";
    this.input.readOnly = phase === "running" || !!this.enhancing;
    if (phase !== "results") this.wording = false;
    this.bar.dataset.phase = noKey ? "nokey" : this.wording ? "words" : phase;
    // A run and its results never fold into the dock's launcher: the editor keeps the bar, Stop and Keep on screen (H1), out of the popover.
    const hold = this.active && (phase === "results" || phase === "running");
    this.host.app.classList.toggle("ai-hold", hold);
    if (hold && this.barInPop) {
      this.barInPop = false;
      this.barWatch?.disconnect();
      this.host.closePopover();
      this.host.render();
    }
    // A run starting closes the ▾ popover so the bar shows what is happening (a bar that lived in it has just left it).
    if (this.shownPhase === "idle" && phase !== "idle" && this.pop?.isConnected && !this.barInPop) this.host.closePopover();
    this.shownPhase = phase;
    const a = this.action;
    // The chip stays while it runs: the bar says what is running (its × waits until it's done).
    // In results too: what made them stays named (round 6 QA, F7).
    this.act.hidden = !a || noKey;
    if (a && !this.act.hidden && this.act.dataset.id !== a.id) {
      this.act.dataset.id = a.id;
      const action = this.name(a);
      this.act.setAttribute("aria-label", this.t("ai.action.label", { action }));
      this.act.replaceChildren(h("span", {}, ...words(action)), h("button", { type: "button", class: "icon", "aria-label": this.t("ai.action.clear", { action }),
        "data-tip": tip(this.t("ai.action.clearTip"), undefined, this.t("ai.action.clearAbout")), html: icon("close"),
        onclick: () => { this.pickAction(null); this.focusPrompt(); } }));
    } else if (!a) delete this.act.dataset.id;
    this.syncPlaceholder();
    this.syncLimit();
    // A rebuilt control keeps focus (‹ › go on paging with the arrow keys).
    const focused = this.root().activeElement as HTMLElement | null;
    const refocus = focused && focused !== this.input && this.rest.contains(focused) ? focused.getAttribute("aria-label") ?? focused.textContent : null;
    const parts: Array<HTMLElement | null> = [];
    const status = (text: string, cls = "", lead?: HTMLElement) => h("span", { class: `ai-status ${cls}`.trim() }, lead ?? null, h("span", {}, ...words(text)));
    const n = this.parts(a);
    const fee = this.fee();
    /** The price, muted, beside the main button in every layout (ruling 11); a run in parts says so. */
    const tiers = (choice && this.catalog.find((x) => x.def === choice.def)?.models) || [];
    const feeEl = (text: string | null, k = n) => (text ? h("span", { class: "ai-fee", "aria-hidden": "true" }, k > 1 ? this.t("aiHints.cost.parts", { price: text, count: k }) : text,
      ...(a || k > 1 ? [] : ghosts(tiers.map((m) => this.fee(null, { def: choice!.def, model: m }))))) : null);
    /** The price of the last run started: the one running, or the one Try again repeats. */
    const lp = this.lastParams;
    const lastFee = () => feeEl(this.fee(lp!.action, { def: lp!.provider, model: lp!.model }), this.parts(lp!.action));
    // One card for what went wrong (or can't run), its fixes as buttons; the field shows a ⚠ (ruling 5).
    const p = this.problem;
    const lim = phase === "idle" && !p ? this.limit : null;
    const float: HTMLElement[] = [];
    if (phase !== "running" && (p || lim)) {
      // A rate limit counts down here as on Try again, from the same second (round 5).
      const w = this.wait(p);
      // "19 s" never parts at the line's end (round 5).
      // The standard sentence counts in any language; a provider's own words lose their English "in 30 seconds" as before.
      const said = !p ? "" : p.retryAt ? p.counting?.(w) ?? p.text().replace(/ in \d+ seconds/, w > 0 ? ` in ${w}\u00a0s` : "") : p.text();
      float.push(h("p", { class: "ai-float-text", id: "ai-float-text" }, p ? (p.tip ? this.t("ai.failure.withTip", { message: said, tip: p.tip() }) : said) : lim!.say()));
      if (p?.fix === "key") float.push(this.button(this.t("ai.fix.key"), "secondary ai-fix", () => this.setup(p.def, "providers")));
      else if (p?.fix === "sign-in") float.push(this.button(this.t("ai.fix.signIn"), "secondary ai-fix", () => this.signIn(p.def)));
      else if (p?.fix === "console") float.push(h("a", { class: "secondary ai-fix", href: p.def.links!.console!, target: "_blank", rel: "noopener noreferrer" }, this.t("ai.fix.open", { provider: p.def.label })));
      // (The runtime's own English tells a canvas that is too small from one that is too large.)
      if (p ? p.code === "too-large" : lim!.code === "too-large" && !/at least/.test(lim!.text)) float.push(...this.sizeFix());
      else if ((p ?? lim)!.code === "policy") float.push(...this.layerFix());
      if (p?.detail) float.push(this.button(this.t("ai.fix.details"), "ai-plain", () => this.showDetails(p)));
    }
    // Another effort runs to use the pictures: said once, with a way back (or why it couldn't switch).
    const picked = this.picked;
    if (!float.length && phase === "idle" && choice && picked && picked.model !== choice.model) {
      // The pictures it will send (an extra look stays dimmed).
      const n = planPictures(choice.model, this.kind(choice.model), !!this.input.value.trim(), this.pics).sent.length;
      float.push(h("p", { class: "ai-float-text", id: "ai-float-text" }, this.t("aiPics.switched", { model: this.name(choice.model), count: n })),
        this.button(this.t("ai.undo"), "secondary ai-fix", () => { this.hold(); this.renderAll(); }, { "data-tip": tip(this.t("aiPics.keepModel", { model: this.name(picked.model) }), undefined, this.t("aiPics.notSentAbout")) }));
    } else if (!float.length && phase === "idle" && this.refused) float.push(h("p", { class: "ai-float-text", id: "ai-float-text" }, this.refused.text));
    // What Generate needs first, beside the bar (it never widens it, so the field keeps its room on a phone); no ⚠.
    else if (!float.length && connect) float.push(h("p", { class: "ai-float-text ai-connect", id: "ai-float-text" }, out ? out.text() : this.t("ai.needsKey")));
    this.warn.hidden = !float.length || this.input.hidden || connect;
    if (float.length) this.input.setAttribute("aria-describedby", "ai-float-text");
    else this.input.removeAttribute("aria-describedby");
    const go = () => {
      // An action without words is named by what it does to the art; anything with words generates (ruling 7).
      const apply = !!a && this.input.hidden;
      const verb = this.t(apply ? "ai.go.apply" : "ai.go.generate");
      // It can't run here: it says why instead, and stays focusable (M10, A6).
      const why = lim?.say() ?? (this.enhancing ? this.enhancingWords() : undefined);
      const b = h("button", { type: "button", class: "primary ai-go", "aria-label": !fee ? verb
        : n > 1 ? this.t(apply ? "ai.go.applyParts" : "ai.go.generateParts", { price: fee, count: n }) : this.t(apply ? "ai.go.applyPriced" : "ai.go.generatePriced", { price: fee }),
        ...(why && { "aria-disabled": "true", ...(lim && { "aria-describedby": "ai-float-text" }) }),
        onclick: () => (why ? this.host.announce(why) : void this.generate(false)), html: SEND },
      h("span", { class: "ai-label" }, verb, ...slot(this.t)));
      b.dataset.tip = tip(verb, KEYS.enter, this.costLine());
      return b;
    };
    const chip = () => {
      if (!choice) return null;
      const b = this.chipEl;
      // An armed action every model runs the same way: the model isn't a choice here, so it isn't named (▾ has the action's options).
      if (a && this.sameOnEveryModel(a)) return null;
      // The tier choice that runs, as the popover names it (Make it move on Better is "Best": the same run).
      const tl = this.tierLabel();
      const st = tl && this.tierState();
      const name = !tl ? this.modelName(choice) : st && st.byModel ? `${choice.def.label} · ${tl}` : `${this.modelName(choice)} · ${tl}`;
      b.firstElementChild!.replaceChildren(...words(name), ...ghosts(tiers.map((m) => this.modelName({ def: choice.def, model: m }))));
      // Name, then one line: the price, the balance when known, and where the rest is. A price never breaks across lines.
      const left = this.accounts.get(choice.def.id);
      b.dataset.tip = tip(name, undefined, [this.costLine(), left].filter(Boolean).map((x) => x!.replace(/ /g, "\u00a0")).join(" · "));
      return b;
    };
    const deselect = () => this.host.editor.selection && phase === "idle"
      ? h("button", { type: "button", class: "icon ai-deselect", "aria-label": this.t("ai.deselect"), "data-tip": tip(this.t("ai.deselect"), KEYS.esc), html: icon("close"), onclick: () => this.host.editor.deselect() })
      : null;
    this.bar.toggleAttribute("data-row", false);
    if (!loaded && this.failed) parts.push(status(this.t("ai.start.failed"), "ai-error", h("span", { html: WARN, "aria-hidden": "true" })),
      this.button(this.t("ai.start.retry"), "secondary", () => this.retry()));
    else if (!loaded) parts.push(status(this.t("ai.gettingReady"), "", h("span", { class: "ai-spin", "aria-hidden": "true" })));
    else if (connect) parts.push(go());
    else if (noKey) {
      const broken = this.broken[0];
      if (broken) {
        parts.push(status(broken.text(), "ai-error", h("span", { html: WARN, "aria-hidden": "true" })));
        if (broken.def.auth === "key") parts.push(this.button(this.t("ai.fix.key"), "secondary", () => this.setup(broken.def, "providers")));
        else if (broken.code === "auth" && broken.def.signIn) parts.push(this.button(this.t("ai.fix.signIn"), "secondary", () => this.signIn(broken.def)));
      } else parts.push(status(this.t("ai.unavailable")));
    } else if (phase === "running") {
      const run = this.run;
      // Round 6 (C7): no "Drawing… 12 s" in the bar; the words stay readable and the time is on the canvas tag.
      // The model that is drawing stays named where it was (H3); Stop takes Generate's place.
      // Its price stays beside Stop, which keeps Generate's width: nothing before them moves.
      // A double click on Generate must start one paid run, not start and stop it: Stop ignores presses for its first 600 ms.
      parts.push(chip(), lp && lastFee(), h("button", { type: "button", class: "secondary ai-stop", "aria-label": this.t("ai.stop.label"), onclick: ((ev: MouseEvent) => void (ev.detail < 2 && run && performance.now() - run.started >= STOP_GUARD_MS && this.stop())) as EventListener, "data-tip": tip(this.t("ai.stop.label"), undefined, this.t("ai.stop.about")) },
        // A square in a spinning arc: it is working (not how far along); still under reduced motion. Both fit in Generate's width.
        h("span", { class: "ai-label" }, h("span", { class: "ai-now" }, h("span", { class: "ai-busy", "aria-hidden": "true" }), h("span", { class: "ai-word" }, this.t("ai.stop.label"))), ...slot(this.t))));
    } else if (phase === "results" && this.wording) {
      // The words and Generate, as when idle; the results stay on the canvas and in the count's sheet.
      parts.push(feeEl(fee), go());
    } else if (phase === "results") {
      const frames = this.framesShown();
      // Where the bar has no room for the words (a phone), this brings them back for another try; shown by the styles.
      parts.push(h("button", { type: "button", class: "icon ai-reword", "aria-label": this.t("ai.results.reword"), "data-tip": tip(this.t("ai.results.reword"), undefined, this.t("ai.results.rewordAbout")), html: WORDS,
        onclick: () => this.startWording() }));
      const n = this.entries.length;
      const keepLabel = this.keepLabel();
      // Wide: the thumbnails sit by the bar, which keeps ‹ ›; compact: the count opens them as a sheet.
      this.bar.toggleAttribute("data-row", n > 1 && !compact);
      if (n > 1) {
        const step = (dir: -1 | 1, name: string, key: string) => h("button", { type: "button", class: `icon ai-${dir < 0 ? "prev" : "next"}`, "aria-label": name,
          "data-tip": tip(name, key), html: icon("chevronDown"), onclick: () => this.pageTo(this.at + dir),
          onkeydown: ((ev: KeyboardEvent) => {
            const k = ev.key === "Enter" ? 0 : ev.key === "ArrowLeft" ? -1 : ev.key === "ArrowRight" ? 1 : null;
            if (k === null) return;
            ev.preventDefault();
            ev.stopPropagation();
            if (k) this.page(k);
            else this.keep();
          }) as EventListener });
        const count = h("button", { type: "button", class: "ai-count", "aria-label": this.t("ai.results.count", { number: this.at + 1, total: n }), "aria-expanded": String(this.sheet),
          style: `--n:${String(n).length * 2 + (narrow ? 1 : 4)}`,
          "data-tip": tip(this.t("ai.results.showAll"), undefined, this.t("ai.results.showAllAbout")), onclick: () => this.openSheet(!this.sheet) },
        narrow ? `${this.at + 1}/${n}` : this.t("ai.results.of", { number: this.at + 1, total: n }));
        this.holdToCompare(count);
        parts.push(h("span", { class: "ai-nav", role: "group", "aria-label": this.t("ai.results.group") }, step(-1, this.t("ai.results.previous"), "←"), count, step(1, this.t("ai.results.next"), "→")));
      }
      if (frames) {
        // A frame result plays as a loop on the canvas; ❚❚ stands it on one frame, which ← → then step through.
        const label = this.playing || frames < 2 ? this.t("ai.frames.count", { count: frames }) : this.t("ai.frames.at", { number: this.frameAt + 1, total: frames });
        const play = this.t(this.playing ? "ai.frames.pause" : "ai.frames.play");
        parts.push(h("span", { class: "ai-nav ai-frames", role: "group", "aria-label": this.t("ai.frames.group") },
          frames > 1 ? h("button", { type: "button", class: "icon ai-play", "aria-label": play, "data-tip": tip(play, undefined, this.t("ai.frames.loopAbout")),
            html: icon(this.playing ? "pause" : "play"), onclick: () => this.togglePlay() }) : null,
          h("span", { class: "ai-frames-at", "aria-live": "polite" }, label)));
      }
      const before = h("button", { type: "button", class: "icon ai-before", "aria-label": this.t("ai.results.before"), "aria-pressed": String(this.comparing),
        // A touch screen has no \ key to name.
        "data-tip": tip(this.t("ai.results.before"), matchMedia("(pointer: coarse)").matches ? undefined : this.t("ai.results.beforeKey", { key: "\\" }), this.t("ai.results.beforeAbout")), html: icon("eye") });
      this.holdToCompare(before, 0);
      parts.push(before, this.again());
      parts.push(h("button", { type: "button", class: "ai-plain ai-discard", "aria-label": this.t("ai.results.discard"), "data-tip": tip(this.t("ai.results.discard"), KEYS.del, this.t("ai.results.discardAbout")), onclick: () => this.discard(), html: icon("trash") },
        h("span", { class: "ai-label" }, this.t("ai.results.discard"))));
      // A phone says "Add 4" where "Add 4 frames" doesn't fit; its name says it all.
      // What this one cost, as reported, and what another costs (round 6 QA, D10).
      const paid = this.paidLine();
      const { full, short } = keepLabel;
      const keep = this.button(narrow ? short : full, "primary ai-keep", () => this.keep(),
        { "aria-label": full, "data-tip": tip(full, KEYS.enter, [this.framesWhere(), paid].filter(Boolean).join(" · ") || undefined) });
      // A bar squeezed by a wide font drops the unit (fit), where the language puts it after the count.
      if (!narrow && short !== full && full.startsWith(short)) keep.replaceChildren(short, h("span", { class: "ai-unit" }, full.slice(short.length)));
      parts.push(keep);
    } else {
      // The art layer a picture action will change, when it isn't the active one (H1).
      if (!float.length && (this.syncOn(), this.on)) parts.push(status(this.t("ai.onLayer", { layer: this.on }), "ai-on-layer"));
      // Try again and Generate are the same request: when it is the fix, it is the main button.
      const retry = p?.fix === "retry";
      // Deselect sits at the bar's end, never between the model and the price (round 6, B5).
      parts.push(chip(), retry && lp ? lastFee() : feeEl(fee), retry ? this.again(p, true) : go(), deselect());
    }
    // In the popover (no room for the bar) everything is said in place.
    if (this.barInPop) parts.push(...float.splice(0));
    picsMod?.renderPics(this as unknown as PicSurface, loaded && !noKey && (phase === "idle" || this.wording));
    this.rest.replaceChildren(...parts.filter((x): x is HTMLElement => !!x));
    this.syncEnhance(false);
    this.syncFloat(float);
    if (refocus) [...this.rest.querySelectorAll<HTMLElement>("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === refocus)?.focus({ preventScroll: true });
    this.host.describe(this.bar);
    this.syncRoom();
    this.host.layout();
    this.fit();
    this.syncDock();
    this.syncDot();
    // A narrow bar folds the words away while results show: focus moves on to Keep, never off the editor.
    if (phase === "results" && this.root().activeElement === this.input && !this.input.offsetWidth) this.rest.querySelector<HTMLElement>(".ai-keep")?.focus({ preventScroll: true });
    this.syncSuggest();
    this.syncStrip();
    this.syncGrow();
    this.syncTag();
  }

  /** A dot on ▾ while a setting isn't its default; the trigger's tip names them (ruling 6). */
  private syncDot(): void {
    if (!this.active) return;
    const set = this.changed();
    this.host.app.classList.toggle("ai-set", set.length > 0);
    for (const b of this.host.app.querySelectorAll<HTMLElement>(".tool-options-trigger")) {
      b.dataset.tip = tip(this.t("ai.dot.name"), undefined, set.length ? this.t("ai.dot.set", { settings: this.list(set) }) : this.t("ai.generate"));
      // Its description says them too, not only its tip.
      this.host.describe(b.parentElement!);
    }
  }

  /** The card beside the bar: shown with content while Generate is the tool and the bar is in the options bar. */
  private syncFloat(content: HTMLElement[]): void {
    const f = this.float;
    const show = content.length > 0 && this.active && !this.barInPop && this.bar.isConnected;
    f.hidden = !show;
    if (!show) return f.remove();
    f.setAttribute("aria-label", this.t(content[0]!.classList.contains("ai-connect") ? "ai.float.note" : "ai.float.problem"));
    f.replaceChildren(content[0]!, ...(content.length > 1 ? [h("div", { class: "ai-float-acts" }, ...content.slice(1))] : []));
    // Details alone sits beside the words, not on a row of its own.
    f.toggleAttribute("data-inline", content.length === 2 && content[1]!.classList.contains("ai-plain"));
    // Right after the options bar, so Tab goes from the bar to its fixes.
    if (!f.isConnected) {
      (this.host.app.querySelector(".bar.ctx") ?? this.host.app.lastElementChild)?.after(f);
      // A message that no longer applies doesn't stack with it.
      this.quietToasts();
    }
    this.placeFloat();
    this.suggest?.close();
  }

  /** Try again: the same request; a wait counts down, focusable (A6). `primary` when it is the fix for a failure. */
  private again(p?: Problem | null, primary = false): HTMLElement {
    const lp = this.lastParams;
    const fee = lp ? this.fee(lp.action, { def: lp.provider, model: lp.model }) : null;
    const wait = this.wait(p);
    const label = wait > 0 ? this.t("ai.again.retryIn", { seconds: wait }) : this.t("ai.again.label");
    // What it repeats: an action without words runs again; words only when they are what was sent (L6).
    const about = this.t(lp?.action?.prompt === "none" ? "ai.again.noWords" : lp?.prompt ? "ai.again.sameWords" : "ai.again.sameSettings");
    const paid = !primary && this.phase === "results" ? this.paidLine() : null;
    return h("button", { type: "button", class: primary ? "primary ai-go ai-again" : "ai-plain ai-again",
      "aria-label": !fee ? label : wait > 0 ? this.t("ai.again.retryInPriced", { seconds: wait, price: fee }) : this.t("ai.again.priced", { price: fee }), ...(wait > 0 && { "aria-disabled": "true" }),
      // After a failure (primary) nothing came back to vary: the tip names only the price (round 6).
      "data-tip": tip(this.t("ai.again.label"), primary ? KEYS.enter : undefined, primary ? fee ?? undefined : paid ?? facts(about, fee)), onclick: () => (wait > 0 ? this.host.announce(label) : void this.generate(true)), html: icon("rotate") },
    h("span", { class: "ai-label" }, label, ...(primary ? slot(this.t) : [])));
  }

  /**
   * One click past a box or picture that's too large: another model whose limits fit, else
   * shrinking the box to the largest size the model takes.
   */
  private sizeFix(): HTMLElement[] {
    const rt = this.runtime;
    const c = this.choice;
    if (!rt || !c) return [];
    const out: HTMLElement[] = [];
    const words = this.input.value.trim() || "x";
    // Another model only when the same check Generate makes passes for it.
    find: for (const { def, models } of this.catalog) {
      for (const model of models) {
        const a = this.action && model.actions?.find((x) => x.id === this.action!.id);
        if (model === c.model || (this.action && !a)) continue;
        let fits = false;
        try {
          fits = !rt.check(this.params({ def, model }, words, a || null));
        } catch { /* not this one */ }
        if (fits) {
          out.push(this.button(this.t("ai.fix.useModel", { model: this.name(model) }), "secondary ai-fix", () => this.choose({ def, model }),
            { "data-tip": tip(this.t("ai.fix.useModel", { model: this.modelName({ def, model }) }), undefined, model.description === undefined ? "" : this.host.field(model, "description")) }));
          break find;
        }
      }
    }
    // And a box that is too large can always shrink to the largest the model takes, its margin included.
    const ed = this.host.editor;
    const b = ed.selection?.bounds;
    const limit = rt.limits(this.params(c, words));
    if (!b || !limit) return out;
    const fit = (w: number, hh: number) => {
      const m = Math.max(4, Math.min(64, Math.round(0.5 * Math.max(w, hh))));
      return !limit.maxArea || Math.min(ed.doc.width, w + 2 * m) * Math.min(ed.doc.height, hh + 2 * m) <= limit.maxArea;
    };
    let w = Math.min(b.w, limit.maxWidth), hh = Math.min(b.h, limit.maxHeight);
    while (w > 1 && hh > 1 && !fit(w, hh)) {
      w = Math.floor(w * 0.95);
      hh = Math.floor(hh * 0.95);
    }
    if (w === b.w && hh === b.h) return out;
    out.push(this.button(this.t("ai.fix.shrink"), "secondary ai-fix", () => {
      ed.setSelection(Selection.rect(ed.doc.width, ed.doc.height, { x: b.x + ((b.w - w) >> 1), y: b.y + ((b.h - hh) >> 1), w, h: hh }));
      this.problem = null;
      this.renderBar();
    }, { "data-tip": tip(this.t("ai.fix.shrink"), undefined, this.t("ai.fix.shrinkAbout", { width: w, height: hh })) }));
    return out;
  }

  /** Past a locked or hidden layer: the person unlocks or shows it, or draws on a new layer (words only); nothing changes by itself. */
  private layerFix(): HTMLElement[] {
    const ed = this.host.editor;
    const id = this.runtime?.artLayer(this.action ?? undefined) ?? ed.activeLayerId;
    const layer = ed.doc.layer(id);
    if (!layer || (layer.visible && !layer.locked)) return [];
    const done = () => this.renderBar();
    return [
      ...(!this.action && ed.doc.can("layers") ? [this.button(this.t("ai.fix.newLayer"), "secondary ai-fix", () => (ed.addLayer(), done()))] : []),
      // The undo steps keep their English names: they are stored with the drawing.
      layer.visible
        ? this.button(this.t("ai.fix.unlockLayer"), "secondary ai-fix", () => (ed.doc.updateLayer(id, { locked: false }, "Unlock layer"), done()))
        : this.button(this.t("ai.fix.showLayer"), "secondary ai-fix", () => (ed.doc.updateLayer(id, { visible: true }, "Show layer"), done())),
    ];
  }

  /**
   * The count opens (or closes) every result: a sheet above the dock on compact layouts, a grid by the bar
   * on wide ones (round 6 QA, F3); the current one takes focus.
   */
  private openSheet(on: boolean): void {
    if (this.entries.length < 2) on = false;
    this.sheet = on;
    this.renderBar();
    if (on) void this.stripLoad?.then(() => this.host.app.querySelector<HTMLElement>(':is(.ai-sheet, .ai-grid) [aria-selected="true"]')?.focus({ preventScroll: true }));
  }

  /**
   * The More actions that can apply here (ruling 14): none on an empty canvas, frame actions only with
   * frames to work on and where the host takes frames, and none this canvas is too small for at any box.
   */
  private actions(): AiActionInfo[] {
    const rt = this.runtime;
    if (!rt || !this.allowActions) return [];
    let target: { hasPixels: boolean; frameCount: number };
    try {
      target = rt.target(undefined, undefined, true);
    } catch {
      return [];
    }
    const commit = this.options?.allow?.commit;
    const ed = this.host.editor;
    const doc = ed.doc;
    // An empty frame still offers what works across frames when the layer has art in another (round 5);
    // what changes this frame's picture, or copies its look, needs art here.
    const anyFrame = target.hasPixels || (target.frameCount > 1 && doc.frames.some((f) => {
      const cel = doc.peekCel(ed.activeLayerId, f.id);
      return !!cel && cel.data.some((c) => c >>> 24 !== 0);
    }));
    return (this.choice?.model.actions ?? []).filter((a) => (a.input === "frames" && !a.reference ? anyFrame : target.hasPixels)
      && (a.input !== "frames" || target.frameCount > 1)
      && (a.output !== "frames" || !commit || commit.includes("frames"))
      && (a.limits?.minSide ?? 0) <= Math.min(doc.width, doc.height) && (a.limits?.minArea ?? 0) <= doc.width * doc.height);
  }

  /** The price in one format, with what it is for ("1–2¢ per run"), or who bills when there is no amount. */
  private costLine(): string {
    const c = this.choice;
    if (!c) return "";
    const n = this.parts();
    const fee = this.fee();
    const of = this.action ?? c.model;
    const line = fee ? (c.def.costLabel ? fee : this.t("aiHints.cost.perRun", { price: fee }))
      : of.costHint === undefined ? this.t("aiHints.cost.billedBy", { provider: c.def.label }) : this.host.field(of, "costHint");
    return n > 1 ? this.t("aiHints.cost.runsInParts", { line, count: n }) : line;
  }

  /**
   * Every price of a run, from one place (M11): `a` (else the model) on this animation, times the
   * runs it takes in parts; for an action billed by the frames it makes (a "frames" option), its
   * estimate goes up to the frames it would make now, not the most it can.
   */
  fee(a: AiActionInfo | null = this.action, c: Choice | null = this.choice, tier?: number): string | null {
    if (!c) return null;
    const st = !a ? this.tierState(c) : null;
    const t = st && !st.byModel ? st.tiers[tier ?? st.at] : undefined;
    if (t?.costHint) return price(c.def.costLabel, t.costHint, this.parts(a), 1);
    const f = a?.options?.find((o) => o.id === "frames" && o.max);
    const v = f && Number((a === this.action ? this.values : this.optionValues.get(a!.id))?.[f.id] ?? f.default);
    return price(c.def.costLabel, (a ?? c.model).costHint, this.parts(a), v ? v / f!.max! : 1);
  }

  /** The seconds a rate limit still holds (0 when it doesn't): Try again and the card count the same. */
  private wait(p?: Problem | null): number {
    return p?.retryAt ? Math.ceil((p.retryAt - performance.now()) / 1000) : 0;
  }

  /** True when every model of the chosen provider that offers `a` offers the same action (the model doesn't change it). */
  private sameOnEveryModel(a: AiActionInfo): boolean {
    const c = this.choice;
    const models = this.catalog.find((x) => x.def === c?.def)?.models ?? [];
    const all = models.flatMap((m) => m.actions?.filter((x) => x.id === a.id) ?? []);
    const one = JSON.stringify(a);
    return all.length > 1 && all.every((x) => JSON.stringify(x) === one);
  }

  /** How many runs `a` takes on this animation (more frames than one run takes run in parts, round 5); else 1. */
  private parts(a: AiActionInfo | null | undefined = this.action): number {
    if (a?.perFrame) return runParts(a, { width: 0, height: 0 }, 0, a === this.action ? this.values : this.optionValues.get(a.id));
    if (!a?.framesPerRun || !this.runtime) return 1;
    try {
      return runParts(a, this.runtime.target(undefined, undefined, true).window, this.host.editor.doc.frames.length);
    } catch {
      return 1;
    }
  }

  // ---------------------------------------------------------------- examples and recent prompts

  /** What the field's words are for, as Recent and ↑ keep them: "create", "box", "layer" (a layer or the picture), or "a:<action>". */
  private historyScope(): string {
    if (this.action) return `a:${this.action.id}`;
    return this.scopeKey === "box" || this.scopeKey === "create" ? this.scopeKey : "layer";
  }

  /** The sent words for what the field changes now, newest first. */
  private recent(): string[] {
    const k = this.historyScope();
    return this.history.filter((p) => p.scope === k).map((p) => p.text);
  }

  private rememberPrompt(prompt: string, scope: string): void {
    this.history = remember(this.history, prompt, scope);
    this.historyAt = -1;
    void this.runtime?.setPreference("prompts", JSON.stringify(this.history)).catch(() => {});
  }

  /** ↑ / ↓ in the field step through sent prompts, as a shell does; past the newest is the draft again. */
  private historyKey(ev: KeyboardEvent): boolean {
    if ((ev.key !== "ArrowUp" && ev.key !== "ArrowDown") || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.isComposing) return false;
    const list = this.recent();
    if (this.input.readOnly || !list.length) return false;
    // Mid-text ↑ moves the caret (a long prompt wraps); at the start, or while stepping, it recalls (round 6, B6).
    const t = this.input;
    if (this.historyAt < 0 && t.value && (t.selectionStart || t.selectionEnd)) return false;
    const at = this.historyAt + (ev.key === "ArrowUp" ? 1 : -1);
    if (at < -1 || at >= list.length) return ev.key === "ArrowUp";
    if (this.historyAt === -1) this.draft = this.input.value;
    this.historyAt = at;
    this.input.value = at < 0 ? this.draft : list[at]!;
    this.input.setSelectionRange(this.input.value.length, this.input.value.length);
    this.syncGrow();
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
      || !this.float.hidden || this.suggestDismissed || this.action?.promptHint || this.root().activeElement !== this.input) return this.suggest?.close();
    // The list's code and words load the first time the field is focused.
    if (!this.suggest) {
      this.suggestLoad ??= import("./ai-suggest.js").then((m) => {
        if (this.destroyed) return;
        adoptAiStyles(this.host.root, m.SUGGEST_CSS);
        const s = this.suggest = m.createSuggest(this.host.app, this.input, (text) => this.useSuggestion(text), (id) => {
          const a = this.actions().find((x) => x.id === id);
          if (a) this.quick(a);
        }, this.t);
        this.disposers.push(() => s.close());
        this.syncSuggest();
      }).catch(() => {});
      return;
    }
    const recent = this.recent();
    let t: { hasPixels: boolean; selection: boolean } | undefined;
    try {
      t = this.runtime?.target();
    } catch {
      t = undefined;
    }
    const scope = !t?.hasPixels ? "create" : t.selection ? "box" : "picture";
    // With art and no box or action: up to three extras for it, one press each (ruling 4).
    const actions = scope === "picture" && !this.action ? this.quickActions() : [];
    this.suggest.show({ ...(recent.length ? { recent: recent.slice(0, 5) } : { scope, tip: scope !== "box" }), actions });
  }

  /** The Quick actions for the art: Remove background and Clean up, and Make it move for frames or a sprite. */
  private quickActions(): Array<{ id: string; label: string; price: string }> {
    const doc = this.host.editor.doc;
    const list = this.actions();
    const ids = ["remove-background", "clean-up", ...(doc.frames.length > 1 || Math.max(doc.width, doc.height) <= 256 ? ["animate"] : [])];
    return ids.flatMap((id) => {
      const a = list.find((x) => x.id === id);
      // One that asks for words says so with an ellipsis; one this art can't take isn't offered.
      return a && !this.refusal(a) ? [{ id, label: a.prompt === "none" ? this.name(a) : this.t("ai.action.asks", { action: this.name(a) }), price: this.fee(a) ?? "" }] : [];
    }).slice(0, 3);
  }

  /** A Quick action: one without words runs at once with its current options; one with words is armed and asks for them. */
  private quick(a: AiActionInfo): void {
    if (this.phase !== "idle" || this.starting) return;
    if (a.prompt !== "none") {
      this.pickAction(a);
      this.focusPrompt();
      return;
    }
    this.setAction(a);
    this.lastParams = null;
    this.renderAll();
    void this.generate(false);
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

  /**
   * Two or more results: one row of thumbnails by the bar, or on a compact editor a sheet the count
   * opens (ruling 8); the strip's code loads with the first such run.
   */
  private syncStrip(): void {
    const compact = this.compact();
    // While another run works, the results stay with a pending thumbnail at the end (round 6, A3).
    const pending = this.phase === "running";
    if (!this.active || this.phase === "idle" || this.entries.length + +pending < 2 || (compact && !this.sheet)) {
      this.strip?.remove();
      return;
    }
    if (!this.strip) {
      this.stripLoad ??= import("./ai-strip.js").then((m) => {
        if (this.destroyed) return;
        adoptAiStyles(this.host.root, m.STRIP_CSS);
        const s = this.strip = m.createStrip({
          app: this.host.app, l: this.host.l, page: (i) => this.pageTo(i), keep: () => this.keep(), hold: (el) => this.holdToCompare(el), canvas: rasterCanvas,
          // A sheet closes back to its count; the row hands Esc to the canvas (Esc never discards).
          leave: () => (this.sheet ? this.closeSheet() : this.host.stage.querySelector("canvas")?.focus({ preventScroll: true })),
          chosen: () => this.sheet && this.closeSheet(),
          art: () => this.artRect(),
          box: () => this.boxRect(),
          placeFree: this.host.placeFree,
          many: (on) => this.bar.toggleAttribute("data-many", on),
        });
        this.disposers.push(() => s.remove());
        this.syncStrip();
      }).catch(() => {});
      return;
    }
    if (this.stripEntries !== this.entries) {
      this.stripEntries = this.entries;
      this.stripRasters = this.entries.map((e) => this.thumb(e.outcome, e.outcome.candidates[e.outcome.output === "frames" ? 0 : e.index]?.raster));
    }
    this.strip.sync(this.stripRasters, this.at, this.sheet && (compact || "grid"), pending);
  }

  /**
   * A thumbnail's pixels: for a box edit, the box and 2 px around it, so variants of a small box read apart (round 6
   * QA, D3); a new picture, a whole layer or a result of another size shows whole.
   */
  private thumb(o: AiRunOutcome, r: AiRunOutcome["candidates"][number]["raster"] | undefined) {
    const b = this.sources.get(o)?.box, w = o.target.window;
    if (!r || !b || !o.target.selection || r.width !== w.width || r.height !== w.height) return r;
    const x0 = Math.max(0, b.x - w.x - 2), y0 = Math.max(0, b.y - w.y - 2);
    const x1 = Math.min(r.width, b.x - w.x + b.w + 2), y1 = Math.min(r.height, b.y - w.y + b.h + 2);
    if (x1 <= x0 || y1 <= y0 || (x1 - x0 === r.width && y1 - y0 === r.height)) return r;
    const cw = x1 - x0, ch = y1 - y0, data = new Uint8ClampedArray(cw * ch * 4);
    for (let y = 0; y < ch; y++) data.set(r.data.subarray(((y0 + y) * r.width + x0) * 4, ((y0 + y) * r.width + x1) * 4), y * cw * 4);
    return { ...r, width: cw, height: ch, data };
  }

  /** What Generate changes now, for the tag and the field's description: [short, spoken], each read in the language of the moment. */
  private scopeName(): [Live, Live] {
    const ed = this.host.editor;
    const b = ed.selection?.bounds;
    if (b) {
      const { w, h: height } = b;
      return [() => `${w} × ${height}`, () => this.t("ai.scope.changesBox", { width: w, height })];
    }
    let scope: AiScope | undefined;
    try {
      scope = (this.action ? undefined : this.scope()) ?? this.runtime?.target(undefined, undefined, !!this.action).scope;
    } catch {
      scope = undefined;
    }
    const layer = ed.doc.layer((this.action && this.runtime?.artLayer(this.action)) || ed.activeLayerId)?.name ?? "";
    return scope === "create" ? [() => this.t("ai.scope.new"), () => this.t("ai.scope.drawsNew")]
      : scope === "layer" || this.action ? [() => layer, () => this.t("ai.scope.changesLayer", { layer })] : [() => this.t("ai.scope.picture"), () => this.t("ai.scope.changesPicture")];
  }

  /** The tag's words: the scope while idle, the scope and the time while it runs; null when it hides (results, no model). */
  private tagText(): string | null {
    if (!this.active || this.phase === "results" || !this.choice || this.barInPop) return null;
    const run = this.run;
    if (this.phase !== "running" || !run) return this.scopeName()[0]();
    return `${this.runScope()} · ${this.runWords(run)}`;
  }

  /** How the run is going, after its scope: its place in line, a reported fraction, or its time (with a picture so far, "· preview"). */
  private runWords(run: NonNullable<typeof this.run>): string {
    const seconds = Math.floor((performance.now() - run.started) / 1000);
    const pr = run.progress;
    return pr?.stage === "queued" && pr.queuePosition ? `${this.inLine(pr.queuePosition)} · ${clock(seconds)}`
      : pr?.stage === "queued" ? `${this.t("ai.queue.waiting")} · ${clock(seconds)}`
      // "45%" in English, as the language writes a percentage elsewhere.
      : pr?.fraction !== undefined ? new Intl.NumberFormat(this.host.locale(), { style: "percent", maximumFractionDigits: 0 }).format(Math.round(pr.fraction * 100) / 100)
      : run.preview ? this.t("ai.run.preview", { time: clock(seconds) })
      : runTime(this.t, seconds, run.hint);
  }

  /** Shows the tag with its words, placed on the next canvas frame (it follows pan and zoom), or hides it. */
  private syncTag(): void {
    const text = this.tagText();
    if (this.phase === "idle") {
      const said = text ? this.scopeName()[1]() : "";
      if (said) this.input.setAttribute("aria-description", said);
      else this.input.removeAttribute("aria-description");
    }
    if (!text) {
      this.tagOff?.();
      this.tagOff = null;
      return this.tag.remove();
    }
    if (this.tag.textContent !== text) this.tag.textContent = text;
    if (!this.tag.isConnected) this.host.stage.after(this.tag);
    if (!this.tagOff) this.tagOff = this.host.viewport.addOverlay({ order: 42, seq: 0, render: (v) => this.placeTag(v) });
    else this.host.viewport.request();
  }

  /**
   * The tag sits just above the top-left corner of what Generate changes (the box, the armed art, or the
   * drawing), outside it; where the canvas's edge or a bar is in the way, below it, then beside it, so it
   * never covers what it names (round 6 QA, D6, F5); only with no room around it, just inside that corner.
   * It is never wider than the canvas: longer words end in an ellipsis.
   */
  private placeTag(v: { zoom: number; panX: number; panY: number }): void {
    const t = this.tag, app = this.host.app, c = this.host.stage.querySelector("canvas");
    if (!t.isConnected || !c?.width) return;
    const a = app.getBoundingClientRect(), r = c.getBoundingClientRect(), k = r.width / c.width;
    const doc = this.host.editor.doc, s = this.host.editor.selection?.bounds;
    const box = s ? { x: s.x, y: s.y, width: s.w, height: s.h } : (this.phase === "running" ? this.runBox : this.armBox) ?? { x: 0, y: 0, width: doc.width, height: doc.height };
    const x = r.left - a.left + (v.panX + box.x * v.zoom) * k, y = r.top - a.top + (v.panY + box.y * v.zoom) * k;
    const bw = box.width * v.zoom * k, bh = box.height * v.zoom * k;
    // The canvas's own rectangle in the editor, 8 px in.
    const x0 = Math.max(8, r.left - a.left + 8), y0 = Math.max(8, r.top - a.top + 8);
    const x1 = Math.min(a.width - 8, r.right - a.left - 8), y1 = Math.min(a.height - 8, r.bottom - a.top - 8);
    t.style.maxWidth = `${Math.max(48, x1 - x0)}px`;
    const w = t.offsetWidth, hh = t.offsetHeight;
    const floats = [...app.querySelectorAll<HTMLElement>(":scope > .float")].filter((el) => el.offsetWidth).map((el) => el.getBoundingClientRect());
    const fits = (left: number, top: number) => left >= x0 - 0.5 && top >= y0 - 0.5 && left + w <= x1 + 0.5 && top + hh <= y1 + 0.5
      && !floats.some((b) => b.left - a.left < left + w && b.right - a.left > left && b.top - a.top < top + hh && b.bottom - a.top > top);
    const along = (lo: number) => Math.max(x0, Math.min(x1 - w, lo));
    const spots: Array<[number, number]> = [[along(x), y - hh - 4], [along(x), y + bh + 4], [x + bw + 6, Math.max(y0, y)], [x - w - 6, Math.max(y0, y)]];
    const spot = spots.find(([left, top]) => fits(left, top));
    const [left, top] = spot ?? [along(x), Math.max(y0, Math.min(y1 - hh, y + 4))];
    t.style.left = `${Math.round(left)}px`;
    t.style.top = `${Math.round(top)}px`;
    t.toggleAttribute("data-in", !spot);
  }

  /** The drawing's rectangle on screen, from the canvas's view (the strip keeps clear of it rather than refitting it). */
  private artRect(): DOMRect | null {
    const c = this.host.stage.querySelector("canvas");
    const v = c?.dataset.view?.split(",").map(Number);
    if (!c || !v || !c.width) return null;
    const r = c.getBoundingClientRect(), k = r.width / c.width, d = this.host.editor.doc;
    return new DOMRect(r.left + v[0]! * k, r.top + v[1]! * k, d.width * v[2]! * k, d.height * v[2]! * k);
  }

  /** The box being changed on screen, or null without one. */
  private boxRect(): DOMRect | null {
    const art = this.artRect(), b = this.host.editor.selection?.bounds, d = this.host.editor.doc;
    if (!art || !b) return null;
    const k = art.width / d.width;
    return new DOMRect(art.left + b.x * k, art.top + b.y * k, b.w * k, b.h * k);
  }

  private startWording(): void {
    this.wording = true;
    this.openSheet(false);
    this.renderBar();
    const t = this.input;
    t.focus({ preventScroll: true });
    t.setSelectionRange(t.value.length, t.value.length);
  }

  private endWording(): void {
    if (!this.wording || this.destroyed || this.enhancing || this.root().activeElement === this.input) return;
    this.wording = false;
    this.renderBar();
  }

  /** "This one: 0.6¢ · Again: 1–2¢": the shown result's run as the provider reported it, and another; null when it reported nothing. */
  private paidLine(): string | null {
    const e = this.entries[this.at], lp = this.lastParams;
    const cost = spent(e?.outcome.cost);
    if (!cost) return null;
    const again = lp ? this.fee(lp.action, { def: lp.provider, model: lp.model }) : null;
    return facts(this.t("aiHints.cost.thisOne", { price: cost }), again && this.t("aiHints.cost.again", { price: again }));
  }

  /** The sheet closes, and focus goes back to the count that opened it. */
  private closeSheet(): void {
    this.openSheet(false);
    this.rest.querySelector<HTMLElement>(".ai-count")?.focus({ preventScroll: true });
  }

  private showDetails(p: Problem): void {
    // Built once and open for as long as it is read: its words follow the language (`l`); the provider's own detail is shown as received.
    const l = this.host.l;
    const hint = p.code === "network" ? l("aiDialogs.details.network", { provider: p.def.label, origin: p.def.origin })
      : p.code === "timeout" ? l("aiDialogs.details.timeout", { provider: p.def.label }) : null;
    this.host.dialog(l("aiDialogs.details.title"), h("div", { style: "display:grid;gap:8px" }, hint ? h("p", { style: "margin:0" }, hint) : null,
      h("p", { style: "margin:0;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text;color:var(--pixiful-label-2)" }, p.detail ?? "")),
    [{ label: l("aiDialogs.details.copy"), run: () => (void navigator.clipboard?.writeText(p.detail ?? "").catch(() => {}), false) }, { label: l("aiDialogs.details.close"), primary: true, run: () => {} }]);
  }

  // ---------------------------------------------------------------- the ▾ popover

  private renderPop(): void {
    if (!this.pop) return;
    // Self, as what the popover reads and calls back (its members are private to everything else).
    if (popMod) return popMod.renderPop(this as unknown as PopSurface);
    // The popover's code and styles load the first time it opens.
    this.pop.replaceChildren(h("span", { class: "tool-name" }, this.t("ai.generate")), ...(this.barInPop ? [this.bar] : []));
    void loadPop(this.host.root).then(() => this.renderPop(), () => {});
  }

  /** A prompt-free action, run on one click with its current options. */
  private runNow(a: AiActionInfo): void {
    if (this.phase === "running" || this.starting || !oneClick(a)) return;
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
    // The art it will change is outlined on the canvas.
    this.syncPreview();
  }

  /** The balance for the model chip's tip, asked once the popover opens (free; a key's check says it too). */
  private balance(): void {
    const c = this.choice;
    const rt = this.runtime;
    if (!c || !rt || this.accounts.has(c.def.id) || this.asked.has(c.def.id)) return;
    this.asked.add(c.def.id);
    void rt.account(c.def).then((a) => {
      if (a?.summary) this.accounts.set(c.def.id, a.summary);
      this.renderBar();
    }, () => {});
  }

  shortcuts(): Array<[string, string]> {
    const t = this.t;
    return [[t("aiHints.shortcut.type"), t("aiHints.shortcut.typeKeys", KEYS)], [t("aiHints.shortcut.generateKeep"), KEYS.enter], [t("aiHints.shortcut.discard"), KEYS.delete],
      [t("aiHints.shortcut.page"), "← / →"], [t("aiHints.shortcut.before"), "\\"]];
  }

  destroy(): void {
    this.destroyed = true;
    this.enhancing?.handle.stop();
    clearInterval(this.timer);
    clearTimeout(this.loopTimer);
    this.barWatch?.disconnect();
    this.offerToast?.element.remove();
    this.host.app.classList.remove("ai-on", "ai-hold");
    cancelAnimationFrame(this.placeholderFrame);
    clearTimeout(this.placeholderTimer);
    this.placeWatch?.disconnect();
    clearInterval(this.retryTimer);
    this.forgetDiscarded();
    for (const off of this.activeOff.splice(0)) off();
    this.overlayOff?.();
    this.overlayOff = null;
    this.outlineOff?.();
    clearTimeout(this.outlineTimer);
    this.host.viewport.hideSelection = false;
    this.host.app.classList.remove("ai-set");
    this.run = null;
    // Aborts running jobs (PixelLab gets its DELETE) and drops connected providers and keys.
    this.runtime?.destroy();
    for (const d of this.disposers.splice(0)) d();
    const b = this.host.rail();
    b?.querySelector(".ai-badge")?.remove();
    if (b) {
      delete b.dataset.aiState;
      if (b.dataset.aiTip !== undefined) b.dataset.tip = b.dataset.aiTip;
      delete b.dataset.aiTip;
    }
  }
}
