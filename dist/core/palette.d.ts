import { type Color } from "./color.js";
export declare const DEFAULT_PALETTE: Color[];
export declare const DEFAULT_FOREGROUND: Color;
export declare const DEFAULT_BACKGROUND: Color;
/** Parses a GIMP .gpl palette or a plain list of hex colours (one per line, e.g. Lospec .hex). */
export declare function parsePaletteText(text: string): Color[];
export declare function paletteToHexText(colors: Color[]): string;
export declare function dedupe(colors: Color[]): Color[];
/** Every distinct opaque-or-translucent colour used in a set of buffers (ignores fully transparent). */
export declare function collectColors(datas: Iterable<Uint32Array>, limit?: number): Color[];
