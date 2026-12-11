import { alignedMaskWords, PixelBuffer, clipRect, type Rect } from "./buffer.js";
import { floodFill } from "./raster.js";

const clonePixels = PixelBuffer.prototype.clone;
const wordArray = Uint32Array.prototype;
const typedArray = Object.getPrototypeOf(wordArray);
const slicePixels = Object.getOwnPropertyDescriptor(typedArray, "slice")?.value;
const pixelStorage = Object.getOwnPropertyDescriptor(typedArray, "buffer")?.get;
const typedArrayConstructor = Object.getPrototypeOf(Uint32Array);
const sliceSpecies = Object.getOwnPropertyDescriptor(typedArrayConstructor, Symbol.species)?.get;

/** A selection is a rectangle or a per-pixel mask plus its bounding box. */
export class Selection {
  declare readonly mask: Uint8Array;
  #bits: Uint8Array | null;
  #region: Rect | null;

  constructor(
    readonly width: number,
    readonly height: number,
    mask: Uint8Array | null,
    readonly bounds: Rect,
  ) {
    this.#bits = mask;
    this.#region = mask ? null : { ...bounds };
    if (mask) this.mask = mask;
    else {
      // Keep the public mask as an enumerable own property, including for copies of a Selection.
      Object.defineProperty(this, "mask", { configurable: true, enumerable: true, get: this.materializeMask });
    }
  }

  /** A rectangular selection needs no mask until a caller requests the pixel array. */
  get rectangular(): boolean {
    const r = this.#region;
    const b = this.bounds;
    return this.#bits === null && !!r && b.x === r.x && b.y === r.y && b.w === r.w && b.h === r.h;
  }

