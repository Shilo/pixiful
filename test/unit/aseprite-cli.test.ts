/**
 * Opens Pixiful's saved .aseprite files in a real Aseprite and compares what it
 * draws with Pixiful. Local only: set ASEPRITE to the Aseprite executable.
 *   ASEPRITE="C:/Program Files (x86)/Steam/steamapps/common/Aseprite/Aseprite.exe" npx vitest run test/unit/aseprite-cli.test.ts
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PixelDocument, rgba } from "../../src/core/index.js";
import { decodeAseprite } from "../../src/io/aseprite/decode.js";
import { encodeAseprite } from "../../src/io/aseprite/encode.js";
import { HEADER_FLAG, parseAseprite } from "../../src/io/aseprite/reader.js";

const exe = process.env.ASEPRITE;
const fixtures = join(import.meta.dirname, "..", "fixtures", "aseprite");
const script = join(fixtures, "render-reference.lua");
const names = readdirSync(fixtures).filter((f) => f.endsWith(".aseprite")).map((f) => f.replace(/\.aseprite$/, ""));
const work = exe ? mkdtempSync(join(tmpdir(), "pixiful-ase-")) : "";

type Info = { width: number; height: number; frames: number; durations: number[]; layers: Array<{ name: string; kind: string; depth: number; visible: boolean; opacity: number }>; tags: Array<{ name: string; from: number; to: number }>; slices: string[] };

/** Has Aseprite open the file and render every frame. */
function asepriteRender(bytes: Uint8Array, name: string): { info: Info; frames: Uint32Array[] } {
  const file = join(work, `${name}.aseprite`);
  writeFileSync(file, bytes);
  const compose = parseAseprite(bytes).header.flags & HEADER_FLAG.composeGroups ? "1" : "0";
  execFileSync(exe!, ["-b", "--script-param", `in=${file}`, "--script-param", `out=${join(work, name)}`, "--script-param", `compose=${compose}`, "--script", script], { stdio: "pipe", timeout: 60_000 });
  const info = JSON.parse(readFileSync(join(work, `${name}.json`), "utf8")) as Info;
  const frames = Array.from({ length: info.frames }, (_, f) => new Uint32Array(new Uint8Array(readFileSync(join(work, `${name}.f${f}.rgba`))).buffer));
  return { info, frames };
}

/** Has Aseprite open the file and save it again. */
function asepriteResave(bytes: Uint8Array, name: string): Uint8Array {
  const input = join(work, `${name}.in.aseprite`);
  const output = join(work, `${name}.resaved.aseprite`);
  writeFileSync(input, bytes);
  execFileSync(exe!, ["-b", input, "--save-as", output], { stdio: "pipe", timeout: 60_000 });
  return new Uint8Array(readFileSync(output));
}

function expectSameFrames(doc: PixelDocument, frames: Uint32Array[], label: string): void {
  expect(frames.length, label).toBe(doc.frames.length);
  frames.forEach((ref, f) => {
    const mine = doc.composite(doc.frames[f]!.id).data;
    let worst = 0, at = -1;
    for (let i = 0; i < ref.length; i++) {
      const a = mine[i]!, b = ref[i]!;
      if (!(a >>> 24) && !(b >>> 24)) continue;
      for (let s = 0; s < 32; s += 8) {
        const d = Math.abs(((a >>> s) & 255) - ((b >>> s) & 255));
        if (d > worst) [worst, at] = [d, i];
      }
    }
    expect(worst, `${label} frame ${f} at ${at % doc.width},${Math.floor(at / doc.width)}`).toBeLessThanOrEqual(1);
  });
}

const paint = (doc: PixelDocument, layer: number, frame: number, x: number, y: number, color: number) => {
  const e = doc.beginEdit(doc.layers[layer]!.id, doc.frames[frame]!.id, "paint");
  e.buffer.set(x, y, color);
  e.touch({ x, y, w: 1, h: 1 });
  e.commit();
};

