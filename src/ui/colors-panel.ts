/**
 * Colors: the color well, the swatch strip, the color popover and the palette menu.
 */
import { paletteToHexText, TRANSPARENT, toHex, collectColors, DEFAULT_PALETTE, type Color } from "../core/index.js";
import { downloadBlob, sanitizeFilename } from "../io/browser.js";
import { createColorPicker } from "./colorpicker.js";
import { alt, clear, dropdownButton, h, setAttr, setProp, setStyle, setText, setTip, tip } from "./dom.js";
import { icon } from "./icons.js";
import type { MenuItem } from "./menu.js";
import { colorName, roving } from "./workspace-shared.js";
import * as Popovers from "./popovers.js";
import * as FileIO from "./file-io.js";
import * as Status from "./status.js";
import type { Workspace } from "./workspace.js";
import * as Layout from "./layout.js";

export function renderColors(ws: Workspace): void {
  const ed = ws.editor;
  const e = ws.els;
  setStyle(e.wellA, "--c", toHex(ed.primary));
  setStyle(e.wellB, "--c", toHex(ed.secondary));
  setAttr(e.well, "aria-label", `Colors: primary ${colorName(ed.primary)}, secondary ${colorName(ed.secondary)}`);
  const key = ws.paintColors.join(",") + "|" + ed.primary + "|" + ed.secondary;
  if (key === ws.lastPaletteKey) return;
  if (ws.lastPaletteKey && !ws.lastPaletteKey.endsWith(`|${ed.primary}|${ed.secondary}`)) {
    // The well answers a new color with a small pop (CSS; nothing under reduced motion).
    e.well.classList.remove("changed");
    void e.well.offsetWidth;
    e.well.classList.add("changed");
  }
  ws.lastPaletteKey = key;
  renderQuick(ws);
  Layout.syncQuickFade(ws);
  ws.colorsRefresh?.();
}

/** The swatch strip in the palette bar: the document palette, with the current color ringed. */
export function renderQuick(ws: Workspace): void {
  const ed = ws.editor;
  const q = ws.els.quick;
  const key = ws.paintColors.join(",");
  if (key !== ws.quickKey) {
    ws.quickKey = key;
    const active = ws.root.activeElement as HTMLElement | null;
    const focusedHex = active && q.contains(active) ? active.dataset.hex : undefined;
    clear(q);
    for (const c of ws.paintColors) {
      const hex = toHex(c);
      const b = h("button", { type: "button", class: "swatch checks", role: "option", "data-hex": hex, "aria-label": hex, style: `--c:${hex}` });
      b.addEventListener("click", () => {
        ed.setPrimary(c);
        // A small pop confirms the pick (CSS; nothing happens under reduced motion).
        b.classList.remove("picked");
        void b.offsetWidth;
        b.classList.add("picked");
      });
      b.addEventListener("contextmenu", (ev) => {
        ev.preventDefault();
        ed.setSecondary(c);
      });
      q.append(b);
    }
    if (focusedHex) (q.querySelector(`[data-hex="${focusedHex}"]`) as HTMLElement | null)?.focus();
  }
  const tabbable = selectSwatch(q, toHex(ed.primary));
  // Keep the current color in view when the strip scrolls (never scrolls the host page).
  if (tabbable && q.clientWidth && q.scrollWidth > q.clientWidth) {
    const l = tabbable.offsetLeft - q.offsetLeft;
    if (l < q.scrollLeft || l + tabbable.offsetWidth > q.scrollLeft + q.clientWidth) q.scrollLeft = l - (q.clientWidth - tabbable.offsetWidth) / 2;
  }
}

/**
 * Marks the swatches of a color as selected, with a roving tab stop on the first of them (the
 * first swatch when none is). Only the swatches whose state changes are written. Returns the
 * first selected swatch.
 */
