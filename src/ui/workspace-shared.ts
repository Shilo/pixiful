/** Workspace helpers shared by the workspace and its UI modules: no workspace state. */
import { PixelDocument, spritesheet, sheetColumns, MAX_EXPORT_AXIS, MAX_EXPORT_PIXELS, toHex, type Color } from "../core/index.js";
import type { ToolId } from "../editor/editor.js";
import { h, tip } from "./dom.js";
import type { MessageKey, T } from "./i18n.js";
import { formatNumber } from "svelte-whisper";
import { icon, type IconName } from "./icons.js";
import { STYLES } from "./styles.js";

/** A color as people say it: "Transparent" for an empty color, which paints as the eraser does. */
export const colorName = (t: T, c: Color): string => (c >>> 24 === 0 ? t("chrome.colors.transparent") : toHex(c));
export const imageDownloadFormats = new Map([
  ["image/png", { extension: "png", label: "PNG", suffix: /\.png$/i }],
  ["image/jpeg", { extension: "jpg", label: "JPEG", suffix: /\.jpe?g$/i }],
  ["image/webp", { extension: "webp", label: "WebP", suffix: /\.webp$/i }],
]);

export interface ToolDef {
  id: ToolId;
  nameKey: MessageKey;
  /** The shortcut letter. */
  key: string;
  icon: IconName;
  /** One plain line for the tooltip. */
  aboutKey: MessageKey;
}


export const TOOLS: ToolDef[] = [
  { id: "pencil", nameKey: "tools.pencil.name", key: "B", icon: "pencil", aboutKey: "tools.pencil.about" },
  { id: "eraser", nameKey: "tools.eraser.name", key: "E", icon: "eraser", aboutKey: "tools.eraser.about" },
  { id: "fill", nameKey: "tools.fill.name", key: "G", icon: "fill", aboutKey: "tools.fill.about" },
  { id: "picker", nameKey: "tools.picker.name", key: "I", icon: "picker", aboutKey: "tools.picker.about" },
  { id: "shape", nameKey: "tools.shape.name", key: "U", icon: "shape", aboutKey: "tools.shape.about" },
  { id: "select", nameKey: "tools.select.name", key: "M", icon: "select", aboutKey: "tools.select.about" },
  { id: "move", nameKey: "tools.move.name", key: "V", icon: "move", aboutKey: "tools.move.about" },
];

/** Generate: a workspace mode on top of Select's box (no public ToolId), shown only once AI is ready (ai-tool.ts). */
export const AI_TOOL: ToolDef = { id: "generate" as ToolId, nameKey: "tools.generate.name", key: "P", icon: "wand", aboutKey: "tools.generate.about" };
/** The Hand tool has no button: its name is announced when Space or H selects it. */
export const HAND_TOOL_KEY: MessageKey = "tools.hand.name";

export const SIZE_PRESETS = [16, 32, 64, 128];

/**
 * Letters the editor's own shortcuts use without a modifier (tools, L, O, X, H, F, W and so on). A host
 * tool's shortcut may not take one of them.
 */
export const RESERVED_KEYS = "abcdefghilmnosuvwxyz";

/** A host tool's native button (controller.setHostTools), already validated. */
export interface HostToolEntry {
  label: string;
  /** SVG path data on a 24 × 24 grid, drawn like the built-in icons. */
  icon: readonly string[];
  key: string | null;
  about: string | null;
  select(): void;
  active(): boolean;
}

/** A host tool's tooltip ("|" separates the tooltip's parts, so host text never contains one). The host's own words: shown as given. */
export function hostTip(t: HostToolEntry): string {
  const clean = (v: string | null) => (v ?? "").replaceAll("|", "/") || undefined;
  return tip(clean(t.label)!, clean(t.key), clean(t.about));
}

/** Builds a host tool's icon from path data with createElementNS: host text never reaches innerHTML. */
export function hostIcon(paths: readonly string[]): SVGSVGElement {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  const attrs: Record<string, string> = { class: "icon", viewBox: "0 0 24 24", width: "20", height: "20", fill: "none", stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", focusable: "false" };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  for (const d of paths) {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    svg.append(p);
  }
  return svg;
}

/** A filmstrip tile: a document frame, or a position (occurrence) of the active clip. */
export interface FrameTile {
  id: string;
  occ: number | null;
  label: string;
  name: string;
  repeat: boolean;
}

export function popoverFocusables(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>("button, input, select, [tabindex]")]
    .filter((el) => el.tabIndex >= 0 && !el.matches(":disabled") && el.offsetParent !== null);
}

/** Where a popover opens relative to its control. */
export type Placement = "below" | "above" | "beside" | "aside" | "art-side" | "panel";

