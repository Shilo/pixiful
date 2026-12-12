import { appUrl, clearRecovery, dims, iframe, layerCount, projectText, until } from "./_load.mjs";
import { seedDraft } from "./app-cold.mjs";

export async function setup(params, ctx) {
  const [width, height] = dims(params);
  await clearRecovery();
  await seedDraft(await projectText(width, height, layerCount(params, 4)));
  const f = iframe(ctx.root, appUrl(import.meta.url));
  ctx.state.f = f;
  const provider = await until(() => f.contentDocument?.querySelector("pixiful-editor")?.ws?.opts.recovery);
  const { id } = await until(() => provider.list()[0]);
  Object.assign(ctx.state, { provider, id, width, height });
}

export async function run(iterations, ctx) {
  const { provider, id, f, width, height } = ctx.state;
  const samples = [], sha256 = [];
  for (let i = 0; i < iterations; i++) {
    const { signal } = new f.contentWindow.AbortController();
    const start = performance.now();
    const result = await provider.preview(id, signal);
    samples.push(performance.now() - start);
    if (result?.width !== width || result.height !== height || result.png.type !== "image/png") {
      throw new Error("Wrong recovery preview");
    }
    const hash = await crypto.subtle.digest("SHA-256", await result.png.arrayBuffer());
    sha256.push(Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join(""));
  }
  return { samples, metrics: { sha256 } };
}

export async function teardown(ctx) {
  ctx.state.f?.remove();
  await clearRecovery();
}
