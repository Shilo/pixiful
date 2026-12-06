/*!
 * Layer blend modes, ported from Aseprite's document library (src/doc/blend_funcs.cpp,
 * the "new blend" method it uses for display).
 * Copyright (c) 2019-2025 Igara Studio S.A. Copyright (c) 2001-2017 David Capello.
 * Released under the MIT license (see THIRD_PARTY_NOTICES.md).
 *
 * Loaded on demand: only documents with a non-normal layer blend mode need it.
 */
import type { Color } from "./color.js";
import { installBlendModes, type BlendFunction, type BlendMode } from "./document.js";
import { NORMAL_OVER_TRANSPARENT } from "./composite.js";

// Integer helpers matching pixman's MUL_UN8 / DIV_UN8 (8-bit fixed point with rounding).
const mul = (a: number, b: number): number => {
  const t = a * b + 0x80;
  return ((t >> 8) + t) >> 8;
};
const div = (a: number, b: number): number => Math.floor((a * 0xff + (b >> 1)) / b);
const pack = (r: number, g: number, b: number, a: number): Color => (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;

/** Aseprite's normal (source-over) blender, in integer math. `opacity` is 0..255. */
export function blendNormal(backdrop: Color, src: Color, opacity: number): Color {
  if (!(backdrop >>> 24)) return ((src & 0xffffff) | (mul(src >>> 24, opacity) << 24)) >>> 0;
  if (!(src >>> 24)) return backdrop;
  const Br = backdrop & 255, Bg = (backdrop >>> 8) & 255, Bb = (backdrop >>> 16) & 255, Ba = backdrop >>> 24;
  const Sr = src & 255, Sg = (src >>> 8) & 255, Sb = (src >>> 16) & 255;
  const Sa = mul(src >>> 24, opacity);
  const Ra = Sa + Ba - mul(Ba, Sa);
  // C++ integer division truncates toward zero.
  const f = (b: number, s: number) => b + Math.trunc(((s - b) * Sa) / Ra);
  return pack(f(Br, Sr), f(Bg, Sg), f(Bb, Sb), Ra);
}

function merge(backdrop: Color, src: Color, opacity: number): Color {
  const Ba = backdrop >>> 24, Sa = src >>> 24;
  let r: number, g: number, b: number;
  if (Ba === 0) {
    r = src & 255;
    g = (src >>> 8) & 255;
    b = (src >>> 16) & 255;
  } else if (Sa === 0) {
    r = backdrop & 255;
    g = (backdrop >>> 8) & 255;
    b = (backdrop >>> 16) & 255;
  } else {
    r = (backdrop & 255) + mul((src & 255) - (backdrop & 255), opacity);
    g = ((backdrop >>> 8) & 255) + mul(((src >>> 8) & 255) - ((backdrop >>> 8) & 255), opacity);
    b = ((backdrop >>> 16) & 255) + mul(((src >>> 16) & 255) - ((backdrop >>> 16) & 255), opacity);
  }
  const a = Ba + mul(Sa - Ba, opacity);
  return a === 0 ? 0 : pack(r, g, b, a);
}

type Channel = (b: number, s: number) => number;
const multiply: Channel = (b, s) => mul(b, s);
const screen: Channel = (b, s) => b + s - mul(b, s);
const hardLight: Channel = (b, s) => (s < 128 ? multiply(b, s << 1) : screen(b, (s << 1) - 255));
const channel: Record<string, Channel> = {
  multiply,
  screen,
  overlay: (b, s) => hardLight(s, b),
  darken: (b, s) => Math.min(b, s),
  lighten: (b, s) => Math.max(b, s),
  "color-dodge": (b, s) => {
    if (b === 0) return 0;
    s = 255 - s;
    return b >= s ? 255 : div(b, s);
  },
  "color-burn": (b, s) => {
    if (b === 255) return 255;
    b = 255 - b;
    return b >= s ? 0 : 255 - div(b, s);
  },
  "hard-light": hardLight,
  "soft-light": (ib, is) => {
    const b = ib / 255, s = is / 255;
    const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
    const r = s <= 0.5 ? b - (1 - 2 * s) * b * (1 - b) : b + (2 * s - 1) * (d - b);
    return Math.trunc(r * 255 + 0.5);
  },
  difference: (b, s) => Math.abs(b - s),
  exclusion: (b, s) => b + s - 2 * mul(b, s),
  addition: (b, s) => Math.min(b + s, 255),
  subtract: (b, s) => Math.max(b - s, 0),
  divide: (b, s) => (b === 0 ? 0 : b >= s ? 255 : div(b, s)),
};

// HSL modes (non-separable), in double precision like the original.
const lum = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b;
const sat = (r: number, g: number, b: number) => Math.max(r, g, b) - Math.min(r, g, b);
function clipColor(c: [number, number, number]): void {
  const l = lum(...c);
  const n = Math.min(...c);
  const x = Math.max(...c);
  if (n < 0) for (let i = 0; i < 3; i++) c[i] = l + ((c[i]! - l) * l) / (l - n);
  if (x > 1) for (let i = 0; i < 3; i++) c[i] = l + ((c[i]! - l) * (1 - l)) / (x - l);
}
function setLum(c: [number, number, number], l: number): void {
  const d = l - lum(...c);
  c[0] += d;
  c[1] += d;
  c[2] += d;
  clipColor(c);
}
function setSat(c: [number, number, number], s: number): void {
  const min = Math.min(...c);
  const range = Math.max(...c) - min;
  if (range > 0) for (let i = 0; i < 3; i++) c[i] = ((c[i]! - min) * s) / range;
  else c[0] = c[1] = c[2] = 0;
}
const rgb = (c: Color): [number, number, number] => [(c & 255) / 255, ((c >>> 8) & 255) / 255, ((c >>> 16) & 255) / 255];
type Hsl = (b: [number, number, number], s: [number, number, number]) => [number, number, number];
const hsl: Record<string, Hsl> = {
  hue: (b, s) => {
    setSat(s, sat(...b));
    setLum(s, lum(...b));
    return s;
  },
  saturation: (b, s) => {
    const l = lum(...b);
    setSat(b, sat(...s));
    setLum(b, l);
    return b;
  },
  color: (b, s) => {
    setLum(s, lum(...b));
    return s;
  },
  luminosity: (b, s) => {
    setLum(b, lum(...s));
    return b;
  },
};

/** Wraps a raw blend (backdrop, src) → src color in Aseprite's backdrop-alpha merge. */
function withMerge(raw: (backdrop: Color, src: Color) => Color): BlendFunction {
  const fn: BlendFunction = (backdrop, src, opacity) => {
    if (!(backdrop >>> 24)) return blendNormal(backdrop, src, opacity);
    const normal = blendNormal(backdrop, src, opacity);
    const blend = blendNormal(backdrop, ((raw(backdrop, src) & 0xffffff) | (src & 0xff000000)) >>> 0, opacity);
    const Ba = backdrop >>> 24;
    const toBlend = merge(normal, blend, Ba);
    return merge(toBlend, blend, mul(Ba, mul(src >>> 24, opacity)));
  };
  // Over a transparent backdrop this is blendNormal, which the compositor inlines.
  NORMAL_OVER_TRANSPARENT.add(fn);
  return fn;
}

const table: Partial<Record<BlendMode, BlendFunction>> = { normal: blendNormal };
for (const [name, f] of Object.entries(channel)) {
  table[name as BlendMode] = withMerge((b, s) => pack(f(b & 255, s & 255), f((b >>> 8) & 255, (s >>> 8) & 255), f((b >>> 16) & 255, (s >>> 16) & 255), 0));
}
for (const [name, f] of Object.entries(hsl)) {
  table[name as BlendMode] = withMerge((b, s) => {
    const [r, g, bl] = f(rgb(b), rgb(s));
    return pack(Math.trunc(255 * r), Math.trunc(255 * g), Math.trunc(255 * bl), 0);
  });
}

installBlendModes(table as Record<BlendMode, BlendFunction>);
export const BLEND_FUNCTIONS = table as Readonly<Record<BlendMode, BlendFunction>>;
