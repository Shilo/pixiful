/**
 * Measured chrome layout: observers, the layout request, docking of bars and panels, toast placement
 * and the artwork refit. layoutChrome stays a workspace method that callers go through.
 */
import { h, setAttr, setData, setProp, setStyle } from "./dom.js";
import { ANIMATE_PANEL, LAYERS_PANEL, PanelRegistration, movePanel, panelLabel, sidePanelLauncherDocks, type PanelSurface } from "./panels.js";
import { findSafeArea, fitScale, MIN_ART, type Box, type FitRoom } from "./fit.js";
import { placeToast } from "./toast.js";
import { dock, dockInOrder, dockInward, dockScrollable, heightAbove, heightAt, padded, type Dock } from "./dock.js";
import { TOOLS, popoverFocusables } from "./workspace-shared.js";
import * as Popovers from "./popovers.js";
import * as Status from "./status.js";
import * as LayersPanel from "./layers-panel.js";
import * as FramesPanel from "./frames-panel.js";
import * as Zen from "./zen.js";
import type { Workspace } from "./workspace.js";

export function observeChrome(ws: Workspace): void {
  // Any change in the host or in a floating group's size re-runs layout and,
  // while the view is still fitted, refits the artwork.
  // Layout resizes the floating groups. Doing that inside a callback that a group's own resize
  // triggered makes the browser report "ResizeObserver loop completed with undelivered
  // notifications" (a Save label change, for example). So only a change of the host box lays
  // out at once (before paint, so the host never sees a stale layout; the groups are deeper
  // and are delivered next). A group-only change, and the settle pass some engines need (WebKit
  // container queries on rotation), run in one coalesced frame.
  let frame = 0;
  let layoutNeeded = false;
  const pass = () => {
    LayersPanel.fitLayerPanelOnce(ws);
    // A resize the last pass caused (or one that left every group as that pass left it) has
    // nothing to lay out: the pass would measure the same chrome and write it back unchanged.
    // (The pass also writes the panel separators' values, so a panel that resized gets them.)
    if (ws.panelPopover || layoutSignature(ws) !== ws.layoutSignature) ws.layoutChrome();
  };
  const schedule = (layout: boolean) => {
    layoutNeeded ||= layout;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const needsLayout = layoutNeeded;
      layoutNeeded = false;
      if (needsLayout) pass();
      refitChrome(ws);
    });
  };
  ws.requestChromeFrame = () => schedule(true);
  const ro = new ResizeObserver((entries) => {
    if (entries.some((e) => e.target === ws.app)) {
      pass();
      refitChrome(ws);
    }
    schedule(true);
  });
  ro.observe(ws.app);
  ro.observe(ws.els.paletteZoom);

  // Observe the live set. A move can change only an element's position, which ResizeObserver misses.
  let groups = new Set<HTMLElement>();
  const attributes = ["style", "class", "hidden", "data-artwork-overlay"];
  const snapshots = new WeakMap<Node, string>();
  const snapshot = (el: Element) => JSON.stringify(attributes.map((name) => el.getAttribute(name)));
  const changes = new MutationObserver((records) => {
    if (records.some((record) => record.type === "childList") && syncGroups()) {
      ws.fittedChromeKey = "";
      schedule(true);
      return;
    }
    if (records.some((record) => record.attributeName === "data-artwork-overlay")) {
      ws.fittedChromeKey = "";
      schedule(true);
    }
    // Layout can clear reapplyable styles while measuring. Only react to the settled attributes.
    const changed = new Set(records.filter((record) => record.type === "attributes").map((record) => record.target as Element));
    for (const el of changed) {
      const current = snapshot(el);
      if (snapshots.get(el) !== current) schedule(false);
      snapshots.set(el, current);
    }
  });
  const syncGroups = () => {
    const next = new Set(floatingGroups(ws));
    if (next.size === groups.size && [...next].every((el) => groups.has(el))) return false;
    for (const el of groups) if (!next.has(el)) ro.unobserve(el);
    for (const el of next) if (!groups.has(el)) ro.observe(el);
    groups = next;
    changes.disconnect();
    changes.observe(ws.app, { childList: true });
    for (const el of groups) {
      snapshots.set(el, snapshot(el));
      changes.observe(el, { attributes: true, attributeFilter: attributes });
    }
    return true;
  };
  changes.observe(ws.app, { childList: true });
  syncGroups();
  const settled = (event: Event) => {
    if (groups.has(event.target as HTMLElement) && (event as TransitionEvent).propertyName !== "opacity") schedule(false);
  };
  ws.app.addEventListener("transitionend", settled);
  ws.app.addEventListener("animationend", settled);
  ws.disposers.push(() => {
    ws.app.removeEventListener("transitionend", settled);
    ws.app.removeEventListener("animationend", settled);
    changes.disconnect();
    ro.disconnect();
    cancelAnimationFrame(frame);
  });
}

export function refitChrome(ws: Workspace): void {
  ws.beforeRefit?.();
  // Never move the artwork under a pointer that is drawing or selecting (a selection shows its actions),
  // nor fit it around a panel that is being dragged or is still settling into its dock.
  if (ws.editor.stroking || ws.viewport.gestureActive || ws.panelMoving) {
    ws.refitPending = true;
    return;
  }
  ws.refitPending = false;
  if (ws.hostChrome?.timelineControls?.length) {
    // Editors embedded with persistent selectors keep the same artboard during edits and tool
    // changes. Refit when the host size or the persistent panel layout changes.
    const key = [
      ws.app.clientWidth, ws.app.clientHeight,
      ...ws.dockablePanels.flatMap(({ panel, surface: { element } }) => {
        const reserves = panel.definition.kind === "side" && element.hasAttribute("data-docked")
          && !element.hasAttribute("data-artwork-overlay");
        return [panel.enabled, panel.available, reserves ? element.offsetWidth : 0, reserves ? element.style.height : ""];
      }),
      ws.editor.doc.width, ws.editor.doc.height,
    ].join("/");
    // Same layout: keep the artboard, unless a persistent control has grown over it.
    if (key === ws.fittedChromeKey && ws.viewport.fitStillClear()) return;
    ws.fittedChromeKey = key;
  } else ws.fittedChromeKey = "";
  ws.viewport.refit();
}

export function chromeBounds(ws: Workspace): Box {
  const style = getComputedStyle(ws.app);
  const gap = Number.parseFloat(style.getPropertyValue("--pixiful-gap")) || 0;
  const edge = (side: string) => (Number.parseFloat(style.getPropertyValue("--pixiful-safe-" + side)) || 0) + gap;
  return { x0: edge("l"), y0: edge("t"), x1: ws.app.clientWidth - edge("r"), y1: ws.app.clientHeight - edge("b") };
}

/** At this width and below the chrome takes its phone layout (its own arrangement, and its own panel places). */
export const COMPACT_WIDTH = 640;

/** The gap between end bars and Quick actions: the ordinary group gutter; each end bar is its own capsule. */
export const END_BAR_GAP = 12;

/**
 * Puts each end bar against the right edge, the first outermost, and Quick actions left of them.
 * Each bar's offset is the widths of the bars to its right plus a gap each, so a new end bar
 * needs no layout code. A bar that is not shown takes no room.
 */
