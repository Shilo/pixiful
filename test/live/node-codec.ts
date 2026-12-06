/** A small Node codec for live tests: real PNG encoding and decoding (zlib) under the runtime's createCodec. */
import { deflateSync, inflateSync } from "node:zlib";
import { createCodec } from "../../src/ai/ai-codec.js";
import type { AiCodec, AiRaster } from "../../src/ai/types.js";

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc32 = (b: Buffer) => {
  let c = -1;
  for (const x of b) c = CRC[(c ^ x) & 255]! ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

export function encodePng(r: AiRaster): Blob {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(r.width, 0);
  ihdr.writeUInt32BE(r.height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((r.width * 4 + 1) * r.height);
  for (let y = 0; y < r.height; y++) Buffer.from(r.data.buffer, r.data.byteOffset + y * r.width * 4, r.width * 4).copy(raw, y * (r.width * 4 + 1) + 1);
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return new Blob([png], { type: "image/png" });
}

/** Width, height and PNG color type (6 = RGBA). */
export async function pngInfo(b: Blob): Promise<{ width: number; height: number; colorType: number }> {
  const bytes = Buffer.from(await b.arrayBuffer());
  if (bytes.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), colorType: bytes[25]! };
}

/** Decodes 8-bit PNGs (gray, RGB, palette, gray+alpha, RGBA; no interlace) to straight RGBA. */
export async function decodePng(b: Blob): Promise<AiRaster> {
  const bytes = Buffer.from(await b.arrayBuffer());
  if (bytes.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  let width = 0;
  let height = 0;
  let depth = 0;
  let type = 0;
  let plte = Buffer.alloc(0);
  let trns = Buffer.alloc(0);
  const idat: Buffer[] = [];
  for (let o = 8; o < bytes.length; ) {
    const len = bytes.readUInt32BE(o);
    const t = bytes.toString("ascii", o + 4, o + 8);
    const d = bytes.subarray(o + 8, o + 8 + len);
    if (t === "IHDR") {
      width = d.readUInt32BE(0);
      height = d.readUInt32BE(4);
      depth = d[8]!;
      type = d[9]!;
      if (d[12]) throw new Error("interlaced PNG");
    } else if (t === "PLTE") plte = d;
    else if (t === "tRNS") trns = d;
    else if (t === "IDAT") idat.push(d);
    o += 12 + len;
  }
  if (depth !== 8) throw new Error(`PNG bit depth ${depth}`);
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!channels) throw new Error(`PNG color type ${type}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const cur = Buffer.alloc(stride);
  const prev = Buffer.alloc(stride);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]!;
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels]! : 0;
      const up = prev[x]!;
      const c = x >= channels ? prev[x - channels]! : 0;
      const p = a + up - c;
      const pr = Math.abs(p - a) <= Math.abs(p - up) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - up) <= Math.abs(p - c) ? up : c;
      cur[x] = (row[x]! + [0, a, up, (a + up) >> 1, pr][f]!) & 255;
    }
    for (let x = 0; x < width; x++) {
      const s = cur.subarray(x * channels, x * channels + channels);
      const px =
        type === 6 ? [s[0]!, s[1]!, s[2]!, s[3]!]
        : type === 2 ? [s[0]!, s[1]!, s[2]!, 255]
        : type === 4 ? [s[0]!, s[0]!, s[0]!, s[1]!]
        : type === 0 ? [s[0]!, s[0]!, s[0]!, 255]
        : [plte[s[0]! * 3]!, plte[s[0]! * 3 + 1]!, plte[s[0]! * 3 + 2]!, s[0]! < trns.length ? trns[s[0]!]! : 255];
      data.set(px, (y * width + x) * 4);
    }
    cur.copy(prev);
  }
  return { width, height, data };
}

/** The runtime's codec (scale, pad, masks, crop) over Node PNG encoding and decoding. */
export function nodeCodec(): AiCodec {
  return createCodec({ encodePng: async (r) => encodePng(r as AiRaster), decodeImage: decodePng });
}
