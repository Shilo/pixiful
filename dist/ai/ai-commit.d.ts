/**
 * Writes an AI result into the document as ONE undo step, through the same
 * policy-checked paths as any user edit (`writeCels` with origin "user", or a
 * `CelEdit`), so host write boundaries, `writable` and `preflight` apply.
 * See ai-providers.md §6.2. Lives in the lazy AI chunk, not in Editor.
 */
import type { Editor } from "../editor/editor.js";
import type { AiCommitResult } from "./ai-runtime.js";
import type { AiMask, AiRaster } from "./types.js";
export interface CommitTarget {
    /** Captured layer and frame (the layer may be gone for new-layer). */
    readonly layerId: string;
    readonly frameId: string;
    /** Document position of the raster's top-left pixel. */
    readonly x: number;
    readonly y: number;
    /** Undo label, and the layer-name base unless `name` is given. */
    readonly label: string;
    /** Layer-name base for a new layer. */
    readonly name?: string;
    /** Replace: this window is cleared first (a result of another size takes the place of all of it). */
    readonly clear?: {
        readonly x: number;
        readonly y: number;
        readonly width: number;
        readonly height: number;
    };
    /** A new layer across these frames, one raster each (default: the captured frame). */
    readonly frames?: readonly string[];
}
/** A Keep that would change no pixel keeps nothing, so no undo step or commit claims a change (round 5). */
export declare const NO_CHANGES = "No changes to keep.";
/** "Generated: a red wizard hat" (first 4 words, ≤ 24 characters). */
export declare function generatedName(text: string): string;
/** The undo step: the action's name, or Generate “a red wizard hat”. */
export declare function undoLabel(prompt: string, action?: string): string;
/**
 * Adds a layer above `t.layerId` (or on top when it is gone) holding the result, in the captured
 * frame or, with `t.frames`, one raster per frame.
 */
export declare function commitNewLayer(editor: Editor, t: CommitTarget, r: AiRaster | readonly AiRaster[]): AiCommitResult;
/**
 * Writes the result onto the CURRENT pixels of the captured cel, through the
 * mask when given (else over the whole raster), as one CelEdit.
 */
export declare function commitReplace(editor: Editor, t: CommitTarget, r: AiRaster, mask?: AiMask): AiCommitResult;
/**
 * Commits an ordered frame sequence in one undo step. `into` = the captured
 * frame ids to overwrite (action input "frames"); otherwise new frames are
 * appended after the last frame (never interleaved into an animation), or with
 * `after` inserted right after the captured frame (insert "between"), each a
 * copy of the captured frame (`blank`: empty, when the result already shows the
 * whole picture) with the result in the captured layer. Inside the mask only,
 * when one is given.
 */
export declare function commitFrames(editor: Editor, t: CommitTarget, rasters: readonly AiRaster[], opts?: {
    into?: readonly string[];
    after?: boolean;
    mask?: AiMask;
    blank?: boolean;
}): AiCommitResult;