function placeEndBars(endBars: readonly HTMLElement[], quickActions: HTMLElement, moved: boolean): void {
  setStyle(quickActions, "--pixiful-end-drop", null);
  if (moved) setStyle(quickActions, "--pixiful-end-offset", null);
  let offset = 0;
  for (const bar of moved ? endBars : [...endBars, quickActions]) {
    setStyle(bar, "--pixiful-end-offset", offset ? `${offset}px` : null);
    if (bar.offsetWidth) offset += bar.offsetWidth + END_BAR_GAP;
  }
}

/** A touch dock keeps narrower side gutters (`--pixiful-rail-gutter`, styles.ts) than the other bars. */
function railBounds(ws: Workspace, bounds: Box): Box {
  const gutter = Number.parseFloat(getComputedStyle(ws.els.rail).getPropertyValue("--pixiful-rail-gutter"));
  if (Number.isNaN(gutter)) return bounds;
  const style = getComputedStyle(ws.app);
  const safe = (side: string) => Number.parseFloat(style.getPropertyValue("--pixiful-safe-" + side)) || 0;
  return { ...bounds, x0: safe("l") + gutter, x1: ws.app.clientWidth - safe("r") - gutter };
}

/**
 * The bars the person moved off their own edge, which the layout places along their edge. Each takes
 * its edge's shape. Phone and wide layouts keep separate choices (PanelRegistration.phone).
 */
export function movedBars(ws: Workspace, compact: boolean): PanelRegistration[] {
  for (const panel of ws.panels.values()) panel.phone = compact;
  return [...ws.panels.values()].filter((panel) => panel.moved);
}

/** Marks each bar with the shape and edge it is laid out with (styles.ts turns a moved bar). */
function orientBars(ws: Workspace, moved: readonly PanelRegistration[]): void {
  for (const panel of ws.panels.values()) {
    const { definition } = panel;
    if (definition.kind !== "toolbar" || !definition.bar) continue;
    const el = definition.bar.element;
    const isMoved = moved.includes(panel);
    const vertical = isMoved ? panel.vertical : !!definition.bar.vertical;
    setData(el, "orient", isMoved ? (vertical ? "vertical" : "horizontal") : undefined);
    setData(el, "dockEdge", isMoved ? panel.dock : undefined);
    if (el.getAttribute("role") === "toolbar") setAttr(el, "aria-orientation", vertical ? "vertical" : "horizontal");
  }
  setAttr(ws.els.quick, "aria-orientation", ws.els.palette.dataset.orient === "vertical" ? "vertical" : "horizontal");
  // Animate turns into a column on a side.
  const animate = ws.panels.get(ANIMATE_PANEL.id);
  const animateDock = animate && ws.panelDock(animate);
  const column = animateDock === "left" || animateDock === "right";
  setData(ws.els.frames, "orient", column ? "vertical" : undefined);
  setAttr(ws.els.frameList, "aria-orientation", column ? "vertical" : "horizontal");
}

export function floatingGroups(ws: Workspace): NodeListOf<HTMLElement> {
  return ws.app.querySelectorAll<HTMLElement>(":scope > .float");
}

/**
 * The rectangles of the floating groups. `visible` is what is on screen now.
 * `layout` also counts groups zen mode hides, which keep their docked places.
 * `artwork` is what the artwork fits around: in zen mode only the controls
 * that stay, measured as they rest, so a peek never moves the artwork.
 */
export function chromeRects(ws: Workspace, exclude?: ReadonlySet<HTMLElement>, use: "visible" | "layout" | "artwork" = "visible",
  list: Iterable<HTMLElement> = floatingGroups(ws)): Map<HTMLElement, Box> {
  const origin = ws.app.getBoundingClientRect();
  const groups = new Map<HTMLElement, Box>();
  const zen = ws.zenMode;
  const box = (r: DOMRect): Box => ({ x0: Math.floor(r.left - origin.left), y0: Math.floor(r.top - origin.top),
    x1: Math.ceil(r.right - origin.left), y1: Math.ceil(r.bottom - origin.top) });
  for (const el of list) {
    if (exclude?.has(el) || !el.offsetWidth || !el.offsetHeight || el.matches(".panel-chip:not([data-docked])")) continue;
    if (zen && use === "artwork" && !el.matches(Zen.ZEN_KEEP)) {
      // The side bars rest as their kept controls only.
      const kept = [...el.querySelectorAll<HTMLElement>(`:scope > :is(${Zen.ZEN_KEPT_CONTROLS})`)]
        .filter((child) => child.offsetWidth).map((child) => child.getBoundingClientRect());
      if (!kept.length || !el.matches(".bar.lead, .bar.quick-actions")) continue;
      const r = el.getBoundingClientRect();
      if (el.dataset.orient === "vertical") {
        // A bar moved to a side rests as a column of its kept controls.
        const pad = (r.width - kept[0]!.width) / 2;
        const top = Math.min(...kept.map((k) => k.top));
        groups.set(el, box(new DOMRect(r.left, top - pad, r.width, Math.max(...kept.map((k) => k.bottom)) - top + 2 * pad)));
        continue;
      }
      const pad = (r.height - kept[0]!.height) / 2;
      groups.set(el, box(new DOMRect(Math.min(...kept.map((k) => k.left)) - pad, r.top,
        Math.max(...kept.map((k) => k.right)) - Math.min(...kept.map((k) => k.left)) + 2 * pad, r.height)));
      continue;
    }
    if (!(zen && use === "layout") && getComputedStyle(el).visibility === "hidden") continue;
    groups.set(el, box(el.getBoundingClientRect()));
  }
  return groups;
}

export function artworkObstacles(ws: Workspace, groups: ReadonlyMap<HTMLElement, Box>, gap: number): Box[] {
  const obstacles: Box[] = [];
  for (const [element, rect] of groups) {
    if (!element.hasAttribute("data-artwork-overlay")) obstacles.push(padded(rect, gap));
  }
  return obstacles;
}

export function measureRoom(ws: Workspace): FitRoom {
  const gap = panelGap(ws);
  // An overlay that is not chrome but keeps the artwork clear while it shows (the AI result row) counts too.
  const groups = chromeRects(ws, undefined, "artwork", ws.app.querySelectorAll<HTMLElement>(":scope > .float, :scope > [data-reserve]"));
  return { bounds: chromeBounds(ws), obstacles: artworkObstacles(ws, groups, gap) };
}

export function panelGap(ws: Workspace): number {
  return Number.parseFloat(getComputedStyle(ws.app).getPropertyValue("--pixiful-panel-gap")) || 0;
}

export function syncPanelChip(ws: Workspace, surface: PanelSurface, chip: HTMLButtonElement, use: boolean): void {
  const panel = surface.element;
  const focused = ws.root.activeElement;
  panel.toggleAttribute("data-launcher", use);
  if (use && panel.contains(focused)) chip.focus({ preventScroll: true });
  if (!use && focused === chip) {
    const target = surface.focusTarget?.() ?? popoverFocusables(panel)[0];
    target?.focus({ preventScroll: true });
  }
}

export function restoreOverflow(ws: Workspace): void {
  for (const restore of ws.overflowRestores) restore();
  ws.overflowRestores.length = 0;
  setProp(ws.els.overflow, "hidden", true);
}

