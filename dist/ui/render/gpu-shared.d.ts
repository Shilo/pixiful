/**
 * What the GPU backends (`webgl2`, `webgpu`) share: theme colors as shader values, the uniform
 * block and the device-pixel → document-pixel lookup. Both shaders read the same 11 `vec4`s, so a
 * plan paints the same pixels on either backend. Nothing here allocates per frame.
 */
import type { FramePlan } from "./plan.js";
/** Any CSS color as the 0..1 straight sRGB RGBA Canvas 2D paints for it (cached). */
export declare function parseColor(css: string): readonly number[];
/**
 * Reads a rectangle of a GPU canvas as the browser presents it (straight RGBA, top row first):
 * drawn into a 2D canvas in the same task as the GPU draw, before the drawing buffer is swapped out.
 * Unlike an offscreen readback, it goes through the canvas format, alpha mode and color space.
 */
export declare function snapshot(canvas: HTMLCanvasElement, x: number, y: number, width: number, height: number): Uint8Array;
/**
 * Fills the shader's uniform block (44 floats) for a plan:
 * u[0] view (W, H, panX, panY)    u[1] doc (docW, docH, zoom, checker cell in doc px)
 * u[2] (grid, onion 0 alpha, edge, shadow sigma)    u[3] (shadow offset y, onion 1 alpha, art visible, 0)
 * u[4..9] bed, checkA, checkB, grid, edge, shadow (0..1 straight RGBA)
 * u[10] is the backend's own: xy where the target's first pixel sits on screen (a readback
 * rectangle), zw the lookup offsets (`DeviceMap.lo`), set after the lookup is updated.
 */
export declare function packUniforms(p: FramePlan, onionAlpha: readonly number[], u: Float32Array): void;
/**
 * The column and row lookup: the document pixel under each device pixel, -1 outside the document.
 * It uses the hit-testing formula `floor((device + 0.5 - pan) / zoom)`, so the pixel painted is the
 * pixel a click hits at every zoom.
 *
 * The pan is a whole number of device px, so that formula is `f(device - pan)` with
 * `f(i) = floor((i + 0.5) / zoom)`: the tables hold `f` over a window of `i` (offset `i - pan`), not
 * per screen pixel. A pan then rewrites nothing while the visible offsets stay inside the window:
 * the shader reads entry `device - pan - lo` (`lo` in `u[10].zw`). Row 0 (`[0, width)`) holds the
 * columns and row 1 (`[width, 2 * width)`) the rows. A zoom (or a new document or screen) fills
 * only the visible offsets; a pan that leaves the window refills that axis with a margin of one
 * screen on each side (within `width`), so a drag refills about once per screen it moves.
 * On a phone at DPR 3 rebuilding and uploading both tables every pan frame cost about 70 µs of
 * main-thread time per frame at CPU 4× (docs/research/stack-refactor/18-before-after.md, "Phone pan").
 */
export declare class DeviceMap {
    /** The plan values the tables were built for (zoom, document size, screen size). */
    private readonly key;
    data: Int32Array<ArrayBuffer>;
    /** Entries per table (texture width). */
    width: number;
    /** Per axis (columns, rows): the offset `i` of entry 0, and how many entries are filled. */
    readonly lo: number[];
    readonly len: number[];
    /**
     * Updates the tables for `p`: "same" (nothing rewritten), "fresh" (new storage: reallocate the
     * texture and upload both rows) or the axes rewritten ("x", "y", "xy": upload entries `[0, len)`
     * of those rows). `max` caps the texture width (the backend's texture size limit).
     */
    update(p: FramePlan, max?: number): "same" | "fresh" | "x" | "y" | "xy";
    /** True when axis `a`'s table holds the offsets `[from, from + n)`. */
    private covers;
    /** Fills axis `a` with `count` entries centred on the visible offsets `[from, from + n)`. */
    private fill;
    /** Forgets the tables (a new context or device): the next `update` is "fresh". */
    reset(): void;
}
