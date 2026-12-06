import { ImageLoadError } from "../../errors.js";
/** An Aseprite file is damaged, unsupported or too large to open. */
export declare class AsepriteFormatError extends ImageLoadError {
    name: string;
}
