import { libUrl, loadLib, mountEditor, nextTask, prepareMove, rendererQuery, stage, untilPresented, usePointer } from "./_editor.mjs";
import { rafDrag } from "./_hd.mjs";

const size = 128;
const frameCount = 32;
const shifts = [0, 4, 8, 12, 16, 20, 24, 20, 16, 12, 8, 10, 12];

function sprite(index, shift = 0) {
  const x = index === frameCount - 1 ? 8 : 0;
  const width = size - x;
  const data = new Uint8ClampedArray(width * size * 4);
  for (let y = 48; y < 64; y++) {
    for (let px = 24; px < 56; px++) data.set([index + 20, px, y, 255], (y * width + px + shift) * 4);
  }
  if (x) data.set([20, 220, 100, 255], (64 * width + 12 + shift) * 4);
  return { x, width, height: size, data };
}

export async function setup(params, ctx) {
  usePointer(params);
  const { lib } = await loadLib(libUrl(import.meta.url, params));
  const el = await mountEditor(lib, ctx.root, { renderer: rendererQuery(import.meta.url) });
  const controller = await el.getController();
  const frames = Array.from({ length: frameCount }, (_, index) => ({ key: "walk-" + index }));
  const ids = controller.load({
    width: size, height: size,
    layers: [{ key: "gear" }],
    frames,
    cels: frames.map(({ key }, index) => ({ layer: "gear", frame: key, ...sprite(index) })),
    policy: { preset: "fixed-structure" },
  });
  const group = frames.map(({ key }) => ({ layerId: ids.layers.gear, frameId: ids.frames[key] }));
  controller.setPolicy({ preset: "fixed-structure", moveGroup: () => group });
  controller.setTarget(group[0]);
  controller.setTool("move");
  controller.setDisplay({
    editable(target) {
      return target.frameId === group[0].frameId ? { reflectX: { x: 0, width: size } } : {};
    },
    render(frameId) {
      const cel = controller.readDisplayCel({ layerId: ids.layers.gear, frameId });
      const data = new Uint32Array(size * size);
      const source = new Uint32Array(cel.data.buffer, cel.data.byteOffset, cel.data.length / 4);
      for (let y = 0; y < cel.height; y++) {
        for (let x = 0; x < cel.width; x++) {
          data[y * size + cel.x + cel.width - 1 - x] = source[y * cel.width + x];
        }
      }
      return { width: size, height: size, data: new Uint8ClampedArray(data.buffer) };
    },
  });
  const events = [];
  controller.subscribe((event) => {
    if (event.type === "commit" || event.type === "refused") events.push(event);
  });
  Object.assign(ctx.state, { el, controller, group, events, canvas: stage(el), params });
  await untilPresented(el);
}

function checkCels(s, shift) {
  for (const [index, address] of s.group.entries()) {
    const actual = s.controller.readCel(address);
    const expected = sprite(index, shift);
    if (actual.x !== expected.x || actual.width !== expected.width ||
        actual.data.length !== expected.data.length || !actual.data.every((byte, i) => byte === expected.data[i])) {
      throw new Error("Incorrect hosted Move pixels in cel " + index);
    }
  }
}

export async function run(n, ctx) {
  const s = ctx.state;
  const samples = [];
  const metrics = { lift: [], first: [], release: [], work: [], interval: [] };
  for (let i = 0; i < n; i++) {
    s.events.length = 0;
    const drag = await rafDrag(s, {
      moves: shifts.length - 1,
      path: (step) => [87 + shifts[step], 52],
      prepareMove: prepareMove(Number(s.params.samples ?? 1)),
      afterDown: () => untilPresented(s.el),
    });
    if (s.events.length !== 1 || s.events[0].type !== "commit" || s.events[0].changes.length !== frameCount) {
      throw new Error("Hosted Move did not commit exactly once as a group");
    }
    checkCels(s, -12);
    s.controller.undo();
    checkCels(s, 0);
    s.controller.redo();
    checkCels(s, -12);
    s.controller.undo();
    checkCels(s, 0);
    await untilPresented(s.el);
    metrics.lift.push(drag.metrics.down);
    metrics.first.push(drag.samples[0]);
    metrics.release.push(drag.metrics.up);
    metrics.work.push(...drag.metrics.work);
    metrics.interval.push(...drag.metrics.interval);
    metrics.renderer = drag.metrics.renderer;
    samples.push(...drag.samples);
  }
  return { samples, metrics };
}

export async function teardown(ctx) {
  ctx.state.el?.remove();
  await nextTask();
}
