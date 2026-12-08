import { describe, expect, it } from "vitest";
import { browserCodec } from "../../src/ai/ai-codec.js";
import { encodePngExact } from "../../src/io/browser.js";
import { decodePng } from "../live/node-codec.js";

describe("browserCodec over encodePngExact", () => {
  // Brave adds noise to canvas PNG output, and PixelLab rejects a mask that is not pure black and white (HTTP 422).
  it("encodes a padded mask as pure white and opaque black without a canvas", async () => {
    const codec = browserCodec({ encodePng: encodePngExact, decodeImage: () => Promise.reject(new Error("unused")) });
    const data = new Uint8Array(36 * 36);
    for (let i = 0; i < data.length; i += 3) data[i] = 1;
    const png = await codec.maskPng({ width: 36, height: 36, data }, { change: "white", pad: { width: 64, height: 64 } });
    const r = await decodePng(png);
    expect([r.width, r.height]).toEqual([64, 64]);
    const px = new Uint32Array(r.data.buffer, r.data.byteOffset, r.width * r.height);
    const colors = new Set(px);
    expect([...colors].sort()).toEqual([0xff000000, 0xffffffff]);
  });
});
