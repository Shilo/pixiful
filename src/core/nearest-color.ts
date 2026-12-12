/** Index of the palette entry (0xBBGGRR) closest to `rgb` (0xBBGGRR), by weighted RGB distance. */
export function nearestColor(palette: readonly number[], rgb: number): number {
  let best = 0;
  let bestD = Infinity;
  const r = rgb & 255;
  const g = (rgb >>> 8) & 255;
  const b = (rgb >>> 16) & 255;
  for (let i = 0; i < palette.length; i++) {
    const p = palette[i]!;
    const dr = r - (p & 255);
    const dg = g - ((p >>> 8) & 255);
    const db = b - ((p >>> 16) & 255);
    const d = dr * dr * 2 + dg * dg * 4 + db * db * 3;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}
