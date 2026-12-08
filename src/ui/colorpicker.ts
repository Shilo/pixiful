import { alpha, fromHsv, parseHex, toHex, toHsv, withAlpha, type Color, type Hsv } from "../core/index.js";
import { formatPercent } from "svelte-whisper";
import { follow, h, setAttr, setProp, setStyle, setText } from "./dom.js";
import type { T } from "./i18n.js";

export interface ColorPicker {
  readonly el: HTMLElement;
  /** Shows a color chosen elsewhere, without disturbing an active drag or a hex draft. */
  set(c: Color): void;
}

/**
 * HSV picker: saturation/brightness field, hue and opacity tracks, hex field.
 * Mounted once per popover opening and updated in place, so drags, keyboard
 * focus and a half-typed hex value are never interrupted by re-renders.
 * `lang` is the editor's language (the workspace): the picker's words follow it.
 */
export function createColorPicker(lang: { readonly t: T; readonly locale: string }, initial: Color, onChange: (c: Color) => void): ColorPicker {
  const { t } = lang;
  let hsv: Hsv = toHsv(initial);
  let a = alpha(initial);
  let dragging = false;
  const svKnob = h("div", { class: "knob" });
  const hueKnob = h("div", { class: "knob" });
  const alphaKnob = h("div", { class: "knob" });
  const sv = h("div", { class: "sv", role: "slider", "aria-label": () => t("colors.picker.field"), tabindex: 0 }, svKnob);
  const hue = h("div", { class: "hue", role: "slider", "aria-label": () => t("colors.picker.hue"), "aria-valuemin": 0, "aria-valuemax": 360, tabindex: 0 }, hueKnob);
  const alphaBar = h("div", { class: "alpha", role: "slider", "aria-label": () => t("colors.picker.opacity"), "aria-valuemin": 0, "aria-valuemax": 255, tabindex: 0 }, alphaKnob);
  const hex = h("input", { type: "text", "aria-label": () => t("colors.picker.hex"), spellcheck: "false", autocomplete: "off", maxlength: 9 });
  const error = h("span", { class: "sr-only", role: "status" });
  const chip = h("div", { class: "preview-chip checks" });

  let invalid = false;

  const current = () => fromHsv(hsv, a);
  // Whole percents, as before: the rounded value is what gets formatted.
  const percent = (fraction: number) => formatPercent(Math.round(fraction * 100) / 100, 0, lang.locale);
  const describe = () => void setAttr(sv, "aria-valuetext", t("colors.picker.fieldValue", { saturation: percent(hsv.s), brightness: percent(hsv.v) }));
  const showError = () => void setText(error, invalid ? t("colors.picker.invalidHex") : "");
  const paint = (syncHex: boolean) => {
    const c = current();
    setStyle(sv, "--h", String(Math.round(hsv.h)));
    setStyle(svKnob, "left", `${hsv.s * 100}%`);
    setStyle(svKnob, "top", `${(1 - hsv.v) * 100}%`);
    setStyle(hueKnob, "left", `${(hsv.h / 360) * 100}%`);
    setStyle(alphaKnob, "left", `${(a / 255) * 100}%`);
    setStyle(alphaBar, "--opaque", toHex(withAlpha(c, 255)));
    setStyle(chip, "--c", toHex(c));
    setAttr(hue, "aria-valuenow", String(Math.round(hsv.h)));
    setAttr(alphaBar, "aria-valuenow", String(a));
    describe();
    if (syncHex) {
      setProp(hex, "value", toHex(c));
      setAttr(hex, "aria-invalid", null);
    }
  };
  const emit = () => {
    paint(true);
    onChange(current());
  };

  /** One pointer per gesture; every way a gesture can end cleans up. */
  const drag = (el: HTMLElement, fn: (fx: number, fy: number) => void) => {
    el.addEventListener("pointerdown", (e) => {
      if (dragging) return;
      dragging = true;
      const id = e.pointerId;
      el.setPointerCapture(id);
      el.focus({ preventScroll: true });
      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== id) return;
        const r = el.getBoundingClientRect();
        fn(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)));
        emit();
      };
      const end = (ev: PointerEvent) => {
        if (ev.pointerId !== id) return;
        dragging = false;
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", end);
        el.removeEventListener("pointercancel", end);
        el.removeEventListener("lostpointercapture", end);
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", end);
      el.addEventListener("pointercancel", end);
      el.addEventListener("lostpointercapture", end);
      move(e);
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

  // Hex: keep the draft while typing; commit complete values, or any valid value on Enter/blur.
  const commitHex = (final: boolean) => {
    const raw = hex.value.trim().replace(/^#/, "");
    const complete = raw.length === 6 || raw.length === 8;
    const c = parseHex(raw);
    if (c === null || (!complete && !final)) {
      if (final) {
        hex.setAttribute("aria-invalid", "true");
        invalid = true;
        error.textContent = t("colors.picker.invalidHex");
      }
      return;
    }
    const next = toHsv(c);
    hsv = next.s === 0 ? { ...next, h: hsv.h } : next; // keep hue for greys
    a = alpha(c);
    setAttr(hex, "aria-invalid", null);
    invalid = false;
    showError();
    paint(final);
    onChange(current());
  };
  hex.addEventListener("input", () => commitHex(false));
  hex.addEventListener("change", () => commitHex(true));
  hex.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitHex(true);
    }
    // Let Escape reach the popover so it closes; keep every other key away from editor shortcuts.
    if (e.key !== "Escape") e.stopPropagation();
  });

  paint(true);
  // Words written outside h(): read again when the language changes.
  follow(sv, describe);
  follow(error, showError);
  const el = h("div", { class: "picker" }, sv, hue, alphaBar, h("div", { class: "row" }, chip, hex), error);
  return {
    el,
    set(c: Color) {
      if (c === current() || dragging) return;
      const next = toHsv(c);
      hsv = next.s === 0 ? { ...next, h: hsv.h } : next;
      a = alpha(c);
      const root = el.getRootNode() as ShadowRoot | Document;
      paint(root.activeElement !== hex);
    },
  };
}
