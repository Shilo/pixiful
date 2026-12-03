/**
 * Captures the screens used in design review into docs/testing/screenshots/.
 * Run: npx playwright test screens --project=chromium
 * The sample sprite is authored for this project (synthetic demo content).
 */
import { test, type Page } from "@playwright/test";
import { openApp, shadow } from "./helpers.js";

const OUT = "docs/testing/screenshots";

// 32×32 sample sprite: a small lantern. Authored for this project.
const ART = [
  "................................",
  "................................",
  "..............####..............",
  ".............#....#.............",
  ".............#....#.............",
  "...........########.............",
  "..........#aaaaaaaa#............",
  ".........##########.............",
  "..........#bbbbbbbb#............",
  "..........#bccccccb#............",
  "..........#bcdddDcb#............",
  "..........#bcdeedcb#............",
  "..........#bcdeedcb#............",
  "..........#bcdddDcb#............",
  "..........#bccccccb#............",
  "..........#bbbbbbbb#............",
  ".........##########.............",
  "..........#aaaaaaaa#............",
  "...........########.............",
  "................................",
  "................................",
  "........ffffffffffffffff........",
  ".......fggggggggggggggggf.......",
  "........ffffffffffffffff........",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
];
const COLORS: Record<string, [number, number, number]> = {
  "#": [20, 18, 28],
  a: [122, 46, 58],
  b: [59, 56, 72],
  c: [236, 138, 75],
  d: [246, 198, 109],
  D: [251, 238, 176],
  e: [255, 255, 255],
  f: [23, 58, 58],
  g: [31, 107, 79],
};

async function loadSample(page: Page, frames = 1) {
  await page.evaluate(
    async ([art, colors, frameCount]) => {
      const w = 32;
      const h = 32;
      const data = new Uint8ClampedArray(w * h * 4);
      (art as string[]).forEach((row, y) =>
        [...row].forEach((ch, x) => {
          const c = (colors as Record<string, number[]>)[ch];
          if (!c) return;
          data.set([c[0]!, c[1]!, c[2]!, 255], (y * w + x) * 4);
        }),
      );
      const el = document.querySelector("pixiful-editor") as unknown as { open(i: ImageData): Promise<void> };
      await el.open(new ImageData(data, w, h));
      void frameCount;
    },
    [ART, COLORS, frames] as const,
  );
}

test.describe("screens", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "screens are captured once");

  test("desktop states", async ({ page }) => {
    await openApp(page);
    await page.waitForTimeout(250); // let thumbnails and the stepped popover hinge settle
    await page.screenshot({ path: `${OUT}/01-first-run.png` });
    await loadSample(page);
    const ed = shadow(page);
    // hover a pixel so the rulers and cursor preview show
    const canvas = ed.locator(".stage canvas");
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2 - 40);
    await page.waitForTimeout(250); // let thumbnails and the stepped popover hinge settle
    await page.screenshot({ path: `${OUT}/02-artwork.png` });
    // Duplicate the frame twice (a new frame is blank), then add a layer: the sprite stays in view.
    await page.keyboard.press("Shift+Alt+n");
    await page.keyboard.press("Shift+Alt+n");
    await page.keyboard.press("Shift+n");
    await ed.getByRole("button", { name: /^Image/ }).click();
    await page.keyboard.press("m");
    await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.55, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(250); // let thumbnails and the stepped popover hinge settle
    await page.screenshot({ path: `${OUT}/03-layers-frames-selection.png` });
    await page.keyboard.press("Escape");
    await page.keyboard.press("u");
    await ed.locator(".well").click();
    await page.waitForTimeout(250); // let thumbnails and the stepped popover hinge settle
    await page.screenshot({ path: `${OUT}/04-shape-options-color-picker.png` });
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+Shift+e");
    await page.waitForTimeout(250); // let thumbnails and the stepped popover hinge settle
    await page.screenshot({ path: `${OUT}/05-export-dialog.png` });
    await page.keyboard.press("Escape");
    await ed.locator(".doc-btn").click();
    await page.waitForTimeout(250); // let thumbnails and the stepped popover hinge settle
    await page.screenshot({ path: `${OUT}/06-document-menu.png` });
    await page.keyboard.press("Escape");
    await page.keyboard.press("Shift+?");
    await page.waitForTimeout(250); // let thumbnails and the stepped popover hinge settle
    await page.screenshot({ path: `${OUT}/07-shortcuts.png` });
  });

  test("light theme and compact embed", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openApp(page);
    await page.evaluate(() => document.querySelector("pixiful-editor")!.setAttribute("theme", "light"));
    await loadSample(page);
    await page.waitForTimeout(250); // let thumbnails and the stepped popover hinge settle
    await page.screenshot({ path: `${OUT}/08-light-theme.png` });
    await page.setViewportSize({ width: 560, height: 440 });
    await page.waitForTimeout(150);
    await page.waitForTimeout(250); // let thumbnails and the stepped popover hinge settle
    await page.screenshot({ path: `${OUT}/09-compact-560x440.png` });
  });

  test("mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openApp(page);
    await loadSample(page);
    await page.waitForTimeout(250); // let thumbnails and the stepped popover hinge settle
    await page.screenshot({ path: `${OUT}/10-mobile-390.png` });
  });
});
