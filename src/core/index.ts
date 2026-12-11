/**
 * DOM-free editing engine: document model, raster algorithms, history,
 * selection, project format and GIF encoding. Safe to import in workers,
 * Node and tests.
 */
export * from "./color.js";
export { PixelBuffer, clipRect, unionRect, rectFromPoints, type Rect } from "./buffer.js";
export * from "./raster.js";
export * from "./history.js";
export * from "./document.js";
export * from "./palette.js";
export * from "./selection.js";
export * from "./project.js";
export * from "./gif.js";
export * from "./export.js";
export * from "./session.js";
