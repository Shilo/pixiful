import { expect, test, type Locator } from "@playwright/test";
import { click, docToClient, drawLine, expectNoErrors, openApp, pickColor, pixelAt, shadow } from "./helpers.js";
import type { Editor } from "../../src/editor/editor.js";

function layerActionPositions(row: Locator): Promise<number[]> {
  return row.locator("button.icon").evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().right));
}

async function expectStableLayerRows(panel: Locator): Promise<void> {
  const failures = await panel.evaluate((element) => {
    const el = element as HTMLElement;
    const property = "--pixiful-panel-width";
    const oldValue = el.style.getPropertyValue(property);
    const panelStyle = getComputedStyle(el);
    const min = Math.ceil(parseFloat(panelStyle.minWidth));
    const max = Math.floor(parseFloat(panelStyle.maxWidth));
    const row = el.querySelector(".layer")!;
    const thumb = row.querySelector(".thumb-box")!;
    const name = row.querySelector<HTMLElement>(".name")!;
    const action = row.querySelector("button.icon")!;
    const slider = el.querySelector<HTMLInputElement>(".layer-props input")!;
    const sliderInset = slider.offsetWidth - el.clientWidth;
    const offset = () => thumb.getBoundingClientRect().left - el.getBoundingClientRect().left;
    const start = offset();
    const failures: number[] = [];
    let previousNameWidth = Infinity;
    try {
      for (let width = max; width >= min; width--) {
        el.style.setProperty(property, `${width}px`);
        if (Math.abs(offset() - start) > 0.5 || name.clientWidth > previousNameWidth ||
            Math.abs(slider.offsetWidth - el.clientWidth - sliderInset) > 1 ||
            getComputedStyle(name.parentElement!).clipPath !== "none" ||
            (action.getBoundingClientRect().width && thumb.getBoundingClientRect().right >= action.getBoundingClientRect().left)) {
          failures.push(width);
        }
        previousNameWidth = name.clientWidth;
      }
    } finally {
      if (oldValue) el.style.setProperty(property, oldValue);
      else el.style.removeProperty(property);
    }
    return failures;
  });
  expect(failures).toEqual([]);
}

async function expectOpacitySliderWorks(panel: Locator, touch: boolean): Promise<void> {
  const slider = panel.getByRole("slider", { name: "Layer opacity" });
  const bounds = (await slider.boundingBox())!;
  for (const ratio of [0.25, 0.75]) {
    const position = { x: bounds.width * ratio, y: bounds.height / 2 };
    await (touch ? slider.tap({ position }) : slider.click({ position }));
    const value = await slider.inputValue();
    expect(Math.abs(Number(value) - ratio * 100)).toBeLessThan(10);
    await expect(slider).toHaveAttribute("aria-valuetext", `${value}%`);
    await expect(panel.locator(".layer-props output")).toHaveText(`${value}%`);
  }
}

