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
  { name: "embed-600x300", width: 600, height: 300, dpr: 2, touch: false },
  { name: "embed-1000x260", width: 1000, height: 260, dpr: 1, touch: false },
  { name: "embed-tall-300x800", width: 300, height: 800, dpr: 2, touch: true },
  { name: "embed-320x320", width: 320, height: 320, dpr: 2, touch: true },
  { name: "embed-280x280", width: 280, height: 280, dpr: 3, touch: true },
  { name: "phone-landscape-480x320", width: 480, height: 320, dpr: 2, touch: true },
  { name: "phone-landscape-844x390", width: 844, height: 390, dpr: 3, touch: true },
];

async function load(page: Page, p: Profile) {
  await page.goto("pixiful/");
  await page.evaluate(() => new Promise<void>((r) => {
    const q = indexedDB.deleteDatabase("pixel-editor");
    q.onsuccess = q.onerror = q.onblocked = () => r();
  }));
  await page.goto("pixiful/");
  await page.waitForFunction(() => document.body.classList.contains("ready"));
  if (p.theme) await page.evaluate((t) => document.querySelector("pixiful-editor")!.setAttribute("theme", t), p.theme);
  // Sample sprite so artwork coverage can be judged.
  await page.evaluate(async () => {
    const w = 32;
    const data = new Uint8ClampedArray(w * w * 4);
    for (let y = 4; y < 28; y++) for (let x = 6; x < 26; x++) data.set([(x * 9) & 255, (y * 7) & 255, 160, 255], (y * w + x) * 4);
    await (document.querySelector("pixiful-editor") as unknown as { open(i: ImageData): Promise<void> }).open(new ImageData(data, w, w));
  });
  await settle(page);
}

/** Waits until the fitted geometry stops changing (layout + refit settle). */
const currentView = (page: Page) => page.evaluate(() => document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas")!.getAttribute("data-view") ?? "");

/**
 * Waits until the published geometry is current: animations done, the canvas
 * backing store matches its CSS box at the device ratio (so the view was drawn
 * for the new size), the view differs from `before` when given, and three polls agree.
 */
async function settle(page: Page, before?: string) {
  // Entry animations scale controls (0.98 to 1); measure only once they have finished.
  await page.waitForFunction(() => document.querySelector("pixiful-editor")!.shadowRoot!.getAnimations().every((a) => a.playState !== "running"), null, { timeout: 5000 }).catch(() => {});
  let last = "";
  let stable = 0;
  for (let i = 0; i < 160 && stable < 3; i++) { // up to ~10 s on a loaded runner
    await page.waitForTimeout(60);
    const v = await page.evaluate(() => {
      const c = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
      const view = c.getAttribute("data-view") ?? "";
      const [, , , dpr, pw, ph] = view.split(",").map(Number);
      // Current only when the backing store matches the CSS box and the published view was drawn at that size.
      const d = dpr || devicePixelRatio;
      const current = Math.abs(c.width - Math.round(c.clientWidth * d)) <= 1 && Math.abs(c.height - Math.round(c.clientHeight * d)) <= 1 && pw === c.width && ph === c.height;
      return current ? view : "";
    });
    const fresh = v && (!before || v !== before);
    stable = fresh && v === last ? stable + 1 : 0;
    last = v;
  }
  if (stable < 3) throw new Error(`geometry never settled (last view "${last}")`);
}

type Box = { x: number; y: number; w: number; h: number; name: string };

async function measure(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector("pixiful-editor")!.shadowRoot!;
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
    const info = (document.querySelector("pixiful-editor") as unknown as { info: { width: number; height: number } }).info;
    const art = { x: panX / dpr, y: panY / dpr, w: (info.width * zoom) / dpr, h: (info.height * zoom) / dpr, name: "artwork" };
    const targets = [...root.querySelectorAll(".float button, .float input")].filter(visible).map((b) => {
      const r = b.getBoundingClientRect();
      return { name: b.getAttribute("aria-label") || b.textContent?.trim() || b.className, w: r.width, h: r.height };
    });
    // Content hidden inside a group (clipped or behind an invisible scroll) is unreachable.
    // The frame track and layer list are deliberate, visible scrollers.
    const hidden = [...root.querySelectorAll(".float")].filter(visible).flatMap((el) => {
      const e = el as HTMLElement;
      if (e.matches(".panel")) return [];
      const overX = e.scrollWidth > e.clientWidth + 1;
      const overY = e.scrollHeight > e.clientHeight + 1;
      return overX || overY ? [`${e.className} hides ${overX ? e.scrollWidth - e.clientWidth : e.scrollHeight - e.clientHeight}px of controls`] : [];
    });
    return {
      app: { w: a.width, h: a.height },
      floats,
      art,
      targets,
      hidden,
      pageOverflow: document.documentElement.scrollWidth > innerWidth + 1 || document.documentElement.scrollHeight > innerHeight + 1,
    };
  });
}

