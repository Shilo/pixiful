import { libUrl, loadLib, mountEditor, nextTask } from "./_editor.mjs";

export const meta = { description: "Copy native cel pixels through the host controller" };

export async function setup(params, ctx) {
  const { lib } = await loadLib(libUrl(import.meta.url, params));
  const el = await mountEditor(lib, ctx.root);
  const controller = await el.getController();
  const width = Number(params.width ?? 1920), height = Number(params.height ?? 1080);
  const inset = params.inset ? Math.floor(width / 4) : 0;
  const nativeWidth = width - inset * 2;
  const data = new Uint8ClampedArray(nativeWidth * height * 4);
  const words = new Uint32Array(data.buffer);
  for (let i = 0; i < words.length; i++) words[i] = (0x80000000 | i) >>> 0;
  words[0] = 0x00abcdef;
  const ids = controller.load({
    width, height, layers: [{ key: "art" }], frames: [{ key: "first" }],
    cels: [{ layer: "art", frame: "first", x: inset, width: nativeWidth, height, data }],
    policy: { preset: "fixed-structure" },
  });
  const address = { layerId: ids.layers.art, frameId: ids.frames.first };
  Object.assign(ctx.state, { el, controller, address, width: nativeWidth, height, inset, words });
}

export async function run(n, ctx) {
  const s = ctx.state;
  const samples = [];
  for (let i = 0; i < n; i++) {
    const start = performance.now();
    const cel = s.controller.readDisplayCel(s.address);
    samples.push(performance.now() - start);
    if (!cel || cel.x !== s.inset || cel.width !== s.width || cel.height !== s.height ||
        cel.data.length !== s.words.byteLength) {
      throw new Error("Incorrect source cel copy");
    }
    const copy = new Uint32Array(cel.data.buffer, cel.data.byteOffset, s.words.length);
    if (copy[0] !== s.words[0] || copy[s.width] !== s.words[s.width] || copy.at(-1) !== s.words.at(-1)) {
      throw new Error("Incorrect source cel pixels");
    }
  }
  return { samples };
}

export async function teardown(ctx) {
  ctx.state.el?.remove();
  await nextTask();
}
