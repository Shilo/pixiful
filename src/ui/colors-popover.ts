/**
 * The color popover (targets, palette and picker) ships in the rare-dialogs chunk, fetched once the editor is idle
 * after its first frame, so the picker is not part of the editor's first load (see lazy-dialogs.ts).
 */
import { TRANSPARENT, toHex, type Color } from "../core/index.js";
import { createColorPicker } from "./colorpicker.js";
import { dropdownButton, h, setAttr, setProp, setStyle, setText, setTip, tip, clear, alt, type Live } from "./dom.js";
import { icon } from "./icons.js";
import { colorName, roving } from "./workspace-shared.js";
import { paletteMenuItems, selectSwatch } from "./colors-panel.js";
import * as Popovers from "./popovers.js";
import * as Status from "./status.js";
import type { Workspace } from "./workspace.js";

/**
 * The color popover: primary/secondary targets, the palette, and a picker.
 * It can be pinned open for palette work.
 */
export function openColors(ws: Workspace, initial: "primary" | "secondary"): void {
  const ed = ws.editor;
  let which = initial;
  const current = () => (which === "primary" ? ed.primary : ed.secondary);
  const set = (c: Color) => (which === "primary" ? ed.setPrimary(c) : ed.setSecondary(c));

  // Targets: primary / secondary
  const target = (w: "primary" | "secondary", label: Live) =>
    h("button", {
      type: "button",
      class: "target checks",
      role: "radio",
      "data-which": w,
      "data-tip": () => tip(label(), undefined, ws.t(w === "primary" ? "colors.target.mainAbout" : "colors.target.secondAbout")),
      onclick: () => {
        which = w;
        sync();
        picker.set(current());
      },
    });
  const tPrimary = target("primary", ws.l("colors.target.main"));
  const tSecondary = target("secondary", ws.l("colors.target.second"));
  const whichLabel = h("span", { class: "which" });
  const pin = h("button", {
    type: "button",
    class: "icon pin",
    html: icon("pin"),
    onclick: () => {
      ws.colorsPinned = !ws.colorsPinned;
      sync();
      ws.repositionPopover?.(); // pinned, it steps aside so the drawing is clear
    },
  });
  const header = h(
    "div",
    { class: "targets", role: "radiogroup", "aria-label": ws.l("colors.target.group") },
    tPrimary,
    tSecondary,
    whichLabel,
    h("span", { class: "grow" }),
    h("button", { type: "button", class: "icon", "aria-label": ws.l("colors.swap"), "data-tip": () => tip(ws.t("colors.swapTip"), "X"), html: icon("swap"), onclick: () => ed.swapColors() }),
    pin,
    h("button", { type: "button", class: "sheet-done", onclick: () => {
      Popovers.closePopover(ws);
      ws.els.well.focus();
    } }, ws.l("colors.done")),
  );

  // Palette: rebuilt only when the palette itself changes.
  const grid = h("div", { class: "swatches", role: "listbox", "aria-label": ws.l("colors.palette.title") });
  roving(grid, ".swatch");
  let paletteKey = "";
  const buildSwatches = () => {
    const focusedHex = (ws.root.activeElement as HTMLElement | null)?.closest?.(".swatches") ? (ws.root.activeElement as HTMLElement).dataset.hex : undefined;
    clear(grid);
    // Transparent: not a palette color but a way to erase with any drawing tool, most usefully
    // as the second color so right-click erases. Offered only where the eraser is allowed.
    if (ed.toolAllowed("eraser")) {
      const clearSwatch = h("button", {
        type: "button",
        class: "swatch checks clear",
        role: "option",
        "data-hex": toHex(TRANSPARENT),
        "aria-label": ws.l("colors.transparent"),
        "aria-description": ws.l("colors.palette.transparentAbout"),
        "data-tip": () => tip(ws.t("colors.transparent"), undefined, ws.t("colors.palette.transparentTip")),
        style: `--c:${toHex(TRANSPARENT)}`,
      });
      clearSwatch.addEventListener("click", () => set(TRANSPARENT));
      clearSwatch.addEventListener("contextmenu", (ev) => {
        ev.preventDefault();
        ed.setSecondary(TRANSPARENT);
      });
      grid.append(clearSwatch);
    }
    ws.paintColors.forEach((c, i) => {
      const b = h("button", {
        type: "button",
        class: "swatch checks",
        role: "option",
        "data-hex": toHex(c),
        "aria-label": toHex(c),
        "data-tip": ed.doc.can("palette") ? () => tip(toHex(c), undefined, ws.t("colors.palette.remove", { key: alt.replace("+", "") })) : toHex(c),
        style: `--c:${toHex(c)}`,
      });
      b.addEventListener("click", (ev) => {
        if (ev.altKey) ws.attempt(() => ed.doc.setPalette(ed.doc.palette.filter((_, j) => j !== i), "Remove color"));
        else set(c);
      });
      b.addEventListener("contextmenu", (ev) => {
        ev.preventDefault();
        ed.setSecondary(c);
      });
      grid.append(b);
    });
    if (focusedHex) (grid.querySelector(`[data-hex="${focusedHex}"]`) as HTMLElement | null)?.focus();
  };
  const add = h("button", {
    type: "button",
    hidden: !ed.doc.can("palette"), // never offer an action the policy refuses
    class: "swatch add",
    "aria-label": ws.l("colors.palette.add"),
    "data-tip": ws.l("colors.palette.add"),
    html: icon("plus"),
    onclick: () => {
      const c = current();
      if (c >>> 24 !== 0 && !ed.doc.palette.includes(c)) ed.doc.setPalette([...ed.doc.palette, c], "Add color");
    },
  });
  const fixedHostPalette = !!ws.hostChrome?.timelineControls?.length && !ed.doc.can("palette");
  const paletteMenu = h("button", { type: "button", hidden: fixedHostPalette, "aria-label": ws.l("colors.palette.actions"), "aria-haspopup": "menu", html: icon("more") });
  Popovers.bindPopoverButton(ws, paletteMenu, () => Popovers.menu(ws, paletteMenu, [
    { label: ws.t("colors.back"), icon: "chevronDown", panelBack: true, run: () => {} },
    ...paletteMenuItems(ws),
  ], "above", ws.t("colors.palette.title")));

  const picker = createColorPicker(ws, current(), (c) => set(c));
  const scroller = h(
    "div",
    { class: "colors-body" },
    h("div", { class: "section-title" }, h("span", {}, ws.l("colors.palette.title")), h("span", { class: "title-actions" }, add, paletteMenu)),
    h("div", { class: "palette-row" }, grid),
    fixedHostPalette ? null : picker.el,
  );
  const zoom = dropdownButton({ class: "colors-zoom", "aria-haspopup": "menu" }, ws.l("colors.zoom"));
  Popovers.bindPopoverButton(ws, zoom, () => Popovers.menu(ws, zoom, [
    { label: ws.t("colors.back"), icon: "chevronDown", panelBack: true, run: () => {} },
    ...Status.zoomItems(ws),
  ], "above", ws.t("colors.zoom")));
  const body = h("div", { class: "colors", role: "dialog", "aria-label": ws.l("colors.title") }, zoom, header, scroller);

  /** Patches everything in place: no element the user is touching is ever replaced. */
  const sync = () => {
    const key = ws.paintColors.join(",");
    if (key !== paletteKey) {
      paletteKey = key;
      buildSwatches();
    }
    setStyle(tPrimary, "--c", toHex(ed.primary));
    setStyle(tSecondary, "--c", toHex(ed.secondary));
    setAttr(tPrimary, "aria-label", ws.t("colors.target.mainNamed", { color: colorName(ws.t, ed.primary) }));
    setAttr(tSecondary, "aria-label", ws.t("colors.target.secondNamed", { color: colorName(ws.t, ed.secondary) }));
    setAttr(tPrimary, "aria-checked", String(which === "primary"));
    setAttr(tSecondary, "aria-checked", String(which === "secondary"));
    setText(whichLabel, ws.t(which === "primary" ? "colors.target.main" : "colors.target.second"));
    setProp(add, "disabled", current() >>> 24 === 0); // the empty color is not a palette color
    setAttr(pin, "aria-pressed", String(ws.colorsPinned));
    setAttr(pin, "aria-label", ws.t("colors.pin"));
    setTip(pin, ws.colorsPinned ? ws.t("colors.unpin") : tip(ws.t("colors.pin"), undefined, ws.t("colors.pinAbout")));
    const cur = current();
    selectSwatch(grid, toHex(cur));
    picker.set(cur);
  };
  sync();
  ws.colorsRefresh = () => {
    if (body.isConnected) sync();
  };
  // Above the palette bar (beside the rail when the well sits there, on short wide hosts).
  // Kept open, it steps aside into the matte so the drawing is clear.
  Popovers.openPopover(ws, ws.els.well, body, () => (ws.els.well.parentElement === ws.els.rail ? "beside" : ws.colorsPinned ? "aside" : "above"), () => ws.colorsPinned);
}
