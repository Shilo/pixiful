import { h, setAttr, setProp } from "./dom.js";
import { icon, type IconName } from "./icons.js";
import type { Box } from "./fit.js";
import type { Dock, DockPreference } from "./dock.js";
import { createPanelHandle, readPanelPrefs } from "./panel-window.js";
import type { MenuItem } from "./menu.js";
import type { MessageKey, T } from "./i18n.js";

export const ANIMATE_PANEL = { id: "timeline", labelKey: "panels.animate", icon: "frames" } as const;
export const LAYERS_PANEL = { id: "layers", labelKey: "panels.layers", icon: "layers" } as const;
export const QUICK_ACTIONS_PANEL = { id: "quick-actions", labelKey: "panels.quickActions", icon: "panelTop" } as const;
export const PANELS_MENU_KEY: MessageKey = "panels.menu";

/**
 * An end bar: a small fixed group at the top-right end of the window, right of Quick actions,
 * kept apart so its actions are hard to hit by mistake. Layout places end bars from the right
 * edge in DOM order and moves Quick actions left of them; zen mode keeps them on screen. Not in
 * the Panels menu: a host that offers one needs it reachable.
 */
export interface EndBarDefinition { readonly id: string }
export const CLOSE_BAR: EndBarDefinition = { id: "close" };

/** Its buttons carry their own (host-localized) names, so the bar adds no group name of its own. */
export function endBar(definition: EndBarDefinition, ...children: HTMLElement[]): HTMLDivElement {
  return h("div", { class: "float bar end-bar", "data-end-bar": definition.id }, ...children);
}

/**
 * The editor's bars. Holding one lifts it (panel-hold.ts): it can be moved to the edges it lists, its
 * default first, and turns vertical on the left or right and horizontal at the top or bottom. Tool
 * options keep a row (its sliders and the Generate prompt need the width). Document holds the Main
 * menu, so it cannot be hidden. On a phone the tool rail's own place is the bottom row.
 */
export const TOOLBARS = [
  { kind: "toolbar", id: "document", labelKey: "chrome.document", icon: "file", defaultVisible: true, hideable: false, docks: ["top", "bottom", "left", "right"] },
  { kind: "toolbar", id: "tools", labelKey: "panels.tools", icon: "pencil", defaultVisible: true, docks: ["left", "right", "top", "bottom"], phoneHome: "bottom" },
  { kind: "toolbar", id: "options", labelKey: "panels.options", icon: "sliders", defaultVisible: true, docks: ["top", "bottom"] },
  { kind: "toolbar", id: "colors", labelKey: "panels.colors", icon: "palette", defaultVisible: true, docks: ["bottom", "top", "left", "right"] },
  { kind: "toolbar", id: "zoom", labelKey: "panels.zoom", icon: "zoom", defaultVisible: true, docks: ["bottom", "top", "left", "right"] },
  { kind: "toolbar", id: QUICK_ACTIONS_PANEL.id, labelKey: QUICK_ACTIONS_PANEL.labelKey, icon: QUICK_ACTIONS_PANEL.icon, defaultVisible: true, docks: ["top", "bottom", "left", "right"] },
] as const satisfies readonly (PanelInfo & { kind: "toolbar"; hideable?: false; phoneHome?: Dock })[];

/** A bar's group on screen. */
export interface BarSurface {
  element: HTMLElement;
  /** Its default shape is a column (the tool rail); every other bar is a row by default. */
  vertical?: boolean;
}

export interface PanelSurface {
  element: HTMLElement;
  /**
   * The default for whether the panel floats over the artwork. Reserving (the default) keeps the
   * artwork clear of it; an overlay still clears other panels. The person can change it per panel.
   */
  artwork?: "reserve" | "overlay";
  /** Preferred center along a side dock. Defaults to the top of the lane. */
  align?: (bounds: Box) => number;
  minimumHeight?: () => number;
  syncResizeHandle?: () => void;
  focusTarget?: () => HTMLElement | null;
  /** Where the panel's handle goes. Defaults to the start of the panel. */
  attachHandle?: (handle: HTMLButtonElement) => void;
  /** A resizable window: whether the person resized it, and going back to its default size. */
  sized?: () => boolean;
  resetSize?: () => void;
}

interface PanelInfo {
  id: string;
  /** The panel's name in the catalogs (the editor's own panels). */
  labelKey?: MessageKey;
  /** The name as given, for a panel the catalogs do not know. */
  label?: string;
  icon: IconName;
  defaultVisible?: boolean;
  available?: () => boolean;
  changed?: (enabled: boolean, user: boolean) => void;
  /**
   * The panel's own commands: its menu group, which holding the panel, a secondary click and the
   * Main menu's Panels submenu all show, followed by where the panel goes (main-menu.ts panelMenuItems).
   * `overflowOnly` asks for those its own visible buttons do not already offer; the Main menu asks for all of them.
   */
  menu?: (overflowOnly?: boolean) => MenuItem[];
  /**
   * The edges the panel can be dragged to, its default first. Side panels default to right, left,
   * top and bottom; Animate to bottom, top, left and right.
   */
  docks?: readonly Dock[];
}

/** Standalone panels can be registered when constructing the internal workspace. */
export interface PanelDefinition extends PanelInfo {
  surface: PanelSurface;
}

export type WorkspacePanel = (PanelDefinition & { kind: "side" })
  | (PanelInfo & { kind: "toolbar"; surface?: never; bar?: BarSurface; hideable?: false; phoneHome?: Dock })
  | (PanelInfo & {
    kind: "animate";
    id: typeof ANIMATE_PANEL.id;
    surface: PanelSurface;
    present: (visible: boolean) => void;
    canUseLauncher: () => boolean;
  });

