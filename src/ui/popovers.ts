/**
 * Popovers and menus anchored to workspace controls: opening, placement, dismissal and the transient stack.
 */
import { h } from "./dom.js";
import { openMenu, type MenuItem } from "./menu.js";
import { EditRefusedError } from "../index.js";
import { popoverFocusables, type Placement } from "./workspace-shared.js";
import type { Workspace } from "./workspace.js";
import * as Layout from "./layout.js";
import * as Zen from "./zen.js";
import { dismissOnOutsidePress } from "./outside-press.js";

export function dismissTransient(ws: Workspace, force = false): boolean {
  const dialog = [...ws.transientDialogs].at(-1);
  if (dialog) {
    dialog(force);
    return true;
  }
  const anchor = ws.popoverAnchor;
  if (!anchor) return false;
  closePopover(ws);
  if (anchor.offsetWidth) anchor.focus({ preventScroll: true });
  else ws.focus();
  return true;
}

export function closePopover(ws: Workspace): void {
  const restore = ws.restoreParentPopover;
  ws.restoreParentPopover = null;
  ws.repositionPopover = null;
  ws.optionsPopRefresh = null;
  ws.popoverKeepOpen = undefined;
  ws.popoverAnchor?.setAttribute("aria-expanded", "false");
  ws.popoverAnchor = null;
  ws.popoverCleanup?.();
  ws.popoverCleanup = null;
  ws.popover?.remove();
  ws.popover = null;
  restore?.();
  Zen.zenPopoverChanged(ws, true);
}

export function bindPopoverButton(ws: Workspace, button: HTMLElement, open: () => void): void {
  button.setAttribute("aria-expanded", "false");
  button.addEventListener("click", () => togglePopover(ws, button, open));
}

export function togglePopover(ws: Workspace, button: HTMLElement, open: () => void): void {
  if (ws.popoverAnchor === button) dismissTransient(ws);
  else open();
}

