import { place, type Box, type FitRoom } from "./fit.js";

// The standalone lane stays outside the editor so its buttons work while the editor is inert.
export const standaloneToastLanes = new WeakMap<Element, HTMLElement>();

/** Prefer the centered column under the top edge and move inward only as far as the visible docks require. */
export function placeToast(room: FitRoom, width: number, height: number): Box | null {
  const { bounds, obstacles } = room;
  const center = (bounds.x0 + bounds.x1) / 2;
  const left = Math.floor(center - width / 2);
  const y = bounds.y0 + height / 2;
  const column = { ...bounds, x0: left, x1: left + width };
  const point = column.x0 >= bounds.x0 && column.x1 <= bounds.x1
    ? place({ bounds: column, obstacles }, width, height, center, y) ?? place(room, width, height, center, y)
    : null;
  return point && { x0: point.x, y0: point.y, x1: point.x + width, y1: point.y + height };
}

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
  /** Buttons after the message, on the left; they move under it as a unit when the row runs out. */
  actions?: readonly ToastAction[];
  /** An icon-only Close at the top right; its label is the accessible name. */
  close?: { label: ToastText; run: () => void };
}

export interface ToastParts {
  message: HTMLSpanElement;
  actions: HTMLElement[];
  close?: HTMLButtonElement;
}

/** Lucide `x`, the editor's close icon, inline so the app's entry stays free of the icon set. */
const CLOSE_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>';
let messageIds = 0;

/**
 * Shared presentation and lifetime for messages that float above the editor. Every toast is built by
 * render(), so they share one structure: the message, its actions, and Close.
 */
export class Toast {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private remaining?: number;
  private deadline = 0;

  /** `follow` (dom.ts) keeps live words current; without it they are read once per render. */
  constructor(readonly element: HTMLDivElement, private readonly changed?: () => void,
    private readonly follow?: (node: Node, apply: () => void) => void) {
    element.classList.add("toast");
    element.hidden = true;
  }

  /** Replaces the toast’s content. Call show() to put it on screen. */
  render({ message, actions = [], close }: ToastContent): ToastParts {
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = "") =>
      Object.assign(this.element.ownerDocument.createElement(tag), className ? { className } : {});
    // Live words are read now and, with `follow`, again after a change of language.
    const words = (node: Node, text: ToastText, apply: (value: string) => void) => {
      const update = () => apply(typeof text === "string" ? text : text());
      update();
      if (typeof text !== "string") this.follow?.(node, update);
    };
    const lead = make("span", "toast-message");
    lead.id = `pixiful-toast-message-${++messageIds}`;
    if (Array.isArray(message)) lead.append(...message);
    else words(lead, message as ToastText, (value) => (lead.textContent = value));
    const buttons = actions.map(({ label, run, href, primary, name }) => {
      const el = href && !run ? Object.assign(make("a"), { href, target: "_blank", rel: "noopener noreferrer" }) : Object.assign(make("button"), { type: "button" });
      if (run) el.onclick = run;
      el.toggleAttribute("data-primary", !!primary);
      if (name) el.dataset.action = name;
      words(el, label, (value) => (el.textContent = value));
      return el;
    });
    const body = make("div", "toast-body");
    body.append(lead);
    if (buttons.length) {
      const group = make("span", "toast-actions");
      group.append(...buttons);
      body.append(group);
    }
    const closeButton = close && Object.assign(make("button", "toast-close"), { type: "button", innerHTML: CLOSE_ICON, onclick: close.run });
    if (close && closeButton) {
      closeButton.setAttribute("aria-describedby", lead.id);
      words(closeButton, close.label, (value) => closeButton.setAttribute("aria-label", value));
    }
    this.element.replaceChildren(body, ...closeButton ? [closeButton] : []);
    if (!this.element.hidden) this.changed?.();
    return { message: lead, actions: buttons, close: closeButton };
  }

  show(duration?: number): void {
    this.clearTimer();
    this.remaining = duration;
    this.element.hidden = false;
    this.defer(false);
    this.changed?.();
  }

  hide(): void {
    this.clearTimer();
    this.remaining = undefined;
    if (this.element.hidden) return;
    this.element.hidden = true;
    this.changed?.();
  }

  /** Count only time when a temporary message can be seen. */
  defer(deferred: boolean): void {
    if (deferred && this.timer !== undefined) {
      this.remaining = Math.max(0, this.deadline - performance.now());
      this.clearTimer();
    } else if (!deferred && this.timer === undefined && this.remaining !== undefined) {
      this.deadline = performance.now() + this.remaining;
      this.timer = setTimeout(() => this.hide(), this.remaining);
    }
  }

  private clearTimer(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}