/**
 * Layout problems once the chrome has finished moving. The view can settle a frame or two before
 * the bars do on a loaded machine (Linux WebKit on a 2-CPU runner), so a problem must persist
 * for 3 s to count; a layout that never converges still fails.
 */
async function layoutProblems(page: Page, p: Profile, minArt?: number): Promise<string[]> {
  let problems = check(p, await measure(page), minArt);
  for (let i = 0; i < 30 && problems.length; i++) {
    await page.waitForTimeout(100);
    problems = check(p, await measure(page), minArt);
  }
  return problems;
}

/**
 * Every floating bar is equally thick: a horizontal bar's height, the vertical rail's width.
 * A bar wrapped onto more rows (a narrow dock, a two-column rail, a filmstrip with host selectors) is skipped.
 */
async function thicknessProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sr = document.querySelector("pixiful-editor")!.shadowRoot!;
    const bars = [...sr.querySelectorAll<HTMLElement>(".bar.lead, .bar.quick-actions, .bar.end-bar, .bar.ctx, .options-more, .rail, .palette, .timeline, .zoombar")]
      .filter((el) => el.offsetWidth && getComputedStyle(el).display !== "none")
      .map((el) => {
        const r = el.getBoundingClientRect();
        const vertical = getComputedStyle(el).flexDirection === "column";
        return { name: el.getAttribute("aria-label") ?? el.className, t: vertical ? r.width : r.height };
      });
    const thinnest = bars.reduce((a, b) => (b.t < a.t ? b : a));
    return bars.filter((b) => b.t < thinnest.t * 1.5 && Math.abs(b.t - thinnest.t) > 0.5).map((b) => `${b.name} is ${b.t.toFixed(1)}px thick, ${thinnest.name} ${thinnest.t.toFixed(1)}px`);
  });
}

/**
 * Layers has a bar-height header, a full-width opacity slider below its readout, and rows with
 * frame-sized thumbnails and room for names beside the visible actions.
 */
async function layerPanelProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sr = document.querySelector("pixiful-editor")!.shadowRoot!;
    const panel = sr.querySelector<HTMLElement>(".panel");
    if (!panel || panel.hidden || !panel.offsetHeight) return [];
    const bar = sr.querySelector<HTMLElement>(".bar.lead")!.getBoundingClientRect().height;
    const ctl = parseFloat(getComputedStyle(sr.host).getPropertyValue("--pixiful-ctl"));
    const out: string[] = [];
    const h = (el: Element | null) => (el ? el.getBoundingClientRect().height : 0);
    const header = h(panel.querySelector("header"));
    if (Math.abs(header - bar) > 0.5) out.push(`Layers header is ${header}px tall, bars ${bar}px`);
    const props = panel.querySelector<HTMLElement>(".layer-props");
    if (props?.offsetHeight) {
      const label = props.querySelector("label")!.getBoundingClientRect();
      const value = props.querySelector("output")!.getBoundingClientRect();
      const range = props.querySelector("input")!.getBoundingClientRect();
      const bounds = props.getBoundingClientRect();
      const style = getComputedStyle(props);
      const trackWidth = bounds.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      if (range.top < Math.max(label.bottom, value.bottom) - 0.5 || Math.abs(trackWidth - range.width) > 1) {
        out.push("Layers opacity slider does not span the row below its label and value");
      }
      if (range.height < ctl - 0.5) out.push(`Layers opacity slider target is only ${range.height}px tall`);
    }
    for (const row of panel.querySelectorAll<HTMLElement>(".layer")) {
      const thumb = row.querySelector(".thumb")!.getBoundingClientRect();
      if (Math.abs(thumb.width - (ctl + 4)) > 0.5) out.push(`layer thumbnail is ${thumb.width}px, frame tiles ${ctl + 4}px`);
      if (Math.abs(h(row) - (ctl + 8)) > 0.5) out.push(`layer row is ${h(row)}px tall, not ${ctl + 8}px`);
      const name = row.querySelector<HTMLElement>(".name")!;
      if (name.scrollWidth > name.clientWidth) out.push(`layer name overflows its ${name.clientWidth}px slot`);
    }
    return out;
  });
}