/** A host shorter than its controls uses a scrollable dock with the same live controls. */
export function useOverflow(ws: Workspace): void {
  const overflow = ws.els.overflow;
  for (const panel of ws.app.querySelectorAll<HTMLElement>(":scope > .float:not(.panel-chip, .dock-overflow)")) {
    if (!panel.offsetHeight) continue;
    ws.overflowRestores.push(movePanel(panel, overflow));
  }
  overflow.hidden = false;
}

export function openPanelChip(ws: Workspace, registration: PanelRegistration, surface: PanelSurface, chip: HTMLButtonElement): void {
  const panel = surface.element;
  const container = h("div", { class: "panel-chip-content", role: "dialog", "aria-label": () => panelLabel(ws.t, registration.definition) });
  // Keep the real controls, including their listeners and selection state.
  delete panel.dataset.launcher;
  delete panel.dataset.docked;
  panel.style.removeProperty("max-height");
  const restore = movePanel(panel, container);
  Popovers.openPopover(ws, chip, container, "panel");
  ws.panelPopover = { panel: registration, size: [ws.app.clientWidth, ws.app.clientHeight].join("/") };
  surface.focusTarget?.()?.focus({ preventScroll: true });
  if (registration.definition.id === LAYERS_PANEL.id) LayersPanel.queueLayerReveal(ws);
  const cleanup = ws.popoverCleanup;
  ws.popoverCleanup = () => {
    cleanup?.();
    restore();
    panel.dataset.launcher = "";
    ws.panelPopover = null;
  };
}