/** Edits that exercise every save path. */
const edits: Record<string, (doc: PixelDocument) => void> = {
  "paint every layer": (doc) => doc.layers.forEach((_, i) => paint(doc, i, 0, i % doc.width, 0, rgba(250, 10 * i, 40))),
  "restructure": (doc) => {
    doc.addLayer("added", 1);
    paint(doc, 1, 0, 0, doc.height - 1, rgba(0, 200, 0));
    doc.moveLayer(doc.layers[doc.layers.length - 1]!.id, 0);
    doc.addFrame(0, doc.frames[0]!.id);
    if (doc.frames.length > 2) doc.removeFrame(doc.frames[2]!.id);
    if (doc.frames.length > 2) doc.moveFrame(doc.frames[doc.frames.length - 1]!.id, 0);
  },
  "layer in between": (doc) => {
    const at = Math.ceil(doc.layers.length / 2);
    doc.addLayer("between", at);
    paint(doc, at, doc.frames.length - 1, 1, 1, rgba(0, 120, 255));
  },
  "resize and crop": (doc) => {
    doc.resize(doc.width + 3, doc.height + 2, "se");
    doc.crop({ x: 1, y: 1, w: doc.width - 1, h: doc.height - 1 });
  },
  "show everything": (doc) => doc.layers.forEach((l) => doc.updateLayer(l.id, { visible: true })),
  "new palette color": (doc) => {
    doc.setPalette([...doc.palette.slice(0, 255), rgba(17, 34, 51)]);
    paint(doc, doc.layers.length - 1, 0, 1, 1, rgba(17, 34, 51));
  },
  "translucent color": (doc) => paint(doc, doc.layers.length - 1, 0, 2, 2, rgba(90, 80, 70, 77)),
};

describe.skipIf(!exe)("Aseprite opens Pixiful's files", () => {
  for (const name of names) {
    it(`${name}: unchanged, then each edit`, async () => {
      const original = new Uint8Array(readFileSync(join(fixtures, `${name}.aseprite`)));
      const doc = await decodeAseprite(original);
      expectSameFrames(doc, asepriteRender(await encodeAseprite(doc), `${name}-same`).frames, `${name} unchanged`);
      for (const [edit, apply] of Object.entries(edits)) {
        const d = await decodeAseprite(original);
        apply(d);
        const saved = await encodeAseprite(d);
        const label = `${name} ${edit}`;
        const { info, frames } = asepriteRender(saved, `${name}-${edit.replace(/\W+/g, "-")}`);
        expectSameFrames(d, frames, label);
        expect(info.width, label).toBe(d.width);
        expect(info.durations, label).toEqual(d.frames.map((f) => f.duration));
        // Aseprite saves it again, and Pixiful still opens the same drawing.
        // Aseprite 1.3 does not write composed groups (an experimental setting), so its own save flattens them.
        if (parseAseprite(saved).header.flags & HEADER_FLAG.composeGroups) continue;
        const resaved = await decodeAseprite(asepriteResave(saved, `${name}-${edit.replace(/\W+/g, "-")}`));
        expectSameFrames(d, resaved.frames.map((f) => resaved.composite(f.id).data), `${label} resaved`);
      }
    }, 300_000);
  }

  it("new Pixiful drawings open in Aseprite", async () => {
    const doc = new PixelDocument({ width: 9, height: 6 });
    doc.addLayer("ink");
    doc.updateLayer(doc.layers[1]!.id, { opacity: 0.4 });
    doc.addFrame();
    doc.setFrameDuration(doc.frames[1]!.id, 333);
    paint(doc, 0, 0, 0, 0, rgba(255, 0, 0));
    paint(doc, 1, 0, 0, 0, rgba(0, 0, 255, 200));
    paint(doc, 1, 1, 8, 5, rgba(0, 255, 0));
    const saved = await encodeAseprite(doc);
    const { info, frames } = asepriteRender(saved, "new-drawing");
    expectSameFrames(doc, frames, "new drawing");
    expect(info.layers.map((l) => [l.name, l.opacity])).toEqual([["Layer 1", 255], ["ink", 102]]);
    expect(info.durations).toEqual([100, 333]);
    const back = await decodeAseprite(asepriteResave(saved, "new-drawing"));
    expect(back.frames.map((f) => [...back.composite(f.id).data])).toEqual(doc.frames.map((f) => [...doc.composite(f.id).data]));
  });
});
