// Builds composed-group.aseprite from compose-groups.aseprite. Aseprite 1.3.18 only
// writes composed groups (header flag 2) with an experimental build, but it reads
// and renders them, so the flag and the group's Multiply blend at 50% are patched in.
//   node make-composed-group.mjs
import { readFileSync, writeFileSync } from "node:fs";

const bytes = readFileSync(new URL("compose-groups.aseprite", import.meta.url));
const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
view.setUint32(14, view.getUint32(14, true) | 2, true);
const chunks = view.getUint32(128 + 12, true) || view.getUint16(128 + 6, true);
for (let c = 128 + 16, k = 0; k < chunks; k++) {
  const size = view.getUint32(c, true);
  if (view.getUint16(c + 4, true) === 0x2004 && view.getUint16(c + 8, true) === 1) {
    view.setUint16(c + 16, 1, true); // Multiply
    bytes[c + 18] = 128;
  }
  c += size;
}
writeFileSync(new URL("composed-group.aseprite", import.meta.url), bytes);
