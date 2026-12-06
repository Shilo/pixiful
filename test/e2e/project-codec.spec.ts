/**
 * Large project cels compress and inflate in a worker pool (src/core/codec-pool.ts), and on the
 * main thread when workers cannot start (a strict Content Security Policy). Either way a project
 * opens with exact pixels and saves the same cels.
 */
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers.js";

const SIZE = 768; // 2.25 MiB per cel: over the pool's 1 MiB threshold

/** Counts Worker constructions; with `refuse`, every construction throws like a CSP violation. */
async function watchWorkers(page: Page, refuse: boolean) {
  await page.addInitScript((refuseWorkers) => {
    const Native = window.Worker;
    const w = window as unknown as { __workers: { made: number; refused: number } };
    w.__workers = { made: 0, refused: 0 };
    window.Worker = class extends Native {
      constructor(url: string | URL, opts?: WorkerOptions) {
        if (refuseWorkers) {
          w.__workers.refused++;
          throw new DOMException("Refused to create a worker (test CSP)", "SecurityError");
        }
        super(url, opts);
        w.__workers.made++;
      }
    } as typeof Worker;
  }, refuse);
}

/** Builds a 3-layer project in the page (deflate-raw + base64 cels), opens it, saves it, and compares. */
async function roundTrip(page: Page) {
  return page.evaluate(async (size) => {
    const toB64 = (b: Uint8Array) => {
      let s = "";
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
      return btoa(s);
    };
    const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    const run = async (bytes: Uint8Array, stream: CompressionStream | DecompressionStream) =>
      new Uint8Array(await new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream)).arrayBuffer());
    const layers: Uint8Array[] = [];
    let seed = 7;
    for (let l = 0; l < 3; l++) {
      const px = new Uint32Array(size * size);
      for (let i = 0; i < px.length; i++) {
        seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
        px[i] = i % 7 === 0 ? 0 : ((seed & 1 ? 255 : 96) << 24 | (seed >>> 8)) >>> 0;
      }
      layers.push(new Uint8Array(px.buffer));
    }
    const cels = [];
    for (let l = 0; l < 3; l++) cels.push({ layer: `L${l}`, frame: "F", encoding: "deflate-raw+base64", data: toB64(await run(layers[l]!, new CompressionStream("deflate-raw"))) });
    const text = JSON.stringify({
      format: "pixel-editor-project", version: 1, width: size, height: size, palette: [],
      layers: [0, 1, 2].map((l) => ({ id: `L${l}`, name: `Layer ${l}`, visible: true, locked: false, opacity: 1 })),
      frames: [{ id: "F", duration: 100 }], cels,
    });
    const el = document.querySelector("pixiful-editor") as unknown as { loadProject(p: string): Promise<void>; getProject(): Promise<Blob> };
    await el.loadProject(text);
    const saved = JSON.parse(await (await el.getProject()).text()) as { cels: Array<{ encoding: string; data: string }> };
    const same = [];
    for (let l = 0; l < 3; l++) {
      const cel = saved.cels[l]!;
      const raw = await run(fromB64(cel.data), new DecompressionStream("deflate-raw"));
      same.push(cel.encoding === "deflate-raw+base64" && raw.length === layers[l]!.length && raw.every((v, i) => v === layers[l]![i]));
    }
    return { same, workers: (window as unknown as { __workers: { made: number; refused: number } }).__workers };
  }, SIZE);
}

test("large project cels round-trip through the compression workers", async ({ page }) => {
  test.setTimeout(60_000);
  await watchWorkers(page, false);
  const { errors } = await openApp(page);
  const { same, workers } = await roundTrip(page);
  expect(same).toEqual([true, true, true]);
  expect(workers.made).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("large project cels round-trip on the main thread when workers are refused", async ({ page }) => {
  test.setTimeout(60_000);
  await watchWorkers(page, true);
  const { errors } = await openApp(page);
  const { same, workers } = await roundTrip(page);
  expect(same).toEqual([true, true, true]);
  expect(workers.made).toBe(0);
  expect(workers.refused).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
