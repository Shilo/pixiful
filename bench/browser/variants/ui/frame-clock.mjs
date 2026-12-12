// Browser scheduling control. No editor, listeners or per-frame DOM reads.
// Optional presentation control changes a single solid color once per callback.
export function setup(params, ctx) {
  const kind = new URL(import.meta.url).searchParams.get("surface");
  if (!kind) return;
  const canvas = document.createElement("canvas");
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  ctx.root.append(canvas);
  ctx.state.canvas = canvas;
  const c = canvas.getContext(kind, { alpha: false });
  if (!c) throw new Error("Requested scheduling control is unavailable");
  ctx.state.paint = kind === "2d" ? i => {
    c.fillStyle = i % 2 ? "#456" : "#567";
    c.fillRect(0, 0, canvas.width, canvas.height);
  } : i => {
    c.clearColor(i % 2 ? 0.27 : 0.33, 0.33, 0.4, 1);
    c.clear(c.COLOR_BUFFER_BIT);
  };
}
export async function run(iterations, ctx) {
  const frame = () => new Promise(requestAnimationFrame);
  await frame();
  let last = performance.now();
  const samples = [];
  for (let i = 0; i < iterations * 60; i++) {
    ctx.state.paint?.(i);
    await frame();
    const now = performance.now();
    samples.push(now - last);
    last = now;
  }
  return { samples };
}

export function teardown(ctx) {
  ctx.state.canvas?.remove();
}
