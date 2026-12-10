/**
 * The parts every workspace panel shares, so a new panel gets the same behavior by registering:
 *
 * - **Handle**: the panel's icon (and, in a window, its name). A click opens the panel's menu; a
 *   drag moves the panel to another of its docks. It replaces a separate "More" button.
 * - **Window**: a panel with a header that resizes from the edges facing away from its dock, within
 *   optional limits on each axis.
 * - **Preferences**: each panel's size, dock and artwork overlay, kept on this device so a reload
 *   opens the workspace as the person left it.
 */
import { dropdownButton, h, read, setAttr, tip, type Text } from "./dom.js";
import { icon, type IconName } from "./icons.js";
import type { Dock } from "./dock.js";
import type { T } from "./i18n.js";

// ---------------------------------------------------------------- preferences

/** What a panel remembers on this device. A missing field means the panel's default. */
export interface PanelPrefs {
  width?: number;
  height?: number;
  dock?: Dock;
  /** Where it docks in a phone layout, chosen apart from the wide one. */
  phoneDock?: Dock;
  overlay?: boolean;
}

/** A change to apply: `undefined` forgets that field. */
export type PanelPrefsChange = { [K in keyof PanelPrefs]?: PanelPrefs[K] | undefined };

export const PANEL_PREFS_KEY = "pixiful-panels";
const DOCKS: readonly Dock[] = ["top", "right", "bottom", "left"];

function readAll(): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(globalThis.localStorage?.getItem(PANEL_PREFS_KEY) ?? "null");
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

/** A panel's saved preferences. Unreadable storage or a malformed entry reads as no preferences. */
export function readPanelPrefs(id: string): PanelPrefs {
  const raw = readAll()[id];
  if (!raw || typeof raw !== "object") return {};
  const { width, height, dock, phoneDock, overlay } = raw as Record<string, unknown>;
  const size = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.round(value) : undefined;
  const prefs: PanelPrefs = {};
  if (size(width)) prefs.width = size(width);
  if (size(height)) prefs.height = size(height);
  if (DOCKS.includes(dock as Dock)) prefs.dock = dock as Dock;
  if (DOCKS.includes(phoneDock as Dock)) prefs.phoneDock = phoneDock as Dock;
  if (typeof overlay === "boolean") prefs.overlay = overlay;
  return prefs;
}

/** Saves a change to one panel's preferences. Where storage is unavailable it lasts for this page. */
export function writePanelPrefs(id: string, change: PanelPrefsChange): void {
  try {
    const all = readAll();
    const next: Record<string, unknown> = { ...readPanelPrefs(id), ...change };
    for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key];
    if (Object.keys(next).length) all[id] = next;
    else delete all[id];
    if (Object.keys(all).length) localStorage.setItem(PANEL_PREFS_KEY, JSON.stringify(all));
    else localStorage.removeItem(PANEL_PREFS_KEY);
  } catch {
    // Private browsing or a host that blocks storage: the panel keeps the change until reload.
  }
}

// ---------------------------------------------------------------- handle

/** A panel's handle: its icon, then its name (a bar shows the icon alone), and the menu chevron. */
export function createPanelHandle(t: T, label: Text, glyph: IconName): HTMLButtonElement {
  const name = () => t("panels.handle", { panel: read(label) });
  return dropdownButton({
    class: "panel-handle",
    "aria-haspopup": "menu",
    "aria-label": name,
    "data-tip": () => tip(name(), undefined, t("panels.handleAbout")),
  }, h("span", { class: "panel-handle-icon", "aria-hidden": "true", html: icon(glyph) }),
  h("span", { class: "panel-handle-label", "aria-hidden": "true" }, label));
}

/** How a dragged handle moves its panel. Positions are client coordinates. */
export type HandleMotion = Pick<HandleDrag, "start" | "move" | "end">;

/** What a handle's drag does. */
export interface HandleDrag {
  /** Whether a drag may start now (a panel shown in a launcher or the overflow dock stays put). */
  canStart(): boolean;
  /** A press that may become a drag: a lazy drag starts loading its code. */
  prepare?(): void;
  start(x: number, y: number): void;
  move(x: number, y: number): void;
  /** `commit` is false when the drag was cancelled (Escape, or the pointer was taken away). */
  end(commit: boolean): void;
}

/**
 * A drag whose code loads on the first press: dragging a panel is rare, so its code and styles
 * stay out of the editor chunk. A press starts the fetch while the pointer travels the drag
 * threshold; anything the pointer does before the code arrives is replayed in order.
 */
