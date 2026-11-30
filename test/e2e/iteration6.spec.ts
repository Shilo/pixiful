/** Regressions for iteration 6 (docs/iterations/iteration-6/decisions.md and engineering.md). */
import { expect, test, type Page } from "@playwright/test";
import { click, docToClient, drawLine, openApp, pixelAt, shadow } from "./helpers.js";

type Ed = HTMLElement & { getState(): { primary: string; mirrorX: boolean } | null; exportImage(o?: object): Promise<Blob> };
const state = (page: Page) => page.evaluate(() => (document.querySelector("pixel-editor") as unknown as Ed).getState());

test.describe("iteration 6: first run", () => {
  test("the palette bar puts colours one click away", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    const strip = ed.getByRole("listbox", { name: "Palette" });
    await expect(strip.getByRole("option").first()).toBeVisible();
    await strip.getByRole("option", { name: "#c24a3f" }).click();
    expect((await state(page))!.primary).toBe("#c24a3f");
    await click(page, 4, 4);
    expect(await pixelAt(page, 4, 4)).toEqual([194, 74, 63, 255]);
    // The strip is one tab stop; arrows move inside it.
    await strip.getByRole("option", { name: "#c24a3f" }).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    expect((await state(page))!.primary).toBe("#ec8a4b");
  });

  test("tool options show one main option; the rest are labelled in More options", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    const bar = ed.getByRole("toolbar", { name: "Tool options" });
    await expect(bar).toContainText("Pencil");
    await expect(bar.getByRole("button", { name: /Mirror/ })).toHaveCount(0);
    await expect(bar.getByText("Clean lines")).toHaveCount(0);
    await bar.getByRole("button", { name: "More options" }).click();
    const pop = ed.getByRole("dialog", { name: "Tool options" });
    await expect(pop.getByRole("switch", { name: "Clean lines" })).toHaveAttribute("aria-checked", "true");
    await expect(pop).toContainText("Draws the same on both sides");
    await pop.getByRole("switch", { name: "Mirror left–right" }).click();
    expect((await state(page))!.mirrorX).toBe(true);
    // A switched-on option is never hidden: it shows in the bar and can be turned off there.
    await page.keyboard.press("Escape");
    const chip = bar.getByRole("button", { name: "Mirror left–right" });
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await chip.click();
    expect((await state(page))!.mirrorX).toBe(false);
    await expect(bar.getByRole("button", { name: /Mirror/ })).toHaveCount(0);
  });

  test("Export becomes the primary action after the first mark", async ({ page }) => {
    await openApp(page);
    const btn = shadow(page).getByRole("button", { name: "Export", exact: true });
    await expect(btn).not.toHaveClass(/primary/);
    await click(page, 3, 3);
    await expect(btn).toHaveClass(/primary/);
  });

  test("a tooltip names the tool, its shortcut and what it does", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    const tip = ed.locator(".tip");
    await expect(tip).toBeHidden();
    await ed.getByRole("button", { name: "Fill", exact: true }).hover();
    await expect(tip).toBeVisible();
    await expect(tip).toContainText("Fill");
    await expect(tip).toContainText("G");
    await expect(tip).toContainText("Fill an area with your colour");
    // No native tooltip doubles it.
    expect(await ed.locator("[title]").count()).toBe(0);
    await page.mouse.move(700, 450);
    await expect(tip).toBeHidden();
  });

  test("the Document menu lists only what is not already on screen", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await click(page, 2, 2);
    await ed.locator(".doc-btn").click();
    await expect(ed.getByRole("menuitem", { name: /^Undo/ })).toHaveCount(0);
    await expect(ed.getByRole("menuitem", { name: "Show layers" })).toHaveCount(0);
    await expect(ed.getByRole("menuitem", { name: "Fit to window" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    // A narrow host hides Redo, Animate and the zoom control: their rows come back.
    await page.setViewportSize({ width: 240, height: 520 });
    await expect(ed.getByRole("button", { name: "Redo" })).toBeHidden();
    await ed.locator(".doc-btn").click();
    await expect(ed.getByRole("menuitem", { name: /^Redo/ })).toBeVisible();
    await expect(ed.getByRole("menuitem", { name: "Show timeline" })).toBeVisible();
    await expect(ed.getByRole("menuitem", { name: "Fit to window" })).toBeVisible();
  });

  test("zoom reads as a multiplier", async ({ page }) => {
    await openApp(page);
    const zoom = shadow(page).locator(".zoom-btn");
    await expect(zoom).toHaveText(/^\d+(\.\d)?×$/);
    await page.keyboard.press("1");
    await expect(zoom).toHaveText("1×");
  });
});

