/**
 * Zen mode hides the floating groups but keeps their docked places: a peek
 * shows them exactly where they live, over the artwork, without a refit.
 * Groups are mapped to the edges they dock against after every layout, so
 * panels registered later are revealed from their edge with no extra code.
 * See docs/design/zen-mode.md for where the numbers below come from.
 *
 * Peeks never change the chrome's geometry, so they do not lay out: they mark
 * groups with data-zen-shown over the layout the last pass measured. Turning
 * the mode on or off lays out directly (setZenMode), and layoutChrome
 * reclassifies the groups and reapplies the peek after every pass.
 */
import { h, setAttr, setData, setProp, setStyle, setTip, tip } from "./dom.js";
import { icon } from "./icons.js";
import type { MenuItem } from "./menu.js";
import * as MainMenu from "./main-menu.js";
import * as Popovers from "./popovers.js";
import * as Layout from "./layout.js";
import * as LayersPanel from "./layers-panel.js";
import type { Workspace } from "./workspace.js";

export type ZenEdge = "top" | "right" | "bottom" | "left";
export const ZEN_EDGES: readonly ZenEdge[] = ["top", "right", "bottom", "left"];
export const ZEN_TIP_OFF = tip("Zen mode", "F", "Hide the controls. Point at an edge to bring them back.");
export const ZEN_TIP_ON = tip("Exit zen mode", "F", "Bring the controls back.");
/** The View submenu (and the button beside the Main menu) for how the editor uses the screen. */
export const SCREEN_MENU_LABEL = "Screen";
export const SCREEN_TIP = tip(SCREEN_MENU_LABEL, undefined, "Zen mode and full screen");
/** Groups that stay on screen in zen mode (the leading bar and Quick actions keep a few controls each). */
export const ZEN_KEEP = ".host-controls, .end-bar, .timeline.context-only, .exit-zen";
/** The controls the leading bar and Quick actions keep in zen mode. */
export const ZEN_KEPT_CONTROLS = ".doc-btn, .zen-btn, .save-btn";
/** A group within this distance of an edge docks against it (corners touch two). */
const ZEN_TOUCHING = 16;
/**
 * The trigger strip along each edge. Only true full screen has walls that stop
 * the pointer; a windowed browser, a pane or a host page lets it overshoot.
 */
const ZEN_WALL_ZONE = 8;
const ZEN_SOFT_ZONE = 32;
/** A shown edge stays while the pointer is within its groups' depth plus this margin… */
const ZEN_BAND = 32;
/** …capped at this share of the editor, so a wide panel cannot claim the whole canvas. */
const ZEN_BAND_MAX = 0.5;
/** The pointer may wander this far from an open menu before the peek counts as left. */
const ZEN_NEAR = 24;
const ZEN_DWELL = 250;
/** Pen hover jitters, so it rests a little longer. */
const ZEN_PEN_DWELL = 400;
const ZEN_GRACE = 600;
/** Leaving through an edge and coming straight back reveals it at once (overshoot). */
const ZEN_RETURN = 1000;
const ZEN_RETURN_REACH = 48;
/** A just-revealed group ignores presses for a moment, so a click racing the reveal draws instead. */
const ZEN_FRESH = 150;
/** A touch on the artwork closes the peek unless more fingers join this soon (pinch, undo). */
const ZEN_TOGETHER = 180;
const ZEN_IDLE = 2500;
const ZEN_HINT = 6000;
/** A group turned on while hidden shows on its edge this long (after any open menu closes), then leaves. */
const ZEN_BRIEF = 1200;
/** Touch handle hit area along and across its edge (the visible pill is smaller). */
const ZEN_HANDLE = 96;
/** Handle drag: inward travel that opens, and the slop below which it is a tap. */
const ZEN_SWIPE = 16;
const ZEN_TAP_SLOP = 10;