export function lazyHandleDrag(canStart: () => boolean, load: () => Promise<HandleMotion>): HandleDrag {
  let drag: HandleMotion | undefined;
  let loading: Promise<void> | undefined;
  let queued: { start: [number, number]; move?: [number, number]; end?: boolean } | undefined;
  const flush = () => {
    const q = queued;
    if (!drag || !q) return;
    queued = undefined;
    drag.start(...q.start);
    if (q.move) drag.move(...q.move);
    if (q.end !== undefined) drag.end(q.end);
  };
  const prepare = () => {
    loading ??= load().then((loaded) => {
      drag = loaded;
      flush();
    }, () => {
      // Offline or a failed fetch: this drag is dropped, and the next press tries again.
      loading = undefined;
      queued = undefined;
    });
  };
  return {
    canStart,
    prepare,
    start(x, y) {
      if (drag) return drag.start(x, y);
      queued = { start: [x, y] };
      prepare();
    },
    move(x, y) {
      if (queued) queued.move = [x, y];
      else drag?.move(x, y);
    },
    end(commit) {
      if (queued) queued.end = commit;
      else drag?.end(commit);
    },
  };
}

/**
 * A press that moves past a few pixels drags; one that does not is the handle's click (its menu).
 * The click that follows a drag is swallowed, so dropping a panel never opens its menu.
 */
export function bindHandleDrag(handle: HTMLElement, drag: HandleDrag): { cancel(): void } {
  let press: { id: number; x: number; y: number; started: boolean } | undefined;
  let swallowClick = false;
  // A capturing listener on the handle runs before its other click listeners (the menu's), whenever they were added.
  handle.addEventListener("click", (ev) => {
    // Only the pointer's own click (a keyboard click has no detail) can end a drag.
    if (!swallowClick || ev.detail === 0) return;
    swallowClick = false;
    ev.preventDefault();
    ev.stopImmediatePropagation();
  }, { capture: true });
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== "Escape") return;
    ev.preventDefault();
    ev.stopPropagation();
    cancel(true);
  };
  const forgetClick = () => setTimeout(() => (swallowClick = false));
  const stop = (commit: boolean, held = false) => {
    const started = press?.started;
    press = undefined;
    handle.ownerDocument.removeEventListener("keydown", onKey, true);
    if (!started) return;
    drag.end(commit);
    // The click a release sends comes in the same task as the release. Cancelled with the button
    // still down, that release is still to come (WebKit then clicks the handle wherever it lands).
    if (held) handle.ownerDocument.addEventListener("pointerup", forgetClick, { once: true, capture: true });
    else forgetClick();
  };
  const cancel = (held = false) => {
    if (!press) return;
    const id = press.id;
    stop(false, held);
    if (handle.hasPointerCapture(id)) handle.releasePointerCapture(id);
  };
  handle.addEventListener("pointerdown", (ev) => {
    swallowClick = false;
    if (ev.button !== 0 || press || !drag.canStart()) return;
    press = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, started: false };
    // Captured from the start: a quick drag leaves the small handle before it counts as one.
    handle.setPointerCapture(ev.pointerId);
    drag.prepare?.();
  });
  handle.addEventListener("pointermove", (ev) => {
    if (press?.id !== ev.pointerId) return;
    if (!press.started) {
      const threshold = ev.pointerType === "mouse" ? 4 : 8;
      if (Math.hypot(ev.clientX - press.x, ev.clientY - press.y) < threshold) return;
      press.started = true;
      swallowClick = true;
      handle.ownerDocument.addEventListener("keydown", onKey, true);
      drag.start(press.x, press.y);
    }
    ev.preventDefault();
    drag.move(ev.clientX, ev.clientY);
  });
  handle.addEventListener("pointerup", (ev) => {
    if (press?.id === ev.pointerId) stop(true);
  });
  for (const type of ["pointercancel", "lostpointercapture"] as const) {
    handle.addEventListener(type, (ev) => {
      if (press?.id === ev.pointerId) stop(false);
    });
  }
  return { cancel };
}

// ---------------------------------------------------------------- window

export type ResizeEdge = "left" | "right" | "top" | "bottom";
type Axis = "width" | "height";

/** The edges a window resizes from: those facing away from its dock (Layers on the right: left and bottom). */
export function freeEdges(dock: Dock): ResizeEdge[] {
  switch (dock) {
    case "right": return ["left", "bottom"];
    case "left": return ["right", "bottom"];
    // At the top or bottom a window sits at the right end of its row: it grows left and away from its edge.
    case "top": return ["left", "bottom"];
    case "bottom": return ["left", "top"];
  }
}

const AXIS: Record<ResizeEdge, Axis> = { left: "width", right: "width", top: "height", bottom: "height" };
const SIZE_VAR: Record<Axis, string> = { width: "--pixiful-panel-width", height: "--pixiful-panel-height" };

