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
import type { AiEditorOption } from "../../ai/types.js";
import { type AiKit } from "./ai-kit.js";
import type { Live, Text } from "../dom.js";
import type { MessageKey, T, Vars } from "../i18n.js";
type DialogAction = {
    label: Text;
    primary?: boolean;
    danger?: boolean;
    run: (event: MouseEvent) => boolean | void | Promise<boolean | void>;
};
type DialogOptions = {
    focus?: (dialog: HTMLDialogElement) => HTMLElement | null | undefined;
    busy?: () => boolean;
    pendingFocus?: () => HTMLElement;
    onEscape?: () => boolean;
    onClose?: () => void;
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
    field<F extends string>(data: {
        readonly keys?: Readonly<Record<string, string>>;
    } & Readonly<Partial<Record<F, string>>>, name: F): string;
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
    placeFree(room: FitRoom, w: number, h: number, cx: number, cy: number): {
        x: number;
        y: number;
    } | null;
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
export declare function createAiSurface(host: AiHost): AiSurface;
/** Who opened the key dialog: Generate ("Generate with AI", with its intro) or the menu and the popover ("AI providers"). */
export type SetupKind = "generate" | "providers";
export {};