/** Resolve preferred docks against the rectangles actually occupying each lane. */
export function layoutPanels(ws: Workspace, compact: boolean, moved: readonly PanelRegistration[] = movedBars(ws, compact)): void {
  const { app, els: e } = ws;
  const movedElements = new Set(moved.map((panel) => panel.element!));
  const bounds = chromeBounds(ws);
  const mid = (bounds.x0 + bounds.x1) / 2;
  const gap = panelGap(ws);
  const visible = (el: HTMLElement) => !!(el.offsetWidth && el.offsetHeight);
  const size = (el: HTMLElement) => ({ width: el.offsetWidth, height: el.offsetHeight });
  const ctxBottom = compact && !app.classList.contains("ctx-top") && visible(e.options);
  const fixedGroups = chromeRects(ws, new Set([
    e.rail, e.palette, e.zoomBar, ...ws.dockablePanels.flatMap(({ surface, chip }) => [surface.element, chip]),
    ...(ctxBottom ? [e.options] : []), ...movedElements,
  ]), "layout");
  const fixed = Array.from(fixedGroups.values(), (rect) => padded(rect, gap));
  const fixedArtwork = artworkObstacles(ws, fixedGroups, gap);
  const { width, height } = ws.editor.doc;
  const minArt = MIN_ART * Math.min(width, height) / Math.max(width, height);
  const room: FitRoom = { bounds, obstacles: [] };
  const placed = new Map<HTMLElement, Box>();
  const panelMaxHeights = new Map<HTMLElement, number>();
  const add = (el: HTMLElement, box: Box | null) => {
    if (!box) return false;
    placed.set(el, box);
    room.obstacles.push(padded(box, gap));
    return true;
  };
  const bottom = (el: HTMLElement, y = bounds.y1, align = mid, max = bounds.x1 - bounds.x0, area = bounds) => {
    const dims = size(el);
    return dock({ ...room, bounds: area }, { ...dims, width: Math.min(dims.width, max) }, "bottom", align, y - dims.height);
  };
  const zoom = e.zoomBar;
  const fallbacks = ["tl-compact", "tools-collapsed", "short"];
  // Keep Animate's transport and host controls inline while standalone panels can use their launchers.
  const launcherCandidates = ws.dockablePanels.filter(({ panel, surface }) => visible(surface.element) && panel.canUseLauncher)
    .sort((a, b) => Number(a.panel.definition.kind === "animate") - Number(b.panel.definition.kind === "animate"));
  const animatePanel = ws.panels.get(ANIMATE_PANEL.id)!;
  const animateChip = animatePanel.chip!;
  const animateDock = ws.panelDock(animatePanel);
  let feasible = false;
  let foldZoom = false;
  for (let i = 0; i <= fallbacks.length + launcherCandidates.length; i++) {
    const variant = fallbacks.slice(0, i);
    const chips = launcherCandidates.slice(0, Math.max(0, i - fallbacks.length)).map(({ chip }) => chip);
    placed.clear();
    panelMaxHeights.clear();
    room.obstacles = [...fixed];
    app.classList.toggle("rail-2col", false);
    for (const cls of fallbacks) app.classList.toggle(cls, variant.includes(cls));
    const toolsSmall = variant.includes("tools-collapsed");
    const colorsSmall = variant.includes("short");
    if (e.frames.scrollWidth > e.frames.clientWidth + 1) app.classList.toggle("tl-compact", true);
    // A moved bar is placed along its own edge below, not in its default place.
    const palette = visible(e.palette) && !movedElements.has(e.palette);
    const rail = visible(e.rail) && !movedElements.has(e.rail);
    const zoomHere = visible(zoom) && !movedElements.has(zoom);
    // Animate placed at the top docks there after the bottom rows; at the bottom it shares a row with Colors.
    const animateTop = animateDock === "top" && visible(e.frames);
    const animateSide = (animateDock === "left" || animateDock === "right") && visible(e.frames);
    const animate = visible(e.frames) && !animateTop && !animateSide;
    // Launchers are measured even before they take the place of a docked panel.
    const frames = chips.includes(animateChip) ? animateChip : e.frames;
    let ok = true;
    let y = bounds.y1;
    if (rail && !compact && !toolsSmall) {
      let at = dock(room, size(e.rail), "left", app.clientHeight / 2);
      for (let cols = 2; !at && cols <= 4; cols++) {
        app.classList.add("rail-2col");
        app.style.setProperty("--pixiful-rail-cols", String(cols));
        at = dock(room, size(e.rail), "left", app.clientHeight / 2);
      }
      ok = add(e.rail, at);
    }
    if (rail && compact && !toolsSmall && e.rail.offsetHeight > e.rail.querySelector<HTMLElement>("button[data-tool]")!.offsetHeight + 24) ok = false;
    // Touch tools never shrink below 44 px (styles.ts), so a dock wider than its row collapses instead of scrolling.
    if (rail && compact && !toolsSmall && e.rail.scrollWidth > e.rail.clientWidth + 1) ok = false;
    let tw = size(frames);
    let pw = size(e.palette);
    let shared = false;
    if (animate && palette && (!compact || colorsSmall)) {
      const separation = compact ? gap : 12;
      const h = Math.max(tw.height, pw.height);
      const pair = { width: pw.width + separation + tw.width, height: h };
      setData(zoom, "density", "compact");
      const leftInset = toolsSmall && rail ? e.rail.offsetWidth + gap : 0;
      const rightInset = visible(zoom) ? zoom.offsetWidth + gap : 0;
      const withNeighbors = { ...room, bounds: { ...bounds, x0: bounds.x0 + leftInset, x1: bounds.x1 - rightInset } };
      let group = (frames === animateChip && dock(withNeighbors, pair, "bottom", mid))
        || dock(room, pair, "bottom", mid);
      if (!group && !compact && frames === e.frames && app.clientHeight < app.clientWidth / 2) {
        // On a short landscape host, keep a row clear for the artwork by
        // compacting the timeline and letting the swatch strip scroll.
        const wasCompact = app.classList.contains("tl-compact");
        app.classList.add("tl-compact");
        tw = size(frames);
        const width = Math.min(pw.width, bounds.x1 - bounds.x0 - separation - tw.width);
        if (width >= pw.width * 0.7) {
          group = dock(room, { width: width + separation + tw.width, height: Math.max(tw.height, pw.height) }, "bottom", mid);
          if (group) pw = { ...pw, width };
        }
        if (!group && !wasCompact) app.classList.remove("tl-compact");
      }
      if (group) {
        add(e.palette, { x0: group.x0, x1: group.x0 + pw.width, y0: group.y1 - pw.height, y1: group.y1 });
        add(frames, { x0: group.x1 - tw.width, x1: group.x1, y0: group.y1 - tw.height, y1: group.y1 });
        y = group.y0 - gap;
        shared = true;
      }
    }
    if (!shared) {
      if (animate) {
        const t = bottom(frames);
        ok = add(frames, t) && ok;
        if (t) y = t.y0 - gap;
      }
      if (palette) {
        const reserve = toolsSmall && rail ? size(e.rail).width + gap : 0;
        const max = bounds.x1 - bounds.x0 - reserve;
        const at = bottom(e.palette, y, mid + reserve / 2, max);
        ok = add(e.palette, at) && ok;
        if (at && !reserve) y = at.y0 - gap;
      }
    }
    if (rail && (compact || toolsSmall)) {
      const align = toolsSmall ? bounds.x0 + e.rail.offsetWidth / 2 : mid;
      const area = toolsSmall ? bounds : railBounds(ws, bounds);
      const at = bottom(e.rail, y, align, area.x1 - area.x0, area) ?? (toolsSmall ? bottom(e.rail, bounds.y1, align) : null);
      ok = add(e.rail, at) && ok;
      if (at) y = at.y0 - gap;
    }
    if (ctxBottom) {
      const dims = size(e.options);
      // Ask for the clipped width only when the content overflows: a bar at its max-width (the
      // AI prompt fills the free width) otherwise asked 1 px more than the row it fills.
      const clipped = e.options.scrollWidth > e.options.clientWidth + 1;
      const width = clipped ? Math.max(dims.width, e.options.scrollWidth + 2) : dims.width;
      // A running AI job and its waiting results are never folded into the launcher: with no free row the bar sits above the stack anyway.
      const at = dock(room, { ...dims, width }, "bottom", mid, y - dims.height)
        ?? (app.classList.contains("ai-hold") ? { x0: mid - dims.width / 2, x1: mid + dims.width / 2, y0: y - dims.height, y1: y } : null);
      add(e.options, at);
    }
    foldZoom = false;
    if (zoomHere) {
      let at: Box | null = null;
      const height = zoom.offsetHeight;
      const bottomPanels = [e.palette, frames, e.options, ...(compact || toolsSmall ? [e.rail] : [])];
      const nextRow = Math.max(-Infinity, ...bottomPanels
        .map((el) => placed.get(el)?.y1 ?? Infinity)
        .filter((edge) => edge <= bounds.y1 - height));
      // Zoom can share either bottom row. Failure to fit both sends it to Colors.
      for (const edge of [bounds.y1, nextRow]) {
        if (edge - height < bounds.y0) continue;
        for (const density of ["full", "no-coords", "no-fit", "compact"]) {
          setData(zoom, "density", density);
          const width = Math.ceil(zoom.getBoundingClientRect().width);
          at = dock(room, { width, height }, "bottom", bounds.x1, edge - height);
          if (at) break;
        }
        if (at) break;
      }
      const paletteBox = placed.get(e.palette);
      if (at) add(zoom, at);
      else if (paletteBox) {
        // Measured out of the flow, as at the start of the pass.
        e.paletteZoom.style.position = "absolute";
        e.paletteZoom.hidden = false;
        const paletteMin = e.palette.offsetWidth - e.quick.offsetWidth + e.paletteZoom.offsetWidth + 2;
        foldZoom = paletteMin <= paletteBox.x1 - paletteBox.x0;
        if (!foldZoom) {
          // A palette with few swatches can grow on its own row to fit the button.
          const obstacles = fixed.concat([...placed]
            .filter(([panel]) => panel !== e.palette)
            .map(([, rect]) => padded(rect, gap)));
          const expanded = dock({ bounds, obstacles }, { width: paletteMin, height: paletteBox.y1 - paletteBox.y0 },
            "bottom", (paletteBox.x0 + paletteBox.x1) / 2, paletteBox.y0);
          if (expanded) {
            room.obstacles = obstacles;
            foldZoom = add(e.palette, expanded);
          }
        }
      }
    }
    // Moved bars, each along its edge: past the groups already docked there, centered on the edge.
    for (const panel of moved) {
      const el = panel.element!;
      if (!visible(el)) continue;
      if (el === zoom) setData(zoom, "density", panel.vertical ? "no-coords" : "full");
      const side = panel.dock === "left" || panel.dock === "right";
      // Whole pixels up: a width rounded down would cut the last letter of a name off.
      // (Measured unscaled, as offsetWidth is, when the host scales the editor.)
      const r = el.getBoundingClientRect();
      const scale = app.getBoundingClientRect().width / app.offsetWidth || 1;
      const exact = { width: Math.ceil(r.width / scale - 0.01), height: Math.ceil(r.height / scale - 0.01) };
      ok = add(el, dockInward(room, exact, panel.dock, side ? (bounds.y0 + bounds.y1) / 2 : mid)) && ok;
    }
    if (animateTop || animateSide) {
      // Below the top bars when the top row has no room for the strip; on a side, a column down its middle.
      const at = dockInward(room, size(frames), animateDock, animateSide ? (bounds.y0 + bounds.y1) / 2 : mid);
      ok = add(frames, at) && ok;
    }
    // Zen mode reveals Animate from the edge it docks on away from the bottom, and from its shape otherwise.
    const animateEdge = animateTop || animateSide ? animateDock : undefined;
    setData(e.frames, "dockEdge", animateEdge);
    setData(animateChip, "dockEdge", animateEdge);
    // A column docked down a side (the tool rail, or a bar moved there) keeps a side panel on that side beside it.
    const besideColumns = (edge: Dock, width: number): number | undefined => {
      let at: number | undefined;
      for (const box of placed.values()) {
        if (box.y1 - box.y0 <= box.x1 - box.x0) continue;
        if (edge === "left" && box.x0 <= bounds.x0 + (bounds.x1 - bounds.x0) / 3) at = Math.max(at ?? -Infinity, box.x1 + gap);
        if (edge === "right" && box.x1 >= bounds.x1 - (bounds.x1 - bounds.x0) / 3) at = Math.min(at ?? Infinity, box.x0 - gap - width);
      }
      return at;
    };
    for (const { panel, surface, chip } of ws.dockablePanels) {
      if (panel.definition.kind !== "side" || !visible(surface.element)) continue;
      const edge = ws.panelDock(panel);
      if (chips.includes(chip)) {
        // A launcher stays on a side: a panel docked at the top or bottom keeps its launcher on the right.
        ok = add(chip, dockInOrder(room, size(chip), sidePanelLauncherDocks(bounds, edge === "left" ? "left" : "right"))) && ok;
        continue;
      }
      const dims = size(surface.element);
      const minimum = surface.minimumHeight?.() ?? dims.height;
      let docked: { rect: Box; maxHeight: number } | null;
      if (edge === "top" || edge === "bottom") {
        // At the right end of its row (past the rows already docked there), growing away from its edge.
        const width = Math.min(dims.width, bounds.x1 - bounds.x0);
        const anchor = dockInward(room, { width, height: minimum }, edge, bounds.x1);
        const maxHeight = !anchor ? 0 : edge === "top"
          ? heightAt(room, width, anchor.x0, anchor.y0) : heightAbove(room, width, anchor.x0, anchor.y1);
        const h = Math.min(maxHeight, Math.max(minimum, dims.height));
        docked = anchor && { rect: edge === "top" ? { ...anchor, y1: anchor.y0 + h } : { ...anchor, y0: anchor.y1 - h }, maxHeight };
      } else {
        docked = dockScrollable(room, dims, minimum, surface.align?.(bounds) ?? bounds.y0, edge,
          besideColumns(edge, Math.min(dims.width, bounds.x1 - bounds.x0)));
      }
      if (docked) panelMaxHeights.set(surface.element, docked.maxHeight);
      // Side panels live in their side's lane whatever their shape (zen mode reveals them from there,
      // and their resize edges face away from it). It is never cleared: only the groups on screen are read.
      setData(surface.element, "dockEdge", edge);
      ok = add(surface.element, docked?.rect ?? null) && ok;
    }
    feasible = ok;
    if (!ok) continue;
    const area = findSafeArea({ bounds, obstacles: fixedArtwork.concat(artworkObstacles(ws, placed, gap)) });
    if (area && fitScale(area, width, height) * Math.min(width, height) >= minArt) break;
  }

  const selectionNeedsDock = ctxBottom && !placed.has(e.options);
  const overflow = !feasible || (selectionNeedsDock && !visible(e.quickOptions) && !visible(e.optionsMore));
  // In the scrollable dock or a palette too narrow for its button, use the Colors sheet.
  const zoomInColorsSheet = visible(zoom) && visible(e.palette) && (overflow || (!placed.has(zoom) && !foldZoom));
  app.toggleAttribute("data-zoom-in-colors", zoomInColorsSheet);
  setProp(zoom, "hidden", overflow || !placed.has(zoom));
  setProp(e.paletteZoom, "hidden", overflow || !foldZoom);
  e.paletteZoom.style.removeProperty("position");
  // Groups whose docking does not change their size kept it while measuring: undock those not placed.
  for (const panel of floatingGroups(ws)) if (overflow || !placed.has(panel)) delete panel.dataset.docked;
  if (overflow) {
    useOverflow(ws);
    return;
  }
  if (selectionNeedsDock) e.options.dataset.launcher = "";
  for (const [panel, rect] of placed) {
    setData(panel, "docked", "");
    panel.style.setProperty("--pixiful-dock-x", rect.x0 + "px");
    panel.style.setProperty("--pixiful-dock-y", rect.y0 + "px");
    panel.style.setProperty("--pixiful-dock-width", (rect.x1 - rect.x0) + "px");
    const maxHeight = panelMaxHeights.get(panel);
    if (maxHeight !== undefined) {
      panel.style.maxHeight = `${maxHeight}px`;
      // A side panel keeps its outer edge still while it is resized: the right one anchors on the right,
      // one docked at the bottom on its bottom.
      panel.style.setProperty("--pixiful-dock-r", (app.clientWidth - rect.x1) + "px");
      panel.style.setProperty("--pixiful-dock-b", (app.clientHeight - rect.y1) + "px");
    }
  }
  for (const { panel, surface, chip } of ws.dockablePanels) {
    syncPanelChip(ws, surface, chip, placed.has(chip));
  }
}

