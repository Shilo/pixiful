import type { Color } from "./color.js";

const typedArray = Object.getPrototypeOf(Uint8Array.prototype);
const maskBuffer = Object.getOwnPropertyDescriptor(typedArray, "buffer")!.get!;
const maskByteOffset = Object.getOwnPropertyDescriptor(typedArray, "byteOffset")!.get!;
const maskByteLength = Object.getOwnPropertyDescriptor(typedArray, "byteLength")!.get!;

const maskViews = new WeakMap<Uint8Array, Uint32Array>();

/** Reads aligned groups through the live mask's actual backing store. */
export function alignedMaskWords(mask: Uint8Array, size: number, clearTarget?: Uint32Array): Uint32Array | null {
  if (!ArrayBuffer.isView(mask) || size < 4) return null;
  const offset: number = maskByteOffset.call(mask);
  if (offset % 4 !== 0 || maskByteLength.call(mask) < size) return null;
  const buffer: ArrayBufferLike = maskBuffer.call(mask);
  // A clear can change later mask bytes when both views share storage.
  if (clearTarget && buffer === maskBuffer.call(clearTarget)) return null;
  const length = Math.floor(size / 4);
  let words = maskViews.get(mask);
  if (!words || words.length < length) {
    words = new Uint32Array(buffer, offset, length);
    maskViews.set(mask, words);
  }
  return words;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Copies an in-bounds rectangle into packed rows. */
export function copyRows(data: Uint32Array, width: number, r: Rect, out = new Uint32Array(r.w * r.h)): Uint32Array<ArrayBuffer> {
  for (let row = 0; row < r.h; row++) {
    const start = (r.y + row) * width + r.x;
    out.set(data.subarray(start, start + r.w), row * r.w);
  }
  return out;
}

/** A width×height grid of packed RGBA colors. */
export class PixelBuffer {
  readonly width: number;
  readonly height: number;
  readonly data: Uint32Array<ArrayBuffer>;

  constructor(width: number, height: number, data?: Uint32Array<ArrayBuffer>) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
      throw new RangeError(`Invalid buffer size ${width}×${height}`);
    }
    this.width = width;
    this.height = height;
    if (data && data.length !== width * height) throw new RangeError("Buffer data length mismatch");
    this.data = data ?? new Uint32Array(width * height);
  }

  static fromRGBA(width: number, height: number, bytes: Uint8Array | Uint8ClampedArray): PixelBuffer {
    const copy = new Uint8Array(width * height * 4);
    copy.set(bytes.subarray(0, copy.length));
    return new PixelBuffer(width, height, new Uint32Array(copy.buffer));
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  get(x: number, y: number): Color {
    return this.inBounds(x, y) ? this.data[y * this.width + x]! : 0;
  }

  set(x: number, y: number, c: Color): void {
    if (this.inBounds(x, y)) this.data[y * this.width + x] = c;
  }

  clone(): PixelBuffer {
    return new PixelBuffer(this.width, this.height, this.data.slice());
  }

  /** RGBA byte view sharing memory with `data`. */
  bytes(): Uint8ClampedArray<ArrayBuffer> {
    return new Uint8ClampedArray(this.data.buffer, this.data.byteOffset, this.data.byteLength);
  }

  isEmpty(): boolean {
    for (let i = 0; i < this.data.length; i++) if (this.data[i] !== 0) return false;
    return true;
  }

  /** Copies `rect` (clipped to bounds) into a new buffer. */
  read(rect: Rect): Uint32Array<ArrayBuffer> {
    const r = clipRect(rect, this.width, this.height);
    return copyRows(this.data, this.width, r);
  }

  /** Writes a w×h block at x,y. Caller guarantees the rect is inside bounds. */
  write(rect: Rect, pixels: Uint32Array): void {
    for (let row = 0; row < rect.h; row++) {
      this.data.set(pixels.subarray(row * rect.w, row * rect.w + rect.w), (rect.y + row) * this.width + rect.x);
    }
  }

  /** Smallest rect containing every non-transparent pixel, or null. */
  contentBounds(): Rect | null {
    const { width, data } = this;
    let first = 0;
    while (first < data.length && data[first] === 0) first++;
    if (first === data.length) return null;
    let last = data.length - 1;
    while (last > first && data[last] === 0) last--;
    const minY = Math.floor(first / width);
    const maxY = Math.floor(last / width);
    let minX = Math.min(first % width, last % width);
    let maxX = Math.max(first % width, last % width);
    // Only pixels outside the known horizontal bounds can make the rectangle wider.
    for (let y = minY; y <= maxY && (minX > 0 || maxX < width - 1); y++) {
      const row = y * width;
      for (let x = 0; x < minX; x++) {
        if (data[row + x] === 0) continue;
        minX = x;
      }
      for (let x = width - 1; x > maxX; x--) {
        if (data[row + x] === 0) continue;
        maxX = x;
      }
    }
    return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  }
}

export function clipRect(r: Rect, width: number, height: number): Rect {
  const x0 = Math.max(0, Math.floor(r.x));
  const y0 = Math.max(0, Math.floor(r.y));
  const x1 = Math.min(width, Math.floor(r.x + r.w));
  const y1 = Math.min(height, Math.floor(r.y + r.h));
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

export function unionRect(a: Rect | null, b: Rect): Rect {
  if (!a) return { ...b };
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/** Rect spanning two inclusive corner points. */
export function rectFromPoints(x0: number, y0: number, x1: number, y1: number): Rect {
  const x = Math.min(x0, x1);
  const y = Math.min(y0, y1);
  return { x, y, w: Math.abs(x1 - x0) + 1, h: Math.abs(y1 - y0) + 1 };
}
