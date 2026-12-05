import { type Color } from "../core/index.js";
export interface ColorPicker {
    readonly el: HTMLElement;
    /** Shows a colour chosen elsewhere, without disturbing an active drag or a hex draft. */
    set(c: Color): void;
}
/**
 * HSV picker: saturation/brightness field, hue and opacity tracks, hex field.
 * Mounted once per popover opening and updated in place, so drags, keyboard
 * focus and a half-typed hex value are never interrupted by re-renders.
 */
export declare function createColorPicker(initial: Color, onChange: (c: Color) => void): ColorPicker;
