// Builds the fixtures Aseprite's Lua API cannot make, byte by byte, following Aseprite's file spec:
// per-frame palettes of different sizes, and a slice with a key per frame.
//   node make-byte-fixtures.mjs
import { writeFileSync } from "node:fs";

class B {
  a = [];
  u8(v) { this.a.push(v & 255); return this; }
  u16(v) { return this.u8(v).u8(v >> 8); }
  u32(v) { return this.u16(v & 0xffff).u16((v >>> 16) & 0xffff); }
  bytes(b) { this.a.push(...b); return this; }
  str(s) { const b = new TextEncoder().encode(s); return this.u16(b.length).bytes(b); }
}
const chunk = (type, body) => new B().u32(body.a.length + 6).u16(type).bytes(body.a).a;
const profile = chunk(0x2007, new B().u16(1).u16(0).u32(0).bytes(new Array(8).fill(0))); // sRGB, as Aseprite writes it first
const layer = (name) => chunk(0x2004, new B().u16(3).u16(0).u16(0).u16(0).u16(0).u16(0).u8(255).bytes([0, 0, 0]).str(name));
const rawCel = (x, y, w, h, px) => chunk(0x2005, new B().u16(0).u16(x).u16(y).u8(255).u16(0).u16(0).bytes([0, 0, 0, 0, 0]).u16(w).u16(h).bytes(px));
const palette = (n, seed) => {
  const b = new B().u32(n).u32(0).u32(n - 1).bytes(new Array(8).fill(0));
  for (let i = 0; i < n; i++) b.u16(0).u8((i * 16 + seed) & 255).u8(seed).u8((i * 7) & 255).u8(255);
  return chunk(0x2019, b);
};
function file(name, { w, h, depth = 32, ncolors = 0, frames }) {
  const body = new B();
  for (const chunks of frames) {
    const cs = chunks.flat();
    body.u32(16 + cs.length).u16(0xf1fa).u16(chunks.length).u16(100).u16(0).u32(chunks.length).bytes(cs);
  }
  const head = new B().u32(128 + body.a.length).u16(0xa5e0).u16(frames.length).u16(w).u16(h).u16(depth).u32(1).u16(100).u32(0).u32(0)
    .u8(0).bytes([0, 0, 0]).u16(ncolors).u8(1).u8(1).u16(0).u16(0).u16(16).u16(16);
  while (head.a.length < 128) head.u8(0);
  writeFileSync(new URL(`${name}.aseprite`, import.meta.url), new Uint8Array([...head.a, ...body.a]));
}

// Three frames with palettes of 16, 16 and 32 colors.
file("per-frame-palettes", {
  w: 2, h: 1, depth: 8, ncolors: 16,
  frames: [[profile, palette(16, 1), layer("a"), rawCel(0, 0, 2, 1, [3, 5])], [palette(16, 90), rawCel(0, 0, 2, 1, [3, 5])], [palette(32, 200), rawCel(0, 0, 2, 1, [30, 5])]],
});

// A slice at x=1 in frames 0-1 and at x=5 from frame 2.
const slice = new B().u32(2).u32(0).u32(0).str("s").u32(0).u32(1).u32(1).u32(2).u32(2).u32(2).u32(5).u32(1).u32(2).u32(2);
file("slice-keys", {
  w: 8, h: 8, ncolors: 4,
  frames: [0, 1, 2, 3].map((f) => (f === 0 ? [profile, palette(4, 9), layer("a"), chunk(0x2022, slice), rawCel(0, 0, 1, 1, [255, 0, 0, 255])] : [rawCel(f, 0, 1, 1, [0, 255, f * 60, 255])])),
});
