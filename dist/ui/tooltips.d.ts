import type { Workspace } from "./workspace.js";
/**
 * Tooltips: a control's `data-tip` ("Name|Shortcut|One line") shows beside it
 * after a short hover, or at once on keyboard focus. Touch has no hover, so
 * nothing shows there; every control keeps its accessible name.
 */
export declare function bindTips(ws: Workspace): void;
