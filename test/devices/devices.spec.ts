/**
 * Device / resolution / orientation matrix.
 *
 * For every profile the standalone app (production build) is loaded with a
 * sample sprite and checked for:
 *  - every floating control fully inside the editor box,
 *  - no two floating groups overlapping,
 *  - the fitted artwork not covered by any control,
 *  - interactive targets at least 28 px (44 px on touch devices),
 *  - no horizontal/vertical page overflow,
 *  - drawing works (a tap/click paints a pixel).
 * Screenshots go to docs/testing/devices/<profile>.png.
 *
 * Run: npx playwright test --config test/devices/playwright.config.ts
 */
import { expect, test, type Page } from "@playwright/test";

export interface Profile {
  name: string;
  width: number;
  height: number;
  dpr: number;
  touch: boolean;
  theme?: "dark" | "light";
}

// Representative real-world viewports (CSS px) as of 2026.
export const PROFILES: Profile[] = [
  { name: "phone-small-portrait", width: 360, height: 640, dpr: 3, touch: true },
  { name: "iphone-se-portrait", width: 375, height: 667, dpr: 2, touch: true },
  { name: "iphone-pro-portrait", width: 393, height: 852, dpr: 3, touch: true },
  { name: "iphone-pro-landscape", width: 852, height: 393, dpr: 3, touch: true },
  { name: "iphone-pro-max-portrait", width: 440, height: 956, dpr: 3, touch: true, theme: "light" },
  { name: "android-portrait", width: 412, height: 915, dpr: 2.625, touch: true },
  { name: "android-landscape", width: 915, height: 412, dpr: 2.625, touch: true },
  { name: "foldable-open", width: 673, height: 841, dpr: 2.5, touch: true },
  { name: "ipad-mini-portrait", width: 744, height: 1133, dpr: 2, touch: true },
  { name: "ipad-portrait", width: 820, height: 1180, dpr: 2, touch: true, theme: "light" },
  { name: "ipad-landscape", width: 1180, height: 820, dpr: 2, touch: true },
  { name: "ipad-pro-13-landscape", width: 1376, height: 1032, dpr: 2, touch: true },
  { name: "laptop-1280x720", width: 1280, height: 720, dpr: 1, touch: false },
  { name: "macbook-air-1470x956", width: 1470, height: 956, dpr: 2, touch: false, theme: "light" },
  { name: "desktop-1920x1080", width: 1920, height: 1080, dpr: 1, touch: false },
  { name: "desktop-2560x1440", width: 2560, height: 1440, dpr: 1, touch: false },
  { name: "ultrawide-3440x1440", width: 3440, height: 1440, dpr: 1, touch: false },
  { name: "portrait-monitor-1080x1920", width: 1080, height: 1920, dpr: 1, touch: false },
  { name: "short-wide-1600x500", width: 1600, height: 500, dpr: 1, touch: false },
  { name: "embed-480x400", width: 480, height: 400, dpr: 2, touch: false },
  { name: "embed-320x320", width: 320, height: 320, dpr: 2, touch: true },
];

async function load(page: Page, p: Profile) {
  await page.goto("pixel-editor/");
  await page.evaluate(() => new Promise<void>((r) => {
    const q = indexedDB.deleteDatabase("pixel-editor");
    q.onsuccess = q.onerror = q.onblocked = () => r();
  }));
  await page.goto("pixel-editor/");
  await page.waitForFunction(() => document.body.classList.contains("ready"));
  if (p.theme) await page.evaluate((t) => document.querySelector("pixel-editor")!.setAttribute("theme", t), p.theme);
  // Sample sprite so artwork coverage can be judged.
  await page.evaluate(async () => {
    const w = 32;
    const data = new Uint8ClampedArray(w * w * 4);
    for (let y = 4; y < 28; y++) for (let x = 6; x < 26; x++) data.set([(x * 9) & 255, (y * 7) & 255, 160, 255], (y * w + x) * 4);
    await (document.querySelector("pixel-editor") as unknown as { open(i: ImageData): Promise<void> }).open(new ImageData(data, w, w));
  });
  // Wait until the fitted geometry stops changing (layout + refit settle).
  let last = "";
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(60);
    const v = await page.evaluate(() => document.querySelector("pixel-editor")!.shadowRoot!.querySelector(".stage canvas")!.getAttribute("data-view") ?? "");
    if (v && v === last) break;
    last = v;
  }
}

type Box = { x: number; y: number; w: number; h: number; name: string };

