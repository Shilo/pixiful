/**
 * Large project cels compress and inflate in a worker pool (src/core/codec-pool.ts), and on the
 * main thread when workers cannot start (a strict Content Security Policy). Either way a project
 * opens with exact pixels and saves the same cels. Large Aseprite cels (zlib) save the same way.
 */
import { expect, test, type Page } from "@playwright/test";
import { decodeAseprite } from "../../src/io/aseprite/decode.js";
import { openApp } from "./helpers.js";

const SIZE = 768; // 2.25 MiB per cel: over the pool's 1 MiB threshold

/**
 * Counts Worker constructions and the compression jobs posted to workers (by op); with `refuse`,
 * every construction throws like a CSP violation.
 */
async function watchWorkers(page: Page, refuse: boolean) {
  await page.addInitScript((refuseWorkers) => {
    const Native = window.Worker;
    const w = window as unknown as { __workers: { made: number; refused: number; ops: Record<string, number> } };
    w.__workers = { made: 0, refused: 0, ops: {} };
    window.Worker = class extends Native {
      constructor(url: string | URL, opts?: WorkerOptions) {
        if (refuseWorkers) {
          w.__workers.refused++;
          throw new DOMException("Refused to create a worker (test CSP)", "SecurityError");
        }
        super(url, opts);
        w.__workers.made++;
      }
      override postMessage(message: unknown, transfer?: Transferable[] | StructuredSerializeOptions): void {
        const op = (message as { op?: unknown } | null)?.op;
        if (typeof op === "string") w.__workers.ops[op] = (w.__workers.ops[op] ?? 0) + 1;
        super.postMessage(message, transfer as Transferable[]);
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

test("under a real CSP that refuses blob: workers, projects round-trip with at most one violation", async ({ page }) => {
  test.setTimeout(60_000);
  await watchWorkers(page, false);
  await page.addInitScript(() => {
    const w = window as unknown as { __violations: string[] };
    w.__violations = [];
    document.addEventListener("securitypolicyviolation", (e) => w.__violations.push(`${e.effectiveDirective} ${e.blockedURI}`));
  });
  await page.route("**/pixiful/", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": "worker-src 'self'" } });
  });
  const { errors } = await openApp(page);
  const { same } = await roundTrip(page);
  expect(same).toEqual([true, true, true]);
  // A second save once the pool knows workers do not run here.
  await page.evaluate(async () => (document.querySelector("pixiful-editor") as unknown as { getProject(): Promise<Blob> }).getProject());
  const violations = await page.evaluate(() => (window as unknown as { __violations: string[] }).__violations);
  expect(violations.length).toBeLessThanOrEqual(1);
  // The browser's own report of that one violation is the only console error.
  expect(errors.filter((e) => !/Content Security Policy|worker-src|CSP/i.test(e))).toEqual([]);
  expect(errors.length).toBeLessThanOrEqual(1);
});

/** The same noise layers saved as Aseprite (zlib cels), decoded here and compared pixel for pixel. */
async function asepriteRoundTrip(page: Page) {
  const { b64, workers } = await page.evaluate(async (size) => {
    const toB64 = (b: Uint8Array) => {
      let s = "";
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
      return btoa(s);
    };
    const deflateRaw = async (bytes: Uint8Array) =>
      new Uint8Array(await new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
    let seed = 7;
    const cels = [];
    for (let l = 0; l < 3; l++) {
      const px = new Uint32Array(size * size);
      for (let i = 0; i < px.length; i++) {
        seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
        px[i] = i % 7 === 0 ? 0 : ((seed & 1 ? 255 : 96) << 24 | (seed >>> 8)) >>> 0;
      }
      cels.push({ layer: `L${l}`, frame: "F", encoding: "deflate-raw+base64", data: toB64(await deflateRaw(new Uint8Array(px.buffer))) });
    }
    const el = document.querySelector("pixiful-editor") as unknown as { loadProject(p: string): Promise<void>; exportImage(o: { format: string }): Promise<Blob> };
    await el.loadProject(JSON.stringify({
      format: "pixel-editor-project", version: 1, width: size, height: size, palette: [],
      layers: [0, 1, 2].map((l) => ({ id: `L${l}`, name: `Layer ${l}`, visible: true, locked: false, opacity: 1 })),
      frames: [{ id: "F", duration: 100 }], cels,
    }));
    const file = new Uint8Array(await (await el.exportImage({ format: "aseprite" })).arrayBuffer());
    return { b64: toB64(file), workers: (window as unknown as { __workers: { made: number; refused: number; ops: Record<string, number> } }).__workers };
  }, SIZE);
  const doc = await decodeAseprite(new Uint8Array(Buffer.from(b64, "base64")));
  let seed = 7;
  const same: boolean[] = [];
  for (let l = 0; l < 3; l++) {
    const cel = doc.cel(doc.layers[l]!.id, doc.frames[0]!.id).data;
    let ok = doc.width === SIZE && doc.height === SIZE && cel.length === SIZE * SIZE;
    for (let i = 0; i < SIZE * SIZE; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      const want = i % 7 === 0 ? 0 : ((seed & 1 ? 255 : 96) << 24 | (seed >>> 8)) >>> 0;
      if (cel[i] !== want) ok = false;
    }
    same.push(ok);
  }
  return { same, workers };
}

for (const refuse of [false, true]) {
  test(`large Aseprite cels save exactly ${refuse ? "on the main thread when workers are refused" : "through the compression workers"}`, async ({ page }) => {
    test.setTimeout(60_000);
    await watchWorkers(page, refuse);
    const { errors } = await openApp(page);
    const { same, workers } = await asepriteRoundTrip(page);
    expect(same).toEqual([true, true, true]);
    if (refuse) expect(workers.made).toBe(0);
    else expect(workers.ops.zlib).toBe(3);
    expect(errors).toEqual([]);
  });
}
