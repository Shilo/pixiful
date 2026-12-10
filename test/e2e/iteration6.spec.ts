/** Regressions for iteration 6 (docs/iterations/iteration-6/decisions.md and engineering.md). */
import { expect, test, type Page } from "@playwright/test";
import type { EditorState } from "../../src/types.js";
import { click, docToClient, drawLine, openApp, pixelAt, screenAt, shadow } from "./helpers.js";

type Ed = HTMLElement & { getState(): EditorState | null; exportImage(o?: object): Promise<Blob> };
const state = (page: Page) => page.evaluate(() => (document.querySelector("pixiful-editor") as unknown as Ed).getState());

test.describe("iteration 6: first run", () => {
  test("the palette bar puts colors one click away", async ({ page }) => {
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

  test("the active tool icon opens its full options", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    const bar = ed.getByRole("toolbar", { name: "Tool options" });
    await expect(bar).not.toContainText("Pencil");
    const trigger = bar.getByRole("button", { name: "Tool options" });
    await expect(trigger.locator(".dropdown-chevron")).toBeVisible();
    await expect(bar.getByRole("button", { name: /Mirror/ })).toHaveCount(0);
    await expect(bar.getByText("Clean lines")).toHaveCount(0);
    await trigger.click();
    const pop = ed.getByRole("dialog", { name: "Tool options" });
    const cleanLines = pop.getByRole("switch", { name: "Clean lines" });
    await expect(cleanLines).toHaveAttribute("aria-checked", "false");
    await cleanLines.click();
    await expect(cleanLines).toHaveAttribute("aria-checked", "true");
    expect((await state(page))!.pixelPerfect).toBe(true);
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

  test("the tool options trigger moves focus into the popover and restores it on Escape", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    const more = ed.getByRole("button", { name: "Tool options", exact: true });
    await more.focus();
    await page.keyboard.press("Enter");
    const pop = ed.getByRole("dialog", { name: "Tool options" });
    await expect(pop).toBeVisible();
    // "Smaller brush" is disabled at 1 px: focus lands on the first control that can take it.
    await expect(pop.getByRole("button", { name: "Larger brush" })).toBeFocused();
    const inside = () => page.evaluate(() => !!document.querySelector("pixiful-editor")!.shadowRoot!.activeElement?.closest(".options-pop"));
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      expect(await inside()).toBe(true);
    }
    await page.keyboard.press("Shift+Tab");
    expect(await inside()).toBe(true);
    // The popover is as wide as its content column.
    const w = await pop.evaluate((el) => [el.getBoundingClientRect().width, el.parentElement!.getBoundingClientRect().width]);
    expect(w[1]! - w[0]!).toBeLessThan(20);
    await page.keyboard.press("Escape");
    await expect(pop).toBeHidden();
    await expect(more).toBeFocused();
  });

  test("panel menu buttons close their own menus on a second click", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    for (const [panel, actions] of [["Layers", "Layers menu"], ["Animate", "Animate menu"]]) {
      await editor.getByRole("button", { name: panel, exact: true }).click();
      const trigger = editor.getByRole("button", { name: actions, exact: true });
      const menu = editor.getByRole("menu", { name: actions, exact: true });
      await trigger.click();
      await expect(menu).toBeVisible();
      await expect(trigger).toBeVisible();
      await trigger.click();
      await expect(menu).toBeHidden();
      await expect(trigger).toBeVisible();
    }
  });

  test("Palette actions stays beside Colors when it fits and returns to Colors when it doesn't", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openApp(page);
    const editor = shadow(page);
    const colors = editor.getByRole("dialog", { name: "Colors", exact: true });
    const trigger = colors.getByRole("button", { name: "Palette actions" });
    const palette = editor.getByRole("menu", { name: "Palette", exact: true });
    await editor.getByRole("button", { name: /^Colors:/ }).click();
    await trigger.click();
    await expect(palette).toBeVisible();
    await expect(colors).toBeVisible();
    await trigger.click();
    await expect(palette).toBeHidden();
    await expect(colors).toBeVisible();

    await page.setViewportSize({ width: 320, height: 240 });
    await trigger.click();
    const back = palette.getByRole("menuitem", { name: "Back to Colors" });
    await expect(back).toBeVisible();
    await expect(colors).toBeHidden();
    await expect(palette.getByRole("menuitem", { name: "Default palette" })).toBeInViewport({ ratio: 1 });
    await back.click();
    await expect(palette).toBeHidden();
    await expect(colors).toBeVisible();
    await expect(trigger).toBeFocused();
  });

  test("segments are named by the words they show", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await page.keyboard.press("g");
    await expect(ed.getByRole("radio", { name: "This area" })).toHaveAttribute("aria-checked", "true");
    await ed.getByRole("radio", { name: "Everywhere" }).click();
    await page.keyboard.press("m");
    await expect(ed.getByRole("radio", { name: "Same color" })).toBeVisible();
  });

  test("a key typed straight after a dialog closes reaches the editor", async ({ page }) => {
    await openApp(page);
    await shadow(page).getByRole("button", { name: "Layers", exact: true }).click(); // a stale click target
    await shadow(page).locator(".stage canvas").focus();
    await page.keyboard.press("ControlOrMeta+Shift+e");
    await expect(shadow(page).getByRole("dialog", { name: "Export" })).toBeVisible();
    // No pause between the two keys.
    await page.evaluate(() => {
      const d = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector("dialog")!;
      const key = (k: string, target: Element) => target.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, composed: true, cancelable: true }));
      key("Escape", d);
      key("u", document.querySelector("pixiful-editor")!.shadowRoot!.activeElement ?? d);
    });
    expect((await state(page) as unknown as { tool: string }).tool).toBe("shape");
    // Opened from the keyboard on the canvas, the dialog returns focus there, not to the last thing clicked.
    await expect(shadow(page).locator(".stage canvas")).toBeFocused();
  });

  test("Save is the primary action, right of Export, which never fills", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    const exportBtn = ed.getByRole("button", { name: "Export", exact: true });
    const save = ed.locator(".bar.quick-actions .save-btn");
    await expect(save).toBeVisible();
    await expect(save).toHaveAccessibleName("Save project");
    await expect(save).toHaveClass(/primary/);
    await expect(save.locator("svg")).toBeVisible();
    await click(page, 3, 3);
    await expect(exportBtn).not.toHaveClass(/primary/);
    const [exportBox, saveBox] = [await exportBtn.boundingBox(), await save.boundingBox()];
    expect(saveBox!.x).toBeGreaterThanOrEqual(exportBox!.x + exportBox!.width);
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
    await expect(tip).toContainText("Fill an area with your color");
    // No native tooltip doubles it, and assistive technology gets the same shortcut and line.
    expect(await ed.locator("[title]").count()).toBe(0);
    await expect(ed.getByRole("button", { name: "Fill", exact: true })).toHaveAttribute("aria-description", "G. Fill an area with your color");
    await page.mouse.move(700, 450);
    await expect(tip).toBeHidden();
  });

  test("the main menu groups commands consistently as the toolbars adapt", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await click(page, 2, 2);
    await ed.locator(".doc-btn").click();
    await expect(ed.getByRole("menuitem", { name: /^Undo/ })).toHaveCount(0);
    await expect(ed.getByRole("menuitem", { name: "Show layers" })).toHaveCount(0);
    await ed.getByRole("menuitem", { name: "Edit", exact: true }).click();
    await expect(ed.getByRole("menuitem", { name: /^Undo/ })).toBeEnabled();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    // The controls move out of the bars on narrow hosts. The menu paths stay the same.
    await page.setViewportSize({ width: 240, height: 520 });
    await expect(ed.getByRole("button", { name: "Redo" })).toBeHidden();
    await ed.locator(".doc-btn").click();
    await ed.getByRole("menuitem", { name: "Edit", exact: true }).click();
    await expect(ed.getByRole("menuitem", { name: /^Redo/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await ed.getByRole("menuitem", { name: "Panels", exact: true }).click();
    await ed.getByRole("menuitem", { name: "Animate", exact: true }).click();
    await expect(ed.getByRole("menuitem", { name: "New frame", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await ed.getByRole("menuitem", { name: "View", exact: true }).click();
    await ed.getByRole("menuitem", { name: "Zoom", exact: true }).click();
    await expect(ed.getByRole("menuitem", { name: "Fit", exact: true })).toBeVisible();
  });

  test("Undo, Redo and Fit appear when they have something to do", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    const undo = ed.getByRole("button", { name: "Undo" });
    const fit = ed.getByRole("button", { name: "Fit to window" });
    await expect(undo).toBeHidden();
    await expect(fit).toBeHidden();
    await click(page, 2, 2);
    await expect(undo).toBeVisible();
    await undo.click();
    // They stay once the drawing has history, enabled or not.
    await expect(undo).toBeVisible();
    await expect(undo).toBeDisabled();
    await expect(ed.getByRole("button", { name: /^Redo/ })).toBeEnabled();
    await page.keyboard.press("+");
    await expect(fit).toBeVisible();
    await fit.click();
    await expect(fit).toBeHidden();
    // A new drawing starts clean again.
    await page.evaluate(() => (document.querySelector("pixiful-editor") as unknown as { newDocument(w: number, h: number): Promise<void> }).newDocument(16, 16));
    await expect(undo).toBeHidden();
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
      const bmp = await createImageBitmap(await (document.querySelector("pixiful-editor") as unknown as Ed).exportImage());
      return bmp.width;
    });
    expect(api).toBe(32);
  });
});

