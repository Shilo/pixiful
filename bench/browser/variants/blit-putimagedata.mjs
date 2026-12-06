// Smoke variant A: present a size² ImageData with putImageData each iteration.
// One pixel changes per iteration so no layer can skip the upload.
import { makeCanvas, noiseImageData, sync2d } from "/bench/browser/page/helpers.mjs";

export const meta = { description: "putImageData of a size² ImageData into a visible 2D canvas" };

export function setup({ size = 256 }, ctx) {
  const canvas = makeCanvas(ctx.root, size, size);
  ctx.state.g = canvas.getContext("2d");
  ctx.state.img = noiseImageData(size, size);
  ctx.state.px = new Uint32Array(ctx.state.img.data.buffer);
  ctx.state.i = 0;
}

export function run(iterations, { state }) {
  const { g, img, px } = state;
  for (let k = 0; k < iterations; k++) {
    px[state.i++ % px.length] ^= 0x00ffffff;
    g.putImageData(img, 0, 0);
  }
}

export function sync({ state }) {
  sync2d(state.g);
}
