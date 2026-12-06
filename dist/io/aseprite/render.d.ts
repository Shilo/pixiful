import { type BlendMode } from "../../core/document.js";
import { type AseCel, type AseFile, type AseLayer } from "./reader.js";
export declare function blendName(stored: number): BlendMode;
export declare const isBackground: (l: AseLayer) => boolean;
export declare const isReference: (l: AseLayer) => boolean;
export declare const ownVisible: (l: AseLayer) => boolean;
/** Opacity of a layer as Aseprite reads it (0..255). */
export declare function layerOpacity(file: AseFile, l: AseLayer): number;
/** Blend mode of a layer as Aseprite reads it. */
export declare function layerBlend(file: AseFile, l: AseLayer): BlendMode;
/** Visible with every ancestor visible (Aseprite's isVisibleHierarchy). */
export declare function visibleHierarchy(file: AseFile, index: number): boolean;
/** Decoded pixels of the file, cached per stored image. */
export declare class SourcePixels {
    readonly file: AseFile;
    private images;
    /** Tiles by tileset id and by the palette they were converted with. */
    private tiles;
    constructor(file: AseFile);
    /** Raw pixels of an image cel in the file's color depth (RGBA as Uint32, gray+alpha or indices as Uint8), or tile values. */
    image(cel: AseCel): Promise<Uint32Array | Uint8Array>;
    /** The tiles of a tileset as RGBA, converted with the given palette. */
    tileset(id: number, palette: Uint32Array): Promise<Uint32Array[]>;
}
/**
 * Draws one stored cel onto a canvas-sized RGBA buffer with Aseprite's normal
 * blend, at its position shifted by (dx, dy). `opacity` multiplies the pixels'
 * alpha (cel × layer opacity); blending modes are applied by the caller.
 */
export declare function drawCel(px: SourcePixels, layer: AseLayer, cel: AseCel, frame: number, out: Uint32Array, width: number, height: number, dx: number, dy: number, opacity: number, blend?: BlendMode): Promise<void>;
/** Whether a layer's cel in a frame belongs to the Pixiful layer for z-index `z` (a Background keeps every cel at 0). */
export declare function celShownAt(file: AseFile, layerIndex: number, frame: number, z: number): boolean;
/**
 * The pixels Pixiful keeps for one source layer in one frame: the cel drawn
 * with its own opacity (layer opacity and blend stay on the Pixiful layer), and
 * for an indexed Background the canvas filled with the transparent entry first.
 * `z` selects cels by z-index: Pixiful splits a layer by the z-indexes it uses.
 */
export declare function layerRaster(px: SourcePixels, layerIndex: number, frame: number, width: number, height: number, dx?: number, dy?: number, z?: number | null): Promise<Uint32Array>;
/**
 * Renders the children of a group into a transparent canvas the way Aseprite
 * composes a group separately (header flag 2): each child with its own blend
 * mode and opacity, nested groups composed the same way.
 */
export declare function renderGroup(px: SourcePixels, group: number, frame: number, width: number, height: number, dx?: number, dy?: number): Promise<Uint32Array>;
/** Whether a composed group renders differently from its children drawn straight onto the canvas. */
export declare function needsIsolation(file: AseFile, group: number): boolean;
