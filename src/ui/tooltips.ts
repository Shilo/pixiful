/**
 * Tooltips: a control's data-tip shows beside it after a short hover, or at once on keyboard-moved focus.
 */
import { clear, h, setProp, setStyle, tip } from "./dom.js";
import type { Workspace } from "./workspace.js";

/**
 * Tooltips: a control's `data-tip` ("Name|Shortcut|One line") shows beside it
 * after a short hover, or at once when the person moves focus with the keyboard
 * (Tab, the arrows, Home, End), never when the editor moves it (a popover opening,
 * after Keep). Touch has no hover, so nothing shows there (nor on a device without
 * hover unless the keyboard moved focus); every control keeps its accessible name.
 * After a click, a control that slides under the still pointer (Try again turning into
 * the model's label) shows nothing until the pointer moves (round 6 QA, D7).
 * A tip never covers a message in the toast lane, nor a [data-keep-clear] surface.
 */
export function bindTips(ws: Workspace): void {
  const el = ws.els.tip;
  const app = ws.app;
  let timer = 0;
  let shown: HTMLElement | null = null;
  let lastHide = 0;
  /** The last key moved focus: the focus that follows is the person's own. */
  let keyNav = false;
  /** Where the last press was: hover tips wait until the pointer leaves it. */
  let pressedAt: { x: number; y: number } | null = null;
  // A tip that is open follows its control's text (the rail's running time, then "result ready").
  const watch = new MutationObserver(() => { if (shown) show(shown); });
  const hide = () => {
    clearTimeout(timer);
    watch.disconnect();
    if (shown) lastHide = performance.now();
    shown = null;
    setProp(el, "hidden", true);
  };
  const show = (target: HTMLElement) => {
    const [name, key, about] = (target.dataset.tip ?? "").split("|");
    if (!name || !target.isConnected || target.getAttribute("aria-expanded") === "true") return;
    if (!keyNav && matchMedia("(hover: none)").matches) return;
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
    // Clear of a message in the toast lane, or a surface that asks to stay clear (the AI
    // problem card and results) unless the control is in it: the other side, else no tip.
    const left = Math.max(8, Math.min(box.width - w - 8, x));
    const fit = (top: number) => Math.max(8, Math.min(box.height - hh - 8, top));
    const clearOf = [...ws.els.feedback.children, ...[...app.querySelectorAll("[data-keep-clear]")].filter((c) => !c.contains(target))];
    const covers = (top: number) => clearOf.some((c) => {
      const r = (c as HTMLElement).offsetHeight ? c.getBoundingClientRect() : null;
      return !!r && r.left - box.left < left + w && r.right - box.left > left && r.top - box.top < top + hh && r.bottom - box.top > top;
    });
    let top = fit(y);
    if (covers(top)) top = fit(y > a.top - box.top ? a.top - box.top - hh - 8 : a.bottom - box.top + 8);
    if (covers(top)) return void setProp(el, "hidden", true);
    setStyle(el, "left", `${Math.round(left)}px`);
    setStyle(el, "top", `${Math.round(top)}px`);
    if (shown !== target) watch.observe(target, { attributes: true, attributeFilter: ["data-tip"] });
    shown = target;
  };
  const find = (ev: Event) => ((ev.composedPath()[0] as HTMLElement | undefined)?.closest?.("[data-tip]") as HTMLElement | null) ?? null;
  const over = (ev: PointerEvent) => {
    if (ev.pointerType !== "mouse") return;
    if (pressedAt && Math.hypot(ev.clientX - pressedAt.x, ev.clientY - pressedAt.y) < 3) return void hide();
    if (pressedAt) app.removeEventListener("pointermove", moved);
    pressedAt = null;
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
    if (keyNav && target?.matches(":focus-visible")) show(target);
  };
  // Window-wide, so a Tab into the editor from the page counts too.
  const key = (ev: KeyboardEvent) => void (keyNav = /^(Tab|Arrow|Home$|End$)/.test(ev.key));
  const press = (ev: PointerEvent) => {
    keyNav = false;
    pressedAt = { x: ev.clientX, y: ev.clientY };
    // Only the first movement away from the press can re-enable hover tips.
    app.addEventListener("pointermove", moved);
  };
  const moved = (ev: PointerEvent) => {
    if (pressedAt && Math.hypot(ev.clientX - pressedAt.x, ev.clientY - pressedAt.y) >= 3) {
      app.removeEventListener("pointermove", moved);
      pressedAt = null;
      over(ev);
    }
  };
  window.addEventListener("keydown", key, true);
  window.addEventListener("pointerdown", press, true);
  app.addEventListener("pointerover", over);
  app.addEventListener("pointerleave", hide);
  app.addEventListener("pointerdown", hide, true);
  app.addEventListener("focusin", focus);
  app.addEventListener("focusout", hide);
  app.addEventListener("keydown", hide, true);
  ws.disposers.push(() => {
    clearTimeout(timer);
    watch.disconnect();
    app.removeEventListener("pointermove", moved);
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("pointerdown", press, true);
  });
}
