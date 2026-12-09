import { PixelDocument, type DocumentOrigin, type Frame, type Layer } from "./document.js";
import type { HistoryOptions } from "./history.js";
export declare const PROJECT_FORMAT = "pixel-editor-project";
/** Version 2 adds layer blend modes and imported-file origins; files without them are still written as version 1. */
export declare const PROJECT_VERSION = 2;
/** The Blob type of a saved project. Hosts read it as JSON, so it stays generic. */
export declare const PROJECT_MIME = "application/json";
export { LEGACY_PROJECT_EXTENSIONS, PROJECT_EXTENSION, PROJECT_FILE_NAME, PROJECT_FILE_TYPE, titleFromFileName } from "./project-file.js";
export interface ProjectFile {
    format: typeof PROJECT_FORMAT;
    version: number;
    width: number;
    height: number;
    palette: string[];
    layers: Array<Pick<Layer, "id" | "name" | "visible" | "locked" | "opacity" | "alphaLocked" | "blend" | "origin">>;
    frames: Array<Pick<Frame, "id" | "duration" | "origin">>;
    cels: Array<{
        layer: string;
        frame: string;
        encoding: "deflate-raw+base64" | "base64";
        data: string;
    }>;
    /** The imported file the document came from (version 2). */
    origin?: {
        format: DocumentOrigin["format"];
        dx: number;
        dy: number;
        data: string;
    };
}
export declare function serializeProject(doc: PixelDocument): Promise<ProjectFile>;
export declare function projectToJSON(doc: PixelDocument): Promise<string>;
/**
 * The same bytes as `projectToJSON`, as a Blob assembled from parts. A large project never exists as
 * one string, so there is no long `JSON.stringify` and no long UTF-8 encode of that string into the
 * Blob (about 90 ms on the main thread for a 3840x2160 cel, 13-load-paths.md).
 */
export declare function projectToBlob(doc: PixelDocument): Promise<Blob>;
import { ProjectFormatError } from "../index.js";
export { ProjectFormatError };
export declare function isProjectFile(value: unknown): value is ProjectFile;
/** Limits applied while opening untrusted project files. */
export declare const PROJECT_LIMITS: {
    /** Largest project text accepted (characters). */
    maxChars: number;
    maxLayers: number;
    maxFrames: number;
    /** Upper bound for all decoded pixel data together. */
    maxDecodedBytes: number;
};
export declare function deserializeProject(input: string | ProjectFile, opts?: {
    history?: HistoryOptions;
}): Promise<PixelDocument>;
