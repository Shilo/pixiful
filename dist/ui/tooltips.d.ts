import type { Workspace } from "./workspace.js";
/**
 * Tooltips: a control's `data-tip` ("Name|Shortcut|One line") shows beside it
 * after a short hover, or at once when the person moves focus with the keyboard
 * (Tab, the arrows, Home, End), never when the editor moves it (a popover opening,
 * after Keep). Touch has no hover, so nothing shows there (nor on a device without
 * hover unless the keyboard moved focus); every control keeps its accessible name.
 * After a click, a control that slides under the still pointer (Try again turning into
 * the model's label) shows nothing until the pointer moves (round 6 QA, D7).
 * A tip never covers a message in the toast lane, nor a [data-keep-clear] surface.
 */
export declare function bindTips(ws: Workspace): void;