test.describe("iteration 6: animation", () => {
  test("onion skin starts off; turned on, it shows the previous frame and never tints the frame being drawn", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await ed.getByRole("option", { name: "#c24a3f" }).click();
    await drawLine(page, [4, 4], [8, 4]);
    await page.keyboard.press("Alt+n"); // new blank frame
    const onion = ed.getByRole("button", { name: "Onion skin" });
    await expect(onion).toHaveAttribute("aria-pressed", "false"); // off by default
    await onion.click();
    await expect(onion).toHaveAttribute("aria-pressed", "true");
    const screen = async (x: number, y: number) => {
      await docToClient(page, x, y); // waits until the view is drawn
      return screenAt(page, x, y);
    };
    await page.mouse.move(5, 5);
    // The previous frame shows faintly through the empty pixel…
    const ghost = await screen(6, 4);
    const empty = await screen(20, 20);
    expect(ghost).not.toEqual(empty);
    // …and a pixel drawn on this frame over it keeps its exact color.
    await ed.getByRole("option", { name: "#2f56a8" }).click();
    await click(page, 6, 4);
    await page.mouse.move(5, 5);
    expect(await screen(6, 4)).toEqual([47, 86, 168, 255]);
  });
});

test.describe("iteration 6: layers", () => {
  test("layer rows and frame tiles keep their nodes, focus and thumbnails when others change", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await drawLine(page, [4, 4], [12, 4]);
    await page.keyboard.press("Shift+n"); // second layer: the panel opens
    await ed.getByRole("button", { name: "Animate", exact: true }).click();
    const painted = (selector: string) => page.evaluate((selector) => [...document.querySelector("pixiful-editor")!.shadowRoot!.querySelectorAll<HTMLCanvasElement>(selector)].map((t) => {
      const d = t.getContext("2d")!.getImageData(0, 0, t.width, t.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
      return n;
    }), selector);
    await expect.poll(() => painted(".layer .thumb")).toEqual([0, 9]);
    await expect.poll(() => painted(".frame canvas")).toEqual([9]);
    const same = await page.evaluateHandle(() => {
      const root = document.querySelector("pixiful-editor")!.shadowRoot!;
      const row = root.querySelector('.layer[data-id]:last-child')!;
      const tile = root.querySelector(".frame")!;
      return () => ({ row: row.isConnected && root.querySelector(".layer:first-child") === row, tile: tile.isConnected && root.querySelector(".frame") === tile, focused: root.activeElement === row.querySelector(".layer-select") });
    });
    // Alt+Up moves the selected bottom layer to the top: its row moves, keeping focus and its thumbnail.
    // WebKit does not focus a button on click (as Safari on macOS): focus the row so the keys reach it.
    const layerOne = ed.getByRole("button", { name: /^Layer 1/ });
    await layerOne.click();
    await layerOne.focus();
    await page.keyboard.press("Alt+ArrowUp");
    await expect.poll(() => same.evaluate((check) => check())).toEqual({ row: true, tile: true, focused: true });
    expect(await painted(".layer .thumb")).toEqual([9, 0]);
    // A new frame adds a tile; the first tile keeps its node and its painted thumbnail.
    await page.keyboard.press("Alt+n");
    await expect(ed.locator(".frame")).toHaveCount(2);
    expect((await same.evaluate((check) => check())).tile).toBe(true);
    expect((await painted(".frame canvas"))[0]).toBe(9);
  });

  test("layer thumbnails survive selecting, hiding and renaming a layer", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await drawLine(page, [4, 4], [12, 4]);
    await page.keyboard.press("Shift+n"); // second layer: the panel opens
    const painted = () => page.evaluate(() => [...document.querySelector("pixiful-editor")!.shadowRoot!.querySelectorAll<HTMLCanvasElement>(".layer .thumb")].map((t) => {
      const d = t.getContext("2d")!.getImageData(0, 0, t.width, t.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i]) n++;
      return n;
    }));
    await expect.poll(painted).toEqual([0, 9]);
    await ed.getByRole("button", { name: "Animate", exact: true }).click();
    const framePainted = () => ed.locator(".frame canvas").first().evaluate((el) => {
      const canvas = el as HTMLCanvasElement;
      return canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data.some((value, i) => i % 4 === 3 && value > 0);
    });
    await expect.poll(framePainted).toBe(true);
    const probe = await page.evaluateHandle(() => {
      const root = document.querySelector("pixiful-editor")!.shadowRoot!;
      const rows = [...root.querySelectorAll(".layer")];
      let repaints = 0;
      const canvases = rows.map((row) => row.querySelector("canvas")!);
      for (const canvas of canvases) {
        const ctx = canvas.getContext("2d")!;
        const paint = ctx.putImageData;
        ctx.putImageData = new Proxy(paint, {
          apply(target, receiver, args) {
            repaints++;
            return Reflect.apply(target, receiver, args);
          },
        });
      }
      return () => ({
        mounted: rows.every((row, i) => row.isConnected && row.querySelector("canvas") === canvases[i]),
        repaints,
      });
    });
    await ed.getByRole("button", { name: /^Layer 1/ }).click();
    const row = ed.locator(".layer.selected");
    await row.hover();
    await row.getByRole("button", { name: "Lock Layer 1" }).click();
    await expect(row.getByRole("button", { name: "Unlock Layer 1" })).toBeVisible();
    await row.getByRole("button", { name: "Hide Layer 1" }).click();
    await expect.poll(framePainted).toBe(false);
    await row.getByRole("button", { name: "Unlock Layer 1" }).click();
    await expect(row.getByRole("button", { name: "Lock Layer 1" })).toBeVisible();
    await row.getByRole("button", { name: "Show Layer 1" }).click();
    await expect.poll(framePainted).toBe(true);
    await row.getByRole("button", { name: "Layer 1", exact: true }).press("F2");
    const rename = row.getByRole("textbox", { name: "Layer name" });
    await rename.fill("Outline");
    await rename.press("Enter");
    await expect(row.getByRole("button", { name: "Outline", exact: true })).toBeFocused();
    expect(await probe.evaluate((read) => read())).toEqual({ mounted: true, repaints: 0 });
    await drawLine(page, [4, 6], [12, 6]);
    await expect.poll(painted).toEqual([0, 18]);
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
    await ed.getByRole("toolbar", { name: "Colors" }).getByRole("button", { name: "Tool options" }).click();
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

  test('chrome="minimal" keeps the colors in reach on a narrow host', async ({ page }) => {
    await openApp(page);
    await page.evaluate(() => document.querySelector("pixiful-editor")!.setAttribute("chrome", "minimal"));
    const ed = shadow(page);
    await expect(ed.locator(".well")).toBeVisible();
    await ed.getByRole("option", { name: "#4fa34a" }).click();
    expect((await state(page))!.primary).toBe("#4fa34a");
  });
});

