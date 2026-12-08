import { h, setProp, tip } from "./dom.js";
import { icon, type IconName } from "./icons.js";
import type { MenuItem } from "./menu.js";
import type { MessageKey, T } from "./i18n.js";

interface PanelAction {
  labelKey: MessageKey;
  icon: IconName;
  kbd?: string;
  aboutKey?: MessageKey;
  allowed?: () => boolean;
  disabled?: () => boolean;
  checkbox?: () => boolean;
  run: () => unknown;
}

/** One action can be used in a panel, its overflow menu, and the Main menu. */
export function createPanelAction(t: T, action: PanelAction) {
  const { labelKey, icon: glyph, run, kbd, aboutKey, allowed, disabled, checkbox } = action;
  // The button is built once and follows the language; a menu row is built when its menu opens.
  const button = h("button", { type: "button", class: "icon", "aria-label": () => t(labelKey),
    "data-tip": () => tip(t(labelKey), kbd, aboutKey && t(aboutKey)), html: icon(glyph), onclick: () => run() });
  const sync = () => {
    setProp(button, "hidden", !(allowed?.() ?? true));
    setProp(button, "disabled", disabled?.() ?? false);
  };
  const items = (overflowOnly = false): Extract<MenuItem, { run: () => unknown }>[] => {
    if ((allowed && !allowed()) || (overflowOnly && button.getClientRects().length)) return [];
    return [{ label: t(labelKey), icon: glyph, kbd, disabled: disabled?.(), checkbox, run }];
  };
  return { button, sync, items };
}
