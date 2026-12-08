import { h, read, setAttr, type Text } from "./dom.js";
import type { T } from "./i18n.js";

/** A right-aligned panel with an adjustable left edge on roomy hosts. */
export function createSidePanel(t: T, id: string, label: Text, actions: HTMLElement[], ...content: HTMLElement[]) {
  const handle = h("div", {
    class: "panel-resize",
    role: "separator",
    tabindex: 0,
    "aria-label": () => t("panels.width", { panel: read(label) }),
    "aria-controls": id,
    "aria-orientation": "vertical",
    "data-tip": () => t("panels.resize", { panel: read(label) }),
    // A focusable separator needs its value from the start. These are the stylesheet's defaults
    // (minimum, maximum and preferred width); the first layout pass writes the measured ones.
    "aria-valuemin": 132,
    "aria-valuemax": 480,
    "aria-valuenow": 208,
  });
  const element = h("aside", { id, class: "float panel", "aria-label": label, hidden: true },
    handle,
    h("header", {}, h("h2", {}, label), actions),
    content,
  );

  const limits = () => {
    const style = getComputedStyle(element);
    return { min: Math.ceil(parseFloat(style.minWidth)), max: Math.floor(parseFloat(style.maxWidth)) };
  };
  const syncResizeHandle = () => {
    if (!handle.offsetWidth) return;
    const { min, max } = limits();
    setAttr(handle, "aria-valuemin", String(min));
    setAttr(handle, "aria-valuemax", String(max));
    setAttr(handle, "aria-valuenow", String(Math.min(max, Math.max(min, element.offsetWidth))));
  };
  const resize = (width: number, { min, max } = limits()) => {
    const next = Math.min(max, Math.max(min, Math.round(width)));
    element.style.setProperty("--pixiful-panel-width", `${next}px`);
    setAttr(handle, "aria-valuenow", String(next));
  };

  let drag: { pointerId: number; startX: number; width: number; scale: number } | undefined;
  handle.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || drag) return;
    ev.preventDefault();
    const width = element.offsetWidth;
    drag = { pointerId: ev.pointerId, startX: ev.clientX, width, scale: element.getBoundingClientRect().width / width };
    handle.setPointerCapture(ev.pointerId);
    handle.focus({ preventScroll: true });
    handle.classList.add("resizing");
  });
  handle.addEventListener("pointermove", (ev) => {
    if (drag?.pointerId === ev.pointerId && handle.offsetWidth) {
      resize(drag.width + (drag.startX - ev.clientX) / drag.scale);
    }
  });
  handle.addEventListener("lostpointercapture", (ev) => {
    if (drag?.pointerId !== ev.pointerId) return;
    drag = undefined;
    handle.classList.remove("resizing");
  });
  handle.addEventListener("keydown", (ev) => {
    const bounds = limits();
    let width: number;
    switch (ev.key) {
      case "ArrowLeft": width = element.offsetWidth + 16; break;
      case "ArrowRight": width = element.offsetWidth - 16; break;
      case "Home": width = bounds.min; break;
      case "End": width = bounds.max; break;
      default: return;
    }
    ev.preventDefault();
    ev.stopPropagation();
    resize(width, bounds);
  });
  return { element, syncResizeHandle };
}