test.describe("iteration 6: touch", () => {
  test.use({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });

  test("deferred touch taps cancel when their tool or frame changes", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "split touch contacts are driven through the Chromium DevTools protocol");
    await openApp(page);
    const ed = shadow(page);
    await ed.locator(".stage canvas").focus();
    const cdp = await page.context().newCDPSession(page);
    const startTap = async () => {
      const { x, y } = await docToClient(page, 5, 5);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: Math.round(x), y: Math.round(y) }] });
    };
    const endTap = () => cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

    await page.keyboard.down("Alt");
    expect((await state(page))!.tool).toBe("picker");
    await startTap();
    await page.keyboard.up("Alt");
    expect((await state(page))!.tool).toBe("pencil");
    await endTap();
    expect((await pixelAt(page, 5, 5))[3]).toBe(0);

    await page.keyboard.press("Alt+n");
    const currentFrame = ed.locator(".frame.frame-current .num");
    await expect(currentFrame).toHaveText("2");
    await page.keyboard.press("g");
    expect((await state(page))!.tool).toBe("fill");
    await startTap();
    await page.keyboard.press(",");
    await expect(currentFrame).toHaveText("1");
    await endTap();
    expect((await pixelAt(page, 5, 5))[3]).toBe(0);

    const { x, y } = await docToClient(page, 5, 5);
    await page.touchscreen.tap(x, y);
    expect((await pixelAt(page, 5, 5))[3]).toBe(255);
  });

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
    const view = () => page.evaluate(() => document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas")!.getAttribute("data-view"));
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

  test("a second finger during a stroke cancels that stroke and nothing else", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "multi-touch is driven through the Chromium DevTools protocol");
    await openApp(page);
    const a = await docToClient(page, 5, 5);
    await page.touchscreen.tap(a.x, a.y); // stroke 1: one pixel
    const s = await docToClient(page, 10, 10);
    const e = await docToClient(page, 16, 10);
    const cdp = await page.context().newCDPSession(page);
    const pt = (p: { x: number; y: number }, id: number) => ({ x: Math.round(p.x), y: Math.round(p.y), id });
    // Stroke 2 is under way for a while before the second finger lands.
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(s, 1)] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [pt(e, 1)] });
    await page.waitForTimeout(350);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [pt(e, 1), pt({ x: e.x + 60, y: e.y + 80 }, 2)] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(150);
    expect((await pixelAt(page, 12, 10))[3]).toBe(0); // stroke 2 was cancelled
    expect((await pixelAt(page, 5, 5))[3]).toBe(255); // stroke 1 is untouched
    await expect(shadow(page).locator(".notice")).toBeHidden();
  });
});

