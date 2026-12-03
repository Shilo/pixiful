/**
 * Captures the review screens used for before/after comparison.
 * Run the dev server first (npm run dev), then:
 *   node scripts/review-shots.mjs <out-dir> [base-url]
 * The sample sprite is authored for this project (synthetic demo content).
 */
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const OUT = process.argv[2] ?? "docs/iterations/iteration-6/shots/after";
const BASE = process.argv[3] ?? "http://localhost:5173/";
mkdirSync(OUT, { recursive: true });

const SIZES = {
  desktop: { width: 1440, height: 900, touch: false },
  laptop: { width: 1024, height: 640, touch: false },
  tablet: { width: 820, height: 1180, touch: true },
  phone: { width: 390, height: 844, touch: true },
  embed280: { width: 280, height: 280, touch: false },
  embed480: { width: 480, height: 400, touch: false },
};

const browser = await chromium.launch();

async function open(size, theme) {
  const s = SIZES[size];
  const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, hasTouch: s.touch, isMobile: s.touch, deviceScaleFactor: 2, colorScheme: theme });
  const page = await ctx.newPage();
  await page.goto(BASE);
  await page.evaluate(() => new Promise((r) => {
    const q = indexedDB.deleteDatabase("pixel-editor");
    q.onsuccess = q.onerror = q.onblocked = () => r();
  }));
  await page.evaluate(() => { try { localStorage.clear(); } catch {} });
  await page.goto(BASE);
  await page.waitForFunction(() => document.body.classList.contains("ready"));
  await page.waitForTimeout(350);
  return { ctx, page, ed: page.locator("pixiful-editor") };
}

const shot = async (page, name) => {
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${name}.png` });
};

/** Draws a small sample (a heart) with the app's own tools, as a user would. */
async function drawSample(page, ed) {
  const canvas = ed.locator(".stage canvas");
  const view = async () => {
    const [panX, panY, zoom, dpr] = (await canvas.getAttribute("data-view")).split(",").map(Number);
    const r = await canvas.boundingBox();
    return (x, y) => ({ x: r.x + (panX + (x + 0.5) * zoom) / dpr, y: r.y + (panY + (y + 0.5) * zoom) / dpr });
  };
  const at = await view();
  const rows = ["..##...##..", ".####.####.", "###########", "###########", ".#########.", "..#######..", "...#####...", "....###....", ".....#....."];
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    let x = 0;
    while (x < row.length) {
      if (row[x] !== "#") { x++; continue; }
      let e = x;
      while (e + 1 < row.length && row[e + 1] === "#") e++;
      const a = at(10 + x, 11 + y);
      const b = at(10 + e, 11 + y);
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 4 });
      await page.mouse.up();
      x = e + 1;
    }
  }
}

const tryClick = async (loc) => {
  try { await loc.first().click({ timeout: 1500 }); return true; } catch { return false; }
};

for (const theme of ["dark", "light"]) {
  for (const size of Object.keys(SIZES)) {
    const { ctx, page, ed } = await open(size, theme);
    await shot(page, `${size}-${theme}-1-first-run`);
    if (!SIZES[size].touch) {
      await drawSample(page, ed).catch(() => {});
      await page.mouse.move(5, 5);
      await shot(page, `${size}-${theme}-2-drawn`);
    }
    if (theme === "dark" || size === "desktop") {
      if (await tryClick(ed.locator(".well"))) {
        await shot(page, `${size}-${theme}-3-colours`);
        await page.keyboard.press("Escape");
      }
      if (await tryClick(ed.locator(".doc-btn"))) {
        await shot(page, `${size}-${theme}-4-menu`);
        await page.keyboard.press("Escape");
      }
      // Iteration 6 states: tooltip, the options popover, selection actions.
      if (!SIZES[size].touch) {
        await ed.locator('.rail [data-tool="fill"]').hover().catch(() => {});
        await page.waitForTimeout(700);
        await shot(page, `${size}-${theme}-10-tooltip`);
        await page.mouse.move(5, 5);
      }
      if (await tryClick(ed.locator(".ctx-more:visible, .quick-options:visible, .options-more:visible"))) {
        await shot(page, `${size}-${theme}-11-options`);
        await page.keyboard.press("Escape");
      }
      await ed.locator(".stage canvas").focus();
      await page.keyboard.press("m");
      await page.keyboard.press("ControlOrMeta+a");
      await shot(page, `${size}-${theme}-12-selection`);
      await page.keyboard.press("Escape");
      await page.keyboard.press("b");
    }
    if (size === "desktop" || size === "phone") {
      await page.keyboard.press("Shift+n");
      await page.keyboard.press("Alt+n");
      await page.waitForTimeout(200);
      await page.mouse.move(5, 5);
      await shot(page, `${size}-${theme}-5-layers-frames`);
      await page.keyboard.press("ControlOrMeta+Shift+e");
      await shot(page, `${size}-${theme}-6-export`);
      await page.keyboard.press("Escape");
      await page.keyboard.press("u");
      await shot(page, `${size}-${theme}-8-shape-tool`);
      await page.keyboard.press("Shift+?");
      await shot(page, `${size}-${theme}-9-shortcuts`);
    }
    await ctx.close();
  }
}
await browser.close();
console.log("done");
