import { expect, type Page } from "@playwright/test";

export const APP = "pixel-editor/";

/** Opens the standalone app with a clean autosave slot and waits until ready. */
export async function openApp(page: Page, opts: { keepStorage?: boolean } = {}) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(APP);
  if (!opts.keepStorage) {
    await page.evaluate(() => new Promise<void>((r) => {
      const req = indexedDB.deleteDatabase("pixel-editor");
      req.onsuccess = req.onerror = req.onblocked = () => r();
    }));
    await page.goto(APP);
  }
  await page.waitForFunction(() => document.body.classList.contains("ready"));
  return { errors };
}

/** Client coordinates of the centre of document pixel (x, y). */
export async function docToClient(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.evaluate(([px, py]) => {
    const el = document.querySelector("pixel-editor")!;
    const root = el.shadowRoot!;
    const canvas = root.querySelector(".stage canvas") as HTMLCanvasElement;
    const zoomText = root.querySelector(".zoom-btn")!.textContent!;
    const z = parseInt(zoomText, 10) / 100;
    const r = canvas.getBoundingClientRect();
    const info = (el as unknown as { info: { width: number; height: number } }).info;
    const rx = 26; // treadling strip width
    const ry = 18; // threading strip height
    const panX = Math.round(rx + (r.width - rx - info.width * z) / 2);
    const panY = Math.round(ry + (r.height - ry - info.height * z) / 2);
    return { x: r.left + panX + (px + 0.5) * z, y: r.top + panY + (py + 0.5) * z };
  }, [x, y] as const);
}

/** RGBA of a pixel in the flattened current frame, via the public export API. */
export async function pixelAt(page: Page, x: number, y: number): Promise<[number, number, number, number]> {
  return page.evaluate(async ([px, py]) => {
    const el = document.querySelector("pixel-editor") as unknown as { exportImage(): Promise<Blob> };
    const bmp = await createImageBitmap(await el.exportImage(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bmp, 0, 0);
    return [...ctx.getImageData(px, py, 1, 1).data] as [number, number, number, number];
  }, [x, y] as const);
}

export async function drawLine(page: Page, from: [number, number], to: [number, number], button: "left" | "right" = "left") {
  const a = await docToClient(page, ...from);
  const b = await docToClient(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down({ button });
  await page.mouse.move(b.x, b.y, { steps: 12 });
  await page.mouse.up({ button });
}

export async function click(page: Page, x: number, y: number) {
  const p = await docToClient(page, x, y);
  await page.mouse.click(p.x, p.y);
}

export function shadow(page: Page) {
  return page.locator("pixel-editor");
}

export async function expectNoErrors(errors: string[]) {
  expect(errors.filter((e) => !/favicon|manifest/i.test(e))).toEqual([]);
}
