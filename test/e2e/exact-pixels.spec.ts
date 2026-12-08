/**
 * Opened PNGs and GIFs, and exported PNGs, keep their exact pixels even when the canvas changes them: Brave's
 * fingerprinting protection adds noise to every canvas read and write, and every browser's canvas
 * premultiplies alpha, which changes semi-transparent colors.
 */
import { readFile, writeFile } from "node:fs/promises";
import { deflateSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { openApp, shadow } from "./helpers.js";
import { decodePng, encodePng } from "../live/node-codec.js";
import { encodeGif } from "../../src/core/gif.js";

test.skip(({ browserName }) => browserName !== "chromium", "the canvas noise is simulated in Chromium");

const W = 16;
const H = 12;
/** Opaque, semi-transparent and fully transparent colors (one transparent pixel hides a color). */
const COLORS = [[0, 0, 0, 255], [255, 255, 255, 255], [123, 45, 67, 10], [200, 100, 50, 128], [17, 34, 51, 1], [90, 180, 40, 254], [10, 20, 30, 0]];
const PIXELS = Array.from({ length: W * H }, (_, i) => COLORS[(i + (i >> 4)) % COLORS.length]!);
/** What the document should hold: fully transparent pixels are 0,0,0,0. */
const EXPECTED = PIXELS.flatMap((p) => (p[3] ? p : [0, 0, 0, 0]));

/** Brave-style canvas noise: low bits flipped on every read and on every PNG the canvas writes. */
async function addCanvasNoise(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const flip = (d: ImageData) => {
      for (let i = 0; i < d.data.length; i += 11) d.data[i] = d.data[i]! ^ 1;
      return d;
    };
    for (const C of [CanvasRenderingContext2D, OffscreenCanvasRenderingContext2D]) {
      const get = C.prototype.getImageData;
      C.prototype.getImageData = function (this: CanvasRenderingContext2D, ...a: Parameters<typeof get>) {
        return flip(get.apply(this, a));
      } as typeof get;
    }
    const noisy = (c: HTMLCanvasElement | OffscreenCanvas) => {
      const g = c.getContext("2d") as CanvasRenderingContext2D;
      g.putImageData(g.getImageData(0, 0, c.width, c.height), 0, 0);
    };
    const off = OffscreenCanvas.prototype.convertToBlob;
    OffscreenCanvas.prototype.convertToBlob = function (o) {
      noisy(this);
      return off.call(this, o);
    };
    const html = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (cb, ...rest) {
      noisy(this);
      return html.call(this, cb, ...rest);
    };
  });
}

async function exported(page: Page, w = W, h = H): Promise<number[]> {
  const b64 = await page.evaluate(async () => {
    const el = document.querySelector("pixiful-editor") as unknown as { exportImage(): Promise<Blob> };
    const bytes = new Uint8Array(await (await el.exportImage()).arrayBuffer());
    let s = "";
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  });
  const r = await decodePng(new Blob([Buffer.from(b64, "base64")]));
  expect([r.width, r.height]).toEqual([w, h]);
  return [...r.data];
}