export function layoutChrome(ws: Workspace, reconsiderLauncher = false): void {
  ws.lastLayoutKey = layoutKey(ws);
  const app = ws.app;
  const e = ws.els;
  const layersUsedLauncher = e.drawer.hasAttribute("data-launcher") || ws.panelPopover?.panel.definition.id === LAYERS_PANEL.id;
  let restorePanelFocus: PanelSurface | undefined;
  if (ws.panelPopover) {
    const { panel, size } = ws.panelPopover;
    const shown = panel.enabled && panel.available;
    const eligible = shown && panel.canUseLauncher;
    if (!reconsiderLauncher && eligible && size === [app.clientWidth, app.clientHeight].join("/")) return;
    const focused = !!ws.root.activeElement && !!ws.popover?.contains(ws.root.activeElement);
    while (ws.popover) Popovers.closePopover(ws);
    if (focused && eligible) panel.chip?.focus({ preventScroll: true });
    else if (focused && shown) restorePanelFocus = panel.definition.surface;
    else if (focused) ws.focus();
  }
  const focused = ws.root.activeElement as HTMLElement | null;
  const scrolled = e.overflow.scrollTop;
  const layerScroll = e.layerList.scrollTop;
  const frameScroll = e.frameList.scrollLeft;
  const frameScrollTop = e.frameList.scrollTop;
  const paletteScroll = e.quick.scrollLeft;
  const paletteScrollTop = e.quick.scrollTop;
  restoreOverflow(ws);
  const before = app.className;
  const lead = app.querySelector<HTMLElement>(".bar.lead")!;
  const quickActions = app.querySelector<HTMLElement>(".bar.quick-actions")!;
  // The top-right cluster: end bars from the right edge in DOM order (Close), then Quick actions.
  const endBars = [...app.querySelectorAll<HTMLElement>(":scope > .bar.end-bar")];
  const compact = app.clientWidth <= COMPACT_WIDTH;
  const moved = movedBars(ws, compact);
  orientBars(ws, moved);
  const isMoved = (el: HTMLElement) => moved.some((panel) => panel.element === el);
  // A moved Document or Quick actions bar leaves the top row to the others.
  const leadInRow = isMoved(lead) ? null : lead;
  const quickInRow = !isMoved(quickActions);
  const topEnd = [...(quickInRow ? [quickActions] : []), ...endBars];
  // Zen mode lays the groups out as they are outside it, so a peek shows them in place. Only the
  // side bars change for that, so only they are marked: an attribute on the app restyles the whole chrome.
  const zenMeasure = (on: boolean) => [lead, quickActions].forEach((bar) => bar.toggleAttribute("data-zen-measure", on));
  zenMeasure(ws.zenMode);
  app.classList.toggle("file-compact", app.clientWidth <= 440);
  // Crossing the compact boundary moves groups without resizing them: refit once layout settles.
  if (compact !== ws.lastCompact) {
    ws.lastCompact = compact;
    requestAnimationFrame(() => requestAnimationFrame(() => refitChrome(ws)));
  }
  const timelineOpen = ws.timelineShown;
  app.classList.toggle("animating", timelineOpen);
  app.classList.toggle("ctx-live", !!(ws.editor.selection || ws.editor.floating) || ws.aiOn);
  // Every measured class and position is cleared first, so each measurement sees the uncollapsed chrome.
  // Only what is set is cleared (a class list write is a mutation even when it removes nothing).
  for (const cls of MEASURED_CLASSES) app.classList.toggle(cls, false);
  // Docking sets a group's width (and a side panel's height): undock to measure. Zoom alone is the
  // same size docked or not (.zoombar[data-docked] is max-content), so it keeps it until the pass
  // knows where it goes. A panel launcher docked takes its last dock width, not its label's.
  for (const panel of app.querySelectorAll<HTMLElement>(":scope > [data-docked]:not(.zoombar)")) delete panel.dataset.docked;
  for (const panel of app.querySelectorAll<HTMLElement>(":scope > [data-launcher]")) delete panel.dataset.launcher;
  for (const v of ["--pixiful-host-ctx-top", "--pixiful-host-ctx-x", "--pixiful-protected-bottom"]) app.style.removeProperty(v);
  ws.protectedChromeBottom = 0;
  for (const { panel, surface } of ws.dockablePanels) {
    if (panel.definition.kind === "side") surface.element.style.removeProperty("max-height");
  }
  const ar = app.getBoundingClientRect();
  const ctx = e.options;
  const zoom = e.zoomBar;
  // Measure the palette without its Zoom button in the flow, keeping focus on it if open.
  // A hidden button is out of the flow already.
  if (!e.paletteZoom.hidden) e.paletteZoom.style.position = "absolute";
  zoom.hidden = false;
  setData(zoom, "density", "full");
  const px = (n: number) => Math.round(n) + "px";

  let gap = 8;
  const hit = (a: Element, b: Element) => {
    const r = a.getBoundingClientRect();
    const s = b.getBoundingClientRect();
    if (!r.width || !s.width) return false;
    return r.left < s.right + gap && s.left < r.right + gap && r.top < s.bottom && s.top < r.bottom;
  };
  // No shedding class changes an end bar's width, so one placement holds for the whole pass.
  placeEndBars(endBars, quickActions, !quickInRow);
  // Export (top of the Main menu) steps back before Screen, which the Main menu keeps under View.
  // A host's toolbar Fit goes last: the zoom menu keeps Fit.
  for (const cls of ["export-tight", "zen-tight", "tight", "tighter", "tightest", "tiniest", "fit-tight"]) {
    if (!leadInRow || !topEnd.some((bar) => hit(leadInRow, bar))) break;
    app.classList.add(cls);
  }
  // Last resort on the narrowest hosts: Quick actions drops below the end bars, against the right edge.
  const endHeight = Math.max(0, ...endBars.map((bar) => bar.offsetHeight));
  if (endHeight && quickInRow && leadInRow && topEnd.some((bar) => hit(leadInRow, bar))) {
    setStyle(quickActions, "--pixiful-end-offset", null);
    setStyle(quickActions, "--pixiful-end-drop", px(endHeight + gap));
  }
  const bottomOf = (...groups: HTMLElement[]) => Math.max(0, ...groups.filter((group) => group.offsetHeight).map((group) => group.getBoundingClientRect().bottom - ar.top));
  const hostBar = e.hostControls;
  hostBar.style.removeProperty("left");
  hostBar.style.removeProperty("top");
  const hostTop = !!hostBar.offsetHeight;
  const hostBounds = hostBar.getBoundingClientRect();
  const topRow = [...(leadInRow ? [leadInRow] : []), ...topEnd];
  const sidesBottom = bottomOf(...topRow);
  if (hostTop && topRow.some((bar) => hit(hostBar, bar))) {
    hostBar.style.top = px(sidesBottom + gap);
  }
  const protectTopControls = (bottom: number) => {
    ws.protectedChromeBottom = bottom + gap;
    app.style.setProperty("--pixiful-protected-bottom", px(ws.protectedChromeBottom));
  };
  // Tool options use the same measured lane as other floating groups.
  const fitCtxInRow = (): boolean => {
    const width = Math.max(ctx.offsetWidth, ctx.scrollWidth);
    const height = ctx.offsetHeight;
    if (!width || !height) return false;
    const bounds = chromeBounds(ws);
    const obstacles = topRow.filter((bar) => bar.offsetWidth).map((bar) => {
      const rect = bar.getBoundingClientRect();
      return padded({ x0: rect.left - ar.left, y0: rect.top - ar.top, x1: rect.right - ar.left, y1: rect.bottom - ar.top }, 12);
    });
    const at = dock({ bounds, obstacles }, { width, height }, "top", (bounds.x0 + bounds.x1) / 2);
    if (!at) return false;
    app.style.setProperty("--pixiful-host-ctx-x", px(at.x0 + width / 2));
    return true;
  };
  let selectorsBottom = Math.max(sidesBottom, bottomOf(hostBar));
  // Reserve the selector row before sizing the compact dock or the wide options.
  if (hostTop) {
    app.style.setProperty("--pixiful-host-ctx-top", px(selectorsBottom + gap));
    protectTopControls(selectorsBottom);
  }

  // Tool options moved to the bottom are placed with the other moved bars.
  const ctxMoved = isMoved(ctx);
  if (compact && !ctxMoved) {
    // Tool options keep the top row when they fit there (labels first, then icons only).
    if (!hostTop) {
      app.classList.add("ctx-top");
      if (!fitCtxInRow()) {
        app.classList.add("ctx-icons");
        if (!fitCtxInRow()) app.classList.remove("ctx-top", "ctx-icons");
      }
    }
    if (!app.classList.contains("ctx-top") && !app.classList.contains("options-off") && !ws.panelVisible("colors")) {
      app.classList.add("ctx-collapsed");
      app.style.setProperty("--pixiful-host-ctx-top", px(selectorsBottom + gap));
    }
    // Selection actions that do not fit keep Erase, Deselect and Done; the rest stay in Options.
    if (!app.classList.contains("ctx-top") && ctx.scrollWidth > ctx.clientWidth + 1) app.classList.add("ctx-tight");
  }

  if (!compact && !ctxMoved) {
    gap = 12; // the options capsule keeps the full gutter from its neighbours
    if (topRow.some((bar) => hit(ctx, bar)) && (hostTop || !fitCtxInRow())) {
      // Not even beside the side groups: icons only, if that fits the top row; else the row below.
      if (!hostTop) app.classList.add("ctx-icons");
      if (hostTop || !fitCtxInRow()) {
        app.classList.remove("ctx-icons");
        app.style.removeProperty("--pixiful-host-ctx-x");
        app.classList.add("ctx-below");
      }
    }
    // Options that do not fit show icons only; still too wide, or the artwork squeezed
    // under ~112 px (wide-but-short hosts): they move into an Options popover.
    if (ctx.scrollWidth > ctx.clientWidth + 1) app.classList.add("ctx-icons");
    const ctxOverflow = ctx.scrollWidth > ctx.clientWidth + 1;
    const stackedHostTop = hostBar.style.top;
    // Keep the two editing groups together between the side bars, or on one row below them.
    const placeHostOptions = (options: HTMLElement): void => {
      const width = options.getBoundingClientRect().width;
      const combined = hostBounds.width + gap + width;
      const style = getComputedStyle(app);
      const edge = (side: "l" | "r") => (Number.parseFloat(style.getPropertyValue(`--pixiful-safe-${side}`)) || 0)
        + (Number.parseFloat(style.getPropertyValue("--pixiful-gap")) || 0);
      const left = edge("l");
      const right = ar.width - edge("r");
      if (width && combined <= right - left) {
        const rowLeft = leadInRow?.offsetWidth ? leadInRow.getBoundingClientRect().right - ar.left + gap : left;
        // The row ends at the leftmost top-right bar shown (Close stays when Quick actions are off).
        const shownEnd = topEnd.filter((bar) => bar.offsetWidth);
        const rowRight = shownEnd.length ? Math.min(...shownEnd.map((bar) => bar.getBoundingClientRect().left)) - ar.left - gap : right;
        const fitsFirstRow = combined <= rowRight - rowLeft;
        const min = fitsFirstRow ? rowLeft : left;
        const max = (fitsFirstRow ? rowRight : right) - combined;
        const start = Math.max(min, Math.min(max, (left + right - combined) / 2));
        const top = fitsFirstRow ? hostBounds.top - ar.top : sidesBottom + gap;
        hostBar.style.left = `${start + hostBounds.width / 2}px`;
        hostBar.style.top = `${top}px`;
        app.style.setProperty("--pixiful-host-ctx-x", `${start + hostBounds.width + gap + width / 2}px`);
        app.style.setProperty("--pixiful-host-ctx-top", `${top}px`);
        selectorsBottom = Math.max(sidesBottom, bottomOf(hostBar));
      } else {
        // Keep the stacked rows when both groups need the full safe width.
        hostBar.style.removeProperty("left");
        hostBar.style.top = stackedHostTop;
        selectorsBottom = Math.max(sidesBottom, bottomOf(hostBar));
        app.style.removeProperty("--pixiful-host-ctx-x");
        app.style.setProperty("--pixiful-host-ctx-top", px(selectorsBottom + 8));
      }
    };
    if (hostTop && !ctxOverflow) placeHostOptions(ctx);
    if (ctxOverflow) {
      app.classList.add("ctx-collapsed");
      if (hostTop) placeHostOptions(e.optionsMore);
    }
    if (hostTop) protectTopControls(Math.max(selectorsBottom, bottomOf(ctx, e.optionsMore)));
  }
  layoutPanels(ws, compact, moved);
  Zen.classifyZenGroups(ws);
  zenMeasure(false);
  Zen.applyZenPeek(ws);
  // The layout may have moved the bands away from where the pointer last was.
  Zen.updateZenHide(ws);
  if (focused?.offsetWidth && !ws.root.activeElement) focused.focus({ preventScroll: true });
  else if (focused && !focused.offsetWidth && (zoom.contains(focused) || focused === e.paletteZoom || focused.matches(".colors-zoom"))) {
    Status.focusZoomControl(ws);
  }
  if (restorePanelFocus) {
    const target = restorePanelFocus.focusTarget?.();
    if (target?.offsetWidth) target.focus({ preventScroll: true });
    else ws.focus();
  }
  if (!e.overflow.hidden) e.overflow.scrollTop = scrolled;
  e.layerList.scrollTop = layerScroll;
  if (layersUsedLauncher && !e.drawer.hasAttribute("data-launcher")) LayersPanel.queueLayerReveal(ws);
  e.frameList.scrollLeft = frameScroll;
  e.frameList.scrollTop = frameScrollTop;
  e.quick.scrollLeft = paletteScroll;
  e.quick.scrollTop = paletteScrollTop;
  // The Animate menu leaves out what the bar shows: a new width can change that, so it closes.
  const animate = ws.panels.get(ANIMATE_PANEL.id)!;
  const animateHandle = animate.handle!;
  if (ws.popoverAnchor === animateHandle) {
    const labels = FramesPanel.frameMenuLabels(ws);
    if (!animateHandle.offsetWidth || labels !== ws.openFrameMenuLabels) {
      Popovers.closePopover(ws);
      const shortcut = animate.shortcut;
      (animateHandle.offsetWidth ? animateHandle : shortcut?.offsetWidth ? shortcut : e.panelsBtn).focus({ preventScroll: true });
    }
  }
  layoutFeedback(ws);
  syncQuickFade(ws);
  if (timelineOpen && e.frameList.clientWidth !== ws.lastFrameListWidth) FramesPanel.revealFrame(ws);
  ws.lastFrameListWidth = e.frameList.clientWidth;
  if (app.className !== before) queueMicrotask(() => refitChrome(ws));
  const anchor = ws.popoverAnchor;
  const zoomAnchor = anchor === e.zoom || anchor === e.paletteZoom || anchor?.matches(".colors-zoom");
  if (anchor && !anchor.offsetWidth && (hostTop || zoomAnchor)) {
    const menuFocused = ws.popover?.contains(ws.root.activeElement);
    Popovers.closePopover(ws);
    if (menuFocused && zoomAnchor) Status.focusZoomControl(ws);
    else if (menuFocused) {
      const options = [e.toolOptionsTrigger, e.optionsMore, e.quickOptions].find((button) => button.offsetWidth);
      if (options) options.focus();
      else ws.focus();
    }
  } else ws.repositionPopover?.();
  // A panel that just opened has its width now: its separator says so before the next frame.
  for (const { surface } of ws.dockablePanels) surface.syncResizeHandle?.();
  ws.layoutSignature = layoutSignature(ws);
}

