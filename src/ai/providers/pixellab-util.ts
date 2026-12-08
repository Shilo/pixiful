/**
 * PixelLab adapter helpers, kept out of the adapter's entry so the
 * `pixiful/ai/pixellab` subpath exports only the provider. Tests import them directly.
 */
import type { AiCost, AiRaster } from "../types.js";
import type { Size } from "../ai-image.js";

const up = (n: number, step: number) => Math.ceil(n / step) * step;

/** The smallest canvas ≥ `s` the endpoint accepts: sides ≥ min, multiples of step, square when a side is below `square`. */
export function padSize(s: Size, min: number, step = 1, square = 0): Size {
  let width = up(Math.max(min, s.width), step);
  let height = up(Math.max(min, s.height), step);
  if (Math.min(width, height) < square) width = height = Math.max(width, height);
  return { width, height };
}

export type PixelLabUsage = { type?: string; usd?: number | null; generations?: number | null } | null | undefined;

/** Two runs' costs together (a run in parts); unknown when either kind is missing from one of them. */
export function addCost(a: AiCost | undefined, b: AiCost | undefined): AiCost | undefined {
  if (!a || !b) return a ?? b;
  if (typeof a.usd === "number" && typeof b.usd === "number") return { usd: Math.round((a.usd + b.usd) * 1e6) / 1e6 };
  if (a.units && b.units && a.units.unit === b.units.unit) return { units: { amount: a.units.amount + b.units.amount, unit: a.units.unit } };
  return undefined;
}

/** A cost from PixelLab's `usage`. */
export function toCost(u: PixelLabUsage): AiCost | undefined {
  if (!u) return undefined;
  if (u.type === "generations" && typeof u.generations === "number") return { units: { amount: u.generations, unit: "generations" } };
  if (typeof u.usd === "number") return { usd: u.usd };
  return undefined;
}

/** `r` centered on a transparent `pad` canvas (as the codec pads). */
export function centered(r: AiRaster, pad: Size): AiRaster {
  const data = new Uint8ClampedArray(pad.width * pad.height * 4);
  const ox = (pad.width - r.width) >> 1;
  const oy = (pad.height - r.height) >> 1;
  for (let y = 0; y < r.height; y++) data.set(r.data.subarray(y * r.width * 4, (y + 1) * r.width * 4), ((y + oy) * pad.width + ox) * 4);
  return { width: pad.width, height: pad.height, data };
}

/**
 * Inpaint context: the picture (nearest-neighbor, fit to the window's height and at most twice its width, so the
 * whole stays within 3× the window as /pro-flash/capabilities allows) left of the window; `box` is the window in it.
 */
export function sideBySide(pic: AiRaster, win: AiRaster) {
  const W = win.width;
  const H = win.height;
  const k = Math.min(H / pic.height, (2 * W) / pic.width);
  const pw = Math.max(1, Math.round(pic.width * k));
  const ph = Math.max(1, Math.round(pic.height * k));
  const w = pw + W;
  const oy = (H - ph) >> 1;
  const data = new Uint8ClampedArray(w * H * 4);
  for (let y = 0; y < ph; y++) {
    const sy = Math.floor((y * pic.height) / ph);
    for (let x = 0; x < pw; x++) {
      const i = (sy * pic.width + Math.floor((x * pic.width) / pw)) * 4;
      data.set(pic.data.subarray(i, i + 4), ((y + oy) * w + x) * 4);
    }
  }
  for (let y = 0; y < H; y++) data.set(win.data.subarray(y * W * 4, (y + 1) * W * 4), (y * w + pw) * 4);
  return { raster: { width: w, height: H, data }, box: { x: pw, y: 0, width: W, height: H } };
}

/** The longest side `img` may have to fit inside `box` on both sides (never more than it has: no upscale). */
export const inside = (img: Size, box: Size) => Math.max(1, Math.min(Math.max(img.width, img.height), Math.floor(Math.min(box.width / img.width, box.height / img.height) * Math.max(img.width, img.height))));