/** Zen mode's peek, pointer and timer state (one per workspace). */
export class ZenState {
  /** Edges each hideable group is revealed from, from the last layout. */
  groups = new Map<HTMLElement, ReadonlySet<ZenEdge>>();
  /** Edges with a group docked along them: these get touch handles. */
  handleEdges = new Set<ZenEdge>();
  /** Edges whose groups are showing over the artwork. */
  readonly peek = new Set<ZenEdge>();
  /** Edges opened by a handle stay until dismissed; the others follow the pointer. */
  readonly sticky = new Set<ZenEdge>();
  dwell: { key: string; timer: ReturnType<typeof setTimeout> } | null = null;
  readonly hideTimers = new Map<ZenEdge, ReturnType<typeof setTimeout>>();
  idleTimer: ReturnType<typeof setTimeout> | null = null;
  /** Zen mode is on (the .zen-mode class; read on every pointer move, so kept here). */
  on = false;
  /**
   * The app's pointermove listener, attached only while zen mode is on: outside it there is
   * nothing to follow, and every listener on the path costs each move of a stroke.
   */
  move: ((ev: PointerEvent) => void) | null = null;
  moveBound = false;
  /** The controls rest (data-zen-idle is set); wokeAt is the last activity (performance.now()). */
  idle = false;
  wokeAt = 0;
  freshTimer: ReturnType<typeof setTimeout> | null = null;
  introTimer: ReturnType<typeof setTimeout> | null = null;
  /** False after a press until the pointer leaves the edges: a stroke never ends in a peek. */
  armed = true;
  pointer: { x: number; y: number; pen: boolean } | null = null;
  /** Shown edges the pointer left the editor through: they wait for it to come back. */
  held = new Set<ZenEdge>();
  /** The edges the pointer last left the editor through, for an overshoot return. */
  exit: { edges: Set<ZenEdge>; at: number } | null = null;
  /** Touches down on the editor, and a pending close from a one-finger touch on the artwork. */
  readonly touches = new Set<number>();
  touchClose: ReturnType<typeof setTimeout> | null = null;
  /** Groups on screen before a panel was turned on in zen mode; the next layout shows the new ones briefly. */
  flashFrom: Set<HTMLElement> | null = null;
  /** Edges showing briefly after a panel was turned on, and until when (counted once menus close). */
  readonly brief = new Set<ZenEdge>();
  briefUntil = 0;
  briefTimer: ReturnType<typeof setTimeout> | null = null;
  /** The last input was the keyboard: focus in a shown group keeps it (WCAG 1.4.13). */
  keyboard = false;
  /** A handle drag in progress, or one that just ended (its click is not a tap). */
  handleDrag: { id: number; x: number; y: number; t: number; done: boolean; skip: boolean } | null = null;
  /** The entry hint on screen, if any. */
  hint = "";
}

/** The touch handles, one per edge, built hidden. */
export function buildZenHandles(ws: Workspace): HTMLButtonElement[] {
  const edgeNames: Record<ZenEdge, string> = { top: "top", right: "right", bottom: "bottom", left: "left" };
  return ZEN_EDGES.map((edge) => h("button", {
    type: "button", class: "zen-handle", "data-edge": edge, hidden: true, "aria-expanded": "false",
    "aria-label": `Show the ${edgeNames[edge]} controls`,
    onpointerdown: (ev: Event) => zenHandleDown(ws, edge, ev as PointerEvent),
    // Pointer taps are read from the press itself; click covers the keyboard (Enter, Space).
    onclick: (ev: Event) => {
      if ((ev as MouseEvent).detail !== 0) return;
      if (ws.zen.peek.has(edge)) {
        closeZenEdge(ws, edge);
        return;
      }
      // Opened from the keyboard, the edge stays while focus is in it (not sticky like a tap).
      openZenPeek(ws, [edge], false);
      focusZenEdge(ws, edge);
    },
  }));
}

/** Attaches the pointermove listener while zen mode is on (and bound), detaches it otherwise. */
function syncZenMove(ws: Workspace): void {
  const zen = ws.zen;
  const want = zen.on && zen.move !== null;
  if (want === zen.moveBound) return;
  zen.moveBound = want;
  if (want) ws.app.addEventListener("pointermove", zen.move!);
  else if (zen.move) ws.app.removeEventListener("pointermove", zen.move);
}

/** Zen mode follows the pointer to the edges; reaching for the artwork ends a peek. */
export function bindZen(ws: Workspace): void {
  const app = ws.app;
  ws.zen.move = (ev) => zenPointerMove(ws, ev);
  syncZenMove(ws);
  app.addEventListener("pointerdown", (ev) => zenPointerDown(ws, ev), true);
  for (const type of ["pointerup", "pointercancel"] as const) {
    app.addEventListener(type, (ev) => ws.zen.touches.delete(ev.pointerId), true);
  }
  app.addEventListener("pointerleave", (ev) => zenPointerLeave(ws, ev));
  // Keyboard focus keeps its group shown; when it moves on, the group may go.
  app.addEventListener("focusout", () => queueMicrotask(() => updateZenHide(ws)));
  app.addEventListener("keydown", () => {
    ws.zen.keyboard = true;
    wakeZen(ws);
  }, true);
}

export function setZenMode(ws: Workspace, on: boolean): void {
  const was = ws.zenMode;
  const zen = ws.zen;
  const focused = ws.root.activeElement;
  // Toggled from a menu: close the whole stack and remember who opened it.
  const fromMenu = !!focused && !!ws.popover?.contains(focused);
  let opener: HTMLElement | null = null;
  while (ws.popover) {
    opener = ws.popoverAnchor;
    Popovers.closePopover(ws);
  }
  closeZenPeek(ws, false);
  zen.on = on;
  syncZenMove(ws);
  ws.app.classList.toggle("zen-mode", on);
  setProp(ws.els.exitMinimalZen, "hidden", !on);
  syncScreenButton(ws);
  ws.syncPanels();
  ws.layoutChrome();
  Layout.refitChrome(ws);
  wakeZen(ws);
  if (!on) LayersPanel.queueLayerReveal(ws);
  if (on !== was) {
    if (on) {
      const touch = matchMedia("(pointer: coarse)").matches;
      zen.hint = touch
        ? "Zen mode. Tap or swipe a handle for controls. Four-finger tap to exit."
        : "Zen mode. Point at any edge for controls. F or Esc to exit.";
      ws.notify(zen.hint, "info", ZEN_HINT);
      // The handles pulse once so a touch user can find them.
      if (zen.introTimer) clearTimeout(zen.introTimer);
      ws.app.toggleAttribute("data-zen-intro", true);
      zen.introTimer = setTimeout(() => {
        zen.introTimer = null;
        ws.app.removeAttribute("data-zen-intro");
      }, 1200);
    } else {
      dismissZenHint(ws);
      ws.announce("Zen mode off");
    }
  }
  // Focus returns to the menu's opener while it stays on screen (the Main menu does).
  if (fromMenu && opener?.isConnected && opener.getClientRects().length && !zenConcealed(ws, opener)) {
    opener.focus({ preventScroll: true });
    return;
  }
  // Keep the current focus unless toggling the controls took it away.
  const active = ws.root.activeElement;
  if (focused && (!active || (active === focused && (!focused.getClientRects().length || zenConcealed(ws, focused))))) ws.focus();
}