  private materializeMask(): Uint8Array {
    if (this.#bits) return this.#bits;
    const { width, height } = this;
    const r = this.#region!;
    const mask = new Uint8Array(width * height);
    for (let y = r.y; y < r.y + r.h; y++) mask.fill(1, y * width + r.x, y * width + r.x + r.w);
    this.#bits = mask;
    return mask;
  }

  static rect(width: number, height: number, rect: Rect): Selection | null {
    const r = clipRect(rect, width, height);
    if (r.w < 1 || r.h < 1) return null;
    return new Selection(width, height, null, r);
  }

  static all(width: number, height: number): Selection {
    return Selection.rect(width, height, { x: 0, y: 0, w: width, h: height })!;
  }

  /** Contiguous same-color region ("magic wand"). */
  static wand(buf: PixelBuffer, x: number, y: number, global = false): Selection | null {
    if (!buf.inBounds(x, y)) return null;
    // Flood a scratch copy with a sentinel color and read back where it landed.
    const clone = buf.clone;
    const bounded = clone === clonePixels && Number.isInteger(x) && Number.isInteger(y) &&
      nativePixelSlice(Object.getOwnPropertyDescriptor(buf, "data")?.value);
    const scratch: PixelBuffer = Reflect.apply(clone, buf, []);
    const target = scratch.get(x, y);
    const sentinel = target === 1 ? 2 : 1;
    const rect = floodFill(scratch, x, y, sentinel, { global });
    if (!rect) return null;
    const mask = new Uint8Array(buf.width * buf.height);
    // A native clone differs only where fill reached it. Restrict the scan to
    // those rows while still returning a full-size, mutable public mask.
    if (bounded && rect.h < buf.height / 2) {
      const first = Math.max(0, rect.y) * buf.width;
      const end = Math.min(buf.height, rect.y + rect.h) * buf.width;
      for (let i = first; i < end; i++) if (scratch.data[i] === sentinel && buf.data[i] === target) mask[i] = 1;
    } else {
      for (let i = 0; i < mask.length; i++) if (scratch.data[i] === sentinel && buf.data[i] === target) mask[i] = 1;
    }
    return new Selection(buf.width, buf.height, mask, rect);
  }

  contains(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return false;
    const region = this.#region;
    if (this.#bits || !region || !Number.isInteger(x) || !Number.isInteger(y)) return this.mask[y * this.width + x] === 1;
    return x >= region.x && y >= region.y && x < region.x + region.w && y < region.y + region.h;
  }

  invert(): Selection | null {
    if (this.rectangular) {
      const { width, height, bounds: b } = this;
      if (b.w === width && b.h === height) return null;
      const mask = new Uint8Array(width * height).fill(1);
      for (let y = b.y; y < b.y + b.h; y++) mask.fill(0, y * width + b.x, y * width + b.x + b.w);
      return Selection.fromMask(width, height, mask);
    }
    const original = this.mask;
    const mask = new Uint8Array(original.length);
    for (let i = 0; i < mask.length; i++) mask[i] = original[i] ? 0 : 1;
    return Selection.fromMask(this.width, this.height, mask);
  }

  static fromMask(width: number, height: number, mask: Uint8Array): Selection | null {
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (mask[y * width + x]) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return null;
    return new Selection(width, height, mask, { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 });
  }

  /** Extracts selected pixels of `buf` as a bounds-sized buffer (unselected → transparent). */
  extract(buf: PixelBuffer): PixelBuffer {
    const b = this.bounds;
    if (this.rectangular && this.width === buf.width && this.height === buf.height) {
      return new PixelBuffer(b.w, b.h, buf.read(b));
    }
    const mask = this.mask;
    const out = new PixelBuffer(b.w, b.h);
    for (let y = 0; y < b.h; y++) {
      for (let x = 0; x < b.w; x++) {
        const i = (b.y + y) * this.width + b.x + x;
        if (mask[i]) out.data[y * b.w + x] = buf.data[i]!;
      }
    }
    return out;
  }

  /** Outline segments in document pixel coordinates, for "marching ants". */
  edges(): Array<[number, number, number, number]> {
    const segs: Array<[number, number, number, number]> = [];
    const { width: w, height: h, mask, bounds: b } = this;
    const right = b.x + b.w;
    const bottom = b.y + b.h;
    const last = Math.min(right, w - 1);
    const integerBounds = ArrayBuffer.isView(mask) && Number.isInteger(w) && Number.isInteger(h) &&
      Number.isInteger(b.x) && Number.isInteger(b.y) && Number.isInteger(right) && Number.isInteger(bottom) &&
      b.x >= 0 && b.y >= 0 && right >= b.x && bottom >= b.y && right <= w && bottom <= h;
    const words = integerBounds && w % 4 === 0 ? alignedMaskWords(mask, w * h) : null;
    let canSkipSpans = false;
    if (words) {
      // Packed scanning adds work when every group is mixed. Sample complete
      // groups at the top and middle before using it for the full outline.
      const first = Math.ceil(b.x / 4);
      const end = Math.min(first + 8, Math.floor((last + 1) / 4));
      const topRow = b.y * w / 4;
      const middleRow = Math.floor((b.y + Math.min(bottom, h - 1)) / 2) * w / 4;
      for (let group = first; group < end; group++) {
        const top = words[topRow + group];
        const middle = words[middleRow + group];
        if (top === 0 || top === 0x01010101 || middle === 0 || middle === 0x01010101) {
          canSkipSpans = true;
          break;
        }
      }
    }
    if (words && canSkipSpans) {
      // Reuse the previous cell's membership and keep the document's right edge
      // from wrapping into the next row. The mask may have been edited by a caller.
      for (let y = b.y; y <= bottom && y < h; y++) {
        const row = y * w;
        let left = b.x > 0 && mask[row + b.x - 1] === 1;
        for (let x = b.x, i = row + x; x <= last; x++, i++) {
          // The two rows agree for four cells with no interior edge. Preserve
          // a possible vertical edge at the first cell of the group.
          if (x % 4 === 0 && x + 3 <= last) {
            const current = words[i / 4];
            if ((current === 0 || current === 0x01010101) && current === (y === 0 ? 0 : words[(i - w) / 4])) {
              const inside = current !== 0;
              if (inside !== left) segs.push([x, y, x, y + 1]);
              left = inside;
              x += 3;
              i += 3;
              continue;
            }
          }
          const inside = mask[i] === 1;
          if (inside !== (mask[i - w] === 1)) segs.push([x, y, x + 1, y]);
          if (inside !== left) segs.push([x, y, x, y + 1]);
          left = inside;
        }
        if (right === w && left) segs.push([w, y, w, y + 1]);
      }
      if (bottom === h) {
        const row = (h - 1) * w;
        for (let x = b.x; x <= last; x++) if (mask[row + x] === 1) segs.push([x, h, x + 1, h]);
      }
      return segs;
    }
    const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
    for (let y = b.y; y <= b.y + b.h; y++) {
      for (let x = b.x; x <= b.x + b.w; x++) {
        const inside = at(x, y);
        if (inside !== at(x, y - 1)) segs.push([x, y, x + 1, y]);
        if (inside !== at(x - 1, y)) segs.push([x, y, x, y + 1]);
      }
    }
    return segs;
  }
}

/** Check the slice path without evaluating a caller's accessor. */
function nativePixelSlice(data: Uint32Array | undefined): boolean {
  return ArrayBuffer.isView(data) && Object.getPrototypeOf(data) === wordArray && Object.getPrototypeOf(wordArray) === typedArray &&
    !Object.hasOwn(data, "slice") && !Object.hasOwn(data, "constructor") && !Object.hasOwn(wordArray, "slice") &&
    typeof slicePixels === "function" && Object.getOwnPropertyDescriptor(typedArray, "slice")?.value === slicePixels &&
    Object.getOwnPropertyDescriptor(wordArray, "constructor")?.value === Uint32Array &&
    !Object.hasOwn(Uint32Array, Symbol.species) && Object.getPrototypeOf(Uint32Array) === typedArrayConstructor &&
    typeof sliceSpecies === "function" && Object.getOwnPropertyDescriptor(typedArrayConstructor, Symbol.species)?.get === sliceSpecies &&
    pixelStorage?.call(data) instanceof ArrayBuffer;
}

export function flipHorizontal(src: PixelBuffer): PixelBuffer {
  const out = new PixelBuffer(src.width, src.height);
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) out.data[y * src.width + (src.width - 1 - x)] = src.data[y * src.width + x]!;
  }
  return out;
}

export function flipVertical(src: PixelBuffer): PixelBuffer {
  const out = new PixelBuffer(src.width, src.height);
  for (let y = 0; y < src.height; y++) {
    out.data.set(src.data.subarray(y * src.width, (y + 1) * src.width), (src.height - 1 - y) * src.width);
  }
  return out;
}

/** Rotates 90° clockwise. */
export function rotateClockwise(src: PixelBuffer): PixelBuffer {
  const out = new PixelBuffer(src.height, src.width);
  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) out.data[x * src.height + (src.height - 1 - y)] = src.data[y * src.width + x]!;
  }
  return out;
}

/** Nearest-neighbour scale. */
export function scaleNearest(src: PixelBuffer, w: number, h: number): PixelBuffer {
  const out = new PixelBuffer(w, h);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(src.height - 1, Math.floor((y * src.height) / h));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(src.width - 1, Math.floor((x * src.width) / w));
      out.data[y * w + x] = src.data[sy * src.width + sx]!;
    }
  }
  return out;
}
