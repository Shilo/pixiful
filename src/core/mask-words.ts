const typedArray = Object.getPrototypeOf(Uint8Array.prototype);
const maskBuffer = Object.getOwnPropertyDescriptor(typedArray, "buffer")!.get!;
const maskByteOffset = Object.getOwnPropertyDescriptor(typedArray, "byteOffset")!.get!;
const maskByteLength = Object.getOwnPropertyDescriptor(typedArray, "byteLength")!.get!;

const maskViews = new WeakMap<Uint8Array, Uint32Array>();

/** Reads aligned groups through the live mask's actual backing store. */
export function alignedMaskWords(mask: Uint8Array, size: number): Uint32Array | null {
  if (!ArrayBuffer.isView(mask) || size < 4) return null;
  const offset: number = maskByteOffset.call(mask);
  if (offset % 4 !== 0 || maskByteLength.call(mask) < size) return null;
  const length = Math.floor(size / 4);
  let words = maskViews.get(mask);
  if (!words || words.length < length) {
    words = new Uint32Array(maskBuffer.call(mask), offset, length);
    maskViews.set(mask, words);
  }
  return words;
}