export function zenMenuItem(ws: Workspace): MenuItem {
  return { label: "Zen mode", icon: "zen", kbd: "F", checkbox: () => ws.zenMode, run: () => ws.setZenMode(!ws.zenMode) };
}

/** View → Screen and the Screen button's menu: one list, so the two never differ. */
export function screenItems(ws: Workspace): MenuItem[] {
  return [zenMenuItem(ws), ...MainMenu.fullscreenItems(ws)];
}

/**
 * The Screen button opens its menu, or is the zen mode toggle where there is no full screen.
 * It never shows a pressed state: with a menu it looks the same in and out of zen mode.
 */
export function syncScreenButton(ws: Workspace): void {
  const btn = ws.els.zenBtn;
  const menu = MainMenu.fullscreenItems(ws).length > 0;
  const zen = ws.zenMode;
  const [label, name, tipText] = menu ? [SCREEN_MENU_LABEL, "scan", SCREEN_TIP] as const
    : zen ? ["Exit zen mode", "zenOff", ZEN_TIP_ON] as const : ["Zen mode", "zen", ZEN_TIP_OFF] as const;
  if (setData(btn, "icon", name)) btn.innerHTML = icon(name);
  setAttr(btn, "aria-label", label);
  setAttr(btn, "aria-haspopup", menu ? "menu" : null);
  if (!menu) setAttr(btn, "aria-expanded", null);
  else if (!btn.hasAttribute("aria-expanded")) btn.setAttribute("aria-expanded", "false");
  // setTip keeps the button's aria-description in step with its tip.
  setTip(btn, tipText);
}

/** True when the element sits in a group zen mode is hiding right now. */
export function zenConcealed(ws: Workspace, el: Element): boolean {
  // From state, not computed style: a fading group is still visible for a moment.
  if (!ws.zenMode) return false;
  const group = el.closest<HTMLElement>(".app > .float");
  if (!group || group.matches(ZEN_KEEP) || group.hasAttribute("data-zen-shown")) return false;
  // The side bars keep their zen controls.
  return !group.matches(".bar.lead, .bar.quick-actions") || !el.closest(ZEN_KEPT_CONTROLS);
}

/**
 * Maps every hideable group to the edges it docks against, measured while the
 * groups have their full size (during layout): its nearest edge when it
 * touches none, as a second row does.
 */
export function classifyZenGroups(ws: Workspace): void {
  const zen = ws.zen;
  const groups = new Map<HTMLElement, ReadonlySet<ZenEdge>>();
  const touching = new Map<HTMLElement, ZenEdge[]>();
  if (ws.zenMode) {
    const bounds = Layout.chromeBounds(ws);
    const origin = ws.app.getBoundingClientRect();
    for (const el of Layout.floatingGroups(ws)) {
      if (!el.offsetWidth || !el.offsetHeight || el.matches(ZEN_KEEP) || el.matches(".panel-chip:not([data-docked])")) continue;
      const r = el.getBoundingClientRect();
      // Quick actions still belong to the right edge when end bars (Close) sit between them and it.
      const endOffset = Number.parseFloat(el.style.getPropertyValue("--pixiful-end-offset")) || 0;
      const distance: Record<ZenEdge, number> = {
        top: r.top - origin.top - bounds.y0,
        right: bounds.x1 - (r.right - origin.left) - endOffset,
        bottom: bounds.y1 - (r.bottom - origin.top),
        left: r.left - origin.left - bounds.x0,
      };
      // A group belongs to the edges it lies along: the full-width Colors row
      // touches the side edges too, but it is reached from the bottom.
      // A row stacked above another belongs to the nearest edge it lies along.
      const along = ZEN_EDGES.filter((edge) => edge === "top" || edge === "bottom" ? r.width >= r.height : r.height >= r.width);
      let edges = along.filter((edge) => distance[edge] <= ZEN_TOUCHING);
      if (!edges.length) edges = [along.reduce((a, b) => distance[b] < distance[a] ? b : a)];
      // A lane the layout docked the group in wins over its shape.
      const lane = el.dataset.dockEdge as ZenEdge | undefined;
      if (lane && ZEN_EDGES.includes(lane)) edges = [lane];
      groups.set(el, new Set(edges));
      touching.set(el, ZEN_EDGES.filter((edge) => distance[edge] <= ZEN_TOUCHING && !edges.includes(edge)));
    }
  }
  // An edge with nothing docked along it still reveals the corner groups touching it
  // (the right edge shows the Panels bar and Zoom until a side panel opens). Pointer only:
  // handles stay on the edges groups dock along.
  const primary = new Set<ZenEdge>();
  for (const edges of groups.values()) for (const edge of edges) primary.add(edge);
  for (const [el, extra] of touching) {
    const edges = groups.get(el)!;
    const all = new Set([...edges, ...extra.filter((edge) => !primary.has(edge))]);
    groups.set(el, all);
    setData(el, "zenEdges", [...all].join(" "));
  }
  // Groups that left zen mode (or the chrome) drop their edges.
  for (const el of zen.groups.keys()) if (!groups.has(el)) setData(el, "zenEdges", undefined);
  zen.handleEdges = primary;
  zen.groups = groups;
  const before = zen.flashFrom;
  zen.flashFrom = null;
  if (before && ws.zenMode) {
    const edges = new Set<ZenEdge>();
    for (const [el, groupEdges] of groups) if (!before.has(el)) for (const edge of groupEdges) edges.add(edge);
    if (edges.size) showZenBriefly(ws, edges);
  }
  for (const edge of [...zen.peek]) if (!zenEdgeUsed(ws, edge)) zen.peek.delete(edge);
}

