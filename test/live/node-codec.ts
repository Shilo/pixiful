/** A small Node codec for live tests: real PNG encoding (zlib), header-only decoding. */
import { deflateSync } from "node:zlib";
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

export function nodeCodec(): AiCodec {
  return {
    async png(r, o = {}) {
      if (o.scale && o.scale !== 1) throw new Error("live codec: no scaling");
      if (o.pad && (o.pad.width !== r.width || o.pad.height !== r.height)) throw new Error("live codec: no padding");
      return encodePng(r);
    },
    async maskPng(m, o) {
      const data = new Uint8ClampedArray(m.width * m.height * 4);
      for (let i = 0; i < m.data.length; i++) {
        const change = m.data[i] === 1;
        if (o.change === "white") data.set(change ? [255, 255, 255, 255] : [0, 0, 0, 255], i * 4);
        else data.set([0, 0, 0, change ? 0 : 255], i * 4);
      }
      return encodePng({ width: m.width, height: m.height, data });
    },
    async base64(b) {
      return Buffer.from(await b.arrayBuffer()).toString("base64");
    },
    blob(base64, type = "image/png") {
      return new Blob([Buffer.from(base64, "base64")], { type });
    },
    async decode() {
      throw new Error("live codec: decode not needed at 32×32");
    },
    crop() {
      throw new Error("live codec: crop not needed at 32×32");
    },
  };
}
