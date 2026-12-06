import { PixelDocument, type Frame, type Layer } from "./document.js";
import type { HistoryOptions } from "./history.js";
export declare const PROJECT_FORMAT = "pixel-editor-project";
export declare const PROJECT_VERSION = 1;
export declare const PROJECT_MIME = "application/json";
export declare const PROJECT_EXTENSION = ".pxproj";
export interface ProjectFile {
    format: typeof PROJECT_FORMAT;
    version: number;
    width: number;
    height: number;
    palette: string[];
    layers: Array<Pick<Layer, "id" | "name" | "visible" | "locked" | "opacity" | "alphaLocked">>;
    frames: Array<Pick<Frame, "id" | "duration">>;
    cels: Array<{
        layer: string;
        frame: string;
        encoding: "deflate-raw+base64" | "base64";
        data: string;
    }>;
}
export declare function serializeProject(doc: PixelDocument): Promise<ProjectFile>;
export declare function projectToJSON(doc: PixelDocument): Promise<string>;
import { ProjectFormatError } from "../errors.js";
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