function zenEdgeUsed(ws: Workspace, edge: ZenEdge): boolean {
  for (const edges of ws.zen.groups.values()) if (edges.has(edge)) return true;
  return false;
}

/** Each handle sits mid-way along its edge's groups, clear of the controls that stay. */
function placeZenHandles(ws: Workspace): void {
  const zen = ws.zen;
  const origin = ws.app.getBoundingClientRect();
  const kept = [...ws.app.querySelectorAll<HTMLElement>(`:scope > :is(${ZEN_KEEP}, .bar.lead, .bar.quick-actions)`)]
    .filter((el) => el.offsetWidth && getComputedStyle(el).visibility !== "hidden")
    .map((el) => el.getBoundingClientRect());
  for (const handle of ws.els.zenHandles) {
    const edge = handle.dataset.edge as ZenEdge;
    const horizontal = edge === "top" || edge === "bottom";
    const spans = [...zen.groups].filter(([, edges]) => edges.has(edge)).map(([el]) => el.getBoundingClientRect());
    setProp(handle, "hidden", !ws.zenMode || !spans.length || !zen.handleEdges.has(edge));
    if (handle.hidden) continue;
    const lo = Math.min(...spans.map((r) => horizontal ? r.left : r.top));
    const hi = Math.max(...spans.map((r) => horizontal ? r.right : r.bottom));
    const open = zen.peek.has(edge);
    setAttr(handle, "aria-label", `${open ? "Hide" : "Show"} the ${edge} controls`);
    if (open) {
      // An open handle rides just past its groups, like a sheet's grabber, so a tap closes them.
      const inset = edge === "top" ? Math.max(...spans.map((r) => r.bottom)) - origin.top
        : edge === "bottom" ? origin.bottom - Math.min(...spans.map((r) => r.top))
        : edge === "left" ? Math.max(...spans.map((r) => r.right)) - origin.left
        : origin.right - Math.min(...spans.map((r) => r.left));
      setStyle(handle, "--pixiful-zen-inset", `${Math.round(inset)}px`);
      setStyle(handle, "--pixiful-zen-at", `${Math.round((lo + hi) / 2 - (horizontal ? origin.left : origin.top))}px`);
      continue;
    }
    setStyle(handle, "--pixiful-zen-inset", null);
    const size = horizontal ? ws.app.clientWidth : ws.app.clientHeight;
    const start = horizontal ? origin.left : origin.top;
    // Free stretches along the edge: the handle avoids the corners' kept controls.
    let free: Array<[number, number]> = [[start + ZEN_HANDLE / 2, start + size - ZEN_HANDLE / 2]];
    for (const r of kept) {
      const near = edge === "top" ? r.top - origin.top < ZEN_HANDLE * 2 : edge === "bottom" ? origin.bottom - r.bottom < ZEN_HANDLE * 2
        : edge === "left" ? r.left - origin.left < ZEN_HANDLE * 2 : origin.right - r.right < ZEN_HANDLE * 2;
      if (!near) continue;
      const [a, b] = horizontal ? [r.left - ZEN_HANDLE / 2 - 4, r.right + ZEN_HANDLE / 2 + 4] : [r.top - ZEN_HANDLE / 2 - 4, r.bottom + ZEN_HANDLE / 2 + 4];
      free = free.flatMap(([x0, x1]): Array<[number, number]> => [[x0, Math.min(x1, a)], [Math.max(x0, b), x1]]).filter(([x0, x1]) => x1 >= x0);
    }
    const want = (lo + hi) / 2;
    let at = want;
    let best = Infinity;
    for (const [x0, x1] of free) {
      const p = Math.max(x0, Math.min(x1, want));
      if (Math.abs(p - want) < best) [best, at] = [Math.abs(p - want), p];
    }
    setStyle(handle, "--pixiful-zen-at", `${Math.round(at - start)}px`);
  }
}

