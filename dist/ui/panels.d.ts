import { type IconName } from "./icons.js";
import type { Box } from "./fit.js";
import type { DockPreference } from "./dock.js";
import type { MenuItem } from "./menu.js";
export declare const ANIMATE_PANEL: {
    readonly id: "timeline";
    readonly label: "Animate";
    readonly icon: "frames";
};
export declare const LAYERS_PANEL: {
    readonly id: "layers";
    readonly label: "Layers";
    readonly icon: "layers";
};
export declare const QUICK_ACTIONS_PANEL: {
    readonly id: "quick-actions";
    readonly label: "Quick actions";
    readonly icon: "panelTop";
};
export declare const PANELS_MENU_LABEL = "Panels";
/**
 * An end bar: a small fixed group at the top-right end of the window, right of Quick actions,
 * kept apart so its actions are hard to hit by mistake. Layout places end bars from the right
 * edge in DOM order and moves Quick actions left of them; zen mode keeps them on screen. Not in
 * the Panels menu: a host that offers one needs it reachable.
 */
export interface EndBarDefinition {
    readonly id: string;
}
export declare const CLOSE_BAR: EndBarDefinition;
/** Its buttons carry their own (host-localized) names, so the bar adds no group name of its own. */
export declare function endBar(definition: EndBarDefinition, ...children: HTMLElement[]): HTMLDivElement;
export declare const TOOLBARS: readonly [{
    readonly kind: "toolbar";
    readonly id: "tools";
    readonly label: "Tools";
    readonly icon: "pencil";
    readonly defaultVisible: true;
}, {
    readonly kind: "toolbar";
    readonly id: "options";
    readonly label: "Tool options";
    readonly icon: "sliders";
    readonly defaultVisible: true;
}, {
    readonly kind: "toolbar";
    readonly id: "colors";
    readonly label: "Colors";
    readonly icon: "palette";
    readonly defaultVisible: true;
}, {
    readonly kind: "toolbar";
    readonly id: "zoom";
    readonly label: "Zoom";
    readonly icon: "zoom";
    readonly defaultVisible: true;
}, {
    readonly kind: "toolbar";
    readonly id: "quick-actions";
    readonly label: "Quick actions";
    readonly icon: "panelTop";
    readonly defaultVisible: true;
}];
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
export type WorkspacePanel = (PanelDefinition & {
    kind: "side";
}) | (PanelInfo & {
    kind: "toolbar";
    surface?: never;
}) | (PanelInfo & {
    kind: "animate";
    id: typeof ANIMATE_PANEL.id;
    surface: PanelSurface;
    present: (visible: boolean) => void;
    canUseLauncher: () => boolean;
});
export declare function sidePanelLauncherDocks(bounds: Box): readonly DockPreference[];
export declare class PanelRegistration {
    readonly definition: WorkspacePanel;
    enabled: boolean;
    private wasAvailable?;
    readonly shortcut?: HTMLButtonElement;
    readonly chip?: HTMLButtonElement;
    constructor(definition: WorkspacePanel, toggle: () => void);
    get available(): boolean;
    get canUseLauncher(): boolean;
    sync(app: HTMLElement, collapseTimeline: boolean): boolean;
}
/** Temporarily move the live node and restore its original DOM position and reading order. */
export declare function movePanel(element: HTMLElement, target: HTMLElement): () => void;
export {};
