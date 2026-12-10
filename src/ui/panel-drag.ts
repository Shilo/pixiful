/**
 * Dragging a panel by its handle: the panel follows the pointer, each edge it can dock to shows as a
 * drop zone, and letting go docks it to the nearest one. The layout then places it as usual, so a
 * moved panel still never overlaps the other controls. The panel's menu offers the same moves.
 *
 * Loaded lazily: Workspace.registerPanel wraps it in `lazyHandleDrag` (panel-window.ts), which
 * fetches this chunk on the first press of any handle and replays the pointer once it arrives.
 * It saves about 1 KiB gzip of the editor chunk (the chunk itself is about 1.6 KiB gzip). To load
 * it eagerly instead: import `panelDrag` statically in workspace.ts and pass
 * `{ canStart, ...panelDrag(this, panel, kit) }` to `bindHandleDrag` in place of `lazyHandleDrag`;
 * the kit and `adoptDragStyles` keep working unchanged (or move DRAG_STYLES back into styles.ts).
 * Eager, the editor chunk measured 118.85 KiB, still inside its 121 KiB target
 * (docs/performance/performance-budget.md).
 */
import type { Box } from "./fit.js";
import type { Dock } from "./dock.js";
import type { HandleMotion } from "./panel-window.js";
import type { PanelRegistration } from "./panels.js";
import type { Workspace } from "./workspace.js";

/**
 * What the drag needs from the editor. It is passed in rather than imported, so this chunk carries
 * only the drag and the editor chunk stays whole (an import would split shared modules out of it).
 */
export interface PanelDragKit {
  /** The area panels dock within, in the app's coordinates (layout.ts chromeBounds). */
  bounds(): Box;
  closePopovers(): void;
  /** Fits the artwork around the panels again (layout.ts refitChrome). */
  refit(): void;
}

/** Dragging a panel: it lifts and follows the pointer; each edge it can dock to shows as a zone. */
const DRAG_STYLES = /* css */ `
.float[data-dragging] {
  z-index: 30; cursor: grabbing; opacity: 0.94; pointer-events: none;
  box-shadow: 0 18px 48px rgb(0 0 0 / 0.28), 0 0 0 1px var(--pixiful-border);
}
.app[data-panel-dragging], .app[data-panel-dragging] * { cursor: grabbing !important; user-select: none; }
.dock-zone {
  position: absolute; z-index: 29; pointer-events: none; box-sizing: border-box;
  border-radius: var(--pixiful-r-panel);
  border: 1.5px dashed color-mix(in srgb, var(--pixiful-accent) 45%, transparent);
  background: color-mix(in srgb, var(--pixiful-accent) 6%, transparent);
  transition: background-color 120ms var(--pixiful-ease), border-color 120ms var(--pixiful-ease);
}
.dock-zone[data-active] { border-style: solid; border-color: var(--pixiful-accent); background: var(--pixiful-accent-tint); }
`;

let sheet: CSSStyleSheet | undefined;

/** Adds the drag's styles to an editor (once), as the shared sheet is added (workspace-shared.ts adoptStyles). */
function adoptDragStyles(root: ShadowRoot): void {
  try {
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(DRAG_STYLES);
    }
    if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  } catch {
    if (root.querySelector("style[data-panel-drag]")) return;
    const fallback = document.createElement("style");
    fallback.dataset.panelDrag = "";
    fallback.textContent = DRAG_STYLES;
    root.append(fallback);
  }
}

/** How far a point is from a box (0 inside it). */
function distance(box: Box, x: number, y: number): number {
  return Math.hypot(Math.max(box.x0 - x, 0, x - box.x1), Math.max(box.y0 - y, 0, y - box.y1));
}

/** The region an edge's drop zone covers, in the app's coordinates, for a panel of this size. */
export function dropZone(bounds: Box, dock: Dock, width: number, height: number): Box {
  const mid = (bounds.x0 + bounds.x1) / 2;
  switch (dock) {
    case "left": return { x0: bounds.x0, y0: bounds.y0, x1: Math.min(bounds.x1, bounds.x0 + width), y1: bounds.y1 };
    case "right": return { x0: Math.max(bounds.x0, bounds.x1 - width), y0: bounds.y0, x1: bounds.x1, y1: bounds.y1 };
    case "top": return { x0: Math.max(bounds.x0, mid - width / 2), y0: bounds.y0, x1: Math.min(bounds.x1, mid + width / 2), y1: Math.min(bounds.y1, bounds.y0 + height) };
    case "bottom": return { x0: Math.max(bounds.x0, mid - width / 2), y0: Math.max(bounds.y0, bounds.y1 - height), x1: Math.min(bounds.x1, mid + width / 2), y1: bounds.y1 };
  }
}