/** Marks the groups of the peeking edges, and any group whose menu is open. */
export function applyZenPeek(ws: Workspace): void {
  const zen = ws.zen;
  const anchor = ws.popoverAnchor;
  for (const [el, edges] of zen.groups) {
    const shown = ws.zenMode && ([...edges].some((edge) => zen.peek.has(edge)) || (!!anchor && el.contains(anchor)));
    el.toggleAttribute("data-zen-shown", shown);
  }
  for (const handle of ws.els.zenHandles) {
    setAttr(handle, "aria-expanded", String(zen.peek.has(handle.dataset.edge as ZenEdge)));
  }
  placeZenHandles(ws);
  setData(ws.app, "zenPeek", zen.peek.size ? [...zen.peek].join(" ") : undefined);
  // Focus never stays on a control that just faded out.
  const focused = ws.root.activeElement;
  if (focused && zenConcealed(ws, focused) && !ws.popover?.contains(focused)) ws.focus();
}

export function openZenPeek(ws: Workspace, edges: Iterable<ZenEdge>, sticky: boolean): void {
  const zen = ws.zen;
  const used = [...edges].filter((edge) => zenEdgeUsed(ws, edge));
  const added = used.filter((edge) => !zen.peek.has(edge));
  // A handle makes its edge stay; a pointer reveal never unsticks an edge a handle opened.
  if (sticky) for (const edge of used) zen.sticky.add(edge);
  for (const edge of used) cancelZenHide(ws, edge);
  if (!added.length) return;
  for (const edge of added) zen.peek.add(edge);
  // The entry hint has done its job once the controls come back.
  dismissZenHint(ws);
  const before = new Set(ws.app.querySelectorAll(":scope > [data-zen-shown]"));
  applyZenPeek(ws);
  if (!sticky) {
    // A press racing the reveal lands on the artwork, not on a control that just appeared
    // (groups already on screen, and the controls that never left, stay live).
    const fresh = [...ws.app.querySelectorAll<HTMLElement>(":scope > [data-zen-shown]")].filter((el) => !before.has(el));
    if (!fresh.length) return;
    if (zen.freshTimer) clearTimeout(zen.freshTimer);
    for (const el of fresh) el.toggleAttribute("data-zen-fresh", true);
    ws.app.toggleAttribute("data-zen-fresh", true);
    zen.freshTimer = setTimeout(() => {
      zen.freshTimer = null;
      for (const el of [ws.app, ...ws.app.querySelectorAll("[data-zen-fresh]")]) el.removeAttribute("data-zen-fresh");
    }, ZEN_FRESH);
  }
}

/** Hides every peeking group. Returns whether anything was showing. */
export function closeZenPeek(ws: Workspace, apply = true): boolean {
  const zen = ws.zen;
  cancelZenHide(ws);
  if (zen.dwell) clearTimeout(zen.dwell.timer);
  zen.dwell = null;
  if (zen.touchClose) clearTimeout(zen.touchClose);
  zen.touchClose = null;
  const had = zen.peek.size > 0;
  zen.peek.clear();
  zen.held.clear();
  zen.brief.clear();
  if (zen.briefTimer) clearTimeout(zen.briefTimer);
  zen.briefTimer = null;
  zen.sticky.clear();
  if (apply) applyZenPeek(ws);
  return had;
}

/** Hides one edge's groups, leaving any other peeking edge alone. */
function closeZenEdge(ws: Workspace, edge: ZenEdge): void {
  const zen = ws.zen;
  cancelZenHide(ws, edge);
  if (!zen.peek.delete(edge)) return;
  zen.held.delete(edge);
  zen.brief.delete(edge);
  zen.sticky.delete(edge);
  applyZenPeek(ws);
}

/** Shows edges for a moment (a panel just turned on), then lets the usual rules hide them. */
function showZenBriefly(ws: Workspace, edges: Iterable<ZenEdge>): void {
  const zen = ws.zen;
  for (const edge of edges) if (zenEdgeUsed(ws, edge)) zen.brief.add(edge);
  if (!zen.brief.size) return;
  // Classification runs inside layout: reveal once it has finished.
  queueMicrotask(() => {
    if (!ws.zenMode) return;
    openZenPeek(ws, [...zen.brief], false);
    startZenBrief(ws);
  });
}

/** The brief view counts from now, or from when the open menu closes. */
function startZenBrief(ws: Workspace): void {
  const zen = ws.zen;
  if (zen.briefTimer) clearTimeout(zen.briefTimer);
  zen.briefTimer = null;
  if (!zen.brief.size) return;
  zen.briefUntil = performance.now() + ZEN_BRIEF;
  zen.briefTimer = setTimeout(() => {
    zen.briefTimer = null;
    if (ws.popover) return;
    zen.brief.clear();
    updateZenHide(ws);
  }, ZEN_BRIEF);
}

function cancelZenHide(ws: Workspace, edge?: ZenEdge): void {
  const timers = ws.zen.hideTimers;
  for (const [key, timer] of timers) {
    if (edge && key !== edge) continue;
    clearTimeout(timer);
    timers.delete(key);
  }
}

