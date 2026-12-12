// node bench/browser/differential.mjs builds/A builds/C
const [baseline, candidate] = process.argv.slice(2);
if (!baseline || !candidate) throw new Error("Pass two build folders relative to bench/browser");
const load = (arm, name) => import("./" + arm + "/" + name + ".js");
const A = await load(baseline, "core"),
  B = await load(candidate, "core");
import assert from "node:assert/strict";

let seed = 73991;
const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
const counts = { wand: 0, invert: 0, rotate: 0, api: 0 };
function equalMask(a, b) {
  assert.equal(!!a, !!b);
  if (!a) return;
  assert.deepEqual(a.bounds, b.bounds);
  assert.equal(a.rectangular, b.rectangular);
  assert.deepEqual(a.mask, b.mask);
}
for (let i = 0; i < 1200; i++) {
  const w = (rng() % 79) + 1,
    h = (rng() % 75) + 1;
  const pixels = Uint32Array.from(
    { length: w * h },
    () => [0, 1, 2, 0x00ffffff, 0x80000000, 0xff198307][(rng() >>> 8) % (1 + (i % 6))],
  );
  const copy = pixels.slice(),
    a = new A.PixelBuffer(w, h, pixels),
    b = new B.PixelBuffer(w, h, copy);
  const x = rng() % w,
    y = rng() % h;
  for (const global of [false, true]) {
    const s = A.Selection.wand(a, x, y, global),
      t = B.Selection.wand(b, x, y, global);
    equalMask(s, t);
    counts.wand++;
    equalMask(s.invert(), t.invert());
    counts.invert++;
  }
  assert.deepEqual(pixels, copy);
  const r = { x: x - 3, y: y - 3, w: (rng() % w) + 1, h: (rng() % h) + 1 };
  equalMask(A.Selection.rect(w, h, r)?.invert(), B.Selection.rect(w, h, r)?.invert());
  counts.invert++;
}
for (const w of [511, 512, 513, 1024, 1919])
  for (const h of [511, 512, 513, 575, 1080]) {
    const data = Uint32Array.from({ length: w * h }, rng);
    const aa = A.rotateClockwise(new A.PixelBuffer(w, h, data)),
      bb = B.rotateClockwise(new B.PixelBuffer(w, h, data));
    assert.deepEqual([aa.width, aa.height], [bb.width, bb.height]);
    assert.deepEqual(aa.data, bb.data);
    counts.rotate++;
  }
for (const name of ["index", "version", "core", "ai", "ai-pixellab", "ai-gemini", "ai-openai", "ai-sdk", "ai-http"]) {
  assert.deepEqual(Object.keys(await load(baseline, name)), Object.keys(await load(candidate, name)));
  counts.api++;
}
console.log(JSON.stringify(counts));
