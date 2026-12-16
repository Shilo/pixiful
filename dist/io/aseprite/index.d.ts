/**
 * Aseprite (.aseprite, .ase) support, loaded on demand: most documents never
 * need it, so it stays out of the editor chunk.
 */
export { decodeAseprite } from "./decode.js";
export { encodeAseprite } from "./encode.js";
export { isAseprite, parseAseprite } from "./reader.js";
export { AsepriteFormatError } from "./errors.js";