/** Each pointer-peeking edge leaves once nothing has kept it for a moment. */
export function updateZenHide(ws: Workspace): void {
  if (!ws.zenMode) return;
  const zen = ws.zen;
  for (const edge of zen.peek) {
    if (zen.sticky.has(edge) || zenKeepsEdge(ws, edge)) {
      cancelZenHide(ws, edge);
      continue;
    }
    if (zen.hideTimers.has(edge)) continue;
    zen.hideTimers.set(edge, setTimeout(() => {
      zen.hideTimers.delete(edge);
      if (!zen.sticky.has(edge) && !zenKeepsEdge(ws, edge)) closeZenEdge(ws, edge);
    }, ZEN_GRACE));
  }
}

/** A popover opened or closed: its group's peek and any brief reveal follow it. */
export function zenPopoverChanged(ws: Workspace, closed: boolean): void {
  if (!ws.zenMode) return;
  applyZenPeek(ws);
  if (!closed) return;
  if (!ws.popover && ws.zen.brief.size) startZenBrief(ws);
  updateZenHide(ws);
}

/**
 * An edge stays while a menu is open, while keyboard focus is in one of its groups,
 * or while the pointer is in its band: from the edge to just past its deepest group,
 * along the whole edge. A pointer that left the editor through the band holds it.
 */
function zenKeepsEdge(ws: Workspace, edge: ZenEdge): boolean {
  const zen = ws.zen;
  if (ws.popover) return true;
  if (zen.brief.has(edge) && performance.now() < zen.briefUntil) return true;
  const focused = ws.root.activeElement;
  if (focused && zen.keyboard) {
    const group = focused.closest<HTMLElement>(".app > .float");
    if (group && zen.groups.get(group)?.has(edge)) return true;
  }
  const p = zen.pointer;
  if (!p) return zen.held.has(edge);
  return zenInBand(ws, edge, p.x, p.y);
}

function zenInBand(ws: Workspace, edge: ZenEdge, x: number, y: number): boolean {
  const origin = ws.app.getBoundingClientRect();
  if (x < origin.left || x > origin.right || y < origin.top || y > origin.bottom) return false;
  const horizontal = edge === "top" || edge === "bottom";
  let depth = 0;
  for (const [el, edges] of ws.zen.groups) {
    if (!edges.has(edge)) continue;
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    depth = Math.max(depth, edge === "top" ? r.bottom - origin.top : edge === "bottom" ? origin.bottom - r.top
      : edge === "left" ? r.right - origin.left : origin.right - r.left);
  }
  const band = Math.min(depth + ZEN_BAND, (horizontal ? origin.height : origin.width) * ZEN_BAND_MAX);
  const inset = edge === "top" ? y - origin.top : edge === "bottom" ? origin.bottom - y : edge === "left" ? x - origin.left : origin.right - x;
  if (inset <= band) return true;
  // An open menu reaching past the band keeps it too.
  for (const el of ws.app.querySelectorAll<HTMLElement>(":scope > .pop, :scope > .menu")) {
    const r = el.getBoundingClientRect();
    if (r.width && x >= r.left - ZEN_NEAR && x <= r.right + ZEN_NEAR && y >= r.top - ZEN_NEAR && y <= r.bottom + ZEN_NEAR) return true;
  }
  return false;
}

/**
 * The edges whose trigger strip holds this point. The strip is thin only where
 * the editor meets a real wall (true full screen); everywhere else the pointer
 * can overshoot, so it is wider.
 */
function zenEdgesAt(ws: Workspace, x: number, y: number): Set<ZenEdge> {
  const r = ws.app.getBoundingClientRect();
  const full = !!document.fullscreenElement || matchMedia("(display-mode: fullscreen)").matches;
  const wall = { top: full && r.top <= 0.5, left: full && r.left <= 0.5, right: full && r.right >= innerWidth - 0.5, bottom: full && r.bottom >= innerHeight - 0.5 };
  const zone = (edge: ZenEdge) => wall[edge] ? ZEN_WALL_ZONE : ZEN_SOFT_ZONE;
  const hit = new Set<ZenEdge>();
  if (y - r.top < zone("top")) hit.add("top");
  if (r.bottom - y < zone("bottom")) hit.add("bottom");
  if (x - r.left < zone("left")) hit.add("left");
  if (r.right - x < zone("right")) hit.add("right");
  return hit;
}

/** The point is on a control zen mode keeps on screen (not one a peek brought back). */
function zenOverKept(ws: Workspace, x: number, y: number): boolean {
  for (const el of ws.app.querySelectorAll<HTMLElement>(`:scope > :is(${ZEN_KEEP}), :scope > .bar.lead:not([data-zen-shown]), :scope > .bar.quick-actions:not([data-zen-shown])`)) {
    if (!el.offsetWidth || getComputedStyle(el).visibility === "hidden") continue;
    const r = el.getBoundingClientRect();
    if (x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 4 && y <= r.bottom + 4) return true;
  }
  return false;
}