/** The classes a layout pass decides by measuring (cleared at the start of each pass). */
const MEASURED_CLASSES = "ctx-tight ctx-below export-tight zen-tight tight tighter tightest tiniest fit-tight rail-2col ctx-icons ctx-collapsed tools-collapsed tl-compact short ctx-top".split(" ");

/**
 * The chrome as a layout pass leaves it: the layout inputs, and the classes, inline style, artwork overlay and sizes
 * of the host box and each group. An observer pass that finds the same signature skips the pass
 * (the layout pass closes a panel popover, so one that is open always lays out).
 */
export function layoutSignature(ws: Workspace): string {
  return JSON.stringify([layoutKey(ws), ...[ws.app, ...floatingGroups(ws), ws.els.paletteZoom].map((el) =>
    [el.className, el.getAttribute("style"), el.hidden, el.getAttribute("data-artwork-overlay"), el.offsetWidth, el.offsetHeight, el.scrollWidth, el.scrollHeight])]);
}

export function layoutFeedback(ws: Workspace): void {
  const { feedback } = ws.els;
  const top = [...feedback.children].find((child) => (child as HTMLElement).offsetHeight);
  const bottom = ws.standaloneFeedback;
  const clearPosition = (lane: HTMLElement) => {
    lane.style.removeProperty("--pixiful-toast-x");
    lane.style.removeProperty("--pixiful-toast-y");
  };
  if (!top && !bottom?.offsetHeight) {
    feedback.removeAttribute("data-suppressed");
    clearPosition(feedback);
    if (bottom) clearPosition(bottom);
    return;
  }

  const stage = ws.app.getBoundingClientRect();
  const style = getComputedStyle(ws.app);
  const gap = Number.parseFloat(getComputedStyle(feedback).getPropertyValue("--pixiful-toast-gap")) || 8;
  const edge = (side: string) => Number.parseFloat(style.getPropertyValue("--pixiful-safe-" + side)) || 0;
  const bounds = { x0: edge("l"), y0: edge("t"), x1: ws.app.clientWidth - edge("r"), y1: ws.app.clientHeight - edge("b") };
  const docks = [...chromeRects(ws).values()];
  let upperLimit = bounds.y1;
  const position = (lane: HTMLElement, surfaces: Element[], side: "top" | "bottom"): Box | null => {
    clearPosition(lane);
    const rects = surfaces.map((surface) => surface.getBoundingClientRect());
    const left = Math.min(...rects.map((rect) => rect.left));
    const top = Math.min(...rects.map((rect) => rect.top));
    const width = Math.ceil(Math.max(...rects.map((rect) => rect.right)) - left);
    const height = Math.ceil(Math.max(...rects.map((rect) => rect.bottom)) - top);
    // When a dock leaves only a tight slot, use less clearance before covering any controls.
    let box: Box | null;
    for (let clearance = gap; ; clearance = Math.max(0, clearance - 1)) {
      const room = padded(bounds, -clearance);
      room.y1 = Math.min(room.y1, upperLimit);
      box = placeToast({ bounds: room, obstacles: docks.map((dock) => padded(dock, clearance)) }, width, height, side);
      if (box || clearance === 0) break;
    }
    if (!box && (side === "bottom" || !bottom?.offsetHeight)) {
      const x0 = Math.max(bounds.x0, (bounds.x0 + bounds.x1 - width) / 2);
      const y0 = side === "top" ? bounds.y0 + gap : Math.max(bounds.y0, bounds.y1 - gap - height);
      box = { x0, y0, x1: x0 + width, y1: y0 + height };
    }
    if (box) {
      lane.style.setProperty("--pixiful-toast-x", `${stage.left + box.x0 - left}px`);
      lane.style.setProperty("--pixiful-toast-y", `${stage.top + box.y0 - top}px`);
    }
    return box;
  };
  // Persistent app actions get the first slot. Both lanes remain outside artwork measurement.
  if (bottom?.offsetHeight) {
    const visible = [...bottom.querySelectorAll<HTMLElement>(".toast")].filter((toast) => toast.offsetHeight);
    if (visible.length) {
      const box = position(bottom, visible, "bottom");
      if (box) upperLimit = box.y0 - gap;
    }
  }
  const suppressed = top && !position(feedback, [top], "top");
  if (suppressed && feedback.contains(ws.root.activeElement)) ws.els.docBtn.focus({ preventScroll: true });
  feedback.toggleAttribute("data-suppressed", Boolean(suppressed));
  ws.noticeToast.defer(Boolean(suppressed && top === ws.els.notice));
}

