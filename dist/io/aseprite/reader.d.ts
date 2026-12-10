export declare const MAGIC = 42464;
export declare const FRAME_MAGIC = 61946;
export declare const CHUNK: {
    readonly oldPalette: 4;
    readonly oldPalette64: 11;
    readonly layer: 8196;
    readonly cel: 8197;
    readonly celExtra: 8198;
    readonly colorProfile: 8199;
    readonly externalFiles: 8200;
    readonly mask: 8214;
    readonly path: 8215;
    readonly tags: 8216;
    readonly palette: 8217;
    readonly userData: 8224;
    readonly slice: 8226;
    readonly tileset: 8227;
};
export declare const HEADER_FLAG: {
    readonly layerOpacity: 1;
    readonly composeGroups: 2;
    readonly layerUuid: 4;
};
export declare const LAYER_FLAG: {
    readonly visible: 1;
    readonly editable: 2;
    readonly lockMove: 4;
    readonly background: 8;
    readonly preferLinked: 16;
    readonly collapsed: 32;
    readonly reference: 64;
};
export declare const LAYER_TYPE: {
    readonly image: 0;
    readonly group: 1;
    readonly tilemap: 2;
};
export declare const CEL_TYPE: {
    readonly raw: 0;
    readonly linked: 1;
    readonly compressed: 2;
    readonly tilemap: 3;
};
/** Byte range of a whole chunk (its 6-byte header included). */
export interface Range {
    readonly start: number;
    readonly end: number;
}
/** A chunk with the user-data and cel-extra chunks that follow it (they attach to it). */
export interface ChunkGroup {
    readonly main: Range;
    readonly extras: Range[];
}
export interface AseHeader {
    frames: number;
    width: number;
    height: number;
    depth: 8 | 16 | 32;
    flags: number;
    speed: number;
    transparentIndex: number;
    ncolors: number;
    gridX: number;
    gridY: number;
    gridW: number;
    gridH: number;
}
export interface AseLayer {
    readonly index: number;
    readonly group: ChunkGroup;
    readonly flags: number;
    readonly type: number;
    readonly level: number;
    /** As stored (only meaningful for image layers, or groups when groups are composed). */
    readonly blend: number;
    readonly opacity: number;
    readonly name: string;
    readonly tileset: number;
    /** Byte offset of the layer UUID inside the file, or -1. */
    readonly uuidAt: number;
    /** Index of the parent group, or -1 at the root. */
    parent: number;
    readonly children: number[];
}
export interface AseCel {
    readonly layer: number;
    readonly frame: number;
    readonly group: ChunkGroup;
    readonly x: number;
    readonly y: number;
    readonly opacity: number;
    readonly type: number;
    readonly z: number;
    readonly w: number;
    readonly h: number;
    /** Pixel or tile payload (compressed for types 2 and 3). */
    readonly data: Range;
    /** Everything after the common cel fields (size, masks and payload), copied when the cel is written again. */
    readonly body: Range;
    /** Frame a linked cel points to (type 1), else -1. */
    readonly link: number;
    /** For a linked cel, the cel holding its pixels. */
    readonly root?: AseCel;
    readonly tileMasks?: {
        id: number;
        x: number;
        y: number;
        d: number;
    };
}
export interface AseTileset {
    readonly id: number;
    readonly flags: number;
    readonly count: number;
    readonly tw: number;
    readonly th: number;
    readonly group: ChunkGroup;
    /** Compressed tile images, when the tiles are stored in this file. */
    readonly data: Range | null;
}
export interface AseTag {
    readonly from: number;
    readonly to: number;
    /** Byte offset of the tag's from/to WORDs. */
    readonly at: number;
}
export interface AseSliceKey {
    readonly frame: number;
    /** Byte offset of the key (its frame DWORD, then x and y LONGs). */
    readonly at: number;
}
export interface AseSlice {
    readonly group: ChunkGroup;
    readonly keys: AseSliceKey[];
}
export interface AseFrame {
    readonly duration: number;
    /** Duration field as stored (0 means "use the header speed"). */
    readonly rawDuration: number;
    /** The palette in effect for this frame (straight RGBA colors). */
    readonly palette: Uint32Array;
    /** Palette chunks in this frame. */
    readonly paletteGroups: ChunkGroup[];
}
export interface AseFile {
    readonly bytes: Uint8Array;
    readonly header: AseHeader;
    readonly layers: AseLayer[];
    readonly frames: AseFrame[];
    /** Cels by `layer/frame`. */
    readonly cels: Map<string, AseCel>;
    readonly tilesets: Map<number, AseTileset>;
    readonly tilesetGroups: ChunkGroup[];
    readonly tags: AseTag[];
    readonly tagsGroup: ChunkGroup | null;
    readonly slices: AseSlice[];
    readonly colorProfile: ChunkGroup | null;
    readonly externalFiles: ChunkGroup | null;
    /** User data of the sprite itself (frame 0, after the palette). */
    readonly spriteUserData: Range[];
}
/** Largest structures accepted while parsing untrusted files. */
export declare const LIMITS: {
    frames: number;
    layers: number;
    chunksPerFrame: number;
    tags: number;
    sliceKeys: number;
    paletteSize: number;
    celPixels: number;
    tilesetPixels: number;
    paletteEntries: number;
};
export declare const celKey: (layer: number, frame: number) => string;
export declare function isAseprite(bytes: Uint8Array): boolean;
export declare function parseAseprite(bytes: Uint8Array): AseFile;
/** Resolves a linked cel to the cel holding its pixels (Aseprite links point to an earlier frame of the same layer). */
export declare function resolveCel(file: AseFile, layer: number, frame: number): AseCel | undefined;
