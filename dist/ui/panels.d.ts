import { type IconName } from "./icons.js";
import type { Box } from "./fit.js";
import type { DockPreference } from "./dock.js";
import type { MenuItem } from "./menu.js";
import type { MessageKey, T } from "./i18n.js";
export declare const ANIMATE_PANEL: {
    readonly id: "timeline";
    readonly labelKey: "panels.animate";
    readonly icon: "frames";
};
export declare const LAYERS_PANEL: {
    readonly id: "layers";
    readonly labelKey: "panels.layers";
    readonly icon: "layers";
};
export declare const QUICK_ACTIONS_PANEL: {
    readonly id: "quick-actions";
    readonly labelKey: "panels.quickActions";
    readonly icon: "panelTop";
};
export declare const PANELS_MENU_KEY: MessageKey;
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
    readonly labelKey: "panels.tools";
    readonly icon: "pencil";
    readonly defaultVisible: true;
}, {
    readonly kind: "toolbar";
    readonly id: "options";
    readonly labelKey: "panels.options";
    readonly icon: "sliders";
    readonly defaultVisible: true;
}, {
    readonly kind: "toolbar";
    readonly id: "colors";
    readonly labelKey: "panels.colors";
    readonly icon: "palette";
    readonly defaultVisible: true;
}, {
    readonly kind: "toolbar";
    readonly id: "zoom";
    readonly labelKey: "panels.zoom";
    readonly icon: "zoom";
    readonly defaultVisible: true;
}, {
    readonly kind: "toolbar";
    readonly id: "quick-actions";
    readonly labelKey: "panels.quickActions";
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
    /** The panel's name in the catalogs (the editor's own panels). */
    labelKey?: MessageKey;
    /** The name as given, for a panel the catalogs do not know. */
    label?: string;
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
/** A panel's name in the editor's language, or as its definition gave it. */
export declare function panelLabel(t: T, definition: Pick<PanelInfo, "labelKey" | "label">): string;
export declare function sidePanelLauncherDocks(bounds: Box): readonly DockPreference[];
export declare class PanelRegistration {
    readonly definition: WorkspacePanel;
    enabled: boolean;
    private wasAvailable?;
    readonly shortcut?: HTMLButtonElement;
    readonly chip?: HTMLButtonElement;
    constructor(definition: WorkspacePanel, toggle: () => void, t: T);
    get available(): boolean;
    get canUseLauncher(): boolean;
    sync(app: HTMLElement, collapseTimeline: boolean): boolean;
}
/** Temporarily move the live node and restore its original DOM position and reading order. */
export declare function movePanel(element: HTMLElement, target: HTMLElement): () => void;
export {};