/** `pic` fit inside `size` (nearest-neighbor, up or down, aspect kept) and centered on a transparent `size` canvas. */
export function fitted(pic: AiRaster, size: Size): AiRaster {
  const k = Math.min(size.width / pic.width, size.height / pic.height);
  const w = Math.max(1, Math.min(size.width, Math.round(pic.width * k)));
  const h = Math.max(1, Math.min(size.height, Math.round(pic.height * k)));
  const ox = (size.width - w) >> 1;
  const oy = (size.height - h) >> 1;
  const data = new Uint8ClampedArray(size.width * size.height * 4);
  for (let y = 0; y < h; y++) {
    const sy = Math.floor((y * pic.height) / h);
    for (let x = 0; x < w; x++) {
      const i = (sy * pic.width + Math.floor((x * pic.width) / w)) * 4;
      data.set(pic.data.subarray(i, i + 4), ((y + oy) * size.width + x + ox) * 4);
    }
  }
  return { width: size.width, height: size.height, data };
}

// ───────── Enhance prompt ─────────

/** The Pixen enhancer's `image_size`: sides 16–768 in multiples of 4, at most 512 × 512 pixels, square when a side is below 32. */
export function enhanceSize(s: Size): Size {
  let { width, height } = padSize(s, 16, 4, 32);
  const k = Math.min(1, 768 / Math.max(width, height), Math.sqrt(262_144 / (width * height)));
  if (k < 1) {
    width = Math.max(32, Math.floor((width * k) / 4) * 4);
    height = Math.max(32, Math.floor((height * k) / 4) * 4);
  }
  return { width, height };
}

/** Two frames side by side, the first on the left (the second fit to the first's size), for one picture to read. */
export function sideBySideFrames(a: AiRaster, b: AiRaster): AiRaster {
  const end = b.width === a.width && b.height === a.height ? b : fitted(b, a);
  const w = a.width * 2;
  const data = new Uint8ClampedArray(w * a.height * 4);
  for (let y = 0; y < a.height; y++) {
    data.set(a.data.subarray(y * a.width * 4, (y + 1) * a.width * 4), y * w * 4);
    data.set(end.data.subarray(y * a.width * 4, (y + 1) * a.width * 4), (y * w + a.width) * 4);
  }
  return { width: w, height: a.height, data };
}

/** The words as a JSON string: quoted, with any quotes inside escaped, so they never read as part of the instruction. */
const quoted = (words: string) => JSON.stringify(words);

/**
 * image-to-text's instruction for a change to the art it is shown. Live (8 December 2026): "add a red hat" came back
 * as "Add a red hat on top of the grey circular head."; "replace the sword with an axe" named the blade and hilt it
 * replaces. The Pixen enhancer, shown no art, made a whole new character of an edit.
 */
export const editInstruction = (words: string, max: number, box: boolean) =>
  `The person wants to change this pixel art${box ? " (the picture is the selected area and a margin around it)" : ""}: ${quoted(words)}. ` +
  "Rewrite that as one clear edit instruction for a pixel-art image editor. Describe only the change, with concrete details " +
  "(shapes, colors, size, where it goes, using what you see); don't describe the rest of the picture. " +
  `At most ${max} characters, plain text on one line. Output only the instruction.`;

/** image-to-text's instruction for the motion between two frames shown side by side (Fill in between). */
export const betweenInstruction = (words: string, max: number) =>
  `These are two frames of a pixel-art animation: the first on the left, the last on the right. The person describes what happens between them: ${quoted(words)}. ` +
  "Rewrite it as one clear description of the motion from the left frame to the right one, in order: describe movement, not appearance, and no camera or style words. " +
  `At most ${max} characters, plain text on one line. Output only the description.`;