function check(p: Profile, m: Awaited<ReturnType<typeof measure>>, minArt = 64): string[] {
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
  // Compact Layers is a temporary sheet and may cover the artwork; everything else must not.
  const compact = m.app.w <= 640;
  for (const f of m.floats) if (!(compact && f.name.includes("panel")) && overlap(f, m.art, 2)) problems.push(`${f.name} covers the artwork`);
  if (m.art.w < minArt || m.art.h < minArt) problems.push(`artwork fitted too small (${Math.round(m.art.w)}×${Math.round(m.art.h)}px)`);
  const min = p.touch ? 44 : 28;
  for (const t of m.targets) if (Math.min(t.w, t.h) < min - 0.5) problems.push(`target "${t.name}" is ${Math.round(t.w)}×${Math.round(t.h)}`);
  problems.push(...m.hidden);
  return problems;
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
      const problems = [...await layoutProblems(page, p), ...await thicknessProblems(page)];
      await page.screenshot({ path: `docs/testing/devices/${p.name}.png` });
      expect(problems, problems.join("\n")).toEqual([]);
    });

    test(`layers and animation open at ${p.width}×${p.height}`, async ({ page }) => {
      await load(page, p);
      // Second layer opens Layers on roomy hosts; second frame opens the timeline.
      await page.keyboard.press("Shift+n");
      await page.keyboard.press("Alt+n");
      const root = page.locator("pixiful-editor");
      if (await root.locator(".panel").isHidden()) {
        const btn = root.getByRole("button", { name: "Layers", exact: true });
        const launcher = root.getByRole("button", { name: "Open Layers panel" });
        if (!(await launcher.isVisible()) && await btn.isVisible()) await btn.click();
        else if (!(await launcher.isVisible())) {
          // The smallest hosts reach panel visibility through View → Panels.
          await root.locator(".doc-btn").click();
          await root.getByRole("menuitem", { name: "View", exact: true }).click();
          await root.getByRole("menuitem", { name: "Panels", exact: true }).click();
          const layers = root.getByRole("menuitemcheckbox", { name: "Layers", exact: true });
          if (await layers.getAttribute("aria-checked") !== "true") await layers.click();
          await page.keyboard.press("Escape");
          await page.keyboard.press("Escape");
          await page.keyboard.press("Escape");
        }
        await settle(page);
        if (await launcher.isVisible()) {
          await launcher.click();
          const overlay = root.getByRole("dialog", { name: "Layers", exact: true });
          await expect(overlay).toBeInViewport({ ratio: 1 });
          await expect(overlay.getByRole("button", { name: "New layer" })).toBeVisible();
          // The launched panel intentionally overlays the docked controls.
          await page.keyboard.press("Escape");
          await expect(overlay).toBeHidden();
        }
      }
      await settle(page);
      const problems = [...await layoutProblems(page, p, 32), ...await thicknessProblems(page), ...await layerPanelProblems(page)];
      // The Layers sheet never paints its own content outside its box.
      const spill = await page.evaluate(() => {
        const panel = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".panel") as HTMLElement;
        return panel.hidden ? 0 : panel.scrollHeight - panel.clientHeight;
      });
      if (spill > 1) problems.push(`Layers panel content overflows its box by ${spill}px`);
      await page.screenshot({ path: `docs/testing/devices/${p.name}-panels.png` });
      expect(problems, problems.join("\n")).toEqual([]);
    });

    test(`rotation keeps a usable layout from ${p.width}×${p.height}`, async ({ page }) => {
      test.skip(!p.touch, "orientation applies to handheld devices");
      test.skip(p.width === p.height, "a square host does not change on rotation");
      await load(page, p);
      const before = await currentView(page);
      await page.setViewportSize({ width: p.height, height: p.width });
      await settle(page, before);
      const problems = await layoutProblems(page, { ...p, width: p.height, height: p.width });
      expect(problems, problems.join("\n")).toEqual([]);
    });

    test(`drawing works at ${p.width}×${p.height}`, async ({ page }) => {
      await load(page, p);
      const m = await measure(page);
      // The centre of document pixel (3, 1): robust to engines that truncate tap coordinates.
      const cx = m.art.x + (m.art.w * 3.5) / 32;
      const cy = m.art.y + (m.art.h * 1.5) / 32;
      const box = (await page.locator("pixiful-editor").boundingBox())!;
      if (p.touch) await page.touchscreen.tap(box.x + cx, box.y + cy);
      else await page.mouse.click(box.x + cx, box.y + cy);
      // A tap is held until it cannot become a multi-finger gesture; on a loaded runner it lands late.
      const alpha = () => page.evaluate(async () => {
        const el = document.querySelector("pixiful-editor") as unknown as { exportImage(): Promise<Blob> };
        const bmp = await createImageBitmap(await el.exportImage());
        const c = document.createElement("canvas");
        c.width = bmp.width;
        c.height = bmp.height;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(bmp, 0, 0);
        return ctx.getImageData(3, 1, 1, 1).data[3];
      });
      await expect.poll(alpha).toBe(255);
    });
  });
}
