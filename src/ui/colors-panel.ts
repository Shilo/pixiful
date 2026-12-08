/**
 * Colors: the color well, the swatch strip and the palette menu (the color popover is in colors-popover.ts).
 */
import { paletteToHexText, toHex, collectColors, DEFAULT_PALETTE, type Color } from "../core/index.js";
import { downloadBlob, sanitizeFilename } from "../io/browser.js";
import { clear, h, setAttr, setStyle } from "./dom.js";
import { icon } from "./icons.js";
import type { MenuItem } from "./menu.js";
import { colorName, roving } from "./workspace-shared.js";
import * as FileIO from "./file-io.js";
import type { Workspace } from "./workspace.js";
import * as Layout from "./layout.js";

export function renderColors(ws: Workspace): void {
  const ed = ws.editor;
  const e = ws.els;
  setStyle(e.wellA, "--c", toHex(ed.primary));
  setStyle(e.wellB, "--c", toHex(ed.secondary));
  setAttr(e.well, "aria-label", ws.t("colors.well", { primary: colorName(ws.t, ed.primary), secondary: colorName(ws.t, ed.secondary) }));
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
export function selectSwatch(list: HTMLElement, hex: string): HTMLElement | null {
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

export function paletteMenuItems(ws: Workspace): MenuItem[] {
  const ed = ws.editor;
  return [
      { label: ws.t("colors.palette.load"), icon: "folder", disabled: !ed.doc.can("palette"), run: () => void FileIO.loadPalette(ws) },
      { label: ws.t("colors.palette.save"), icon: "download", run: () => {
        const filename = `${sanitizeFilename(ws.title)}.hex`;
        downloadBlob(new Blob([paletteToHexText(ed.doc.palette)], { type: "text/plain" }), filename);
        ws.notify(ws.t("colors.palette.saved", { filename }));
      } },
      "sep",
      { label: ws.t("colors.palette.fromArtwork"), icon: "picker", disabled: !ed.doc.can("palette"), run: () => {
        // Read only: `cel()` is for writing (it would copy a cel a save still shares).
        const datas = ed.doc.layers.flatMap((l) => ed.doc.frames.flatMap((f) => ed.doc.peekCel(l.id, f.id)?.data ?? []));
        const colors = collectColors(datas, 256);
        if (colors.length) ed.doc.setPalette(colors, "Palette from image");
        else ws.notify(ws.t("colors.palette.noColors"));
      } },
      { label: ws.t("colors.palette.restore"), icon: "rotate", disabled: !ed.doc.can("palette"), run: () => ed.doc.setPalette(DEFAULT_PALETTE, "Reset palette") },
  ];
}
