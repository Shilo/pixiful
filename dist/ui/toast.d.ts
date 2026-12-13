import { type Box, type FitRoom } from "./fit.js";
export declare const standaloneToastLanes: WeakMap<Element, HTMLElement>;
/** Prefer the centered column under the top edge and move inward only as far as the visible docks require. */
export declare function placeToast(room: FitRoom, width: number, height: number): Box | null;
/** Words as given, or read again after a change of language (dom.ts `Text`, kept here so the app's entry loads no editor code). */
export type ToastText = string | (() => string);
export interface ToastAction {
    label: ToastText;
    /** Runs on press. Without it, `href` makes the action a link that opens in a new tab. */
    run?: () => void;
    href?: string;
    /** The one action that matters most, in the accent fill (the app's Update now). */
    primary?: boolean;
    /** `data-action`, for code that finds the button again. */
    name?: string;
}
export interface ToastContent {
    /** Plain words, or nodes for richer text (a title line, a menu path). */
    message: ToastText | ReadonlyArray<string | Node>;
    /** Buttons on a row of their own under the message, on the left. */
    actions?: readonly ToastAction[];
    /** An icon-only Close at the top right; its label is the accessible name. */
    close?: {
        label: ToastText;
        run: () => void;
    };
}
export interface ToastParts {
    message: HTMLSpanElement;
    actions: HTMLElement[];
    close?: HTMLButtonElement;
}
/**
 * Shared presentation and lifetime for messages that float above the editor. Every toast is built by
 * render(), so they share one structure: the message, its actions, and Close.
 */
export declare class Toast {
    readonly element: HTMLDivElement;
    private readonly changed?;
    private readonly follow?;
    private timer;
    private remaining?;
    private deadline;
    /** `follow` (dom.ts) keeps live words current; without it they are read once per render. */
    constructor(element: HTMLDivElement, changed?: (() => void) | undefined, follow?: ((node: Node, apply: () => void) => void) | undefined);
    /** Replaces the toast’s content. Call show() to put it on screen. */
    render({ message, actions, close }: ToastContent): ToastParts;
    show(duration?: number): void;
    hide(): void;
    /** Count only time when a temporary message can be seen. */
    defer(deferred: boolean): void;
    private clearTimer;
}
export declare const TOAST_STYLES = "\n.toast {\n  --pixiful-toast-h: 36px;\n  --pixiful-toast-btn: 28px;\n  --pixiful-toast-pad: calc((var(--pixiful-toast-h) - 20px) / 2);\n  position: relative;\n  box-sizing: border-box;\n  max-width: min(40rem, 100%);\n  min-height: var(--pixiful-toast-h);\n  padding: var(--pixiful-toast-pad) 14px;\n  border-radius: calc(var(--pixiful-toast-h) / 2);\n  background: var(--pixiful-surface-solid);\n  border: 0.5px solid var(--pixiful-border);\n  box-shadow: var(--pixiful-shadow);\n  color: var(--pixiful-label);\n  font: 500 13px/18px system-ui, sans-serif;\n  overflow-wrap: anywhere; text-wrap: pretty;\n  text-align: start;\n  pointer-events: none;\n}\n.toast[hidden] { display: none; }\n.toast:has(> .toast-close) { padding-inline-end: 44px; }\n.toast:has(.toast-actions) { padding-block-end: 14px; }\n.toast-body { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; min-width: 0; }\n.toast-message { max-width: 100%; }\n.toast-message strong { display: block; font-weight: 600; color: var(--pixiful-label); }\n.toast-message strong ~ * { color: var(--pixiful-label-2); }\n.toast-message strong + :empty { display: none; }\n.toast-actions { display: flex; flex: none; align-items: center; gap: 4px; }\n.toast-lane {\n  --pixiful-toast-gap: 8px;\n  translate: var(--pixiful-toast-x, 0px) var(--pixiful-toast-y, 0px);\n}\n.toast-lane[data-suppressed] { visibility: hidden; }\n.toast[data-tone=\"error\"] { color: var(--pixiful-danger); }\n.toast :is(button, a) {\n  box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center;\n  flex: none; pointer-events: auto; height: auto; min-width: var(--pixiful-toast-btn); min-height: var(--pixiful-toast-btn); padding: 2px 12px;\n  border: 0; border-radius: 999px; background: var(--pixiful-fill); color: var(--pixiful-label);\n  font: inherit; font-weight: 600; white-space: nowrap; text-decoration: none; cursor: pointer;\n}\n.toast > .toast-close {\n  position: absolute; inset-block: 0; inset-inline-end: 0; width: 44px; min-height: 0;\n  align-items: flex-start; padding: calc(var(--pixiful-toast-pad) + 1px) 0 0;\n  border-radius: 0 calc(var(--pixiful-toast-h) / 2) calc(var(--pixiful-toast-h) / 2) 0;\n  background: none; color: var(--pixiful-label-2);\n}\n@media (hover: hover) {\n  .toast :is(button, a):hover:not(:disabled, [data-primary]) { background: var(--pixiful-press); color: var(--pixiful-label); }\n  .toast > button.toast-close:hover { background: var(--pixiful-hover); }\n  .toast [data-primary]:hover:not(:disabled) { background: var(--pixiful-accent-fill-hover); }\n}\n.toast :is(button, a):disabled { opacity: .5; cursor: default; }\n.toast [data-primary] { background: var(--pixiful-accent-fill); color: var(--pixiful-on-accent); }\n.toast :is(button, a):focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 2px; }\n.toast > .toast-close:focus-visible { outline-offset: -2px; }\n.toast button svg { width: 16px; height: 16px; display: block; }\n@media (pointer: coarse) {\n  .toast { --pixiful-toast-h: 52px; --pixiful-toast-btn: 44px; }\n}\n";
