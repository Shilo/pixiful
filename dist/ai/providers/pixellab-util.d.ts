/**
 * PixelLab adapter helpers, kept out of the adapter's entry so the
 * `pixiful/ai/pixellab` subpath exports only the provider. Tests import them directly.
 */
import type { AiCost, AiRaster } from "../types.js";
import type { Size } from "../ai-image.js";
/** The smallest canvas ≥ `s` the endpoint accepts: sides ≥ min, multiples of step, square when a side is below `square`. */
export declare function padSize(s: Size, min: number, step?: number, square?: number): Size;
export type PixelLabUsage = {
    type?: string;
    usd?: number | null;
    generations?: number | null;
} | null | undefined;
/** Two runs' costs together (a run in parts); unknown when either kind is missing from one of them. */
export declare function addCost(a: AiCost | undefined, b: AiCost | undefined): AiCost | undefined;
/** A cost from PixelLab's `usage`. */
export declare function toCost(u: PixelLabUsage): AiCost | undefined;
/** `r` centered on a transparent `pad` canvas (as the codec pads). */
export declare function centered(r: AiRaster, pad: Size): AiRaster;
/**
 * Inpaint context: the picture (nearest-neighbor, fit to the window's height and at most twice its width, so the
 * whole stays within 3× the window as /pro-flash/capabilities allows) left of the window; `box` is the window in it.
 */
export declare function sideBySide(pic: AiRaster, win: AiRaster): {
    raster: {
        width: number;
        height: number;
        data: Uint8ClampedArray<ArrayBuffer>;
    };
    box: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
};
/** The longest side `img` may have to fit inside `box` on both sides (never more than it has: no upscale). */
export declare const inside: (img: Size, box: Size) => number;
/** `pic` fit inside `size` (nearest-neighbor, up or down, aspect kept) and centered on a transparent `size` canvas. */
export declare function fitted(pic: AiRaster, size: Size): AiRaster;
/** The Pixen enhancer's `image_size`: sides 16–768 in multiples of 4, at most 512 × 512 pixels, square when a side is below 32. */
export declare function enhanceSize(s: Size): Size;
/** Two frames side by side, the first on the left (the second fit to the first's size), for one picture to read. */
export declare function sideBySideFrames(a: AiRaster, b: AiRaster): AiRaster;
/**
 * image-to-text's instruction for a change to the art it is shown. Live (8 December 2026): "add a red hat" came back
 * as "Add a red hat on top of the grey circular head."; "replace the sword with an axe" named the blade and hilt it
 * replaces. The Pixen enhancer, shown no art, made a whole new character of an edit.
 */
export declare const editInstruction: (words: string, max: number, box: boolean) => string;
/** image-to-text's instruction for the motion between two frames shown side by side (Fill in between). */
export declare const betweenInstruction: (words: string, max: number) => string;
type EnhanceRequest = {
    readonly model: string;
    readonly prompt: string;
    readonly action?: string;
    readonly size: Size;
    readonly source?: AiRaster;
    readonly mask?: unknown;
    readonly frames?: readonly AiRaster[];
    readonly current?: number;
    readonly background: string;
    readonly options?: Readonly<Record<string, boolean | number | string>>;
    readonly attachments?: readonly {
        readonly image: AiRaster;
    }[];
};
/**
 * Enhance prompt's request for `r` (`max`: the most characters wanted): the endpoint, its JSON body and the field
 * the words come back in. `png` encodes a picture as base64 PNG.
 * - Something new: the Pixen enhancer, with the size, the background and the style options the person set.
 * - A change (a layer, a box, Edit all frames): image-to-text, shown the art, asked for the change only.
 * - Make it move: the animation enhancer for the tier's engine, with its first frame, the end pose and the frame count.
 * - Fill in between: image-to-text, shown both frames side by side.
 */
export declare function enhanceBody(r: EnhanceRequest, max: number, png: (r: AiRaster) => Promise<string>): Promise<{
    path: string;
    body: Record<string, unknown>;
    field: "enhanced_prompt" | "text";
}>;
/**
 * The words of a reply. The Pixen enhancer ends a transparent create with "on a solid color background" (probes, 7
 * December 2026): the run's own no_background makes it transparent, so that clause only fights the setting and goes.
 */
export declare function enhancedText(reply: Record<string, unknown>, field: "enhanced_prompt" | "text"): string;
export {};