test.describe("standalone editor", () => {
  test("shape uses the dispatched endpoint and release modifiers while pencil follows raw samples", async ({ page }) => {
    const { errors } = await openApp(page);
    const start = await docToClient(page, 3, 3);
    const bend = await docToClient(page, 4, 10);
    const end = await docToClient(page, 8, 5);
    const result = await page.evaluate(({ start, bend, end }) => {
      const host = document.querySelector("pixiful-editor")! as Element & { ws: { editor: Editor } };
      const ed = host.ws.editor;
      const canvas = host.shadowRoot!.querySelector<HTMLCanvasElement>(".stage canvas")!;
      canvas.setPointerCapture = canvas.releasePointerCapture = () => {};
      const pointer = (type: string, p: { x: number; y: number }, shiftKey = false) => new PointerEvent(type, {
        pointerId: 11, pointerType: "mouse", clientX: p.x, clientY: p.y, isPrimary: true,
        button: type === "pointermove" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1,
        shiftKey, bubbles: true, cancelable: true, composed: true,
      });
      let rawReads = 0;
      const drag = () => {
        canvas.dispatchEvent(pointer("pointerdown", start));
        const parent = pointer("pointermove", end);
        Object.defineProperty(parent, "getCoalescedEvents", { value: () => {
          rawReads++;
          return [pointer("pointermove", bend), pointer("pointermove", end)];
        } });
        canvas.dispatchEvent(parent);
      };
      const hasInk = (x: number, y: number) => !!ed.doc.peekCel(ed.activeLayerId, ed.activeFrameId)?.get(x, y);
      ed.setTool("shape");
      drag();
      const shapePreview = rawReads === 0 && hasInk(8, 5) && !hasInk(4, 10);
      canvas.dispatchEvent(pointer("pointerup", end, true));
      const square = hasInk(8, 8) && !hasInk(4, 10);
      ed.undo();
      ed.setTool("pencil");
      drag();
      canvas.dispatchEvent(pointer("pointerup", end));
      return { shapePreview, square, bentStroke: rawReads === 1 && hasInk(4, 10) && hasInk(8, 5) };
    }, { start, bend, end });
    expect(result).toEqual({ shapePreview: true, square: true, bentStroke: true });
    await expectNoErrors(errors);
  });

  test("opens straight into a fitted blank 32×32 canvas", async ({ page }) => {
    const { errors } = await openApp(page);
    const ed = shadow(page);
    await expect(ed.getByRole("button", { name: "Pencil" })).toHaveAttribute("aria-pressed", "true");
    // Iteration 6: zoom reads as a multiplier ("20×"); the canvas size moved to the Document menu.
    const zoom = parseInt((await ed.locator(".zoom-btn").textContent())!, 10);
    expect(zoom).toBeGreaterThanOrEqual(12); // fills the stage, not a postage stamp
    await ed.locator(".doc-btn").click();
    await ed.getByRole("menuitem", { name: "Drawing", exact: true }).click();
    await expect(ed.getByRole("menuitem", { name: /Canvas size/ })).toContainText("32 × 32");
    await page.keyboard.press("Escape");
    await expect(page).toHaveTitle(/Pixiful/);
    await expectNoErrors(errors);
  });

  test("draws, undoes and redoes", async ({ page }) => {
    const { errors } = await openApp(page);
    const ed = shadow(page);
    await pickColor(page, "#c24a3f");
    await drawLine(page, [2, 2], [10, 2]);
    expect(await pixelAt(page, 2, 2)).toEqual([0xc2, 0x4a, 0x3f, 255]);
    expect(await pixelAt(page, 10, 2)).toEqual([0xc2, 0x4a, 0x3f, 255]);
    expect(await pixelAt(page, 11, 2)).toEqual([0, 0, 0, 0]);
    await page.keyboard.press("ControlOrMeta+z");
    expect(await pixelAt(page, 5, 2)).toEqual([0, 0, 0, 0]);
    await page.keyboard.press("ControlOrMeta+y");
    expect(await pixelAt(page, 5, 2)).toEqual([0xc2, 0x4a, 0x3f, 255]);
    await expect(ed.locator(".doc-btn .dot")).toBeVisible();
    await expectNoErrors(errors);
  });

  test("a control pressed at its resting edge keeps its full hit area while it scales", async ({ page }) => {
    const { errors } = await openApp(page);
    const ed = shadow(page);
    const eraser = ed.getByRole("button", { name: "Eraser", exact: true });
    const rect = (await eraser.boundingBox())!;
    // Press inside the resting bottom edge and let the press scale finish before releasing.
    await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height - 1);
    await page.mouse.down();
    await page.waitForTimeout(200);
    await page.mouse.up();
    await expect(eraser).toHaveAttribute("aria-pressed", "true");
    // The hit area does not grow past the resting bounds either.
    await ed.getByRole("button", { name: "Pencil", exact: true }).click();
    await page.mouse.move(rect.x - 3, rect.y + rect.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(200);
    await page.mouse.up();
    await expect(eraser).toHaveAttribute("aria-pressed", "false");
    await expectNoErrors(errors);
  });

  test("right button paints the secondary color; eraser and fill work", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    const canvas = ed.getByRole("application");
    // Keep the pixel positions fixed while switching tools changes the floating controls.
    await canvas.press("-");
    await drawLine(page, [0, 0], [0, 3], "right"); // secondary = white
    expect(await pixelAt(page, 0, 1)).toEqual([255, 255, 255, 255]);
    await canvas.press("e");
    await expect(ed.getByRole("button", { name: "Eraser", exact: true })).toHaveAttribute("aria-pressed", "true");
    await click(page, 0, 1);
    expect(await pixelAt(page, 0, 1)).toEqual([0, 0, 0, 0]);
    await canvas.press("g");
    await expect(ed.getByRole("button", { name: "Fill", exact: true })).toHaveAttribute("aria-pressed", "true");
    await click(page, 20, 20);
    // default primary is near-black #14121c
    expect(await pixelAt(page, 31, 31)).toEqual([0x14, 0x12, 0x1c, 255]);
  });

  test("eyedropper picks a color and Alt temporarily switches to it", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await pickColor(page, "#4fa34a");
    await click(page, 4, 4);
    await pickColor(page, "#14121c");
    const p = await (await import("./helpers.js")).docToClient(page, 4, 4);
    await page.mouse.move(p.x, p.y);
    await page.keyboard.down("Alt");
    await page.mouse.click(p.x, p.y);
    await page.keyboard.up("Alt");
    await expect(ed.getByRole("button", { name: "Pencil" })).toHaveAttribute("aria-pressed", "true");
    await click(page, 6, 6);
    expect(await pixelAt(page, 6, 6)).toEqual(await pixelAt(page, 4, 4));
  });

  test("shapes: rectangle and ellipse with keyboard switching", async ({ page }) => {
    await openApp(page);
    await page.keyboard.press("u");
    await drawLine(page, [2, 2], [8, 6]);
    expect((await pixelAt(page, 8, 6))[3]).toBe(255);
    expect((await pixelAt(page, 5, 4))[3]).toBe(0);
    await page.keyboard.press("Shift+u");
    await expect(shadow(page).getByRole("radio", { name: /Oval/ })).toHaveAttribute("aria-checked", "true");
    await drawLine(page, [12, 12], [20, 18]);
    expect((await pixelAt(page, 16, 12))[3]).toBe(255);
  });

  test("selection: select, move with arrows, place, undo", async ({ page }) => {
    await openApp(page);
    await click(page, 3, 3);
    await page.keyboard.press("m");
    await drawLine(page, [2, 2], [4, 4]);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    expect((await pixelAt(page, 3, 3))[3]).toBe(0);
    expect((await pixelAt(page, 5, 3))[3]).toBe(255);
    await page.keyboard.press("ControlOrMeta+z");
    expect((await pixelAt(page, 3, 3))[3]).toBe(255);
  });

  test("layers: add, auto-open drawer, hide", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await click(page, 1, 1);
    await page.keyboard.press("Shift+n");
    await expect(ed.locator(".panel")).toBeVisible();
    await expect(ed.locator(".layer")).toHaveCount(2);
    await pickColor(page, "#c24a3f");
    await click(page, 1, 1);
    expect(await pixelAt(page, 1, 1)).toEqual([0xc2, 0x4a, 0x3f, 255]);
    // With a mouse, a row shows Hide and Lock while the pointer is on it.
    await ed.locator(".layer").filter({ hasText: "Layer 2" }).hover();
    await ed.getByRole("button", { name: "Hide Layer 2" }).click();
    expect(await pixelAt(page, 1, 1)).toEqual([0x14, 0x12, 0x1c, 255]);
    await page.keyboard.press("ControlOrMeta+z");
    expect(await pixelAt(page, 1, 1)).toEqual([0xc2, 0x4a, 0x3f, 255]);
  });

  test("layers: resize the left edge by pointer and keyboard", async ({ page }) => {
    const { errors } = await openApp(page);
    const ed = shadow(page);
    const toggle = ed.getByRole("button", { name: "Layers", exact: true });
    const panel = ed.getByRole("complementary", { name: "Layers" });
    const handle = panel.getByRole("separator", { name: "Layers width" });
    await toggle.click();
    await expect(handle).toHaveAttribute("aria-valuenow", /^\d+$/);
    const gripOpacity = () => handle.evaluate((el) => getComputedStyle(el, "::after").opacity);
    expect(await gripOpacity()).toBe("0");
    await panel.getByRole("heading", { name: "Layers" }).hover();
    expect(await gripOpacity()).toBe("1");
    const before = (await panel.boundingBox())!;
    const grip = (await handle.boundingBox())!;
    const x = grip.x + grip.width / 2;
    const y = grip.y + grip.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 100, y, { steps: 4 });
    await page.mouse.up();
    const after = (await panel.boundingBox())!;
    expect(after.width).toBeCloseTo(before.width + 100);
    expect(after.x + after.width).toBeCloseTo(before.x + before.width);
    await handle.press("ArrowRight");
    await expect(handle).toHaveAttribute("aria-valuenow", String(Math.round(after.width) - 16));
    const row = panel.locator(".layer").first();
    await row.hover();
    const wideActions = await layerActionPositions(row);
    await handle.press("Home");
    await expect(handle).toHaveAttribute("aria-valuenow", "132");
    await page.mouse.move(6, 100);
    const thumb = row.locator(".thumb");
    const actions = row.locator("button.icon");
    await expect(thumb).toBeInViewport({ ratio: 1 });
    await expect(actions.nth(0)).toBeHidden();
    await expect(actions.nth(1)).toBeHidden();
    await expectStableLayerRows(panel);
    await row.hover();
    await expect(actions.nth(0)).toBeInViewport({ ratio: 1 });
    await expect(actions.nth(1)).toBeInViewport({ ratio: 1 });
    expect(await layerActionPositions(row)).toEqual(wideActions);
    await row.locator(".layer-select").focus();
    await expectStableLayerRows(panel);
    await expect(row.getByRole("button", { name: "Layer 1", exact: true })).toBeVisible();
    await expectOpacitySliderWorks(panel, false);
    await handle.press("End");
    await expect(handle).toHaveAttribute("aria-valuenow", "480");
    await expect(row.locator(".text")).toHaveCSS("clip-path", "none");
    await toggle.click();
    await expect(panel).toBeHidden();
    await toggle.click();
    await expect(handle).toHaveAttribute("aria-valuenow", "480");
    await page.setViewportSize({ width: 600, height: 700 });
    await expect(panel).toBeVisible();
    await expect(handle).toBeHidden();
    expect((await panel.boundingBox())!.width).toBeCloseTo(480);
    await expectNoErrors(errors);
  });

  for (const [viewportWidth, cap, longest] of [
    [800, 204, "Character outline with detail"],
    [500, 260, "Actor pose"],
  ] as const) {
    test(`layers: fit the longest name once at ${viewportWidth}px`, async ({ page }) => {
      await page.setViewportSize({ width: viewportWidth, height: 700 });
      await openApp(page);
      const ed = shadow(page);
      const toggle = ed.getByRole("button", { name: "Layers", exact: true });
      const panel = ed.getByRole("complementary", { name: "Layers" });
      await ed.evaluate(async (el, { cap, longest }) => {
        const editor = el as HTMLElement & { getProject(): Promise<Blob>; loadProject(project: object): Promise<void> };
        editor.style.setProperty("--pixiful-panel-initial-max-w", `${cap}px`);
        const project = await (await editor.getProject()).text().then((text) => JSON.parse(text));
        project.layers = [
          { ...project.layers[0], id: "long", name: longest },
          { ...project.layers[0], id: "short", name: "Ink" },
        ];
        await editor.loadProject(project);
      }, { cap, longest });
      await expect(panel).toBeHidden();
      await toggle.click();
      const width = (await panel.boundingBox())!.width;
      const row = panel.locator(".layer").last();
      await row.hover();
      const nameFits = await row.locator(".name").evaluate((el) => {
        const text = document.createRange();
        text.selectNodeContents(el);
        return text.getBoundingClientRect().width <= el.clientWidth - 15;
      });
      if (viewportWidth === 800) {
        expect(width).toBeCloseTo(cap);
        expect(nameFits).toBe(false);
      } else {
        expect(width).toBeLessThan(cap);
        expect(nameFits).toBe(true);
      }
      await row.getByRole("button", { name: longest, exact: true }).press("F2");
      const rename = row.getByRole("textbox", { name: "Layer name" });
      await rename.fill(viewportWidth === 800 ? "Base" : "Character outline with detail");
      await rename.press("Enter");
      await ed.evaluate((el) => (el as HTMLElement).style.setProperty("--pixiful-panel-initial-max-w", "180px"));
      await toggle.click();
      await toggle.click();
      expect((await panel.boundingBox())!.width).toBeCloseTo(width);
    });
  }

  for (const touch of [false, true]) {
    test.describe(`first-open Layers names with ${touch ? "touch" : "mouse"}`, () => {
      test.use({ hasTouch: touch, viewport: { width: touch ? 500 : 820, height: 700 } });

      for (const names of [
        ["Layer 1"],
        ["iiiiiiiiiiiiiiiiii", "MMMMMM"],
        ["", "  ", "2. [Ink] / #!"],
        ["A", "العربية", "עברית", "नमस्ते", "背景レイヤー", "cafe\u0301", "👩🏽‍🎨✨"],
        ["Ink", "Wide-W".repeat(18), "Foreground"],
      ]) {
        test(`layers: size for ${JSON.stringify(names)}`, async ({ page }) => {
          await openApp(page);
          const ed = shadow(page);
          await ed.evaluate(async (el, titles) => {
            const editor = el as HTMLElement & { getProject(): Promise<Blob>; loadProject(project: object): Promise<void> };
            const project = await (await editor.getProject()).text().then(JSON.parse);
            project.layers = titles.map((name, i) => ({
              ...project.layers[0], id: `test-layer-${i}`, name, visible: i !== 1, locked: i === 1,
            }));
            await editor.loadProject(project);
          }, names);
          await ed.getByRole("button", { name: "Layers", exact: true }).click();
          const panel = ed.getByRole("complementary", { name: "Layers" });
          const { cap, minimum } = await panel.evaluate((el) => {
            const style = getComputedStyle(el);
            return { cap: parseFloat(style.getPropertyValue("--pixiful-panel-preferred-w")), minimum: parseFloat(style.minWidth) };
          });
          const initial = (await panel.boundingBox())!.width;
          await expect(panel.locator(".layer")).toHaveCount(names.length);
          const requiredWidths: number[] = [];
          for (const row of await panel.locator(".layer").all()) {
            await row.locator(".layer-select").focus();
            const slack = await row.locator(".name").evaluate((el) => {
              const range = document.createRange();
              range.selectNodeContents(el);
              return el.getBoundingClientRect().width - range.getBoundingClientRect().width - 16;
            });
            requiredWidths.push(initial - slack);
          }
          const expected = Math.max(minimum, Math.min(cap, Math.ceil(Math.max(...requiredWidths) - 0.02)));
          expect(Math.abs(initial - expected)).toBeLessThanOrEqual(1);
        });
      }
    });
  }

  test("layers: auto-open includes the widest name below the scroll fold", async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 480 });
    await openApp(page);
    const ed = shadow(page);
    const panel = ed.getByRole("complementary", { name: "Layers" });
    await expect(panel).toBeHidden();
    const title = "Wide outline";
    await ed.evaluate(async (el, name) => {
      const editor = el as HTMLElement & { getProject(): Promise<Blob>; loadProject(project: object): Promise<void> };
      editor.style.setProperty("--pixiful-panel-initial-max-w", "250px");
      const project = await (await editor.getProject()).text().then(JSON.parse);
      project.layers = Array.from({ length: 24 }, (_, i) => ({
        ...project.layers[0], id: `test-layer-${i}`, name: i === 0 ? name : `${i}`,
      }));
      await editor.loadProject(project);
    }, title);
    const row = panel.getByRole("button", { name: title, exact: true });
    await expect(panel).toBeVisible();
    await expect(row).not.toBeInViewport();
    const width = (await panel.boundingBox())!.width;
    expect(width).toBeLessThan(250);
    await row.focus();
    const slack = await row.locator(".name").evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return el.getBoundingClientRect().width - range.getBoundingClientRect().width - 16;
    });
    expect(slack).toBeGreaterThanOrEqual(0);
    expect(slack).toBeLessThan(1.1);
  });

  test("layers: a temporary host limit does not become the first-open width cap", async ({ page }) => {
    await page.setViewportSize({ width: 650, height: 700 });
    await openApp(page);
    const ed = shadow(page);
    await ed.evaluate(async (el) => {
      const editor = el as HTMLElement & { getProject(): Promise<Blob>; loadProject(project: object): Promise<void> };
      editor.style.setProperty("--pixiful-panel-initial-max-w", "400px");
      const project = await (await editor.getProject()).text().then(JSON.parse);
      project.layers[0].name = "Foreground with detailed outlines and lighting effects".repeat(2);
      await editor.loadProject(project);
    });
    await ed.getByRole("button", { name: "Layers", exact: true }).click();
    const panel = ed.getByRole("complementary", { name: "Layers" });
    const width = async () => (await panel.boundingBox())!.width;
    expect(await width()).toBe(325);
    await page.setViewportSize({ width: 880, height: 700 });
    await expect.poll(width).toBe(400);
    const handle = panel.getByRole("separator", { name: "Layers width" });
    await handle.press("End");
    await expect.poll(width).toBe(440);
    await handle.press("Home");
    await expect.poll(width).toBe(132);
  });

  test.describe("touch Layers panel", () => {
    test.use({ hasTouch: true, viewport: { width: 500, height: 700 } });

    test("layers: the compact touch sheet keeps its resize grip visible", async ({ page }) => {
      await openApp(page);
      const ed = shadow(page);
      const panel = ed.getByRole("complementary", { name: "Layers" });
      if (!(await panel.isVisible())) await ed.getByRole("button", { name: "Layers", exact: true }).tap();
      const handle = panel.getByRole("separator", { name: "Layers width" });
      await expect(handle).toBeVisible();
      expect(await handle.evaluate((el) => getComputedStyle(el, "::after").opacity)).toBe("1");
      const initialWidth = (await panel.boundingBox())!.width;
      expect(initialWidth).toBeLessThan(288);
      const add = panel.getByRole("button", { name: "New layer" });
      for (let i = 0; i < 14; i++) await add.tap();
      const list = panel.getByRole("list", { name: "Layers" });
      expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
      const row = list.locator(".layer").first();
      const wideActions = await layerActionPositions(row);
      const before = (await panel.boundingBox())!;
      expect(before.width).toBeCloseTo(initialWidth);
      await handle.press("Home");
      const after = (await panel.boundingBox())!;
      expect(after.width).toBeLessThan(before.width);
      expect(after.x + after.width).toBeCloseTo(before.x + before.width);
      await expect(handle).toHaveAttribute("aria-valuenow", "174");
      expect(await layerActionPositions(row)).toEqual(wideActions);
      await expect(row.locator(".thumb")).toBeInViewport({ ratio: 1 });
      await expect(row.getByRole("button", { name: /^Hide / })).toBeInViewport({ ratio: 1 });
      await expect(row.getByRole("button", { name: /^Lock / })).toBeInViewport({ ratio: 1 });
      await expectStableLayerRows(panel);
      await expectOpacitySliderWorks(panel, true);
    });
  });

  for (const touch of [false, true]) {
    test.describe(`Layers rename with ${touch ? "touch" : "mouse"}`, () => {
      test.use({ hasTouch: touch, viewport: { width: touch ? 500 : 820, height: 700 } });

      test("layers: rename from the subtitle and full-height text column", async ({ page }) => {
        await openApp(page);
        const ed = shadow(page);
        await ed.getByRole("button", { name: "Layers", exact: true }).click();
        const panel = ed.getByRole("complementary", { name: "Layers" });
        await panel.getByRole("button", { name: "New layer" }).click();
        const row = panel.locator(".layer").last();
        const input = row.getByRole("textbox", { name: "Layer name" });
        const text = row.locator(".text");
        const doublePress = async (x: number, y: number) => {
          if (touch) {
            await page.touchscreen.tap(x, y);
            await page.touchscreen.tap(x, y);
          } else await page.mouse.dblclick(x, y);
        };

        if (!touch) await row.hover();
        const select = (await row.locator(".layer-select").boundingBox())!;
        const textBounds = (await text.boundingBox())!;
        const x = textBounds.x + textBounds.width / 2;
        const y = select.y + 1;
        if (touch) await page.touchscreen.tap(x, select.y + select.height - 1);
        else await page.mouse.click(x, select.y + select.height - 1);
        await expect(row.locator(".layer-select")).toHaveAttribute("aria-current", "true");
        await expect(input).toHaveCount(0);
        await doublePress(x, y);
        await expect(input).toBeFocused();
        await input.fill("Outline");
        if (!touch) await input.dblclick();
        await expect(input).toHaveValue("Outline");
        await input.press("Enter");
        await expect(row.locator(".name")).toHaveText("Outline");

        await row.getByRole("button", { name: "Hide Outline" }).click();
        await row.getByRole("button", { name: "Lock Outline" }).click();
        const caption = row.getByText("Locked · Hidden", { exact: true });
        const subtitle = (await caption.boundingBox())!;
        await doublePress(subtitle.x + 3, subtitle.y + subtitle.height / 2);
        await expect(input).toBeFocused();
        await input.press("Escape");
        await expect(input).toHaveCount(0);

        const thumb = (await row.locator(".thumb-box").boundingBox())!;
        await doublePress(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2);
        await expect(input).toHaveCount(0);
      });
    });
  }

  test("layers: show both states while keeping actions contextual", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openApp(page);
    const ed = shadow(page);
    await ed.getByRole("button", { name: "Layers", exact: true }).click();
    const row = ed.locator(".layer").first();
    await row.hover();
    const hide = row.getByRole("button", { name: /^Hide / });
    const lock = row.getByRole("button", { name: /^Lock / });
    await hide.hover();
    const hoverBackground = await hide.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(hoverBackground).not.toBe("rgba(0, 0, 0, 0)");
    await lock.hover();
    await expect(lock).toHaveCSS("background-color", hoverBackground);
    await hide.click();
    await expect(row.locator(".sub")).toHaveText("Hidden");
    await lock.click();
    await expect(row.locator(".sub")).toHaveText("Locked · Hidden");
    await row.getByRole("button", { name: /^Unlock / }).hover();
    await expect(row.getByRole("button", { name: /^Unlock / })).toHaveCSS("background-color", hoverBackground);
    await ed.getByRole("heading", { name: "Layers" }).click();
    await expect(row.getByRole("button", { name: /^Unlock /, includeHidden: true })).toBeHidden();
    await expect(row.getByRole("button", { name: /^Show /, includeHidden: true })).toBeHidden();
    await row.locator(".layer-select").focus();
    await expect(row.getByRole("button", { name: /^Unlock / })).toBeVisible();
    await expect(row.getByRole("button", { name: /^Show / })).toBeVisible();
  });

  test("animation: frames strip appears with a second frame; GIF export", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await expect(ed.locator(".timeline")).toBeHidden();
    await click(page, 0, 0);
    await page.keyboard.press("Alt+n");
    await expect(ed.locator(".timeline")).toBeVisible();
    await expect(ed.locator(".frame")).toHaveCount(2);
    await click(page, 5, 5);
    const header = await page.evaluate(async () => {
      const el = document.querySelector("pixiful-editor") as unknown as { exportImage(o: object): Promise<Blob> };
      const b = await el.exportImage({ format: "gif" });
      return new TextDecoder().decode(new Uint8Array(await b.arrayBuffer()).slice(0, 6));
    });
    expect(header).toBe("GIF89a");
    await page.keyboard.press(",");
    await expect(ed.locator(".frame.frame-current .num")).toHaveText("1");
    expect((await pixelAt(page, 5, 5))[3]).toBe(0);
  });

  test("export dialog downloads a PNG", async ({ page }) => {
    await openApp(page);
    await click(page, 0, 0);
    await page.keyboard.press("ControlOrMeta+Shift+e");
    const dialog = shadow(page).getByRole("dialog", { name: "Export" });
    await expect(dialog).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("button", { name: "Download" }).click()]);
    expect(download.suggestedFilename()).toBe("Untitled.png");
  });

  test("project round-trip keeps layers and frames", async ({ page }) => {
    await openApp(page);
    await click(page, 2, 2);
    await page.keyboard.press("Shift+n");
    await page.keyboard.press("Alt+n");
    const info = await page.evaluate(async () => {
      const el = document.querySelector("pixiful-editor") as unknown as {
        getProject(): Promise<Blob>; loadProject(b: Blob): Promise<void>; newDocument(w: number, h: number): Promise<void>; info: { layers: number; frames: number };
      };
      const p = await el.getProject();
      await el.newDocument(8, 8);
      const blank = { ...el.info };
      await el.loadProject(p);
      return { blank, restored: el.info };
    });
    expect(info.blank.layers).toBe(1);
    expect(info.restored.layers).toBe(2);
    expect(info.restored.frames).toBe(2);
    expect((await pixelAt(page, 2, 2))[3]).toBe(255);
  });

  test("autosave restores work after a reload", async ({ page }) => {
    await openApp(page);
    await drawLine(page, [4, 4], [9, 4]);
    await page.waitForTimeout(1800);
    await page.reload();
    await page.waitForFunction(() => document.body.classList.contains("ready"));
    expect((await pixelAt(page, 7, 4))[3]).toBe(255);
  });

  test("zoom keys change the readout and 0 fits", async ({ page }) => {
    await openApp(page);
    const zoom = shadow(page).locator(".zoom-btn");
    const fitted = await zoom.textContent();
    await page.keyboard.press("-");
    await expect(zoom).not.toHaveText(fitted!);
    await page.keyboard.press("0");
    await expect(zoom).toHaveText(fitted!);
  });

  test("locked layer refuses drawing with a clear notice", async ({ page }) => {
    await openApp(page);
    await shadow(page).getByRole("button", { name: "Layers", exact: true }).click();
    await shadow(page).locator(".layer").filter({ hasText: "Layer 1" }).hover();
    await shadow(page).getByRole("button", { name: "Lock Layer 1" }).click();
    await click(page, 3, 3);
    await expect(shadow(page).locator(".notice")).toContainText("locked");
    expect((await pixelAt(page, 3, 3))[3]).toBe(0);
  });

  test("right-clicking the Transparent swatch makes right-click erase", async ({ page }) => {
    const { errors } = await openApp(page);
    const ed = shadow(page);
    await drawLine(page, [2, 4], [12, 4]);
    expect(await pixelAt(page, 7, 4)).toEqual([0x14, 0x12, 0x1c, 255]);
    await ed.locator(".well").click();
    const clear = ed.locator(".swatches").getByRole("option", { name: "Transparent" });
    await expect(clear).toBeVisible();
    await clear.click({ button: "right" });
    await expect(ed.getByRole("radio", { name: "Second color Transparent" })).toBeVisible();
    // Transparent is a way to erase, not a palette color: it cannot be added to the palette.
    await ed.getByRole("radio", { name: "Second color Transparent" }).click();
    await expect(ed.getByRole("button", { name: "Add this color to the palette" })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(ed.locator(".well")).toHaveAttribute("aria-label", "Colors: primary #14121c, secondary Transparent");
    await drawLine(page, [5, 4], [9, 4], "right");
    for (const x of [5, 7, 9]) expect(await pixelAt(page, x, 4)).toEqual([0, 0, 0, 0]);
    expect((await pixelAt(page, 4, 4))[3]).toBe(255);
    expect((await pixelAt(page, 10, 4))[3]).toBe(255);
    // Left-click still draws the main color.
    await click(page, 7, 4);
    expect((await pixelAt(page, 7, 4))[3]).toBe(255);
    await expectNoErrors(errors);
  });

  test("a tool switch lays the chrome out once, not again for the resize it caused", async ({ page }) => {
    await openApp(page);
    const frames = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await frames();
    await page.evaluate(() => {
      const ws = (document.querySelector("pixiful-editor") as unknown as { ws: Record<string, unknown> & { layoutChrome(...args: unknown[]): void } }).ws;
      const pass = ws.layoutChrome.bind(ws);
      (window as unknown as { passes: number }).passes = 0;
      ws.layoutChrome = (...args: unknown[]) => {
        (window as unknown as { passes: number }).passes++;
        pass(...args);
      };
    });
    // Each switch changes the Tool options bar, so each resizes a group and needs exactly one pass
    // (the editor starts on Pencil, so B comes last: pressing the current tool lays nothing out).
    const tools = ["e", "g", "i", "l", "m", "b"];
    for (const key of tools) {
      await page.keyboard.press(key);
      await frames();
      await frames();
    }
    expect(await page.evaluate(() => (window as unknown as { passes: number }).passes)).toBe(tools.length);
  });

  test("shortcuts sheet opens with ?", async ({ page }) => {
    await openApp(page);
    await page.keyboard.press("Shift+?");
    await expect(shadow(page).getByRole("dialog", { name: "Shortcuts and gestures" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(shadow(page).getByRole("dialog")).toHaveCount(0);
  });
});
