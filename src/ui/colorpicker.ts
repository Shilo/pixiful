import { alpha, fromHsv, parseHex, toHex, toHsv, withAlpha, type Color, type Hsv } from "../core/index.js";
import { h } from "./dom.js";

/**
 * Compact HSV picker: saturation/value square, hue bar, alpha bar, hex field.
 * Calls `onChange` continuously while dragging.
 */
export function createColorPicker(initial: Color, onChange: (c: Color) => void, onAddToPalette?: (c: Color) => void): HTMLElement {
  let hsv: Hsv = toHsv(initial);
  let a = alpha(initial);
  const svKnob = h("div", { class: "knob" });
  const hueKnob = h("div", { class: "knob" });
  const alphaKnob = h("div", { class: "knob" });
  const sv = h("div", { class: "sv", role: "slider", "aria-label": "Saturation and brightness", tabindex: 0 }, svKnob);
  const hue = h("div", { class: "hue", role: "slider", "aria-label": "Hue", "aria-valuemin": 0, "aria-valuemax": 360, tabindex: 0 }, hueKnob);
  const alphaBar = h("div", { class: "alpha", role: "slider", "aria-label": "Opacity", "aria-valuemin": 0, "aria-valuemax": 255, tabindex: 0 }, alphaKnob);
  const hex = h("input", { type: "text", "aria-label": "Hex colour", spellcheck: "false", maxlength: 9 });
  const swatch = h("div", { class: "swatch", style: "width:26px;height:26px;flex:none" });

  const current = () => fromHsv(hsv, a);
  const sync = (fromHex = false) => {
    const c = current();
    sv.style.setProperty("--h", String(Math.round(hsv.h)));
    svKnob.style.left = `${hsv.s * 100}%`;
    svKnob.style.top = `${(1 - hsv.v) * 100}%`;
    hueKnob.style.left = `${(hsv.h / 360) * 100}%`;
    alphaKnob.style.left = `${(a / 255) * 100}%`;
    alphaBar.style.setProperty("--opaque", toHex(withAlpha(c, 255)));
    swatch.style.setProperty("--c", toHex(c));
    hue.setAttribute("aria-valuenow", String(Math.round(hsv.h)));
    alphaBar.setAttribute("aria-valuenow", String(a));
    sv.setAttribute("aria-valuetext", `saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`);
    if (!fromHex) hex.value = toHex(c);
  };
  const emit = () => {
    sync();
    onChange(current());
  };

  const drag = (el: HTMLElement, fn: (fx: number, fy: number) => void) => {
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      fn(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)));
      emit();
    };
    el.addEventListener("pointerdown", (e) => {
      el.setPointerCapture(e.pointerId);
      move(e);
      const up = () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
    });
  };
  drag(sv, (fx, fy) => {
    hsv = { ...hsv, s: fx, v: 1 - fy };
  });
  drag(hue, (fx) => {
    hsv = { ...hsv, h: fx * 360 };
  });
  drag(alphaBar, (fx) => {
    a = Math.round(fx * 255);
  });

  const keys = (el: HTMLElement, fn: (d: number, big: boolean, vertical: boolean) => void) =>
    el.addEventListener("keydown", (e) => {
      const map: Record<string, [number, boolean]> = { ArrowRight: [1, false], ArrowLeft: [-1, false], ArrowUp: [1, true], ArrowDown: [-1, true] };
      const m = map[e.key];
      if (!m) return;
      e.preventDefault();
      e.stopPropagation();
      fn(m[0], e.shiftKey, m[1]);
      emit();
    });
  keys(sv, (d, big, vertical) => {
    const step = big ? 0.1 : 0.01;
    if (vertical) hsv = { ...hsv, v: Math.min(1, Math.max(0, hsv.v + d * step)) };
    else hsv = { ...hsv, s: Math.min(1, Math.max(0, hsv.s + d * step)) };
  });
  keys(hue, (d, big) => {
    hsv = { ...hsv, h: (hsv.h + d * (big ? 15 : 1) + 360) % 360 };
  });
  keys(alphaBar, (d, big) => {
    a = Math.min(255, Math.max(0, a + d * (big ? 16 : 1)));
  });

  hex.addEventListener("input", () => {
    const c = parseHex(hex.value);
    if (c === null) return;
    const next = toHsv(c);
    // keep hue when the colour is grey
    hsv = next.s === 0 ? { ...next, h: hsv.h } : next;
    a = alpha(c);
    sync(true);
    onChange(current());
  });
  hex.addEventListener("keydown", (e) => e.stopPropagation());

  sync();
  return h(
    "div",
    { class: "picker" },
    sv,
    hue,
    alphaBar,
    h(
      "div",
      { class: "row" },
      swatch,
      hex,
      onAddToPalette
        ? h("button", { type: "button", class: "btn", title: "Add to palette", onclick: () => onAddToPalette(current()) }, "Add")
        : null,
    ),
  );
}