/** A panel's name in the editor's language, or as its definition gave it. */
export function panelLabel(t: T, definition: Pick<PanelInfo, "labelKey" | "label">): string {
  return definition.labelKey ? t(definition.labelKey) : definition.label ?? "";
}

/** A side panel's launcher stays on the panel's side: down that edge, then at that end of the top and bottom rows. */
export function sidePanelLauncherDocks(bounds: Box, side: "left" | "right" = "right"): readonly DockPreference[] {
  const end = side === "left" ? bounds.x0 : bounds.x1;
  return [
    { edge: side, alignment: bounds.y0 },
    { edge: "top", alignment: end },
    { edge: "bottom", alignment: end },
  ];
}

export class PanelRegistration {
  enabled: boolean;
  private wasAvailable?: boolean;
  readonly shortcut?: HTMLButtonElement;
  readonly chip?: HTMLButtonElement;
  /** A window's handle: its icon and name in the header. A click opens the panel's menu; a drag moves it. */
  readonly handle?: HTMLButtonElement;
  /** The edges the panel can dock to, its default first. */
  readonly docks: readonly Dock[];
  /**
   * Phone layouts (layout.ts COMPACT_WIDTH) are arranged apart from wide ones, so each keeps its own
   * choice: a bar moved on a phone stays where it is on a computer. Layout sets this before each pass.
   */
  phone = false;
  private readonly chosen: { wide: Dock; phone: Dock };
  /** Whether it floats over the artwork rather than keeping the artwork clear of it. */
  overlay: boolean;

  constructor(readonly definition: WorkspacePanel, toggle: () => void, t: T) {
    const { id, icon: glyph, defaultVisible, surface } = definition;
    // Built once: the name follows the language.
    const label = () => panelLabel(t, definition);
    this.docks = definition.docks ?? (definition.kind === "side" ? ["right", "left", "top", "bottom"] : definition.kind === "animate" ? ["bottom", "top", "left", "right"] : []);
    const bar = definition.kind === "toolbar" ? definition.bar : undefined;
    const prefs = surface || bar ? readPanelPrefs(id) : {};
    const valid = (dock: Dock | undefined) => dock && this.docks.includes(dock) ? dock : undefined;
    this.chosen = { wide: valid(prefs.dock) ?? this.homeIn(false), phone: valid(prefs.phoneDock) ?? this.homeIn(true) };
    this.overlay = prefs.overlay ?? surface?.artwork === "overlay";
    if (surface && definition.menu) {
      this.handle = createPanelHandle(t, label, glyph);
      if (surface.attachHandle) surface.attachHandle(this.handle);
      else surface.element.prepend(this.handle);
    }
    this.enabled = !!defaultVisible;
    if (!defaultVisible) {
      this.shortcut = h("button", { type: "button", class: "icon panel-shortcut", "data-panel-shortcut": id,
        "aria-label": label, "data-tip": label, onclick: toggle, html: icon(glyph) });
    }
    if (surface) {
      this.chip = h("button", { type: "button", class: "float panel-chip", "aria-haspopup": "dialog", "aria-label": () => t("panels.open", { panel: label() }) },
        h("span", { html: icon(glyph), "aria-hidden": "true" }), h("span", { class: "panel-chip-label" }, label));
    }
  }

  /** The group on screen: a panel's surface or a bar. */
  get element(): HTMLElement | undefined {
    const { definition } = this;
    return definition.kind === "toolbar" ? definition.bar?.element : definition.surface.element;
  }

  /** Its own edge in a phone or a wide layout. */
  private homeIn(phone: boolean): Dock {
    const { definition } = this;
    return (phone && definition.kind === "toolbar" ? definition.phoneHome : undefined) ?? this.docks[0] ?? "right";
  }

  /** Its own edge in the current layout. */
  get home(): Dock { return this.homeIn(this.phone); }

  /** The edge it docks to now (chosen for the current layout). */
  get dock(): Dock { return this.chosen[this.phone ? "phone" : "wide"]; }
  set dock(dock: Dock) { this.chosen[this.phone ? "phone" : "wide"] = dock; }

  /** Whether it is shown as a column: a bar on a side edge, or the tool rail in its own place on a wide layout. */
  get vertical(): boolean {
    const { definition } = this;
    if (definition.kind !== "toolbar" || !definition.bar) return false;
    return !this.moved ? !this.phone && !!definition.bar.vertical : this.dock === "left" || this.dock === "right";
  }

  /** A bar the person moved off its own edge: the layout places it, and it takes the shape of its edge. */
  get moved(): boolean {
    return this.definition.kind === "toolbar" && !!this.definition.bar && this.dock !== this.home;
  }

  get available(): boolean { return this.definition.available?.() ?? true; }
  get canUseLauncher(): boolean { return this.definition.kind !== "animate" || this.definition.canUseLauncher(); }

  sync(app: HTMLElement, collapseTimeline: boolean): boolean {
    const { id } = this.definition;
    const available = this.available;
    const changed = available !== this.wasAvailable;
    this.wasAvailable = available;
    if (this.shortcut) {
      setProp(this.shortcut, "hidden", !available);
      setAttr(this.shortcut, "aria-pressed", String(available && this.enabled));
    }
    const enabled = available && this.enabled;
    switch (this.definition.kind) {
      case "animate": this.definition.present(enabled && !collapseTimeline); break;
      case "side": setProp(this.definition.surface.element, "hidden", !enabled); break;
      case "toolbar": app.classList.toggle(`${id}-off`, !enabled); break;
    }
    return changed;
  }
}

/** Temporarily move the live node and restore its original DOM position and reading order. */
export function movePanel(element: HTMLElement, target: HTMLElement): () => void {
  const slot = document.createComment(" panel dock ");
  element.before(slot);
  target.append(element);
  return () => slot.replaceWith(element);
}
