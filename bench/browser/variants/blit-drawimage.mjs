// Smoke variant B: upload the same size² ImageData into a detached canvas,
// then drawImage it into the visible canvas (the "composite off-screen,
// blit on-screen" pattern). One pixel changes per iteration.
import { makeCanvas, noiseImageData, sync2d } from "/bench/browser/page/helpers.mjs";

export const meta = { description: "putImageData into a detached canvas, then drawImage blit into a visible 2D canvas" };

export function setup({ size = 256 }, ctx) {
  const canvas = makeCanvas(ctx.root, size, size);
  const off = document.createElement("canvas");
  off.width = off.height = size;
  ctx.state.g = canvas.getContext("2d");
  ctx.state.g.imageSmoothingEnabled = false;
  ctx.state.off = off;
  ctx.state.og = off.getContext("2d");
  ctx.state.img = noiseImageData(size, size);
  ctx.state.px = new Uint32Array(ctx.state.img.data.buffer);
  ctx.state.i = 0;
}

export function run(iterations, { state }) {
  const { g, og, off, img, px } = state;
  for (let k = 0; k < iterations; k++) {
    px[state.i++ % px.length] ^= 0x00ffffff;
    og.putImageData(img, 0, 0);
    g.clearRect(0, 0, off.width, off.height);
    g.drawImage(off, 0, 0);
  }
}

export function sync({ state }) {
  sync2d(state.g);
}
