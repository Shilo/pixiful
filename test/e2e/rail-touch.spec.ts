import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers.js";

// Touch phones keep every tool a 44 px target: eight tools (with Generate) fit one row at 360 and
// 375 px (the app shows Generate by default), and a narrower dock collapses to the current tool instead of shrinking a target.

type Rect = { x: number; y: number; width: number; height: number };

async function railButtons(page: Page): Promise<Rect[]> {
  return page.locator("pixiful-editor").evaluate((host) => [...host.shadowRoot!.querySelectorAll<HTMLElement>(".rail > button")]
    .filter((b) => b.offsetWidth && b.offsetHeight)
    .map((b) => {
      const r = b.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }));
}

function expectTargets(rects: Rect[], viewport: { width: number; height: number }) {
  expect(rects.length).toBeGreaterThan(0);
  for (const r of rects) {
    expect(r.width).toBeGreaterThanOrEqual(44 - 0.01);
    expect(r.height).toBeGreaterThanOrEqual(44 - 0.01);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(viewport.width + 0.01);
    expect(r.y + r.height).toBeLessThanOrEqual(viewport.height + 0.01);
  }
}

const phones = [
  { width: 360, height: 740, oneRow: true },
  { width: 375, height: 667, oneRow: true },
  { width: 320, height: 568, oneRow: false },
  { width: 280, height: 280, oneRow: false },
  { width: 667, height: 375, oneRow: false },
  { width: 844, height: 390, oneRow: false, safe: 47 },
];

test.describe("touch rail targets", () => {
  test.skip(({ browserName }) => browserName === "firefox", "Firefox does not support isMobile");
  test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  for (const phone of phones) {
    const name = `${phone.width}x${phone.height}${phone.safe ? " with safe-area insets" : ""}`;
    test(`${name}: every visible tool is a 44 px target inside the viewport`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: phone.width, height: phone.height });
      await openApp(page);
      const ed = page.locator("pixiful-editor");
      if (phone.safe) {
        // A notched phone on its side; resizing lays the editor out again with the insets.
        await ed.evaluate((host: HTMLElement, inset: number) => {
          host.style.setProperty("--pixiful-safe-l", `${inset}px`);
          host.style.setProperty("--pixiful-safe-r", `${inset}px`);
        }, phone.safe);
        const railLeft = () => ed.locator(".rail").evaluate((el) => el.getBoundingClientRect().left);
        await page.setViewportSize({ width: phone.width - 1, height: phone.height });
        await expect.poll(railLeft).toBeGreaterThanOrEqual(phone.safe);
        await page.setViewportSize({ width: phone.width, height: phone.height });
        await expect.poll(() => ed.locator(".app").evaluate((el) => el.clientWidth)).toBe(phone.width);
      }
      await expect(ed.locator('.rail > button[data-tool="generate"]')).toHaveCount(1);
      await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
      const viewport = { width: phone.width, height: phone.height };
      const rects = await railButtons(page);
      expectTargets(rects, viewport);
      if (phone.safe) {
        for (const r of rects) {
          expect(r.x).toBeGreaterThanOrEqual(phone.safe);
          expect(r.x + r.width).toBeLessThanOrEqual(phone.width - phone.safe);
        }
      }
      const collapsed = await ed.locator(".app").evaluate((a) => a.classList.contains("tools-collapsed"));
      if (phone.oneRow) {
        await page.screenshot({ path: testInfo.outputPath(`rail-${phone.width}.png`) });
        expect(collapsed).toBe(false);
        expect(rects).toHaveLength(8);
        expect(new Set(rects.map((r) => Math.round(r.y))).size).toBe(1);
        // The dock is exactly as wide as its tools: no padding, no scrolling.
        const rail = await ed.locator(".rail").evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
        expect(rail.scroll).toBeLessThanOrEqual(rail.client + 1);
      }
      if (collapsed) {
        expect(rects).toHaveLength(1);
        await ed.locator(".rail > button[data-current]").click();
        const pop = ed.locator(".tools-pop");
        await expect(pop).toBeVisible();
        // Measure the popover at rest, after its opening scale.
        await ed.evaluate((host) => Promise.all(host.shadowRoot!.getAnimations().map((a) => a.finished)));
        const tools = await pop.evaluate((box) => [...box.querySelectorAll<HTMLElement>("button")]
          .filter((b) => b.offsetWidth)
          .map((b) => {
            const r = b.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width, height: r.height };
          }));
        expect(tools.length).toBeGreaterThanOrEqual(8);
        expectTargets(tools, viewport);
      }
    });
  }
});