test("a PNG opens and exports with exactly its pixels while the canvas adds noise", async ({ page }, info) => {
  await addCanvasNoise(page);
  const file = info.outputPath("exact.png");
  await writeFile(file, Buffer.from(await encodePng({ width: W, height: H, data: new Uint8ClampedArray(PIXELS.flat()) }).arrayBuffer()));
  const { errors } = await openApp(page);
  // The simulated noise is live: a canvas round trip of opaque white comes back changed.
  expect(await page.evaluate(() => {
    const g = new OffscreenCanvas(4, 4).getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 4, 4);
    return [...g.getImageData(0, 0, 4, 4).data].some((v) => v !== 255);
  })).toBe(true);

  await shadow(page).locator(".doc-btn").click();
  const chooser = page.waitForEvent("filechooser");
  await shadow(page).getByRole("menuitem", { name: "Open…", exact: true }).click();
  await (await chooser).setFiles(file);
  await expect(page).toHaveTitle(/exact · Pixiful/);
  expect(await exported(page)).toEqual(EXPECTED);

  // The Export dialog's PNG download is exact too.
  await shadow(page).locator(".doc-btn").click();
  await shadow(page).getByRole("menuitem", { name: "Export…", exact: true }).click();
  const dialog = shadow(page).getByRole("dialog", { name: "Export" });
  await dialog.getByRole("combobox", { name: "Format" }).selectOption("png");
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download" }).click();
  // At the dialog's default scale: every output pixel is its source pixel, exactly.
  const png = await decodePng(new Blob([await readFile(await (await download).path())]));
  const k = png.width / W;
  expect(Number.isInteger(k) && png.height === H * k).toBe(true);
  const down: number[] = [];
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const at = (y * png.width + x) * 4;
      const src = (Math.floor(y / k) * W + Math.floor(x / k)) * 4;
      if (EXPECTED.slice(src, src + 4).some((v, i) => v !== png.data[at + i])) down.push(x, y);
    }
  }
  expect(down).toEqual([]);
  expect(errors).toEqual([]);
});

test("a GIF opens with exactly its first frame while the canvas adds noise", async ({ page }, info) => {
  await addCanvasNoise(page);
  // Opaque colors and transparency only: what a GIF can hold, so the round trip is exact.
  const data = new Uint32Array(W * H).map((_, i) => (i % 5 ? (0xff000000 | (i * 0x2f1d3b)) >>> 0 : 0));
  const file = info.outputPath("exact.gif");
  await writeFile(file, encodeGif(W, H, [{ data, duration: 100 }, { data: new Uint32Array(W * H).fill(0xff0000ff), duration: 100 }]));
  const { errors } = await openApp(page);
  await shadow(page).locator(".doc-btn").click();
  const chooser = page.waitForEvent("filechooser");
  await shadow(page).getByRole("menuitem", { name: "Open…", exact: true }).click();
  await (await chooser).setFiles(file);
  await expect(page).toHaveTitle(/exact · Pixiful/);
  expect(await exported(page)).toEqual([...new Uint8Array(data.buffer)]);
  expect(errors).toEqual([]);
});

test("a PNG the decoder leaves to the browser still opens through the canvas", async ({ page }, info) => {
  // An animated PNG (acTL) goes to the browser, which shows its first frame.
  const file = info.outputPath("animated.png");
  const crcT = new Int32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c;
  });
  const crc = (b: Buffer) => {
    let c = -1;
    for (const x of b) c = crcT[(c ^ x) & 255]! ^ (c >>> 8);
    return (c ^ -1) >>> 0;
  };
  const chunk = (t: string, d: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(d.length);
    const td = Buffer.concat([Buffer.from(t, "ascii"), d]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0);
  ihdr.writeUInt32BE(2, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const actl = Buffer.alloc(8);
  actl.writeUInt32BE(1, 0);
  const fctl = Buffer.alloc(26);
  fctl.writeUInt32BE(2, 4);
  fctl.writeUInt32BE(2, 8);
  fctl.writeUInt16BE(1, 22);
  const rows = Buffer.from([0, 255, 0, 0, 255, 255, 0, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 255]);
  await writeFile(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("acTL", actl), chunk("fcTL", fctl), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]));
  const { errors } = await openApp(page);
  await shadow(page).locator(".doc-btn").click();
  const chooser = page.waitForEvent("filechooser");
  await shadow(page).getByRole("menuitem", { name: "Open…", exact: true }).click();
  await (await chooser).setFiles(file);
  await expect(page).toHaveTitle(/animated · Pixiful/);
  expect(await exported(page, 2, 2)).toEqual(Array.from({ length: 4 }, () => [255, 0, 0, 255]).flat());
  expect(errors).toEqual([]);
});