test.describe("iteration 6: export", () => {
  test("the first export of a small drawing is offered at a sharp size, with a preview", async ({ page }) => {
    await openApp(page);
    await click(page, 0, 0);
    await page.keyboard.press("ControlOrMeta+Shift+e");
    const dialog = shadow(page).getByRole("dialog", { name: "Export" });
    await expect(dialog.getByRole("radio", { name: "8×" })).toHaveAttribute("aria-checked", "true");
    await expect(dialog).toContainText("256 × 256 px");
    await expect(dialog.locator("canvas.export-preview")).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Download" }).click()]);
    const size = await page.evaluate(async (bytes) => {
      const bmp = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
      return [bmp.width, bmp.height];
    }, [...(await (await import("node:fs/promises")).readFile(await download.path()))]);
    expect(size).toEqual([256, 256]);
    // The API default is unchanged: 1×.
    const api = await page.evaluate(async () => {
      const bmp = await createImageBitmap(await (document.querySelector("pixel-editor") as unknown as Ed).exportImage());
      return bmp.width;
    });
    expect(api).toBe(32);
  });
});

test.describe("iteration 6: animation", () => {
  test("onion skin is on for a new frame and never tints the frame being drawn", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await ed.getByRole("option", { name: "#c24a3f" }).click();
    await drawLine(page, [4, 4], [8, 4]);
    await page.keyboard.press("Alt+n"); // new blank frame
    await expect(ed.getByRole("button", { name: "Onion skin" })).toHaveAttribute("aria-pressed", "true");
    const screen = async (x: number, y: number) => {
      const p = await docToClient(page, x, y);
      return page.evaluate(([cx, cy]) => {
        const c = document.querySelector("pixel-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
        const r = c.getBoundingClientRect();
        const k = c.width / r.width;
        return [...c.getContext("2d")!.getImageData(Math.round((cx - r.left) * k), Math.round((cy - r.top) * k), 1, 1).data];
      }, [p.x, p.y] as const);
    };
    await page.mouse.move(5, 5);
    // The previous frame shows faintly through the empty pixel…
    const ghost = await screen(6, 4);
    const empty = await screen(20, 20);
    expect(ghost).not.toEqual(empty);
    // …and a pixel drawn on this frame over it keeps its exact colour.
    await ed.getByRole("option", { name: "#2f56a8" }).click();
    await click(page, 6, 4);
    await page.mouse.move(5, 5);
    expect(await screen(6, 4)).toEqual([47, 86, 168, 255]);
  });
});

test.describe("iteration 6: layers", () => {
  test("layer thumbnails survive selecting, hiding and renaming a layer", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await drawLine(page, [4, 4], [12, 4]);
    await page.keyboard.press("Shift+n"); // second layer: the panel opens
    const painted = () => page.evaluate(() => [...document.querySelector("pixel-editor")!.shadowRoot!.querySelectorAll<HTMLCanvasElement>(".layer .thumb")].map((t) => {
      const d = t.getContext("2d")!.getImageData(0, 0, t.width, t.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
      return n;
    }));
    await expect.poll(painted).toEqual([0, 9]);
    // Each of these rebuilds the list; the drawn layer's thumbnail must be painted again.
    await ed.getByRole("button", { name: /^Layer 1/ }).click();
    await expect.poll(painted).toEqual([0, 9]);
    await ed.getByRole("button", { name: "Hide Layer 2" }).click();
    await expect.poll(painted).toEqual([0, 9]);
    await ed.getByRole("button", { name: "Lock Layer 1" }).click();
    await expect.poll(painted).toEqual([0, 9]);
  });
});

test.describe("iteration 6: compact hosts", () => {
  test.use({ viewport: { width: 390, height: 800 } });

  test("options open from one button; selection actions appear only with a selection", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    const bar = ed.getByRole("toolbar", { name: "Tool options" });
    await expect(bar).toBeHidden();
    await expect(ed.locator(".well")).toBeVisible();
    await ed.getByRole("toolbar", { name: "Colours" }).getByRole("button", { name: "Tool options" }).click();
    const pop = ed.getByRole("dialog", { name: "Tool options" });
    await expect(pop.getByRole("button", { name: "Larger brush" })).toBeVisible();
    await page.keyboard.press("Escape");
    await click(page, 3, 3);
    await page.keyboard.press("ControlOrMeta+a");
    await expect(bar).toBeVisible();
    await expect(bar.getByRole("button", { name: "Deselect" })).toBeVisible();
    await bar.getByRole("button", { name: "Deselect" }).click();
    await expect(bar).toBeHidden();
  });

  test('chrome="minimal" keeps the colours in reach on a narrow host', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => document.querySelector("pixel-editor")!.setAttribute("chrome", "minimal"));
    const ed = shadow(page);
    await expect(ed.locator(".well")).toBeVisible();
    await ed.getByRole("option", { name: "#4fa34a" }).click();
    expect((await state(page))!.primary).toBe("#4fa34a");
  });
});

