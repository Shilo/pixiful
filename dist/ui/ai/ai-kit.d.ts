/**
 * The editor's DOM helpers, toast, checkerboard and image codec, as the workspace hands them to the
 * AI surface (AiHost.kit). The lazy AI chunks import them from here, never from ../dom.js and the
 * rest: a module both they and the editor chunk imported would be split out of the editor chunk
 * whenever another lazy chunk (the rare dialogs, a render backend) shares it too, and a cold mount
 * would then wait for it after the editor chunk arrives (scripts/size-check.mjs).
 * createAiSurface sets them before any AI code runs.
 */
import type * as Dom from "../dom.js";
import type * as Icons from "../icons.js";
import type * as Toasts from "../toast.js";
import type * as Transparency from "../transparency.js";
import type * as Browser from "../../io/browser.js";
export interface AiKit {
    h: typeof Dom.h;
    /** Runs again on every change of language, for text `h()` cannot follow by itself. */
    follow: typeof Dom.follow;
    tip: typeof Dom.tip;
    icon: typeof Icons.icon;
    Toast: typeof Toasts.Toast;
    checkerStep: typeof Transparency.checkerStep;
    paintChecker: typeof Transparency.paintChecker;
    encodePng: typeof Browser.encodePng;
    decodeImage: typeof Browser.decodeImage;
}
export declare let h: AiKit["h"];
export declare let follow: AiKit["follow"];
export declare let tip: AiKit["tip"];
export declare let icon: AiKit["icon"];
export declare let Toast: AiKit["Toast"];
export type Toast = Toasts.Toast;
export declare let checkerStep: AiKit["checkerStep"];
export declare let paintChecker: AiKit["paintChecker"];
export declare let encodePng: AiKit["encodePng"];
export declare let decodeImage: AiKit["decodeImage"];
export declare function setKit(kit: AiKit): void;
