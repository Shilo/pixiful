import { place, type Box, type FitRoom } from "./fit.js";

// The standalone lane stays outside the editor so its buttons work while the editor is inert.
export const standaloneToastLanes = new WeakMap<Element, HTMLElement>();

/** Prefer the centered column and move inward only as far as the visible docks require. */
export function placeToast(room: FitRoom, width: number, height: number, edge: "top" | "bottom"): Box | null {
  const { bounds, obstacles } = room;
  const center = (bounds.x0 + bounds.x1) / 2;
  const left = Math.floor(center - width / 2);
  const y = edge === "top" ? bounds.y0 + height / 2 : bounds.y1 - height / 2;
  const column = { ...bounds, x0: left, x1: left + width };
  const point = column.x0 >= bounds.x0 && column.x1 <= bounds.x1
    ? place({ bounds: column, obstacles }, width, height, center, y) ?? place(room, width, height, center, y)
    : null;
  return point && { x0: point.x, y0: point.y, x1: point.x + width, y1: point.y + height };
}

/** Shared presentation and lifetime for messages that float above the editor. */
export class Toast {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private remaining?: number;
  private deadline = 0;

  constructor(readonly element: HTMLDivElement, private readonly changed?: () => void) {
    element.classList.add("toast");
    element.hidden = true;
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

export const TOAST_STYLES = /* css */ `
.toast {
  box-sizing: border-box;
  max-width: min(48ch, 100%);
  min-height: 36px;
  display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 4px 8px;
  padding: 3px 8px;
  border-radius: var(--pixiful-r-ctl, 8px);
  background: var(--pixiful-surface-solid, light-dark(#fff, #26262a));
  border: 0.5px solid var(--pixiful-border, light-dark(rgba(0, 0, 0, 0.09), rgba(255, 255, 255, 0.1)));
  color: var(--pixiful-label-2, light-dark(rgba(60, 60, 67, 0.78), rgba(235, 235, 245, 0.68)));
  font: 500 13px/18px system-ui, sans-serif;
  overflow-wrap: anywhere;
  text-align: center;
  pointer-events: none;
}
.toast[hidden] { display: none; }
.toast strong { font-weight: inherit; }
.toast-lane {
  --pixiful-toast-gap: 8px;
  translate: var(--pixiful-toast-x, 0px) var(--pixiful-toast-y, 0px);
}
.toast-lane[data-suppressed] { visibility: hidden; }
.toast[data-tone="error"] { color: var(--pixiful-danger, light-dark(#d70015, #ff6961)); }
.toast button {
  display: inline-flex; align-items: center; justify-content: center;
  flex: none; pointer-events: auto; height: auto; min-width: 28px; min-height: 28px; padding: 2px 8px;
  border: 0; border-radius: 999px;
  background: var(--pixiful-fill, light-dark(rgba(118, 118, 128, 0.16), rgba(118, 118, 128, 0.24)));
  color: var(--pixiful-label, light-dark(rgba(0, 0, 0, 0.88), rgba(255, 255, 255, 0.92)));
  font: inherit; cursor: pointer;
}
.toast button:disabled { opacity: .5; cursor: default; }
.toast button[data-primary] { background: #0a64cd; color: #fff; }
.toast button:focus-visible { outline: 2px solid var(--pixiful-accent, #0a84ff); outline-offset: 2px; }
.toast button svg { width: 14px; height: 14px; display: block; }
@media (pointer: coarse) {
  .toast { min-height: 52px; }
  .toast button { min-height: 44px; min-width: 44px; }
}
`;