/** The constructable stylesheet every editor's shadow root adopts (`adoptStyles`), built on first use. */
export let sharedSheet: CSSStyleSheet | null = null;

/**
 * Styles the shadow root with a constructable stylesheet, which a strict
 * Content-Security-Policy (no `style-src 'unsafe-inline'`) allows. Falls back
 * to a <style> element where constructable sheets are unavailable.
 */
export function adoptStyles(root: ShadowRoot): Node {
  try {
    if (!sharedSheet) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(STYLES);
      sharedSheet = sheet;
    }
    if (!root.adoptedStyleSheets.includes(sharedSheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sharedSheet];
    return document.createComment(" pixiful-editor styles are adopted ");
  } catch {
    return h("style", {}, STYLES);
  }
}

/**
 * Roving tabindex: a group of buttons is one Tab stop; arrow keys, Home and
 * End move between items (WAI-ARIA listbox/toolbar keyboard pattern).
 */
export function roving(container: HTMLElement, selector: string): void {
  container.addEventListener("keydown", (ev) => {
    const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
    if (!keys.includes(ev.key)) return;
    const items = [...container.querySelectorAll<HTMLElement>(selector)];
    const root = container.getRootNode() as ShadowRoot;
    const i = items.indexOf(root.activeElement as HTMLElement);
    if (i < 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    const next = ev.key === "Home" ? 0 : ev.key === "End" ? items.length - 1 : i + (ev.key === "ArrowLeft" || ev.key === "ArrowUp" ? -1 : 1);
    const target = items[Math.max(0, Math.min(items.length - 1, next))];
    if (!target) return;
    for (const it of items) it.tabIndex = it === target ? 0 : -1;
    target.focus();
  });
}

/** Largest integer scale an export may use without exceeding browser canvas/memory limits. */
export function maxExportScale(doc: PixelDocument, format: "png" | "gif" | "spritesheet", columns?: number): number {
  const MAX_AXIS = MAX_EXPORT_AXIS;
  const MAX_PIXELS = MAX_EXPORT_PIXELS;
  const n = doc.frames.length;
  const cols = format === "spritesheet" ? sheetColumns(doc, columns) : 1;
  const rows = format === "spritesheet" ? Math.ceil(n / cols) : 1;
  const w = doc.width * cols;
  const h = doc.height * rows;
  let s = Math.floor(Math.min(MAX_AXIS / w, MAX_AXIS / h, Math.sqrt(MAX_PIXELS / (w * h))));
  if (format === "gif") s = Math.min(s, Math.floor(Math.sqrt((512 * 1024 * 1024) / (doc.width * doc.height * n))));
  return Math.max(0, Math.min(64, s));
}

/**
 * Zoom as a multiplier of actual size ("20×", "0.5×"): the same words the export scale uses.
 * `locale` writes the decimal mark as that language does ("0,5×").
 */
export function zoomLabel(cssZoom: number, locale?: string): string {
  const precision = cssZoom < 0.1 ? 100 : 10;
  const z = Math.round(cssZoom * precision) / precision;
  return `${locale ? formatNumber(z, { maximumFractionDigits: 2, useGrouping: false }, locale) : z}×`;
}

/**
 * The export scale offered first: the largest of 1×, 2×, 4× and 8× whose longer
 * side stays within 512 px, so a small drawing is not exported as a tiny image.
 */
export function defaultExportScale(doc: PixelDocument, format: "png" | "gif" | "spritesheet"): number {
  const max = maxExportScale(doc, format);
  const cols = format === "spritesheet" ? sheetColumns(doc) : 1;
  const rows = format === "spritesheet" ? Math.ceil(doc.frames.length / cols) : 1;
  const side = Math.max(doc.width * cols, doc.height * rows);
  let best = 1;
  for (const s of [2, 4, 8]) if (s <= max && side * s <= 512) best = s;
  return Math.max(1, Math.min(best, Math.max(1, max)));
}

export function canvasLabel(t: T, w: number, hgt: number): string {
  return t("chrome.canvas.label", { width: w, height: hgt });
}

type KeyboardLock = { lock(keys: string[]): Promise<void>; unlock(): void };

/**
 * Esc cancels and closes menus, so in Chromium hold Esc to leave page full
 * screen instead of losing it on every tap. Other browsers ignore this.
 */
export function lockEscape(): void {
  const keyboard = (navigator as Navigator & { keyboard?: Partial<KeyboardLock> }).keyboard;
  if (!keyboard?.lock || !keyboard.unlock) return;
  keyboard.lock(["Escape"]).then(() => {
    const release = () => {
      if (document.fullscreenElement) return;
      document.removeEventListener("fullscreenchange", release);
      keyboard.unlock?.();
    };
    document.addEventListener("fullscreenchange", release);
    release();
  }, () => {});
}
