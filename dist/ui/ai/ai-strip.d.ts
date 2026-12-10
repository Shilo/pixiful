import type { FitRoom } from "../fit.js";
import type { AiHost } from "./ai-surface.js";
type Raster = {
    width: number;
    height: number;
    data: ArrayLike<number>;
};
/** Its styles, adopted by the surface when this part loads. */
export declare const STRIP_CSS = "\n/* ---------------------------------------------------------------- the result row (two or more results) */\n.ai-strip {\n  position: absolute; z-index: 3; box-sizing: border-box; display: flex; gap: 4px; padding: 4px;\n  max-width: min(calc(100% - 16px), 364px); overflow-x: auto; scrollbar-width: none; overscroll-behavior: contain;\n  background: var(--pixiful-surface); border: 0.5px solid var(--pixiful-border); border-radius: 12px; box-shadow: var(--pixiful-shadow);\n}\n.ai-thumb {\n  flex: none; box-sizing: border-box; display: grid; width: 40px; height: 40px; padding: 4px; border-radius: 8px;\n  background: var(--pixiful-fill-2); cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;\n}\n.ai-thumb canvas { width: 100%; height: 100%; object-fit: contain; image-rendering: pixelated; pointer-events: none; }\n/* The current one: a ring clear of its art, as Animate's frame tile (round 6 QA, low). */\n.ai-thumb[aria-selected=\"true\"] { outline: 2px solid var(--pixiful-accent); outline-offset: -1px; }\n.ai-thumb:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 1px; }\n@media (hover: hover) { .ai-thumb:hover { background: var(--pixiful-hover); } }\n@media (pointer: coarse) { .ai-thumb { width: 44px; height: 44px; } .ai-strip { max-width: min(calc(100% - 16px), 396px); } }\n.app.stroking .ai-strip { opacity: 0.5; pointer-events: none; }\n/* No room under the bar without covering the art: a column beside the art, clear of every panel (round 6 QA, F1, D4); 16 or more in two columns. */\n.ai-strip.ai-col { flex-direction: column; max-width: none; overflow: hidden auto; }\n.ai-strip.ai-col2 { display: grid; grid-template-columns: repeat(2, auto); align-content: start; }\n/* More results than fit: the side with more fades out (round 6, D10). */\n.ai-strip[data-after] { mask-image: linear-gradient(to right, #000 calc(100% - 28px), transparent); }\n.ai-strip[data-before] { mask-image: linear-gradient(to left, #000 calc(100% - 28px), transparent); }\n.ai-strip[data-before][data-after] { mask-image: linear-gradient(to right, transparent, #000 28px, #000 calc(100% - 28px), transparent); }\n.ai-strip.ai-col[data-after] { mask-image: linear-gradient(to bottom, #000 calc(100% - 28px), transparent); }\n.ai-strip.ai-col[data-before] { mask-image: linear-gradient(to top, #000 calc(100% - 28px), transparent); }\n.ai-strip.ai-col[data-before][data-after] { mask-image: linear-gradient(to bottom, transparent, #000 28px, #000 calc(100% - 28px), transparent); }\n/* The run that is working now, at the end. */\n.ai-pending { display: grid; place-items: center; cursor: default; }\n.ai-pending::after { content: \"\"; width: 14px; height: 14px; box-sizing: border-box; border-radius: 50%; border: 1.75px solid var(--pixiful-fill); border-top-color: var(--pixiful-accent); animation: pe-ai-spin .9s linear infinite; }\n@media (prefers-reduced-motion: reduce) { .ai-pending::after { animation: none; } }\n/* Compact: a sheet as wide as its results, in the empty canvas above the dock or under the top bars, that scrolls (placed by place()). */\n.ai-strip.ai-sheet {\n  max-width: none; display: grid; grid-template-columns: repeat(var(--cols, 4), 44px); gap: 6px; padding: 10px;\n  overflow: hidden auto; background: var(--pixiful-surface-solid); border-radius: 16px; box-shadow: var(--pixiful-shadow-pop); z-index: 20;\n}\n.ai-sheet .ai-thumb { width: 44px; height: 44px; }\n/* Wide: the count opens every result as a grid by the bar, up to 8 across (round 6 QA, F3). */\n.ai-strip.ai-grid { display: grid; grid-template-columns: repeat(var(--cols, 8), auto); max-width: none; overflow: hidden auto; z-index: 20; background: var(--pixiful-surface-solid); box-shadow: var(--pixiful-shadow-pop); mask-image: none !important; }\n@media (prefers-reduced-motion: no-preference) { .ai-strip { animation: pe-fade var(--pixiful-dur) var(--pixiful-ease); } }\n";
export interface StripHost {
    readonly app: HTMLElement;
    /** A message as text that follows the language: the thumbnails are built once per set of results. */
    readonly l: AiHost["l"];
    /** Show result `i` (wrapping). */
    page(i: number): void;
    keep(): void;
    /** Esc: to the canvas, as from the field (Esc never discards); a sheet closes. */
    leave(): void;
    /** A result was chosen with a click: a sheet closes. */
    chosen(): void;
    /** Press and hold a thumbnail to see the picture before. */
    hold(el: HTMLElement): void;
    /** A result's pixels on a canvas of their own size. */
    canvas(raster: Raster): HTMLCanvasElement;
    /** The drawing on screen: the row never refits it (its zoom stays put), it moves clear of it instead. */
    art(): DOMRect | null;
    /** The box being changed on screen, if any: a column beside the art starts level with it. */
    box?(): DOMRect | null;
    /** The nearest free spot for a w × h box centered near (cx, cy) in `room` (the editor's fit.ts place). */
    placeFree(room: FitRoom, w: number, h: number, cx: number, cy: number): {
        x: number;
        y: number;
    } | null;
    /** Whether some results are out of view (the bar then shows the count). */
    many(on: boolean): void;
}
export interface Strip {
    /**
     * The thumbnails (one raster per result) with `at` current, as a row, a sheet (compact) or a grid by
     * the bar (wide), and a pending one while a run works; rebuilt only when `rasters` or `pending` changes.
     */
    sync(rasters: readonly (Raster | undefined)[], at: number, sheet: boolean | "grid", pending?: boolean): void;
    remove(): void;
    place(): void;
}
export declare function createStrip(host: StripHost): Strip;
export {};
