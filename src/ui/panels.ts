import type { IconName } from "./icons.js";

type PanelId = "tools" | "options" | "colors" | "timeline" | "layers" | "zoom";
type Panel = { id: PanelId; label: string; icon: IconName; defaultVisible: boolean };

export const ANIMATE_PANEL = { id: "timeline", label: "Animate", icon: "frames", defaultVisible: false } satisfies Panel;
export const PANELS_MENU_LABEL = "Panels";

const panelPriority: Panel[] = [
  { id: "tools", label: "Tools", icon: "pencil", defaultVisible: true },
  { id: "options", label: "Tool options", icon: "sliders", defaultVisible: true },
  { id: "colors", label: "Colors", icon: "palette", defaultVisible: true },
  { id: "zoom", label: "Zoom", icon: "zoom", defaultVisible: true },
  { id: "layers", label: "Layers", icon: "layers", defaultVisible: false },
  ANIMATE_PANEL,
];

export const PANELS: readonly Panel[] = panelPriority.sort((a, b) => Number(b.defaultVisible) - Number(a.defaultVisible));
