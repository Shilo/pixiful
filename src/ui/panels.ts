import { h, setAttr, setProp } from "./dom.js";
import { icon, type IconName } from "./icons.js";
import type { Box } from "./fit.js";
import type { DockPreference } from "./dock.js";
import type { MenuItem } from "./menu.js";

export const ANIMATE_PANEL = { id: "timeline", label: "Animate", icon: "frames" } as const;
export const LAYERS_PANEL = { id: "layers", label: "Layers", icon: "layers" } as const;
export const QUICK_ACTIONS_PANEL = { id: "quick-actions", label: "Quick actions", icon: "panelTop" } as const;
export const PANELS_MENU_LABEL = "Panels";

export const TOOLBARS = [
  { kind: "toolbar", id: "tools", label: "Tools", icon: "pencil", defaultVisible: true },
  { kind: "toolbar", id: "options", label: "Tool options", icon: "sliders", defaultVisible: true },
  { kind: "toolbar", id: "colors", label: "Colors", icon: "palette", defaultVisible: true },
  { kind: "toolbar", id: "zoom", label: "Zoom", icon: "zoom", defaultVisible: true },
  { kind: "toolbar", id: QUICK_ACTIONS_PANEL.id, label: QUICK_ACTIONS_PANEL.label, icon: QUICK_ACTIONS_PANEL.icon, defaultVisible: true },
] as const;

export interface PanelSurface {
  element: HTMLElement;
  /** Defaults to reserving space. Overlay surfaces still clear other panels and may cover the artwork. */
  artwork?: "reserve" | "overlay";
  /** Preferred center along the right dock. Defaults to the top of the lane. */
  align?: (bounds: Box) => number;
  minimumHeight?: () => number;
  syncResizeHandle?: () => void;
  focusTarget?: () => HTMLElement | null;
}

interface PanelInfo {
  id: string;
  label: string;
  icon: IconName;
  defaultVisible?: boolean;
  available?: () => boolean;
  changed?: (enabled: boolean, user: boolean) => void;
  menu?: () => MenuItem[];
}

/** Standalone panels can be registered when constructing the internal workspace. */
export interface PanelDefinition extends PanelInfo {
  surface: PanelSurface;
}

export type WorkspacePanel = (PanelDefinition & { kind: "side" })
  | (PanelInfo & { kind: "toolbar"; surface?: never })
  | (PanelInfo & {
    kind: "animate";
    id: typeof ANIMATE_PANEL.id;
    surface: PanelSurface;
    present: (visible: boolean) => void;
    canUseLauncher: () => boolean;
  });

export function sidePanelLauncherDocks(bounds: Box): readonly DockPreference[] {
  return [
    { edge: "right", alignment: bounds.y0 },
    { edge: "top", alignment: bounds.x1 },
    { edge: "bottom", alignment: bounds.x1 },
  ];
}

export class PanelRegistration {
  enabled: boolean;
  private wasAvailable?: boolean;
  readonly shortcut?: HTMLButtonElement;
  readonly chip?: HTMLButtonElement;

  constructor(readonly definition: WorkspacePanel, toggle: () => void) {
    const { id, label, icon: glyph, defaultVisible, surface } = definition;
    this.enabled = !!defaultVisible;
    if (!defaultVisible) {
      this.shortcut = h("button", { type: "button", class: "icon panel-shortcut", "data-panel-shortcut": id,
        "aria-label": label, "data-tip": label, onclick: toggle, html: icon(glyph) });
    }
    if (surface) {
      this.chip = h("button", { type: "button", class: "float panel-chip", "aria-haspopup": "dialog", "aria-label": `Open ${label} panel` },
        h("span", { html: icon(glyph), "aria-hidden": "true" }), h("span", { class: "panel-chip-label" }, label));
    }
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
