/** Shared presentation and lifetime for messages that float above the editor. */
export class Toast {
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(readonly element: HTMLDivElement, private readonly changed?: () => void) {
    element.classList.add("toast");
    element.hidden = true;
  }

  show(duration?: number): void {
    clearTimeout(this.timer);
    this.element.hidden = false;
    this.changed?.();
    if (duration !== undefined) this.timer = setTimeout(() => this.hide(), duration);
  }

  hide(): void {
    clearTimeout(this.timer);
    if (this.element.hidden) return;
    this.element.hidden = true;
    this.changed?.();
  }
}

export const TOAST_STYLES = /* css */ `
.toast {
  box-sizing: border-box;
  max-width: min(48ch, 100%);
  padding: 4px 8px;
  border-radius: var(--pixiful-r-ctl, 12px);
  background: var(--pixiful-surface-solid, light-dark(#fff, #26262a));
  border: 0.5px solid var(--pixiful-border, light-dark(#d5d5dc, #46464c));
  color: var(--pixiful-label-2, light-dark(#484850, #d2d2d8));
  font: 500 12px/16px system-ui, sans-serif;
  overflow-wrap: anywhere;
  text-align: center;
  pointer-events: none;
}
.toast[hidden] { display: none; }
.toast[data-tone="error"] { color: var(--pixiful-danger, light-dark(#a02324, #ff9b9e)); }
.toast:has(button):not([hidden]) {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 2px 6px;
}
.toast button {
  display: inline-flex; align-items: center; justify-content: center;
  flex: none; pointer-events: auto; height: auto; min-width: 28px; min-height: 28px; padding: 2px 8px;
  border: 0; border-radius: 999px; background: var(--pixiful-fill, light-dark(#eeeef2, #414147));
  color: var(--pixiful-label, light-dark(#202024, #fff)); font: inherit; cursor: pointer;
}
.toast button:disabled { opacity: .5; cursor: default; }
.toast button[data-primary] { background: #0a64cd; color: #fff; }
.toast button:focus-visible { outline: 2px solid var(--pixiful-accent, #0a84ff); outline-offset: 2px; }
.toast button svg { width: 14px; height: 14px; display: block; }
@media (pointer: coarse) { .toast button { min-height: 44px; } }
`;
