/**
 * What a request sends of the pictures attached beside the prompt, read only from the model's
 * `attachments` (never from the editor's own tables), and which effort of a family can use them.
 * The runtime and the Generate bar share it, so the dimmed pictures are exactly the ones not sent.
 * Not an entry: tests import it directly.
 */
import type { AiActionInfo, AiAttachment, AiModelInfo, AiScope, AiText } from "./types.js";
/** What a request would do with the attached pictures: those it sends, and per picture why not ("" when sent). */
export interface PicturePlan {
    readonly sent: AiAttachment[];
    readonly why: string[];
    /** Per picture, what it is used as (the provider's word, "Look", "Reference"), or NOT_USED. */
    readonly as: string[];
    /** `why` and `as` again, each with the catalog message that says it (group `aiCore.pictures`, or the provider's own key). */
    readonly whyText: AiText[];
    readonly asText: AiText[];
    /** Every picture is sent. */
    readonly all: boolean;
}
/** The chip's word for a picture a request doesn't send. */
export declare const NOT_USED = "Not used";
/** The most pictures a request of `kind` takes with `model`, with words or without (0: none). */
export declare function attachMax(model: AiModelInfo | undefined, kind: AiScope | undefined, words?: boolean): number;
/**
 * True when each picture is a look or content for a request of `kind` with `n` pictures (the chip's Use as menu):
 * on an edit only from `roles.editsFrom` pictures (one picture goes to a reference edit).
 */
export declare function attachRoles(model: AiModelInfo | undefined, kind: AiScope | undefined, words?: boolean, n?: number): boolean;
/** A picture's role: the one chosen, else a look, except on an edit where all but the first are content. */
export declare const roleOf: (p: AiAttachment, i: number, kind: AiScope | undefined) => "look" | "content";
/** What a request of `kind` with `model` sends of `list`, and why each one left out stays home. */
export declare function planPictures(model: AiModelInfo | undefined, kind: AiScope | undefined, words: boolean, list: readonly AiAttachment[]): PicturePlan;
/** True where a picture alone is enough: the model takes one without words (`wordless`) for `kind`. */
export declare function picturesAlone(model: AiModelInfo | undefined, kind: AiScope | undefined): boolean;
/** What an action sends of `list` (its `pictures`: the first `max`), and why each one left out stays home. */
export declare function actionPictures(action: AiActionInfo, list: readonly AiAttachment[]): PicturePlan;
/** The pictures a request of `kind` sends (with words or without). */
export declare function attachFor(model: AiModelInfo, kind: AiScope, words: boolean, list: readonly AiAttachment[]): AiAttachment[];
/**
 * The effort to run with these pictures: the chosen one when it uses them all (or its family has no
 * efforts), else the first later effort that uses them all, else the first later one that uses more.
 * Never a lower effort, never another kind of request. `fits` says whether the canvas suits an effort;
 * one that would use them but doesn't fit is `refused`, and the chosen effort stays.
 */
export declare function pickEffort(models: readonly AiModelInfo[], chosen: AiModelInfo, kind: AiScope | undefined, words: boolean, list: readonly AiAttachment[], fits?: (m: AiModelInfo) => boolean): {
    model: AiModelInfo;
    refused?: AiModelInfo;
};
/**
 * Why `model` can't take the pictures attached, when another of its family can (it is shown disabled
 * with this); null when it can, or when none can (the pictures dim instead).
 */
export declare function picturesWhy(models: readonly AiModelInfo[], model: AiModelInfo, kind: AiScope | undefined, words: boolean, list: readonly AiAttachment[]): string | null;
/** `picturesWhy` with the catalog message that says it. */
export declare function picturesWhyText(models: readonly AiModelInfo[], model: AiModelInfo, kind: AiScope | undefined, words: boolean, list: readonly AiAttachment[]): AiText | null;