function zenPointerMove(ws: Workspace, ev: PointerEvent): void {
  const zen = ws.zen;
  wakeZen(ws);
  if (!ws.zenMode || ev.pointerType === "touch") return;
  const back = zen.exit;
  zen.exit = null;
  const last = zen.pointer;
  // Pointing again (not a browser's synthetic move in place) hands the peek back to the pointer.
  if (!last || Math.hypot(ev.clientX - last.x, ev.clientY - last.y) > 2) zen.keyboard = false;
  zen.pointer = { x: ev.clientX, y: ev.clientY, pen: ev.pointerType === "pen" };
  zen.held.clear();
  if (ev.buttons !== 0 || ws.editor.stroking || ws.viewport.gestureActive) {
    zen.armed = false;
    if (zen.dwell) clearTimeout(zen.dwell.timer);
    zen.dwell = null;
    updateZenHide(ws);
    return;
  }
  // Overshoot: the pointer left through an edge and came straight back in through it.
  if (back && zen.armed && performance.now() - back.at <= ZEN_RETURN) {
    const origin = ws.app.getBoundingClientRect();
    const reach: Record<ZenEdge, number> = { top: ev.clientY - origin.top, bottom: origin.bottom - ev.clientY, left: ev.clientX - origin.left, right: origin.right - ev.clientX };
    const edges = [...back.edges].filter((edge) => reach[edge] <= ZEN_RETURN_REACH && zenEdgeUsed(ws, edge));
    if (edges.length) openZenPeek(ws, edges, false);
  }
  // Reaching for a control that stays (Main menu, Exit, Save) is not reaching for the edge.
  const hit = zenOverKept(ws, ev.clientX, ev.clientY) ? []
    : [...zenEdgesAt(ws, ev.clientX, ev.clientY)].filter((edge) => zenEdgeUsed(ws, edge));
  if (!hit.length) {
    zen.armed = true;
    if (zen.dwell) clearTimeout(zen.dwell.timer);
    zen.dwell = null;
  } else if (zen.armed && hit.some((edge) => !zen.peek.has(edge))) {
    const key = hit.join(" ");
    if (zen.dwell?.key !== key) {
      if (zen.dwell) clearTimeout(zen.dwell.timer);
      zen.dwell = { key, timer: setTimeout(() => {
        zen.dwell = null;
        if (!ws.zenMode || ws.editor.stroking) return;
        // Edges the pointer has moved on from leave on their own timers.
        openZenPeek(ws, hit, false);
      }, ev.pointerType === "pen" ? ZEN_PEN_DWELL : ZEN_DWELL) };
    }
  } else if (!zen.armed) {
    if (zen.dwell) clearTimeout(zen.dwell.timer);
    zen.dwell = null;
  }
  updateZenHide(ws);
}

/** Leaving through a shown band holds it; leaving through an edge arms an overshoot return. */
function zenPointerLeave(ws: Workspace, ev: PointerEvent): void {
  const zen = ws.zen;
  if (zen.dwell) clearTimeout(zen.dwell.timer);
  zen.dwell = null;
  zen.pointer = null;
  if (!ws.zenMode || ev.pointerType === "touch") return;
  zen.held = new Set([...zen.peek].filter((edge) => zenInBand(ws, edge,
    Math.min(Math.max(ev.clientX, ws.app.getBoundingClientRect().left), ws.app.getBoundingClientRect().right),
    Math.min(Math.max(ev.clientY, ws.app.getBoundingClientRect().top), ws.app.getBoundingClientRect().bottom))));
  const origin = ws.app.getBoundingClientRect();
  const edges = new Set<ZenEdge>();
  if (ev.buttons === 0 && !ws.editor.stroking && zen.armed) {
    if (ev.clientY - origin.top <= ZEN_RETURN_REACH) edges.add("top");
    if (origin.bottom - ev.clientY <= ZEN_RETURN_REACH) edges.add("bottom");
    if (ev.clientX - origin.left <= ZEN_RETURN_REACH) edges.add("left");
    if (origin.right - ev.clientX <= ZEN_RETURN_REACH) edges.add("right");
  }
  zen.exit = edges.size ? { edges, at: performance.now() } : null;
  updateZenHide(ws);
}

/** Reaching for the artwork ends a peek; the stroke itself still draws. */
function zenPointerDown(ws: Workspace, ev: PointerEvent): void {
  const zen = ws.zen;
  wakeZen(ws);
  zen.keyboard = false;
  if (!ws.zenMode) return;
  const target = ev.composedPath()[0] as Element | undefined;
  if (ev.pointerType === "touch") zen.touches.add(ev.pointerId);
  dismissZenHint(ws);
  const onControls = target instanceof Element
    && !!target.closest(".app > [data-zen-shown], .app > :is(.pop, .menu), .zen-handle, .app > :is(.bar.lead, .bar.quick-actions, " + ZEN_KEEP + ")");
  if (onControls) return;
  zen.armed = false;
  if (!zen.peek.size) return;
  if (ev.pointerType !== "touch") {
    // A middle-button pan moves the view, like a two-finger pan on touch: the peek stays.
    if (ev.button !== 1) closeZenPeek(ws);
    return;
  }
  // One finger draws and closes the peek; a second finger soon after (pinch, two-finger undo) keeps it.
  if (zen.touches.size > 1) {
    if (zen.touchClose) clearTimeout(zen.touchClose);
    zen.touchClose = null;
    return;
  }
  zen.touchClose = setTimeout(() => {
    zen.touchClose = null;
    if (zen.touches.size <= 1) closeZenPeek(ws);
  }, ZEN_TOGETHER);
}