export function openPopover(ws: Workspace, anchor: HTMLElement, content: HTMLElement, where: Placement | (() => Placement) = "below", keepOpen?: () => boolean): void {
  const parent = !ws.restoreParentPopover && ws.popover?.contains(anchor) ? ws.popover : null;
  const parentPlace = parent ? ws.repositionPopover : null;
  if (parent) {
    const { popoverAnchor, popoverCleanup, popoverKeepOpen, optionsPopRefresh } = ws;
    ws.restoreParentPopover = () => {
      parent.inert = false;
      ws.popover = parent;
      ws.popoverAnchor = popoverAnchor;
      ws.popoverCleanup = popoverCleanup;
      ws.popoverKeepOpen = popoverKeepOpen;
      ws.optionsPopRefresh = optionsPopRefresh;
      ws.repositionPopover = parentPlace;
    };
  } else while (ws.popover) closePopover(ws);
  const pop = h("div", { class: content.classList.contains("menu-stack") ? "pop menu-host" : "pop" }, content);
  ws.app.append(pop);
  // `.app` is a size container, so it is the containing block for fixed
  // descendants: position relative to it, not the viewport. This keeps
  // popovers correct when the editor is embedded anywhere on a page.
  const place = () => {
  if (parent) {
    parentPlace?.();
    placePanelMenu(ws, parent, pop, anchor);
    return;
  }
  let placement = typeof where === "function" ? where() : where;
  const box = ws.app.getBoundingClientRect();
  const a = anchor.getBoundingClientRect();
  const r = { left: a.left - box.left, right: a.right - box.left, top: a.top - box.top, bottom: a.bottom - box.top };
  // Layout size, not the visual size: the entry animation scales the box.
  const vw = box.width;
  const vh = box.height;
  const safe = getComputedStyle(ws.app);
  if (placement === "panel") {
    const bounds = Layout.chromeBounds(ws);
    pop.style.maxWidth = (bounds.x1 - bounds.x0) + "px";
    pop.style.maxHeight = (bounds.y1 - bounds.y0) + "px";
    pop.style.setProperty("--pixiful-panel-pop-max-height", pop.style.maxHeight);
    const left = Math.max(bounds.x0, Math.min(bounds.x1 - pop.offsetWidth, r.right - pop.offsetWidth));
    const top = Math.max(bounds.y0, Math.min(bounds.y1 - pop.offsetHeight, r.top - pop.offsetHeight - 6));
    pop.style.left = left + "px";
    pop.style.top = top + "px";
    return;
  }
  let sideLeft = 0;
  pop.style.removeProperty("max-width");
  if (placement === "art-side") {
    const artLeft = ws.viewport.toClient(0, 0).x - box.left;
    const artRight = ws.viewport.toClient(ws.editor.doc.width, 0).x - box.left;
    const safeLeft = (Number.parseFloat(safe.getPropertyValue("--pixiful-safe-l")) || 0) + 12;
    const safeRight = vw - (Number.parseFloat(safe.getPropertyValue("--pixiful-safe-r")) || 0) - 12;
    const rail = ws.els.rail;
    const leftEdge = rail.offsetWidth ? Math.max(safeLeft, rail.getBoundingClientRect().right - box.left + 8) : safeLeft;
    let rightEdge = safeRight;
    for (const { panel: registration, surface } of ws.dockablePanels) {
      if (registration.definition.kind !== "side" || !surface.element.offsetWidth) continue;
      const panel = surface.element.getBoundingClientRect();
      rightEdge = Math.min(rightEdge, panel.left - box.left - 8);
    }
    const leftEnd = Math.min(artLeft, r.left) - 12;
    const rightRoom = rightEdge - Math.max(artRight, r.right) - 12;
    const leftRoom = leftEnd - leftEdge;
    const room = Math.max(rightRoom, leftRoom);
    if (room >= 220) {
      if (pop.offsetWidth > room) pop.style.maxWidth = `${Math.floor(room)}px`;
      sideLeft = (rightRoom >= leftRoom ? rightEdge : leftEnd) - pop.offsetWidth;
    } else placement = "below";
  }
  // The workspace controls remain reachable while a non-modal popover is open.
  // A tall popover scrolls below them, including in a short landscape embed.
  // Tool options (which can grow, like Generate's More) always get the room measured, and flip or scroll.
  const minTop = Math.max(8, ws.protectedChromeBottom);
  if (ws.protectedChromeBottom || content.classList.contains("options-pop")) {
    const safeBottom = Number.parseFloat(safe.getPropertyValue("--pixiful-safe-b")) || 0;
    let maxBottom = vh - safeBottom - 12;
    // Below the anchor, it stops short of the timeline.
    const tl = ws.els.frames.getBoundingClientRect();
    if (tl.height && tl.top - box.top > r.bottom) maxBottom = Math.min(maxBottom, tl.top - box.top - 8);
    let room = maxBottom - minTop;
    if ((placement === "above" || placement === "below") && !content.classList.contains("colors")) {
      // A tall popover keeps its own anchor clear too, so a second tap can close it.
      const above = r.top - minTop - 6;
      const below = maxBottom - Math.max(minTop, r.bottom + 6);
      const preferred = placement === "above" ? above : below;
      pop.style.maxHeight = `${Math.max(0, room)}px`;
      if (pop.offsetHeight > preferred && (placement === "above" ? below > above : above > below)) {
        placement = placement === "above" ? "below" : "above";
      }
      room = placement === "above" ? above : below;
    }
    pop.style.maxHeight = `${Math.max(0, room)}px`;
  } else pop.style.removeProperty("max-height");
  if (pop.classList.contains("menu-host")) pop.style.setProperty("--pixiful-menu-max-height", pop.style.maxHeight);
  const pr = { width: pop.offsetWidth, height: pop.offsetHeight };
  let left: number;
  let top: number;
  if (placement === "art-side") {
    left = sideLeft;
    top = Math.max(minTop, Math.min(r.top, vh - pr.height - 12));
  }
  if (placement === "aside") {
    // In the matte between the rail and the paper, so the whole drawing stays in view.
    // Without that much room it opens above its control instead.
    const railRight = ws.els.rail.getBoundingClientRect().right - box.left;
    const artLeft = ws.viewport.toClient(0, 0).x - box.left;
    if (vw > 640 && artLeft - railRight >= pr.width + 24) {
      left = Math.max(railRight + 10, artLeft - pr.width - 14);
      top = Math.max(8, vh - pr.height - 12);
    } else placement = "above";
  }
  if (placement === "aside" || placement === "art-side") {
    /* placed above */
  } else if (placement === "beside") {
    // Beside a vertical toolbar, centered on the anchor: to its right, or to its left on the right edge.
    left = r.right + 10 + pr.width <= vw - 8 ? r.right + 10 : Math.max(8, r.left - 10 - pr.width);
    top = Math.min(Math.max(8, (r.top + r.bottom) / 2 - pr.height / 2), vh - pr.height - 8);
  } else {
    left = Math.min(Math.max(8, r.left), vw - pr.width - 8);
    top = placement === "below" ? r.bottom + 6 : r.top - pr.height - 6;
    // A popover above the palette bar is centered on its control.
    if (placement === "above" && ws.els.palette.contains(anchor) && vw > 640) left = Math.min(Math.max(8, (r.left + r.right) / 2 - pr.width / 2), vw - pr.width - 8);
    if (top + pr.height > vh - 8) top = r.top - pr.height - 6;
    if (top < 8) top = Math.min(vh - pr.height - 8, r.bottom + 6);
    // On wide hosts the rail is a column at the left edge: keep it visible beside the menu.
    const rail = ws.els.rail;
    if (vw > 640 && !rail.contains(anchor) && rail.offsetParent) {
      const rr = rail.getBoundingClientRect();
      const rRight = rr.right - box.left;
      const overlaps = left < rRight && top < rr.bottom - box.top && top + pr.height > rr.top - box.top;
      if (overlaps && rRight + 8 + pr.width <= vw - 8) left = rRight + 8;
    }
  }
  left = Math.max(8, left!);
  top = Math.max(minTop, top!);
  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;
  // Grow out of the control that opened it.
  pop.style.transformOrigin = `${Math.min(Math.max(0, (r.left + r.right) / 2 - left), pr.width)}px ${Math.min(Math.max(0, (r.top + r.bottom) / 2 - top), pr.height)}px`;
  };
  place();
  ws.repositionPopover = () => {
    if (pop.isConnected && anchor.isConnected) place();
  };
  anchor.setAttribute("aria-expanded", "true");
  ws.popover = pop;
  ws.popoverAnchor = anchor;
  ws.popoverKeepOpen = keepOpen;
  // A menu keeps its group showing in zen mode, even one opened by a shortcut.
  Zen.zenPopoverChanged(ws, false);
  const stopOutside = dismissOnOutsidePress({
    surface: () => (ws.popover === pop ? pop : null),
    inside: () => [anchor],
    allow: () => !keepOpen?.(),
    dismiss: (ev) => {
      const path = ev.composedPath();
      closePopover(ws);
      // A menu opened from a panel popover restores that panel; the same press closes it too
      // when it missed the panel as well.
      if (parent && !path.includes(parent) && !path.includes(ws.popoverAnchor!) && !ws.popoverKeepOpen?.()) closePopover(ws);
    },
  });
  const focusables = () => popoverFocusables(pop);
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === "Escape") {
      // The editor consumes this Escape: no outer handler, and no host <dialog>, may also act on it
      // (a native dialog's cancel is the key's default action, so stopping propagation is not enough).
      ev.preventDefault();
      ev.stopPropagation();
      dismissTransient(ws);
    } else if (ev.key === "Tab" && !ev.defaultPrevented && !keepOpen?.()) {
      // Tab stays inside the popover (menus close on Tab themselves; a pinned popover lets focus leave).
      const items = focusables();
      const cur = ws.root.activeElement as HTMLElement | null;
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (ev.shiftKey && (cur === first || !pop.contains(cur))) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && (cur === last || !pop.contains(cur))) {
        ev.preventDefault();
        first.focus();
      }
    }
  };
  pop.addEventListener("keydown", onKey);
  ws.popoverCleanup = () => {
    stopOutside();
  };
  // The first control that can take focus (a disabled one, like "Smaller" at 1 px, cannot).
  focusables()[0]?.focus();
}

