import { type Color } from "../core/index.js";
import type { T } from "./i18n.js";
export interface ColorPicker {
    readonly el: HTMLElement;
    /** Shows a color chosen elsewhere, without disturbing an active drag or a hex draft. */
    set(c: Color): void;
}
/**
 * HSV picker: saturation/brightness field, hue and opacity tracks, hex field.
 * Mounted once per popover opening and updated in place, so drags, keyboard
 * focus and a half-typed hex value are never interrupted by re-renders.
 * `lang` is the editor's language (the workspace): the picker's words follow it.
 */
export declare function createColorPicker(lang: {
    readonly t: T;
    readonly locale: string;
}, initial: Color, onChange: (c: Color) => void): ColorPicker;