/*
 * Every toast: the message and its actions on the left (.toast-body), Close at the top right. When the
 * row runs out, the actions move under the message as a unit and Close stays at the top. 28px buttons,
 * 3px padding and the hairline (a device pixel each side) make the 36px row; the radius is half of it,
 * a capsule on one row and concentric with the buttons on two. The colors are the editor’s tokens; a lane
 * outside the editor (app/index.html) defines the ones toasts use.
 */
export const TOAST_STYLES = /* css */ `
.toast {
  --pixiful-toast-h: 36px;
  --pixiful-toast-btn: 28px;
  box-sizing: border-box;
  max-width: min(40rem, 100%);
  min-height: var(--pixiful-toast-h);
  display: grid; grid-template-columns: minmax(0, 1fr); align-items: center; column-gap: 4px;
  padding: 3px 14px;
  border-radius: calc(var(--pixiful-toast-h) / 2);
  background: var(--pixiful-surface-solid);
  border: 0.5px solid var(--pixiful-border);
  box-shadow: var(--pixiful-shadow);
  color: var(--pixiful-label);
  font: 500 13px/18px system-ui, sans-serif;
  overflow-wrap: anywhere; text-wrap: pretty;
  text-align: start;
  pointer-events: none;
}
.toast[hidden] { display: none; }
.toast:has(> .toast-close) { grid-template-columns: minmax(0, 1fr) auto; align-items: start; }
.toast:has(> .toast-close, .toast-actions) { padding-inline-end: 3px; }
.toast-body { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 12px; min-width: 0; }
.toast-message { flex: 0 1 auto; min-width: 0; padding-block: 5px; }
.toast-message strong { display: block; font-weight: 600; color: var(--pixiful-label); }
.toast-message strong ~ * { color: var(--pixiful-label-2); }
.toast-message strong + :empty { display: none; }
.toast-actions { display: flex; flex: none; align-items: center; gap: 4px; }
.toast-lane {
  --pixiful-toast-gap: 8px;
  translate: var(--pixiful-toast-x, 0px) var(--pixiful-toast-y, 0px);
}
.toast-lane[data-suppressed] { visibility: hidden; }
.toast[data-tone="error"] { color: var(--pixiful-danger); }
.toast :is(button, a) {
  box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center;
  flex: none; pointer-events: auto; height: auto; min-width: var(--pixiful-toast-btn); min-height: var(--pixiful-toast-btn); padding: 2px 12px;
  border: 0; border-radius: 999px; background: var(--pixiful-fill); color: var(--pixiful-label);
  font: inherit; font-weight: 600; white-space: nowrap; text-decoration: none; cursor: pointer;
}
.toast > .toast-close { grid-column: 2; grid-row: 1; width: var(--pixiful-toast-btn); padding: 0; background: none; color: var(--pixiful-label-2); }
@media (hover: hover) {
  .toast :is(button, a):hover:not(:disabled, [data-primary]) { background: var(--pixiful-press); color: var(--pixiful-label); }
  .toast [data-primary]:hover:not(:disabled) { background: var(--pixiful-accent-fill-hover); }
}
.toast :is(button, a):disabled { opacity: .5; cursor: default; }
.toast [data-primary] { background: var(--pixiful-accent-fill); color: var(--pixiful-on-accent); }
.toast :is(button, a):focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 2px; }
.toast button svg { width: 16px; height: 16px; display: block; }
@media (pointer: coarse) {
  .toast { --pixiful-toast-h: 52px; --pixiful-toast-btn: 44px; }
  .toast-message { padding-block: 13px; }
}
`;