/** The dock whose zone is nearest the point; the current dock wins a tie. */
export function nearestDock(zones: ReadonlyMap<Dock, Box>, current: Dock, x: number, y: number): Dock {
  let best = current;
  let bestDistance = zones.has(current) ? distance(zones.get(current)!, x, y) : Infinity;
  for (const [dock, box] of zones) {
    const d = distance(box, x, y);
    if (d < bestDistance) {
      best = dock;
      bestDistance = d;
    }
  }
  return best;
}

/** Whether the panel may be dragged is decided before this loads (Workspace.registerPanel). */
export function panelDrag(ws: Workspace, panel: PanelRegistration, kit: PanelDragKit): HandleMotion {
  const element = panel.element!;
  adoptDragStyles(ws.root);
  let session: {
    origin: { x: number; y: number };
    app: DOMRect;
    scale: number;
    zones: Map<Dock, Box>;
    nodes: Map<Dock, HTMLElement>;
    target: Dock;
  } | undefined;
  const toApp = (x: number, y: number) => {
    const { app, scale } = session!;
    return { x: (x - app.left) / scale, y: (y - app.top) / scale };
  };
  return {
    start(x, y) {
      kit.closePopovers();
      const app = ws.app.getBoundingClientRect();
      const scale = app.width / ws.app.offsetWidth || 1;
      const bounds = kit.bounds();
      const zones = new Map<Dock, Box>();
      const nodes = new Map<Dock, HTMLElement>();
      for (const dock of ws.panelDocks(panel)) {
        // A bar (and Animate) turns to fit its edge: its zone is as thick as it is and as long.
        // A window keeps its shape, and at the top or bottom it sits at the right end of the row.
        const turns = panel.definition.kind !== "side";
        const thin = Math.min(element.offsetWidth, element.offsetHeight);
        const long = Math.max(element.offsetWidth, element.offsetHeight);
        const side = dock === "left" || dock === "right";
        let zone = turns
          ? dropZone(bounds, dock, side ? thin : long, side ? long : thin)
          : dropZone(bounds, dock, element.offsetWidth, element.offsetHeight);
        if (!turns && !side) zone = { ...zone, x0: Math.max(bounds.x0, bounds.x1 - (zone.x1 - zone.x0)), x1: bounds.x1 };
        zones.set(dock, zone);
        const node = document.createElement("div");
        node.className = "dock-zone";
        node.dataset.edge = dock;
        node.setAttribute("aria-hidden", "true");
        node.style.cssText = `left:${zone.x0}px;top:${zone.y0}px;width:${zone.x1 - zone.x0}px;height:${zone.y1 - zone.y0}px`;
        nodes.set(dock, node);
        ws.app.append(node);
      }
      session = { origin: { x, y }, app, scale, zones, nodes, target: ws.panelDock(panel) };
      ws.panelMoving = true;
      nodes.get(ws.panelDock(panel))?.setAttribute("data-active", "");
      element.toggleAttribute("data-dragging", true);
      ws.app.toggleAttribute("data-panel-dragging", true);
    },
    move(x, y) {
      if (!session) return;
      const { origin, scale, zones, nodes } = session;
      element.style.translate = `${(x - origin.x) / scale}px ${(y - origin.y) / scale}px`;
      const point = toApp(x, y);
      const target = nearestDock(zones, ws.panelDock(panel), point.x, point.y);
      if (target === session.target) return;
      nodes.get(session.target)?.removeAttribute("data-active");
      nodes.get(target)?.setAttribute("data-active", "");
      session.target = target;
    },
    end(commit) {
      if (!session) return;
      const { nodes, target, scale } = session;
      session = undefined;
      for (const node of nodes.values()) node.remove();
      ws.app.toggleAttribute("data-panel-dragging", false);
      // Settle from where it was let go to where it docks (or back home after a cancel).
      const before = element.getBoundingClientRect();
      element.style.removeProperty("translate");
      element.toggleAttribute("data-dragging", false);
      if (commit) ws.setPanelDock(panel.definition.id, target);
      const after = element.getBoundingClientRect();
      // The artwork fits around the panel once it rests (refitChrome waits while it moves).
      const settled = () => {
        ws.panelMoving = false;
        if (!ws.destroyed) kit.refit();
      };
      if (matchMedia("(prefers-reduced-motion: reduce)").matches || !after.width) return settled();
      const from = `${(before.left - after.left) / scale}px ${(before.top - after.top) / scale}px`;
      const motion = element.animate([{ translate: from }, { translate: "0px 0px" }], { duration: 200, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)" });
      motion.addEventListener("finish", settled);
      motion.addEventListener("cancel", settled);
    },
  };
}
