import { h, setProp, tip } from "./dom.js";
import { icon, type IconName } from "./icons.js";
import type { MenuItem } from "./menu.js";

interface PanelAction {
  label: string;
  icon: IconName;
  kbd?: string;
  about?: string;
  allowed?: () => boolean;
  disabled?: () => boolean;
  checkbox?: () => boolean;
  run: () => unknown;
}

/** One action can be used in a panel, its overflow menu, and the Main menu. */
export function createPanelAction(action: PanelAction) {
  const { label, icon: glyph, run, kbd, about, allowed, disabled, checkbox } = action;
  const button = h("button", { type: "button", class: "icon", "aria-label": label,
    "data-tip": tip(label, kbd, about), html: icon(glyph), onclick: () => run() });
  const sync = () => {
    setProp(button, "hidden", !(allowed?.() ?? true));
    setProp(button, "disabled", disabled?.() ?? false);
  };
  const items = (overflowOnly = false): Extract<MenuItem, { run: () => unknown }>[] => {
    if ((allowed && !allowed()) || (overflowOnly && button.getClientRects().length)) return [];
    return [{ label, icon: glyph, kbd, disabled: disabled?.(), checkbox, run }];
  };
  return { button, sync, items };
}
