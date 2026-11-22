import { rgba } from "../../src/core/index.js";

/** Small reference GIF decoder used only to verify the encoder. */
export function decodeGif(bytes: Uint8Array) {
  let p = 0;
  const u8 = () => bytes[p++]!;
  const u16 = () => u8() | (u8() << 8);
  const sig = String.fromCharCode(...bytes.subarray(0, 6));
  p = 6;
  const w = u16();
  const h = u16();
  const packed = u8();
  u8();
  u8();
  const gct: Array<[number, number, number]> = [];
  if (packed & 0x80) for (let i = 0; i < 1 << ((packed & 7) + 1); i++) gct.push([u8(), u8(), u8()]);
  const frames: Array<{ indices: number[]; delay: number; transparent: number | null }> = [];
  let delay = 0;
  let transparent: number | null = null;
  for (;;) {
    const b = u8();
    if (b === 0x3b) break;
    if (b === 0x21) {
      const label = u8();
      if (label === 0xf9) {
        u8();
        const f = u8();
        delay = u16();
        const ti = u8();
        transparent = f & 1 ? ti : null;
        u8();
      } else {
        for (let n = u8(); n; n = u8()) p += n;
      }
      continue;
    }
    if (b !== 0x2c) throw new Error(`bad block ${b}`);
    u16();
    u16();
    const fw = u16();
    const fh = u16();
    u8();
    const min = u8();
    const data: number[] = [];
    for (let n = u8(); n; n = u8()) for (let i = 0; i < n; i++) data.push(u8());
    const clear = 1 << min;
    const eoi = clear + 1;
    let size = min + 1;
    let dict: number[][] = [];
    const reset = () => {
      dict = [];
      for (let i = 0; i < clear; i++) dict[i] = [i];
      dict[clear] = [];
      dict[eoi] = [];
      size = min + 1;
    };
    reset();
    let bit = 0;
    const read = () => {
      let code = 0;
      for (let i = 0; i < size; i++) {
        if (data[bit >> 3]! & (1 << (bit & 7))) code |= 1 << i;
        bit++;
      }
      return code;
    };
    const out: number[] = [];
    let prev: number[] | null = null;
    for (;;) {
      const code = read();
      if (code === clear) {
        reset();
        prev = null;
        continue;
      }
      if (code === eoi) break;
      const entry: number[] = code < dict.length ? dict[code]! : [...prev!, prev![0]!];
      for (const v of entry) out.push(v);
      if (prev) dict.push([...prev, entry[0]!]);
      prev = entry;
      if (dict.length === 1 << size && size < 12) size++;
    }
    if (out.length !== fw * fh) throw new Error(`decoded ${out.length} pixels, expected ${fw * fh}`);
    frames.push({ indices: out, delay, transparent });
  }
  const color = (frame: number, i: number) => {
    const fr = frames[frame]!;
    const idx = fr.indices[i]!;
    if (fr.transparent === idx) return 0;
    const [r, g, b] = gct[idx]!;
    return rgba(r, g, b);
  };
  return { sig, w, h, gct, frames, color };
}
