/**
 * The zoom and status bar, the View menu's zoom and background items, and the grid toggle.
 */
import { h } from "./dom.js";
import { icon } from "./icons.js";
import type { MenuItem } from "./menu.js";
import { zoomLabel } from "./workspace-shared.js";
import type { Workspace } from "./workspace.js";
import * as Layout from "./layout.js";

export function renderStatus(ws: Workspace): void {
  const z = zoomLabel(ws.viewport.cssZoom);
  // Fit is offered only when the view is not already fitted.
  const adjusted = !ws.hostChrome?.fitLabel && ws.viewport.getView().userAdjusted;
  const fitChanged = ws.els.fit.hidden === adjusted;
  if (fitChanged) {
    if (!adjusted && ws.root.activeElement === ws.els.fit) ws.els.zoom.focus();
    ws.els.fit.hidden = !adjusted;
  }
  const e = ws.els;
  e.zoomLabel.textContent = z;
  e.paletteZoomLabel.textContent = z;
  e.zoom.setAttribute("aria-label", `Zoom: ${z}`);
  e.paletteZoom.setAttribute("aria-label", `Zoom: ${z}`);
  if (fitChanged) Layout.requestLayout(ws, { refit: !adjusted });
  renderCoords(ws);
}

/** The pointer position shows only while rulers are on (precision work); otherwise the bar stays quiet. */
export function renderCoords(ws: Workspace): void {
  const c = ws.els.coords;
  const on = ws.viewport.showRulers;
  if (c.hidden === on) {
    c.hidden = !on;
    Layout.requestLayout(ws);
  }
  if (!on) return;
  const h = ws.editor.hover;
  const doc = ws.editor.doc;
  const inside = h && h.x >= 0 && h.y >= 0 && h.x < doc.width && h.y < doc.height;
  c.textContent = inside ? `${h.x}, ${h.y}` : `${doc.width} × ${doc.height}`;
}

export function zoomItems(ws: Workspace): MenuItem[] {
  const v = ws.viewport;
  return [
    { label: "Zoom in", icon: "plus", kbd: "+", run: () => v.zoomStep(1) },
    { label: "Zoom out", icon: "minus", kbd: "−", run: () => v.zoomStep(-1) },
    "sep",
    { label: ws.hostChrome?.fitLabel || "Fit", icon: "fit", kbd: "0", run: () => v.fit() },
    { label: "Fit to whole pixels", icon: "wholePixels", run: () => {
      v.fit("whole-pixels");
      if (v.getView().zoom < 1) ws.notify("Whole pixels need more room. Showing the full artwork.");
      else announceZoom(ws);
    } },
    { label: "Actual size (1×)", icon: "actualSize", kbd: "1", run: () => v.actualSize() },
  ];
}

export function backgroundItems(ws: Workspace): MenuItem[] {
  const mode = ws.app.dataset.canvasBackdrop ?? "theme";
  return [
    { label: "Match theme", icon: "theme", checked: mode === "theme", run: () => setBackdrop(ws, "theme") },
    { label: "Light", icon: "sun", checked: mode === "light", run: () => setBackdrop(ws, "light") },
    { label: "Dark", icon: "moon", checked: mode === "dark", run: () => setBackdrop(ws, "dark") },
  ];
}

export function announceZoom(ws: Workspace): void {
  ws.announce(`Zoom ${zoomLabel(ws.viewport.cssZoom)}`);
}

export function toggleGrid(ws: Workspace): void {
  ws.viewport.grid = !ws.viewport.grid;
  ws.viewport.request();
  if (ws.viewport.grid && !ws.viewport.pixelGridReadable) ws.notify("Zoom in to see the pixel grid");
  else ws.announce(ws.viewport.grid ? "Pixel grid on" : "Pixel grid off");
}

/** Changes only this editor instance's transparency backdrop; artwork, history and saves are untouched. */
export function setBackdrop(ws: Workspace, mode: "theme" | "light" | "dark"): void {
  ws.app.dataset.canvasBackdrop = mode;
  ws.viewport.request();
  ws.announce(`Canvas background ${mode === "theme" ? "follows the theme" : mode}`);
}

export function focusZoomControl(ws: Workspace): void {
  const { zoom, paletteZoom, well } = ws.els;
  const target = [zoom, paletteZoom, ws.app.hasAttribute("data-zoom-in-colors") ? well : null].find((button) => button?.offsetWidth);
  if (target) target.focus({ preventScroll: true });
  else ws.focus();
}
