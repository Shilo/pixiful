import { type Box, type FitRoom } from "./fit.js";
export declare const standaloneToastLanes: WeakMap<Element, HTMLElement>;
/** Prefer the centered column and move inward only as far as the visible docks require. */
export declare function placeToast(room: FitRoom, width: number, height: number, edge: "top" | "bottom"): Box | null;
/** Shared presentation and lifetime for messages that float above the editor. */
export declare class Toast {
    readonly element: HTMLDivElement;
    private readonly changed?;
    private timer;
    private remaining?;
    private deadline;
    constructor(element: HTMLDivElement, changed?: (() => void) | undefined);
    show(duration?: number): void;
    hide(): void;
    /** Count only time when a temporary message can be seen. */
    defer(deferred: boolean): void;
    private clearTimer;
}
export declare const TOAST_STYLES = "\n.toast {\n  box-sizing: border-box;\n  max-width: min(48ch, 100%);\n  min-height: 36px;\n  display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 4px 8px;\n  padding: 3px 8px;\n  border-radius: var(--pixiful-r-ctl, 8px);\n  background: var(--pixiful-surface-solid, light-dark(#fff, #26262a));\n  border: 0.5px solid var(--pixiful-border, light-dark(rgba(0, 0, 0, 0.09), rgba(255, 255, 255, 0.1)));\n  color: var(--pixiful-label-2, light-dark(rgba(60, 60, 67, 0.78), rgba(235, 235, 245, 0.68)));\n  font: 500 13px/18px system-ui, sans-serif;\n  overflow-wrap: anywhere;\n  text-align: center;\n  pointer-events: none;\n}\n.toast[hidden] { display: none; }\n.toast strong { font-weight: inherit; }\n.toast-lane {\n  --pixiful-toast-gap: 8px;\n  translate: var(--pixiful-toast-x, 0px) var(--pixiful-toast-y, 0px);\n}\n.toast-lane[data-suppressed] { visibility: hidden; }\n.toast[data-tone=\"error\"] { color: var(--pixiful-danger, light-dark(#d70015, #ff6961)); }\n.toast button {\n  display: inline-flex; align-items: center; justify-content: center;\n  flex: none; pointer-events: auto; height: auto; min-width: 28px; min-height: 28px; padding: 2px 8px;\n  border: 0; border-radius: 999px;\n  background: var(--pixiful-fill, light-dark(rgba(118, 118, 128, 0.16), rgba(118, 118, 128, 0.24)));\n  color: var(--pixiful-label, light-dark(rgba(0, 0, 0, 0.88), rgba(255, 255, 255, 0.92)));\n  font: inherit; cursor: pointer;\n}\n.toast button:disabled { opacity: .5; cursor: default; }\n.toast button[data-primary] { background: #0a64cd; color: #fff; }\n.toast button:focus-visible { outline: 2px solid var(--pixiful-accent, #0a84ff); outline-offset: 2px; }\n.toast button svg { width: 14px; height: 14px; display: block; }\n@media (pointer: coarse) {\n  .toast { min-height: 52px; }\n  .toast button { min-height: 44px; min-width: 44px; }\n}\n";
