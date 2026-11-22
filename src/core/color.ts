/**
 * Colours are packed 32-bit integers laid out to match a little-endian
 * `Uint32Array` view over RGBA bytes (`ImageData.data`): 0xAABBGGRR.
 * Every browser engine we target is little-endian; `assertLittleEndian`
 * guards the assumption at startup.
 */
export type Color = number;

export const TRANSPARENT: Color = 0;

export function rgba(r: number, g: number, b: number, a = 255): Color {
  return (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
}

export function red(c: Color): number {
  return c & 255;
}
export function green(c: Color): number {
  return (c >>> 8) & 255;
}
export function blue(c: Color): number {
  return (c >>> 16) & 255;
}
export function alpha(c: Color): number {
  return (c >>> 24) & 255;
}

export function withAlpha(c: Color, a: number): Color {
  return ((c & 0x00ffffff) | ((a & 255) << 24)) >>> 0;
}

const hex2 = (n: number) => n.toString(16).padStart(2, "0");

/** `#rrggbb` when opaque, `#rrggbbaa` otherwise. */
export function toHex(c: Color): string {
  const base = `#${hex2(red(c))}${hex2(green(c))}${hex2(blue(c))}`;
  return alpha(c) === 255 ? base : base + hex2(alpha(c));
}

/** Parses `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa` (leading `#` optional). */
export function parseHex(input: string): Color | null {
  let s = input.trim().replace(/^#/, "");
  if (!/^[0-9a-f]+$/i.test(s)) return null;
  if (s.length === 3 || s.length === 4) s = [...s].map((ch) => ch + ch).join("");
  if (s.length === 6) s += "ff";
  if (s.length !== 8) return null;
  const n = parseInt(s, 16);
  return rgba((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);
}

/** Porter-Duff source-over of `src` onto `dst`, with an extra 0..1 opacity on src. */
export function blendOver(dst: Color, src: Color, opacity = 1): Color {
  const sa = (alpha(src) / 255) * opacity;
  if (sa <= 0) return dst;
  if (sa >= 1) return src;
  const da = alpha(dst) / 255;
  const oa = sa + da * (1 - sa);
  if (oa <= 0) return TRANSPARENT;
  const mix = (s: number, d: number) => Math.round((s * sa + d * da * (1 - sa)) / oa);
  return rgba(mix(red(src), red(dst)), mix(green(src), green(dst)), mix(blue(src), blue(dst)), Math.round(oa * 255));
}

export interface Hsv {
  h: number; // 0..360
  s: number; // 0..1
  v: number; // 0..1
}

export function toHsv(c: Color): Hsv {
  const r = red(c) / 255;
  const g = green(c) / 255;
  const b = blue(c) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

export function fromHsv({ h, s, v }: Hsv, a = 255): Color {
  const c = v * s;
  const hh = ((h % 360) + 360) % 360 / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 1) [r, g, b] = [c, x, 0];
  else if (hh < 2) [r, g, b] = [x, c, 0];
  else if (hh < 3) [r, g, b] = [0, c, x];
  else if (hh < 4) [r, g, b] = [0, x, c];
  else if (hh < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = v - c;
  return rgba(Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255), a);
}

export function assertLittleEndian(): void {
  const probe = new Uint8Array(new Uint32Array([0x0a0b0c0d]).buffer);
  if (probe[0] !== 0x0d) throw new Error("Big-endian platforms are not supported.");
}
