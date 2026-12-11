/** Workspace helpers shared by the workspace and its UI modules: no workspace state. */
import { PixelDocument, type Color } from "../core/index.js";
import type { ToolId } from "../editor/editor.js";
import type { MessageKey, T } from "./i18n.js";
import { type IconName } from "./icons.js";
/** A color as people say it: "Transparent" for an empty color, which paints as the eraser does. */
export declare const colorName: (t: T, c: Color) => string;
export declare const imageDownloadFormats: Map<string, {
    extension: string;
    label: string;
    suffix: RegExp;
}>;
export interface ToolDef {
    id: ToolId;
    nameKey: MessageKey;
    /** The shortcut letter. */
    key: string;
    icon: IconName;
    /** One plain line for the tooltip. */
    aboutKey: MessageKey;
}
export declare const TOOLS: ToolDef[];
/** Generate: a workspace mode on top of Select's box (no public ToolId), shown only once AI is ready (ai-tool.ts). */
export declare const AI_TOOL: ToolDef;
/** The Hand tool has no button: its name is announced when Space or H selects it. */
export declare const HAND_TOOL_KEY: MessageKey;
export declare const SIZE_PRESETS: number[];
/**
 * Letters the editor's own shortcuts use without a modifier (tools, L, O, X, H, F, W and so on). A host
 * tool's shortcut may not take one of them.
 */
export declare const RESERVED_KEYS = "abcdefghilmnosuvwxyz";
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
export declare function hostTip(t: HostToolEntry): string;
/** Builds a host tool's icon from path data with createElementNS: host text never reaches innerHTML. */
export declare function hostIcon(paths: readonly string[]): SVGSVGElement;
/** A filmstrip tile: a document frame, or a position (occurrence) of the active clip. */
export interface FrameTile {
    id: string;
    occ: number | null;
    label: string;
    name: string;
    repeat: boolean;
}
export declare function popoverFocusables(container: HTMLElement): HTMLElement[];
/** Where a popover opens relative to its control. */
export type Placement = "below" | "above" | "beside" | "aside" | "art-side" | "panel";
/** The constructable stylesheet every editor's shadow root adopts (`adoptStyles`), built on first use. */
export declare let sharedSheet: CSSStyleSheet | null;
/**
 * Styles the shadow root with a constructable stylesheet, which a strict
 * Content-Security-Policy (no `style-src 'unsafe-inline'`) allows. Falls back
 * to a <style> element where constructable sheets are unavailable.
 */
export declare function adoptStyles(root: ShadowRoot): Node;
/**
 * Roving tabindex: a group of buttons is one Tab stop; arrow keys, Home and
 * End move between items (WAI-ARIA listbox/toolbar keyboard pattern).
 */
export declare function roving(container: HTMLElement, selector: string): void;
/** Largest integer scale an export may use without exceeding browser canvas/memory limits. */
export declare function maxExportScale(doc: PixelDocument, format: "png" | "gif" | "spritesheet", columns?: number): number;
/**
 * Zoom as a multiplier of actual size ("20×", "0.5×"): the same words the export scale uses.
 * `locale` writes the decimal mark as that language does ("0,5×").
 */
export declare function zoomLabel(cssZoom: number, locale?: string): string;
/**
 * The export scale offered first: the largest of 1×, 2×, 4× and 8× whose longer
 * side stays within 512 px, so a small drawing is not exported as a tiny image.
 */
export declare function defaultExportScale(doc: PixelDocument, format: "png" | "gif" | "spritesheet"): number;
export declare function canvasLabel(t: T, w: number, hgt: number): string;
/**
 * Esc cancels and closes menus, so in Chromium hold Esc to leave page full
 * screen instead of losing it on every tap. Other browsers ignore this.
 */
export declare function lockEscape(): void;