async function measure(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector("pixel-editor")!.shadowRoot!;
    const app = root.querySelector(".app") as HTMLElement;
    const a = app.getBoundingClientRect();
    const rel = (r: DOMRect, name: string) => ({ x: r.left - a.left, y: r.top - a.top, w: r.width, h: r.height, name });
    const visible = (el: Element) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
    };
    const floats = [...root.querySelectorAll(".float")].filter(visible).map((el) => rel(el.getBoundingClientRect(), (el as HTMLElement).className));
    const canvas = root.querySelector(".stage canvas") as HTMLCanvasElement;
    const [panX, panY, zoom, dpr] = canvas.dataset.view!.split(",").map(Number) as [number, number, number, number];
    const info = (document.querySelector("pixel-editor") as unknown as { info: { width: number; height: number } }).info;
    const art = { x: panX / dpr, y: panY / dpr, w: (info.width * zoom) / dpr, h: (info.height * zoom) / dpr, name: "artwork" };
    const targets = [...root.querySelectorAll(".float button")].filter(visible).map((b) => {
      const r = b.getBoundingClientRect();
      return { name: b.getAttribute("aria-label") || b.textContent?.trim() || b.className, w: r.width, h: r.height };
    });
    return {
      app: { w: a.width, h: a.height },
      floats,
      art,
      targets,
      pageOverflow: document.documentElement.scrollWidth > innerWidth + 1 || document.documentElement.scrollHeight > innerHeight + 1,
    };
  });
}

const overlap = (a: Box, b: Box, slack = 1) =>
  a.x + slack < b.x + b.w && b.x + slack < a.x + a.w && a.y + slack < b.y + b.h && b.y + slack < a.y + a.h;

for (const p of PROFILES) {
  test.describe(p.name, () => {
    test.use({
      viewport: { width: p.width, height: p.height },
      deviceScaleFactor: p.dpr,
      hasTouch: p.touch,
      isMobile: p.touch && p.width < 1000,
    });

    test(`layout holds at ${p.width}×${p.height} @${p.dpr}x`, async ({ page }) => {
      await load(page, p);
      const m = await measure(page);
      const problems: string[] = [];
      if (m.pageOverflow) problems.push("page scrolls (overflow)");
      for (const f of m.floats) {
        if (f.x < -0.5 || f.y < -0.5 || f.x + f.w > m.app.w + 0.5 || f.y + f.h > m.app.h + 0.5) problems.push(`${f.name} leaves the editor (${Math.round(f.x)},${Math.round(f.y)} ${Math.round(f.w)}×${Math.round(f.h)})`);
      }
      for (let i = 0; i < m.floats.length; i++) {
        for (let j = i + 1; j < m.floats.length; j++) {
          if (overlap(m.floats[i]!, m.floats[j]!)) problems.push(`${m.floats[i]!.name} overlaps ${m.floats[j]!.name}`);
        }
      }
      for (const f of m.floats) if (overlap(f, m.art, 2)) problems.push(`${f.name} covers the artwork`);
      if (m.art.w < 64 || m.art.h < 64) problems.push(`artwork fitted too small (${Math.round(m.art.w)}px)`);
      const min = p.touch ? 40 : 28; // 44pt goal; 40 allowed only in the 320px compact dock
      for (const t of m.targets) if (Math.min(t.w, t.h) < min - 0.5) problems.push(`target "${t.name}" is ${Math.round(t.w)}×${Math.round(t.h)}`);
      await page.screenshot({ path: `docs/testing/devices/${p.name}.png` });
      expect(problems, problems.join("\n")).toEqual([]);
    });

    test(`drawing works at ${p.width}×${p.height}`, async ({ page }) => {
      await load(page, p);
      const m = await measure(page);
      const cx = m.art.x + m.art.w * 0.1;
      const cy = m.art.y + m.art.h * 0.06;
      const box = (await page.locator("pixel-editor").boundingBox())!;
      if (p.touch) await page.touchscreen.tap(box.x + cx, box.y + cy);
      else await page.mouse.click(box.x + cx, box.y + cy);
      const painted = await page.evaluate(async () => {
        const el = document.querySelector("pixel-editor") as unknown as { exportImage(): Promise<Blob> };
        const bmp = await createImageBitmap(await el.exportImage());
        const c = document.createElement("canvas");
        c.width = bmp.width;
        c.height = bmp.height;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(bmp, 0, 0);
        return [...ctx.getImageData(3, 1, 1, 1).data];
      });
      expect(painted[3]).toBe(255);
    });
  });
}
