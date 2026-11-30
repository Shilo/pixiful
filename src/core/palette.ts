import { parseHex, rgba, type Color } from "./color.js";

/**
 * The default palette: 24 colours authored for this project (not taken from
 * any published palette). Ordered like a box of crayons: the twelve basics
 * first (they are the swatches a beginner sees on screen), then twelve
 * darker and lighter shades of them.
 */
const HEX = [
  "#14121c", "#ffffff", "#c24a3f", "#ec8a4b", "#f6c66d", "#4fa34a",
  "#4d9be6", "#2f56a8", "#8e4fa8", "#e284b8", "#7a5434", "#a9a5b4",
  "#3b3848", "#6e6a7c", "#e6e3ea", "#3a1d2b", "#7a2e3a", "#fbeeb0",
  "#173a3a", "#1f6b4f", "#a2d364", "#1b2a5c", "#9fd8f0", "#4a2a66",
];

export const DEFAULT_PALETTE: Color[] = HEX.map((h) => parseHex(h)!);

export const DEFAULT_FOREGROUND: Color = rgba(20, 18, 28);
export const DEFAULT_BACKGROUND: Color = rgba(255, 255, 255);

/** Parses a GIMP .gpl palette or a plain list of hex colours (one per line, e.g. Lospec .hex). */
export function parsePaletteText(text: string): Color[] {
  const out: Color[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") && !/^#[0-9a-f]{3,8}$/i.test(line)) continue;
    const gpl = line.match(/^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})/);
    if (gpl) {
      out.push(rgba(+gpl[1]!, +gpl[2]!, +gpl[3]!));
      continue;
    }
    const c = parseHex(line.split(/\s/)[0]!);
    if (c !== null) out.push(c);
  }
  return dedupe(out);
}

export function paletteToHexText(colors: Color[]): string {
  return colors.map((c) => (c & 0x00ffffff).toString(16).padStart(6, "0")).map((h) => h.replace(/(..)(..)(..)/, "$3$2$1")).join("\n") + "\n";
}

export function dedupe(colors: Color[]): Color[] {
  return [...new Set(colors)];
}

/** Every distinct opaque-or-translucent colour used in a set of buffers (ignores fully transparent). */
export function collectColors(datas: Iterable<Uint32Array>, limit = 4096): Color[] {
  const seen = new Set<Color>();
  for (const d of datas) {
    for (let i = 0; i < d.length; i++) {
      const c = d[i]!;
      if (c >>> 24 === 0) continue;
      seen.add(c);
      if (seen.size >= limit) return [...seen];
    }
  }
  return [...seen];
}
