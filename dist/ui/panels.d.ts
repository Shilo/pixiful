import type { IconName } from "./icons.js";
type PanelId = "tools" | "options" | "colors" | "timeline" | "layers" | "zoom";
type Panel = {
    id: PanelId;
    label: string;
    icon: IconName;
    defaultVisible: boolean;
};
export declare const ANIMATE_PANEL: {
    id: "timeline";
    label: string;
    icon: "frames";
    defaultVisible: false;
};
export declare const PANELS_MENU_LABEL = "Panels";
export declare const PANELS: readonly Panel[];
export {};