/** A handle opens or closes its edge on a tap, or on a short drag inward or outward. */
function zenHandleDown(ws: Workspace, edge: ZenEdge, ev: PointerEvent): void {
  const zen = ws.zen;
  // A finger already down makes this one part of a gesture (palm, pinch), never a handle tap.
  const skip = (ev.pointerType === "touch" && zen.touches.size > 1) || ws.editor.stroking || ws.viewport.gestureActive;
  if (ev.button !== 0) return;
  zen.handleDrag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, t: ev.timeStamp, done: false, skip };
  const handle = ev.currentTarget as HTMLElement;
  try { handle.setPointerCapture(ev.pointerId); } catch { /* the pointer may already be gone */ }
  const move = (m: PointerEvent) => {
    const drag = zen.handleDrag;
    if (!drag || m.pointerId !== drag.id || drag.done || drag.skip) return;
    const dx = m.clientX - drag.x;
    const dy = m.clientY - drag.y;
    const inward = edge === "top" ? dy : edge === "bottom" ? -dy : edge === "left" ? dx : -dx;
    if (Math.abs(inward) < ZEN_SWIPE) return;
    drag.done = true;
    if (inward > 0) openZenPeek(ws, [edge], true);
    else closeZenEdge(ws, edge);
  };
  const end = (u: PointerEvent) => {
    if (u.pointerId !== ev.pointerId) return;
    const drag = zen.handleDrag;
    zen.handleDrag = null;
    // A press that barely moved is a tap; one that already acted, or joined a gesture, is not.
    if (u.type === "pointerup" && drag && !drag.done && !drag.skip
      && Math.hypot(u.clientX - drag.x, u.clientY - drag.y) < ZEN_TAP_SLOP && u.timeStamp - drag.t < 500) toggleZenEdge(ws, edge);
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", end);
    handle.removeEventListener("pointercancel", end);
  };
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}

/** Keyboard: opening an edge moves focus to its first control, so Tab continues there. */
function focusZenEdge(ws: Workspace, edge: ZenEdge): void {
  // Groups that were hidden come first; within the side bars, only what the peek brought back.
  const groups = [...ws.zen.groups].filter(([el, edges]) => edges.has(edge) && el.hasAttribute("data-zen-shown")).map(([el]) => el)
    .sort((a, b) => Number(a.matches(".lead, .quick-actions")) - Number(b.matches(".lead, .quick-actions")));
  for (const el of groups) {
    const target = [...el.querySelectorAll<HTMLElement>("button, input, select, [tabindex]")]
      .find((c) => !c.matches(":disabled, [hidden], [tabindex='-1']") && c.getClientRects().length > 0
        && !c.closest(ZEN_KEPT_CONTROLS + ", " + ZEN_KEEP));
    if (target) {
      ws.zen.keyboard = true;
      target.focus();
      return;
    }
  }
}

function toggleZenEdge(ws: Workspace, edge: ZenEdge): void {
  if (ws.zen.peek.has(edge)) closeZenEdge(ws, edge);
  else openZenPeek(ws, [edge], true);
}

/** The entry hint leaves early once the controls are found or the mode ends. */
function dismissZenHint(ws: Workspace): void {
  const zen = ws.zen;
  if (!zen.hint) return;
  if (ws.els.notice.textContent === zen.hint && !ws.els.notice.hidden) ws.noticeToast.hide();
  zen.hint = "";
}

/** Controls that stay rest at low opacity while the pointer is still. */
function wakeZen(ws: Workspace): void {
  // Runs on every pointer move: no DOM write unless the controls rest, and one timer that re-arms
  // itself for the rest of the delay rather than a new timer per move.
  const zen = ws.zen;
  zen.wokeAt = performance.now();
  if (zen.idle) {
    zen.idle = false;
    delete ws.app.dataset.zenIdle;
  }
  if (!zen.idleTimer && ws.zenMode) armZenIdle(ws, ZEN_IDLE);
}

function armZenIdle(ws: Workspace, ms: number): void {
  const zen = ws.zen;
  zen.idleTimer = setTimeout(() => {
    zen.idleTimer = null;
    if (!ws.zenMode) return;
    const left = zen.wokeAt + ZEN_IDLE - performance.now();
    if (left > 0) armZenIdle(ws, left);
    else if (!ws.root.activeElement?.closest(".app > .float")) {
      zen.idle = true;
      ws.app.dataset.zenIdle = "";
    }
  }, ms);
}

/** A panel turned on while zen mode hides it: the next layout shows it on its edge for a moment. */
export function flashNewZenGroups(ws: Workspace): void {
  if (ws.zenMode) ws.zen.flashFrom ??= new Set(ws.zen.groups.keys());
}

/** Clears zen mode's timers when the workspace goes away. */
export function disposeZen(ws: Workspace): void {
  const zen = ws.zen;
  closeZenPeek(ws, false);
  for (const timer of [zen.idleTimer, zen.freshTimer, zen.introTimer]) if (timer) clearTimeout(timer);
}
