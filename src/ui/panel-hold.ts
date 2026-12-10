/**
 * Holding a panel: the one gesture every panel shares, with a mouse, a finger or a pen.
 *
 * - A press that stays put for a moment lifts the panel. Let go without moving and its menu opens
 *   (main-menu.ts openPanelMenu); move instead and the panel follows to another edge (panel-drag.ts).
 * - Anything shorter is left alone: a tap or click reaches the control under it as always, a swipe
 *   scrolls, and a press that drifts first is the control's own (a slider, a scrolling strip).
 * - Fields, sliders, links, native drags (layer rows, frames) and a window's handle and resize edges
 *   never lift the panel: they keep their own press. `data-no-hold` opts any other part out.
 * - A secondary click, or the keyboard's context-menu key or Shift+F10, opens the same menu.
 *
 * Nothing here is captured or prevented before the lift, so controls behave exactly as without it.
 */
import type { HandleDrag } from "./panel-window.js";

/** Parts of a panel that keep their own press. */
const KEEPS_PRESS = "input, textarea, select, a[href], canvas, video, [contenteditable]:not([contenteditable=false]), [draggable=true], [role=slider], .panel-handle, .panel-resize, .panel-resize-corner, [data-no-hold]";
/** Fields keep the browser's own context menu (copy and paste). */
const FIELD = "input, textarea, select, [contenteditable]:not([contenteditable=false])";

export interface PanelHold {
  /** Whether the panel can move now (not in a launcher, the overflow dock or zen mode). Its menu opens either way. */
  canMove(): boolean;
  drag: HandleDrag;
  /** Before the panel lifts: open popovers and tooltips step aside. */
  lift(): void;
  openMenu(): void;
}

/** How long a press must stay put, and how far it may drift, before the panel lifts. */
function holdOf(pointerType: string): { ms: number; slop: number } {
  return pointerType === "mouse" ? { ms: 350, slop: 4 } : { ms: 500, slop: 10 };
}

export function bindPanelHold(panel: HTMLElement, hold: PanelHold): void {
  const doc = panel.ownerDocument;
  let press: { id: number; x: number; y: number; slop: number; timer: number; lifted: boolean; dragging: boolean } | undefined;
  let swallowClick = false;
  let touchedAt = -Infinity;

  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== "Escape" || !press?.lifted) return;
    ev.preventDefault();
    ev.stopPropagation();
    finish(false);
  };
  const forgetClick = () => setTimeout(() => (swallowClick = false), 400);
  const finish = (release: boolean) => {
    const p = press;
    press = undefined;
    if (!p) return;
    clearTimeout(p.timer);
    if (!p.lifted) return;
    doc.removeEventListener("keydown", onKey, true);
    panel.removeAttribute("data-lifted");
    if (panel.hasPointerCapture(p.id)) panel.releasePointerCapture(p.id);
    if (p.dragging) hold.drag.end(release);
    else if (release) hold.openMenu();
    forgetClick();
  };

  // Capturing on the panel runs before the controls' own click listeners: the click a hold ends with is not theirs.
  panel.addEventListener("click", (ev) => {
    if (!swallowClick || ev.detail === 0) return;
    swallowClick = false;
    ev.preventDefault();
    ev.stopImmediatePropagation();
  }, { capture: true });

  panel.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType !== "mouse") touchedAt = ev.timeStamp;
    if (press) return finish(false); // a second finger: a pinch, not a hold
    swallowClick = false;
    const target = ev.target as Element;
    if (!ev.isPrimary || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey || target.closest?.(KEEPS_PRESS)) return;
    const { ms, slop } = holdOf(ev.pointerType);
    const id = ev.pointerId;
    press = {
      id, x: ev.clientX, y: ev.clientY, slop, lifted: false, dragging: false,
      timer: window.setTimeout(() => {
        if (press?.id !== id) return;
        press.lifted = true;
        swallowClick = true;
        hold.lift();
        try {
          panel.setPointerCapture(id);
        } catch {
          // The pointer is already gone: its pointerup ends the hold.
        }
        panel.toggleAttribute("data-lifted", true);
        doc.addEventListener("keydown", onKey, true);
        navigator.vibrate?.(8);
        if (hold.canMove()) hold.drag.prepare?.();
      }, ms),
    };
  });
  panel.addEventListener("pointermove", (ev) => {
    if (press?.id !== ev.pointerId) return;
    const far = Math.hypot(ev.clientX - press.x, ev.clientY - press.y) >= press.slop;
    if (!press.lifted) {
      // It drifted first: a scroll, a slider or a press sliding off a button, not a hold.
      if (far) finish(false);
      return;
    }
    if (!press.dragging) {
      if (!far || !hold.canMove()) return;
      press.dragging = true;
      hold.drag.start(press.x, press.y);
    }
    hold.drag.move(ev.clientX, ev.clientY);
  });
  panel.addEventListener("pointerup", (ev) => {
    if (press?.id === ev.pointerId) finish(true);
  });
  for (const type of ["pointercancel", "lostpointercapture"] as const) {
    panel.addEventListener(type, (ev) => {
      if (press?.id === ev.pointerId) finish(false);
    });
  }
  // A strip that starts scrolling took the press (WebKit does not always cancel the pointer).
  panel.addEventListener("scroll", () => {
    if (press && !press.lifted) finish(false);
  }, { capture: true, passive: true });
  // Once lifted, a moving finger moves the panel, not the strip or page under it.
  panel.addEventListener("touchmove", (ev) => {
    if (press?.lifted) ev.preventDefault();
  }, { passive: false });

  // The keyboard's menu key and Shift+F10: not every browser turns them into a contextmenu event.
  panel.addEventListener("keydown", (ev) => {
    if (ev.key !== "ContextMenu" && !(ev.key === "F10" && ev.shiftKey)) return;
    if ((ev.target as Element).closest?.(FIELD)) return;
    ev.preventDefault();
    hold.lift();
    hold.openMenu();
  });
  panel.addEventListener("contextmenu", (ev) => {
    // A field keeps the browser's menu (copy, paste).
    if ((ev.target as Element).closest?.(FIELD)) return;
    ev.preventDefault();
    // Android and some pens send one after a long press: the hold already answers it.
    if (press || ev.timeStamp - touchedAt < 1500) return;
    hold.lift();
    hold.openMenu();
  });
}