type EnhanceRequest = {
  readonly model: string; readonly prompt: string; readonly action?: string; readonly size: Size; readonly source?: AiRaster; readonly mask?: unknown;
  readonly frames?: readonly AiRaster[]; readonly current?: number;
  readonly background: string; readonly options?: Readonly<Record<string, boolean | number | string>>; readonly attachments?: readonly { readonly image: AiRaster }[];
};

/**
 * Enhance prompt's request for `r` (`max`: the most characters wanted): the endpoint, its JSON body and the field
 * the words come back in. `png` encodes a picture as base64 PNG.
 * - Something new: the Pixen enhancer, with the size, the background and the style options the person set.
 * - A change (a layer, a box, Edit all frames): image-to-text, shown the art, asked for the change only.
 * - Make it move: the animation enhancer for the tier's engine, with its first frame, the end pose and the frame count.
 * - Fill in between: image-to-text, shown both frames side by side.
 */
export async function enhanceBody(r: EnhanceRequest, max: number, png: (r: AiRaster) => Promise<string>): Promise<{ path: string; body: Record<string, unknown>; field: "enhanced_prompt" | "text" }> {
  const opt = (id: string) => r.options?.[id];
  const img = async (x: AiRaster) => ({ type: "base64", base64: await png(x), format: "png" });
  if (r.action === "animate") {
    if (!r.source) throw new TypeError("Make it move needs its first frame");
    const long = r.model !== "pixel-art";
    const n = Number(opt("frames"));
    const frames = long ? Math.min(40, Math.max(4, Math.round((n || 16) / 4) * 4)) : Math.min(16, Math.max(4, Math.round((n || 8) / 2) * 2));
    const end = r.attachments?.[0];
    return {
      path: "enhance-animation-v3-prompt",
      field: "enhanced_prompt",
      body: {
        first_frame: await img(r.source),
        // An attached picture is the pose it ends on, fit inside the first frame as the run sends it.
        ...(end && { last_frame: await img(fitted(end.image, r.size)) }),
        action: r.prompt.slice(0, 500),
        engine: long ? "pixminimax" : "v3",
        frame_count: frames,
      },
    };
  }
  if (r.action === "fill-between") {
    const [start, next] = r.frames ?? [];
    const end = r.attachments?.[0]?.image ?? next;
    if (!start || !end) throw new TypeError("Fill in between needs two frames");
    return { path: "image-to-text", field: "text", body: { image: await img(sideBySideFrames(start, end)), prompt: betweenInstruction(r.prompt, Math.min(max, 450)) } };
  }
  const art = r.action === "edit-frames" ? r.frames?.[r.current ?? 0] ?? r.frames?.[0] : r.source;
  if (art) return { path: "image-to-text", field: "text", body: { image: await img(art), prompt: editInstruction(r.prompt, Math.min(max, 450), !!r.mask) } };
  const style: Record<string, string> = {};
  // Only what the person set: left out, the enhancer picks no facing for them (an invented one would fight the art).
  for (const k of ["outline", "detail", "view", "direction"]) {
    const v = opt(k);
    if (typeof v === "string" && v) style[k] = v;
  }
  return {
    path: "enhance-pixen-prompt",
    field: "enhanced_prompt",
    body: { description: r.prompt.slice(0, 2000), image_size: enhanceSize(r.size), no_background: r.background === "transparent", ...style },
  };
}

/**
 * The words of a reply. The Pixen enhancer ends a transparent create with "on a solid color background" (probes, 7
 * December 2026): the run's own no_background makes it transparent, so that clause only fights the setting and goes.
 */
export function enhancedText(reply: Record<string, unknown>, field: "enhanced_prompt" | "text"): string {
  const v = reply[field];
  const t = typeof v === "string" ? v.trim() : "";
  return field === "text" ? t : t.replace(/,?\s*(set )?(on|against) an? (solid|plain|blank|simple|neutral|transparent|single)[\w -]{0,20}background\.?$/i, ".").replace(/\.\.$/, ".").trim();
}
