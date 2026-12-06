/**
 * OpenAI adapter helpers, kept out of the adapter's entry so the
 * `pixiful/ai/openai` subpath exports only the provider. Tests import them directly.
 */
import type { Size } from "../ai-image.js";

const FIXED: readonly Size[] = [
  { width: 1024, height: 1024 },
  { width: 1536, height: 1024 },
  { width: 1024, height: 1536 },
];

/** The supported size closest in aspect ratio to the target (flexible: about 1024² pixels, sides multiples of 16). */
export function chooseSize(target: Size, flexible = false): Size {
  const want = Math.min(3, Math.max(1 / 3, target.width / target.height));
  if (flexible) {
    const r16 = (n: number) => Math.round(n / 16) * 16;
    return { width: r16(1024 * Math.sqrt(want)), height: r16(1024 / Math.sqrt(want)) };
  }
  let best = FIXED[0]!;
  for (const s of FIXED) if (Math.abs(Math.log(s.width / s.height / want)) < Math.abs(Math.log(best.width / best.height / want))) best = s;
  return best;
}