export interface PanelWindowOptions {
  /** The element's id. */
  id: string;
  /** The panel's id: preferences are kept under it. */
  panel: string;
  label: Text;
  /** Buttons at the end of the header. The handle takes the header's start. */
  actions: HTMLElement[];
  content: HTMLElement[];
  /**
   * The axes the person may resize (both by default). The width's limits are the window's CSS
   * min-width and max-width; the height's are `minimumHeight` and the room the layout gives it.
   */
  resize?: { width?: boolean; height?: boolean };
  /** The smallest useful height. Defaults to the header's. */
  minimumHeight?: () => number;
}

export interface PanelWindow {
  element: HTMLElement;
  /** Puts the panel's handle at the start of the header, in place of its plain title. */
  attachHandle(handle: HTMLElement): void;
  /** Shows the edges that face away from the current dock and writes the separators' values. */
  syncResizeHandle(): void;
  /** Whether the person has resized the window. */
  sized(): boolean;
  /** Back to the default size, and forgets the saved one. */
  resetSize(): void;
}

/** A window panel: a header with the panel's handle, its content, and resize edges. */
export function createPanelWindow(t: T, options: PanelWindowOptions): PanelWindow {
  const { id, panel, label, actions, content, resize = {}, minimumHeight } = options;
  const axes: Axis[] = (["width", "height"] as const).filter((axis) => resize[axis] ?? true);
  const title = h("h2", {}, label);
  const header = h("header", {}, title, ...actions);
  const element = h("aside", { id, class: "float panel", "aria-label": label, hidden: true }, header, content);

  const limits = (axis: Axis) => {
    const style = getComputedStyle(element);
    if (axis === "width") {
      return { min: Math.ceil(parseFloat(style.minWidth)) || 0, max: Math.floor(parseFloat(style.maxWidth)) || Infinity };
    }
    const max = parseFloat(style.maxHeight);
    return { min: Math.ceil(minimumHeight?.() ?? header.offsetHeight), max: Number.isFinite(max) ? Math.floor(max) : Infinity };
  };
  const current = (axis: Axis) => axis === "width" ? element.offsetWidth : element.offsetHeight;
  const saved = readPanelPrefs(panel);
  const sizes: Partial<Record<Axis, number>> = {};
  for (const axis of axes) {
    const value = saved[axis];
    if (value) {
      sizes[axis] = value;
      element.style.setProperty(SIZE_VAR[axis], `${value}px`);
    }
  }

  const separators = new Map<ResizeEdge, HTMLElement>();
  const edges = (["left", "right", "top", "bottom"] as const).filter((edge) => axes.includes(AXIS[edge]));
  for (const edge of edges) {
    const axis = AXIS[edge];
    const separator = h("div", {
      class: "panel-resize",
      role: "separator",
      tabindex: 0,
      "data-edge": edge,
      "aria-label": () => t(axis === "width" ? "panels.width" : "panels.height", { panel: read(label) }),
      "aria-controls": id,
      // A vertical line resizes the width; a horizontal one the height.
      "aria-orientation": axis === "width" ? "vertical" : "horizontal",
      "data-tip": () => t("panels.resize", { panel: read(label) }),
      // A focusable separator needs its value from the start: the stylesheet's defaults for the width
      // (minimum, maximum and preferred); the first layout pass writes the measured ones.
      "aria-valuemin": axis === "width" ? 132 : 0,
      "aria-valuemax": axis === "width" ? 480 : 0,
      "aria-valuenow": axis === "width" ? 208 : 0,
    });
    separators.set(edge, separator);
    element.append(separator);
  }
  // Corners resize both axes for a pointer; the keyboard uses the two edges.
  const corners = axes.length === 2
    ? (["top-left", "top-right", "bottom-left", "bottom-right"] as const).map((corner) => {
      const node = h("div", { class: "panel-resize-corner", "data-edge": corner, "aria-hidden": "true" });
      element.append(node);
      return node;
    })
    : [];

  const writeValue = (axis: Axis, value: number, bounds = limits(axis)) => {
    for (const [edge, separator] of separators) {
      if (AXIS[edge] !== axis) continue;
      setAttr(separator, "aria-valuemin", String(bounds.min));
      setAttr(separator, "aria-valuemax", String(Number.isFinite(bounds.max) ? bounds.max : value));
      setAttr(separator, "aria-valuenow", String(value));
    }
  };
  const setSize = (axis: Axis, value: number, bounds = limits(axis)) => {
    const next = Math.round(Math.min(bounds.max, Math.max(bounds.min, value)));
    sizes[axis] = next;
    element.style.setProperty(SIZE_VAR[axis], `${next}px`);
    writeValue(axis, next, bounds);
  };
  const save = (axis: Axis) => writePanelPrefs(panel, { [axis]: sizes[axis] });
  const resetAxis = (axis: Axis) => {
    delete sizes[axis];
    element.style.removeProperty(SIZE_VAR[axis]);
    writePanelPrefs(panel, { [axis]: undefined });
  };

  const syncResizeHandle = () => {
    const dock = (element.dataset.dockEdge as Dock | undefined) ?? "right";
    const free = freeEdges(dock).filter((edge) => separators.has(edge));
    setAttr(element, "data-resize-edges", free.join(" ") || null);
    if (!element.offsetWidth) return;
    for (const axis of axes) {
      const bounds = limits(axis);
      writeValue(axis, Math.min(bounds.max, Math.max(bounds.min, current(axis))), bounds);
    }
  };

  // Pointer resizing: from an edge (one axis) or a corner (both).
  let drag: { pointerId: number; node: HTMLElement; edges: ResizeEdge[]; x: number; y: number; start: Record<Axis, number>; scale: number } | undefined;
  const begin = (ev: PointerEvent, node: HTMLElement, dragEdges: ResizeEdge[]) => {
    if (ev.button !== 0 || drag) return;
    ev.preventDefault();
    const box = element.getBoundingClientRect();
    drag = {
      pointerId: ev.pointerId, node, edges: dragEdges, x: ev.clientX, y: ev.clientY,
      start: { width: element.offsetWidth, height: element.offsetHeight },
      // A panel shown scaled (a launcher popover as it opens) moves in layout pixels.
      scale: box.width / element.offsetWidth || 1,
    };
    node.setPointerCapture(ev.pointerId);
    if (node.tabIndex >= 0) node.focus({ preventScroll: true });
    node.classList.add("resizing");
    element.toggleAttribute("data-resizing", true);
  };
  const follow = (ev: PointerEvent) => {
    if (drag?.pointerId !== ev.pointerId || !element.offsetWidth) return;
    const dx = (ev.clientX - drag.x) / drag.scale;
    const dy = (ev.clientY - drag.y) / drag.scale;
    for (const edge of drag.edges) {
      const axis = AXIS[edge];
      const delta = edge === "left" ? -dx : edge === "right" ? dx : edge === "top" ? -dy : dy;
      setSize(axis, drag.start[axis] + delta);
    }
  };
  const finish = (ev: PointerEvent) => {
    if (drag?.pointerId !== ev.pointerId) return;
    const { node, edges: done } = drag;
    drag = undefined;
    node.classList.remove("resizing");
    element.toggleAttribute("data-resizing", false);
    for (const axis of new Set(done.map((edge) => AXIS[edge]))) if (sizes[axis] !== undefined) save(axis);
  };
  const bindPointer = (node: HTMLElement, dragEdges: () => ResizeEdge[]) => {
    node.addEventListener("pointerdown", (ev) => begin(ev, node, dragEdges()));
    node.addEventListener("pointermove", follow);
    node.addEventListener("lostpointercapture", finish);
  };
  for (const [edge, separator] of separators) {
    bindPointer(separator, () => [edge]);
    // A double click goes back to the default for that axis (the width that fits the content).
    separator.addEventListener("dblclick", () => resetAxis(AXIS[edge]));
    separator.addEventListener("keydown", (ev) => {
      const axis = AXIS[edge];
      const bounds = limits(axis);
      // An arrow toward the outside of the edge grows the window.
      const grow: Record<ResizeEdge, string> = { left: "ArrowLeft", right: "ArrowRight", top: "ArrowUp", bottom: "ArrowDown" };
      const shrink: Record<ResizeEdge, string> = { left: "ArrowRight", right: "ArrowLeft", top: "ArrowDown", bottom: "ArrowUp" };
      let value: number;
      if (ev.key === grow[edge]) value = current(axis) + 16;
      else if (ev.key === shrink[edge]) value = current(axis) - 16;
      else if (ev.key === "Home") value = bounds.min;
      else if (ev.key === "End" && Number.isFinite(bounds.max)) value = bounds.max;
      else return;
      ev.preventDefault();
      ev.stopPropagation();
      setSize(axis, value, bounds);
      save(axis);
    });
  }
  for (const corner of corners) {
    bindPointer(corner, () => corner.dataset.edge!.split("-") as ResizeEdge[]);
    corner.addEventListener("dblclick", () => axes.forEach(resetAxis));
  }

  return {
    element,
    attachHandle(handle) {
      title.replaceChildren(handle);
    },
    syncResizeHandle,
    sized: () => axes.some((axis) => sizes[axis] !== undefined),
    resetSize() {
      axes.forEach(resetAxis);
    },
  };
}