/** Marks which ends of the swatch strip continue off the edge (CSS fades them). */
export function syncQuickFade(ws: Workspace): void {
  const q = ws.els.quick;
  // In a column the strip runs down: "l" is then its top end and "r" its bottom end.
  const more = ws.els.palette.dataset.orient === "vertical"
    ? (q.scrollTop > 1 ? "l" : "") + (q.scrollTop + q.clientHeight < q.scrollHeight - 1 ? "r" : "")
    : (q.scrollLeft > 1 ? "l" : "") + (q.scrollLeft + q.clientWidth < q.scrollWidth - 1 ? "r" : "");
  if (q.dataset.more !== more) q.dataset.more = more;
}

/**
 * Lays out the chrome at the end of the current task. `always: false` (a render) lays out only
 * when an input in layoutKey() changed; observers and explicit chrome changes always lay out.
 */
export function requestLayout(ws: Workspace, opts: { always?: boolean; refit?: boolean; refitIfPending?: boolean; reconsiderLauncher?: boolean } = {}): void {
  const queued = ws.layoutRequest;
  const r = ws.layoutRequest ??= { always: false, refit: false, refitIfPending: false, reconsiderLauncher: false };
  r.always ||= opts.always ?? true;
  r.refit ||= !!opts.refit;
  r.refitIfPending ||= !!opts.refitIfPending;
  r.reconsiderLauncher ||= !!opts.reconsiderLauncher;
  if (!queued) queueMicrotask(() => flushLayout(ws));
}

