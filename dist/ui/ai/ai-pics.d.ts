/**
 * Pictures attached to Generate (pasted into the focused prompt, dropped on the bar, or picked from
 * ▾ › Attach picture…): sized in the browser, shown as small tokens in the bar, dimmed with the
 * reason where the chosen model or request can't use them. Session-only: never in the drawing, its
 * history or storage. Loaded by import() the first time a picture is attached.
 */
import type { AiActionInfo, AiModelInfo, AiRaster, AiScope } from "../../ai/types.js";
import type { AiHost } from "./ai-surface.js";
export declare const PICS_CSS = "\n.ai-pics { flex: 0 1 auto; display: flex; gap: 2px; min-width: 0; overflow-x: auto; scrollbar-width: none; }\n.ai-pic { flex: none; display: inline-flex; align-items: center; border-radius: 6px; background: var(--pixiful-fill); }\n.ai-pic button { min-width: 0; height: var(--pixiful-ctl); padding: 0 4px; border-radius: 6px; }\n.ai-pic canvas { display: block; width: 24px; height: 24px; object-fit: contain; image-rendering: pixelated; }\n.ai-pic .ai-pic-x svg { width: 12px; height: 12px; }\n.ai-pic select { appearance: none; height: var(--pixiful-ctl); padding: 0 2px; border: 0; border-radius: 6px; background: none; color: inherit; font: inherit; font-size: 11px; cursor: pointer; }\n.ai-pic-off canvas, .ai-pic-off .ai-pic-as { opacity: .45; }\n.ai-pic-off canvas { filter: grayscale(1); }\n.ai-pic-as { padding: 0 4px 0 2px; font-size: 11px; white-space: nowrap; color: var(--pixiful-muted); }\n.ai-pic-img { display: inline-flex; align-items: center; gap: 3px; }\n.ai-pic-img { position: relative; }\n.ai-pic-img.ai-noted::after { content: \"\"; position: absolute; right: 2px; top: 2px; width: 5px; height: 5px; border-radius: 50%; background: var(--pixiful-accent); }\n.ai-pic-note { width: 150px; height: var(--pixiful-ctl); padding: 0 4px; border: 0; border-radius: 6px; background: var(--pixiful-bg, transparent); color: inherit; font: inherit; font-size: 12px; }\n.ai-bar.ai-drop { outline: 2px dashed var(--pixiful-accent); outline-offset: -2px; }\n@media (pointer: coarse) { .ai-pic button, .ai-pic select, .ai-pic-note { min-width: 44px; height: 44px; } }\n@container pe (max-width: 455px) { .ai-pics { max-width: 92px; } }\n";
/** A picture as attached: its pixels, and what it is used as where the model asks (a look, or content). */
export interface Pic {
    readonly image: AiRaster;
    role?: "look" | "content";
    note: string;
    noting?: boolean;
    thumb?: HTMLCanvasElement;
}
/** What the tokens read from the surface and call back (the surface passes itself). */
export interface PicSurface {
    readonly host: AiHost;
    readonly pics: Pic[];
    readonly clips: HTMLElement;
    /** The model that runs now (another effort while it is the one that can use the pictures). */
    readonly choice: {
        model: AiModelInfo;
    } | null;
    /** The model the person chose. */
    readonly picked: {
        model: AiModelInfo;
    } | null;
    readonly catalog: ReadonlyArray<{
        models: readonly AiModelInfo[];
    }>;
    readonly action: AiActionInfo | null;
    readonly input: HTMLTextAreaElement;
    /** The kind of request Generate would send now (create, layer, selection). */
    kind(model?: AiModelInfo): AiScope | undefined;
    /** Added, removed or used as something else. */
    picsChanged(): void;
    /** A caption typed: what Try again repeats is no longer this request. */
    picsNoted(): void;
}
/**
 * A picture sized for a model: at most 512 px on its longer side (pixel art drawn at a whole scale
 * keeps one pixel per block; anything else is averaged), and under 64 px scaled up whole, nearest
 * neighbor, so a model never sees a blur.
 */
export declare function fitPicture(r: AiRaster): AiRaster;
/** Adds image files as pictures; never refused for the model (those it can't use dim), only past a few. */
export declare function addPictures(s: PicSurface, files: readonly Blob[]): Promise<void>;
/** The tokens in the bar: each picture, what it is used as where that applies, × to remove it; dimmed, with why, where this request won't send it. */
export declare function renderPics(s: PicSurface, shown: boolean): void;
