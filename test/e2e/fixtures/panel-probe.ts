import { h } from "../../../src/ui/dom.js";
import { createI18n } from "../../../src/ui/i18n.js";
import type { PanelDefinition } from "../../../src/ui/panels.js";
import { createPanelWindow } from "../../../src/ui/panel-window.js";
import { Workspace } from "../../../src/ui/workspace.js";

function createInspector(available: () => boolean, artwork: PanelDefinition["surface"]["artwork"]): PanelDefinition {
  const note = h("input", { "aria-label": "Inspector note" });
  const content = h("div", { style: "min-height: 44px; padding: 6px; overflow: auto" }, note);
  const inspector = createPanelWindow(createI18n().t, { id: "inspector-panel", panel: "inspector", label: "Inspector", actions: [], content: [content] });
  return {
    id: "inspector", label: "Inspector", icon: "sliders", available,
    surface: {
      ...inspector,
      artwork,
      minimumHeight: () => inspector.element.querySelector("header")!.offsetHeight + 44,
      focusTarget: () => note,
    },
    menu: () => [{ label: "Clear note", icon: "trash", run: () => { note.value = ""; } }],
  };
}

const host = document.querySelector("pixiful-editor")!;
const artwork = new URLSearchParams(location.search).has("overlay") ? "overlay" : "reserve";
const workspace = new Workspace(host.attachShadow({ mode: "open" }), {}, [
  createInspector(() => !host.hasAttribute("data-inspector-unavailable"), artwork),
]);
host.addEventListener("availabilitychange", () => workspace.editor.events.emit("state", undefined));
host.setAttribute("data-ready", "");
// Tests reach the workspace to observe its internal scheduling.
(window as unknown as { probeWorkspace: Workspace }).probeWorkspace = workspace;