export function placePanelMenu(ws: Workspace, parent: HTMLElement, menu: HTMLElement, anchor: HTMLElement): void {
  const app = ws.app.getBoundingClientRect();
  const panel = parent.getBoundingClientRect();
  const trigger = anchor.getBoundingClientRect();
  const left = Math.max(8, 8 - app.left);
  const top = Math.max(8, 8 - app.top, ws.protectedChromeBottom);
  const right = Math.min(app.width, window.innerWidth - app.left) - 8;
  const bottom = Math.min(app.height, window.innerHeight - app.top) - 8;
  const backFocused = ws.root.activeElement?.classList.contains("panel-back");
  menu.classList.remove("menu-replaces-panel");
  menu.style.maxHeight = `${Math.max(0, bottom - top)}px`;
  menu.style.setProperty("--pixiful-menu-max-height", menu.style.maxHeight);
  const { offsetWidth: width, offsetHeight: height } = menu;
  const x = Math.max(left, Math.min(right - width, trigger.left - app.left));
  const y = Math.max(top, Math.min(bottom - height, trigger.top - app.top));
  const positions = [
    { x: panel.right - app.left + 8, y },
    { x: panel.left - app.left - width - 8, y },
    { x, y: panel.top - app.top - height - 8 },
    { x, y: panel.bottom - app.top + 8 },
  ];
  const fit = positions.find((p) => p.x >= left && p.y >= top && p.x + width <= right && p.y + height <= bottom);
  parent.inert = !fit;
  menu.classList.toggle("menu-replaces-panel", !fit);
  const menuTop = fit?.y ?? Math.max(top, Math.min(panel.top - app.top, bottom - menu.offsetHeight));
  menu.style.left = `${fit?.x ?? Math.max(left, Math.min(right - width, panel.left - app.left))}px`;
  menu.style.top = `${menuTop}px`;
  menu.style.maxHeight = `${Math.max(0, bottom - menuTop)}px`;
  menu.style.setProperty("--pixiful-menu-max-height", menu.style.maxHeight);
  if (fit && backFocused) menu.querySelector<HTMLElement>('[role="menuitem"]:not(.panel-back)')?.focus({ preventScroll: true });
}

export function menu(ws: Workspace, anchor: HTMLElement, items: MenuItem[], placement?: Placement, label = anchor.getAttribute("aria-label") ?? ws.t("menu.label")): void {
  openMenu(ws.t, items, label, (content, reflow) => {
    openPopover(ws, anchor, content, placement);
    const place = ws.repositionPopover;
    ws.repositionPopover = () => {
      place?.();
      reflow();
    };
  }, () => {
    closePopover(ws);
    if (anchor.getClientRects().length) anchor.focus({ preventScroll: true });
  }, (error) => {
    if (!(error instanceof EditRefusedError)) ws.notify(ws.say(error), "error");
  }, () => {
    const box = ws.app.getBoundingClientRect();
    const left = Math.max(0, box.left) + 8;
    const top = Math.max(8, box.top + Math.max(8, ws.protectedChromeBottom));
    return new DOMRect(left, top,
      Math.min(window.innerWidth, box.right) - 8 - left,
      Math.min(window.innerHeight, box.bottom) - 8 - top);
  });
}
