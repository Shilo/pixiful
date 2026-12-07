import { ImageLoadError } from "../../index.js";

/** An Aseprite file is damaged, unsupported or too large to open. */
export class AsepriteFormatError extends ImageLoadError {
  override name = "AsepriteFormatError";
}
