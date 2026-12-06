/**
 * Tooltips: a control's data-tip shows beside it after a short hover, or at once on keyboard focus.
 */
import { clear, h, setProp, setStyle, tip } from "./dom.js";
import type { Workspace } from "./workspace.js";

/**
 * Tooltips: a control's `data-tip` ("Name|Shortcut|One line") shows beside it
 * after a short hover, or at once on keyboard focus. Touch has no hover, so
 * nothing shows there; every control keeps its accessible name.
 */
export function bindTips(ws: Workspace): void {
  const el = ws.els.tip;
  const app = ws.app;
  let timer = 0;
  let shown: HTMLElement | null = null;
  let lastHide = 0;
  const hide = () => {
    clearTimeout(timer);
    if (shown) lastHide = performance.now();
    shown = null;
    setProp(el, "hidden", true);
  };
  const show = (target: HTMLElement) => {
    const [name, key, about] = (target.dataset.tip ?? "").split("|");
    if (!name || !target.isConnected || target.getAttribute("aria-expanded") === "true") return;
    clear(el);
    el.append(h("span", { class: "tip-name" }, name));
    if (key) el.append(h("kbd", {}, key));
    if (about) el.append(h("span", { class: "tip-about" }, about));
    setProp(el, "hidden", false);
    const box = app.getBoundingClientRect();
    const a = target.getBoundingClientRect();
    const w = el.offsetWidth;
    const hh = el.offsetHeight;
    let x: number;
    let y: number;
    if (target.closest(".rail") && box.width > 640) {
      // Beside the vertical rail.
      x = a.right - box.left + 10;
      y = (a.top + a.bottom) / 2 - box.top - hh / 2;
    } else {
      x = (a.left + a.right) / 2 - box.left - w / 2;
      y = a.bottom - box.top + 8;
      if (y + hh > box.height - 8) y = a.top - box.top - hh - 8;
    }
    setStyle(el, "left", `${Math.round(Math.max(8, Math.min(box.width - w - 8, x)))}px`);
    setStyle(el, "top", `${Math.round(Math.max(8, Math.min(box.height - hh - 8, y)))}px`);
    shown = target;
  };
  const find = (ev: Event) => ((ev.composedPath()[0] as HTMLElement | undefined)?.closest?.("[data-tip]") as HTMLElement | null) ?? null;
  const over = (ev: PointerEvent) => {
    if (ev.pointerType !== "mouse") return;
    const target = find(ev);
    if (target === shown && target) return;
    hide();
    if (!target) return;
    // Moving along a toolbar shows the next tip at once.
    timer = window.setTimeout(() => show(target), performance.now() - lastHide < 500 ? 80 : 500);
  };
  const focus = (ev: FocusEvent) => {
    const target = find(ev);
    hide();
    if (target?.matches(":focus-visible")) show(target);
  };
  app.addEventListener("pointerover", over);
  app.addEventListener("pointerleave", hide);
  app.addEventListener("pointerdown", hide, true);
  app.addEventListener("focusin", focus);
  app.addEventListener("focusout", hide);
  app.addEventListener("keydown", hide, true);
  ws.disposers.push(() => clearTimeout(timer));
}