test.describe("iteration 6: standalone app", () => {
  test("the browser tab names the drawing", async ({ page }) => {
    await openApp(page);
    await expect(page).toHaveTitle("Untitled · Pixiful");
    await click(page, 1, 1);
    await expect(page).toHaveTitle("• Untitled · Pixiful");
    const ed = shadow(page);
    await ed.locator(".doc-btn").click();
    await ed.getByRole("menuitem", { name: "Drawing", exact: true }).click();
    await ed.getByRole("menuitem", { name: "Rename…" }).click();
    await ed.getByRole("textbox", { name: "Name" }).fill("Heart");
    await page.keyboard.press("Enter");
    await expect(page).toHaveTitle("• Heart · Pixiful");
  });
});

test.describe("iteration 6: embed API", () => {
  test("setToolOptions sets what getState reports, and refuses bad input whole", async ({ page }) => {
    await openApp(page);
    const r = await page.evaluate(() => {
      const el = document.querySelector("pixiful-editor") as unknown as { getState(): Record<string, unknown>; setToolOptions(o: object): void };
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

test.describe("iteration 6: engine fixes that need a page", () => {
  test("shortcuts keep working after Undo disables itself under the pointer", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await click(page, 2, 2);
    await ed.getByRole("button", { name: /^Undo/ }).click(); // the only step: Undo is now disabled
    expect((await pixelAt(page, 2, 2))[3]).toBe(0);
    // Focus stayed inside the editor (on Redo or the canvas, by engine), not on the page:
    // the shortcuts still work, each time a history button disables itself.
    const inEditor = () => page.evaluate(() => document.activeElement?.tagName);
    expect(await inEditor()).toBe("PIXIFUL-EDITOR");
    await page.keyboard.press("ControlOrMeta+Shift+z");
    expect((await pixelAt(page, 2, 2))[3]).toBe(255);
    expect(await inEditor()).toBe("PIXIFUL-EDITOR");
    await page.keyboard.press("ControlOrMeta+z");
    expect((await pixelAt(page, 2, 2))[3]).toBe(0);
    await page.keyboard.press("ControlOrMeta+Shift+z");
    expect((await pixelAt(page, 2, 2))[3]).toBe(255);
  });

  test("saving in the middle of a stroke saves what the history holds, and stays unsaved", async ({ page }) => {
    await openApp(page);
    // A second editor with a host save, laid over the page.
    await page.evaluate(async () => {
      const el = document.createElement("pixiful-editor") as HTMLElement & { options: object; ready: Promise<void> };
      el.id = "host-ed";
      el.style.cssText = "position:fixed;inset:0;z-index:50;height:100vh";
      const w = window as unknown as { saved: string[] };
      w.saved = [];
      el.options = { width: 8, height: 8, onSave: async (r: { project: Blob }) => void w.saved.push(await r.project.text()) };
      document.body.append(el);
      await el.ready;
    });
    const canvas = page.locator("#host-ed .stage canvas");
    const box = (await canvas.boundingBox())!;
    const at = async (x: number, y: number) => page.evaluate(([px, py]) => {
      const c = document.querySelector("#host-ed")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
      const [panX, panY, zoom, dpr] = c.dataset.view!.split(",").map(Number) as [number, number, number, number];
      const r = c.getBoundingClientRect();
      return { x: r.left + (panX + (px + 0.5) * zoom) / dpr, y: r.top + (panY + (py + 0.5) * zoom) / dpr };
    }, [x, y] as const);
    expect(box.width).toBeGreaterThan(100);
    const a = await at(1, 1);
    const b = await at(5, 1);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 4 });
    // Save while the button is still down.
    const r = await page.evaluate(async () => {
      const el = document.querySelector("#host-ed") as unknown as { save(): Promise<boolean>; dirty: boolean };
      const ok = await el.save();
      return { ok, dirtyDuring: el.dirty, saved: (window as unknown as { saved: string[] }).saved[0]! };
    });
    await page.mouse.up();
    expect(r.ok).toBe(true);
    // The file holds no part of the unfinished stroke (no cel data at all)…
    expect(JSON.parse(r.saved).cels ?? []).toEqual([]);
    // …and once the stroke lands, the editor knows it has unsaved work.
    expect(await page.evaluate(() => (document.querySelector("#host-ed") as unknown as { dirty: boolean }).dirty)).toBe(true);
  });
});