export function flushLayout(ws: Workspace): void {
  const r = ws.layoutRequest;
  ws.layoutRequest = null;
  if (!r || ws.destroyed) return;
  if (r.always || layoutKey(ws) !== ws.lastLayoutKey) ws.layoutChrome(r.reconsiderLauncher);
  // Nothing moved the chrome, but an open popover's content may have changed size.
  else ws.repositionPopover?.();
  if (r.refit || (r.refitIfPending && ws.refitPending)) refitChrome(ws);
}

/**
 * Everything outside the observers' reach that can change how the chrome is laid out: the bars'
 * content and labels, which groups and panels are shown, and the editor state layout reads.
 * Colors, the active layer or frame, history labels and stroke progress are deliberately absent.
 * A group whose size changes for any other reason is still caught by the ResizeObserver.
 */
export function layoutKey(ws: Workspace): string {
  const ed = ws.editor;
  const doc = ed.doc;
  const e = ws.els;
  const save = e.saveBtn;
  const timeline = ws.timelineShown;
  return JSON.stringify([
    // Zen mode lays out on its own toggle (setZenMode); a peek never changes the layout, but a
    // host timeline selector collapses the strip in zen mode (timelineCollapsed).
    ws.title, ed.dirty, ws.hasHistory, ws.app.dataset.chrome, ws.zenMode, ws.timelineCollapsed,
    ws.lastOptionsKey, e.options.childElementCount, e.nativeOptions.childElementCount, e.hostOptions.childElementCount,
    // Save is a fixed-size icon: its label and state never change the layout.
    save?.hidden,
    e.exportBtn.hidden, e.exportBtn.className,
    ed.tool, ed.hostTool, !!(ed.selection || ed.floating), TOOLS.map((t) => ed.toolAllowed(t.id)), ws.hostTools.length,
    [...ws.panels.values()].map((p) => [p.enabled, p.available, p.canUseLauncher, p.dock]), !!ws.panelPopover,
    // The docked timeline has a fixed width, so the ResizeObserver never sees its content change:
    // key on what fills it (tiles, which include a host clip's repeated frames, and the actions
    // that are shown). These are read without layout; overflow is decided by layoutChrome.
    timeline, ws.timelineAvailable, e.frameList.childElementCount, e.frameDuration.hidden,
    Object.values(ws.panelActions).map((action) => action.button.hidden), e.clipName.hidden, e.clipName.textContent,
    doc.width, doc.height, doc.layers.length, doc.frames.length, ws.paintColors.length,
    doc.can("layers"), doc.can("frames"), doc.can("timing"), e.layerProps.hidden,
    e.recoveryBadge.hidden, e.startHint.hidden, e.fit.hidden, e.coords.hidden,
    ws.popoverAnchor === ws.panels.get(ANIMATE_PANEL.id)?.handle ? FramesPanel.frameMenuLabels(ws) : null,
  ]);
}