test.describe("iteration 6: touch", () => {
  test.use({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });

  test("a two-finger tap undoes and a three-finger tap redoes", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "multi-touch is driven through the Chromium DevTools protocol");
    await openApp(page);
    const a = await docToClient(page, 5, 5);
    await page.touchscreen.tap(a.x, a.y);
    expect((await pixelAt(page, 5, 5))[3]).toBe(255);
    const cdp = await page.context().newCDPSession(page);
    const tap = async (n: number) => {
      const pts = Array.from({ length: n }, (_, i) => ({ x: Math.round(a.x + 40 + i * 50), y: Math.round(a.y + 60), id: i + 1 }));
      for (let i = 1; i <= n; i++) await cdp.send("Input.dispatchTouchEvent", { type: i === 1 ? "touchStart" : "touchMove", touchPoints: pts.slice(0, i) });
      // CDP adds new points on touchMove only when they appear with a touchStart; send the full set as a start too.
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const view = () => page.evaluate(() => document.querySelector("pixel-editor")!.shadowRoot!.querySelector(".stage canvas")!.getAttribute("data-view"));
    const before = await view();
    await tap(2);
    await expect.poll(async () => (await pixelAt(page, 5, 5))[3]).toBe(0);
    await expect(shadow(page).locator(".notice")).toContainText("Undo");
    await tap(3);
    await expect.poll(async () => (await pixelAt(page, 5, 5))[3]).toBe(255);
    // A tap never moves or zooms the view, and never leaves a mark of its own.
    expect(await view()).toBe(before);
    expect((await pixelAt(page, 8, 8))[3]).toBe(0);
  });
});

test.describe("iteration 6: standalone app", () => {
  test("the browser tab names the drawing", async ({ page }) => {
    await openApp(page);
    await expect(page).toHaveTitle("Untitled · Pixel Editor");
    await click(page, 1, 1);
    await expect(page).toHaveTitle("• Untitled · Pixel Editor");
    const ed = shadow(page);
    await ed.locator(".doc-btn").click();
    await ed.getByRole("menuitem", { name: "Rename…" }).click();
    await ed.getByRole("textbox", { name: "Name" }).fill("Heart");
    await page.keyboard.press("Enter");
    await expect(page).toHaveTitle("• Heart · Pixel Editor");
  });
});

test.describe("iteration 6: embed API", () => {
  test("setToolOptions sets what getState reports, and refuses bad input whole", async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const el = document.querySelector("pixel-editor") as unknown as { getState(): Record<string, unknown>; setToolOptions(o: object): void };
      el.setToolOptions({ mirrorX: true, pixelPerfect: false, fillMode: "everywhere", shapeFilled: true, brushShape: "round" });
      const after = el.getState();
      const errors: string[] = [];
      for (const bad of [{ mirrorY: "yes" }, { fillMode: "all" }, { sparkle: true }, { mirrorY: true, brushShape: "star" }]) {
        try {
          el.setToolOptions(bad);
          errors.push("no error");
        } catch (e) {
          errors.push((e as Error).name);
        }
      }
      return { after, errors, mirrorYAfterBadCalls: el.getState().mirrorY };
    });
    expect(r.after).toMatchObject({ mirrorX: true, mirrorY: false, pixelPerfect: false, fillMode: "everywhere", shapeFilled: true, brushShape: "round" });
    expect(r.errors).toEqual(["TypeError", "RangeError", "RangeError", "RangeError"]);
    // The last bad call had a valid key first: nothing of it was applied.
    expect(r.mirrorYAfterBadCalls).toBe(false);
    // The interface follows: the mirror set from the API shows in the options bar.
    await expect(shadow(page).getByRole("toolbar", { name: "Tool options" }).getByRole("button", { name: "Mirror left–right" })).toHaveAttribute("aria-pressed", "true");
  });
});