function selectSwatch(list: HTMLElement, hex: string): HTMLElement | null {
  const swatches = list.querySelectorAll<HTMLElement>(".swatch");
  let selected: HTMLElement | null = null;
  for (const b of swatches) {
    if (b.dataset.hex === hex) {
      selected = b;
      break;
    }
  }
  const stop = selected ?? (list.firstElementChild as HTMLElement | null);
  for (const b of swatches) {
    setAttr(b, "aria-selected", String(b.dataset.hex === hex));
    setAttr(b, "tabindex", b === stop ? "0" : "-1");
  }
  return selected;
}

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
  const target = (w: "primary" | "secondary", label: string) =>
    h("button", {
      type: "button",
      class: "target checks",
      role: "radio",
      "data-which": w,
      "data-tip": tip(label, undefined, w === "primary" ? "The color you draw with" : "Right-click draws with this one"),
      onclick: () => {
        which = w;
        sync();
        picker.set(current());
      },
    });
  const tPrimary = target("primary", "Main color");
  const tSecondary = target("secondary", "Second color");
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
    { class: "targets", role: "radiogroup", "aria-label": "Color to edit" },
    tPrimary,
    tSecondary,
    whichLabel,
    h("span", { class: "grow" }),
    h("button", { type: "button", class: "icon", "aria-label": "Swap colors", "data-tip": tip("Swap the two colors", "X"), html: icon("swap"), onclick: () => ed.swapColors() }),
    pin,
    h("button", { type: "button", class: "sheet-done", onclick: () => {
      Popovers.closePopover(ws);
      ws.els.well.focus();
    } }, "Done"),
  );

  // Palette: rebuilt only when the palette itself changes.
  const grid = h("div", { class: "swatches", role: "listbox", "aria-label": "Palette" });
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
        "aria-label": "Transparent",
        "aria-description": "Erases as you draw",
        "data-tip": tip("Transparent", undefined, "Erases as you draw. Right-click to make it the second color"),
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
        "data-tip": tip(toHex(c), undefined, ed.doc.can("palette") ? `${alt.replace("+", "")}-click removes it from the palette` : undefined),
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
    "aria-label": "Add this color to the palette",
    "data-tip": "Add this color to the palette",
    html: icon("plus"),
    onclick: () => {
      const c = current();
      if (c >>> 24 !== 0 && !ed.doc.palette.includes(c)) ed.doc.setPalette([...ed.doc.palette, c], "Add color");
    },
  });
  const fixedHostPalette = !!ws.hostChrome?.timelineControls?.length && !ed.doc.can("palette");
  const paletteMenu = h("button", { type: "button", hidden: fixedHostPalette, "aria-label": "Palette actions", "aria-haspopup": "menu", html: icon("more") });
  Popovers.bindPopoverButton(ws, paletteMenu, () => Popovers.menu(ws, paletteMenu, [
    { label: "Back to Colors", icon: "chevronDown", panelBack: true, run: () => {} },
    ...paletteMenuItems(ws),
  ], "above", "Palette"));

  const picker = createColorPicker(current(), (c) => set(c));
  const scroller = h(
    "div",
    { class: "colors-body" },
    h("div", { class: "section-title" }, h("span", {}, "Palette"), h("span", { class: "title-actions" }, add, paletteMenu)),
    h("div", { class: "palette-row" }, grid),
    fixedHostPalette ? null : picker.el,
  );
  const zoom = dropdownButton({ class: "colors-zoom", "aria-haspopup": "menu" }, "Zoom");
  Popovers.bindPopoverButton(ws, zoom, () => Popovers.menu(ws, zoom, [
    { label: "Back to Colors", icon: "chevronDown", panelBack: true, run: () => {} },
    ...Status.zoomItems(ws),
  ], "above", "Zoom"));
  const body = h("div", { class: "colors", role: "dialog", "aria-label": "Colors" }, zoom, header, scroller);

  /** Patches everything in place: no element the user is touching is ever replaced. */
  const sync = () => {
    const key = ws.paintColors.join(",");
    if (key !== paletteKey) {
      paletteKey = key;
      buildSwatches();
    }
    setStyle(tPrimary, "--c", toHex(ed.primary));
    setStyle(tSecondary, "--c", toHex(ed.secondary));
    setAttr(tPrimary, "aria-label", `Main color ${colorName(ed.primary)}`);
    setAttr(tSecondary, "aria-label", `Second color ${colorName(ed.secondary)}`);
    setAttr(tPrimary, "aria-checked", String(which === "primary"));
    setAttr(tSecondary, "aria-checked", String(which === "secondary"));
    setText(whichLabel, which === "primary" ? "Main color" : "Second color");
    setProp(add, "disabled", current() >>> 24 === 0); // the empty color is not a palette color
    setAttr(pin, "aria-pressed", String(ws.colorsPinned));
    setAttr(pin, "aria-label", "Pin colors");
    setTip(pin, ws.colorsPinned ? "Unpin colors" : tip("Pin colors", undefined, "Stays open while you draw"));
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

export function paletteMenuItems(ws: Workspace): MenuItem[] {
  const ed = ws.editor;
  return [
      { label: "Load palette…", icon: "folder", disabled: !ed.doc.can("palette"), run: () => void FileIO.loadPalette(ws) },
      { label: "Save palette", icon: "download", run: () => {
        const filename = `${sanitizeFilename(ws.title)}.hex`;
        downloadBlob(new Blob([paletteToHexText(ed.doc.palette)], { type: "text/plain" }), filename);
        ws.notify(`Saved palette as ${filename}`);
      } },
      "sep",
      { label: "Replace with artwork colors", icon: "picker", disabled: !ed.doc.can("palette"), run: () => {
        // Read only: `cel()` is for writing (it would copy a cel a save still shares).
        const datas = ed.doc.layers.flatMap((l) => ed.doc.frames.flatMap((f) => ed.doc.peekCel(l.id, f.id)?.data ?? []));
        const colors = collectColors(datas, 256);
        if (colors.length) ed.doc.setPalette(colors, "Palette from image");
        else ws.notify("The image has no colors yet.");
      } },
      { label: "Restore default palette", icon: "rotate", disabled: !ed.doc.can("palette"), run: () => ed.doc.setPalette(DEFAULT_PALETTE, "Reset palette") },
  ];
}
