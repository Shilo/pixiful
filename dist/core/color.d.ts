/**
 * Colours are packed 32-bit integers laid out to match a little-endian
 * `Uint32Array` view over RGBA bytes (`ImageData.data`): 0xAABBGGRR.
 * Every browser engine we target is little-endian; `assertLittleEndian`
 * guards the assumption at startup.
 */
export type Color = number;
export declare const TRANSPARENT: Color;
export declare function rgba(r: number, g: number, b: number, a?: number): Color;
export declare function red(c: Color): number;
export declare function green(c: Color): number;
export declare function blue(c: Color): number;
export declare function alpha(c: Color): number;
export declare function withAlpha(c: Color, a: number): Color;
/** `#rrggbb` when opaque, `#rrggbbaa` otherwise. */
export declare function toHex(c: Color): string;
/** Parses `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa` (leading `#` optional). */
export declare function parseHex(input: string): Color | null;
/** Porter-Duff source-over of `src` onto `dst`, with an extra 0..1 opacity on src. */
export declare function blendOver(dst: Color, src: Color, opacity?: number): Color;
export interface Hsv {
    h: number;
    s: number;
    v: number;
}
export declare function toHsv(c: Color): Hsv;
export declare function fromHsv({ h, s, v }: Hsv, a?: number): Color;
export declare function assertLittleEndian(): void;
