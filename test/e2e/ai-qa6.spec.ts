/**
 * Round 6 QA fixes of the Generate tool (docs/research/ai/ux-decision.md, "Round 6 QA rulings"):
 * focus after setup, Esc that never discards, empty results, Keep without reflow, where the result
 * strip sits, small embeds, touch, and the polish items. Every provider request is mocked (ai-helpers.ts).
 */
import { expect, test, type Page } from "@playwright/test";
import { defaultReply, generate, mockProviders, project, prompt, setUpKey, sprite, pngBase64, type Seen } from "./ai-helpers.js";
import { docToClient, drawLine, openApp, shadow } from "./helpers.js";

test.use({ serviceWorkers: "block" });
test.skip(({ browserName }) => browserName !== "chromium", "mocked network flows run once");

const KEY = "pl-test-KEYMARKER-1234";
const generations = (seen: Seen[]) => seen.filter((s) => s.method === "POST");

/** PixelLab's jobs (Pro, layer edits) answered at once with `count` results; the rest as by default. */
const jobs = (count = 1, image = () => sprite(32, 32)) => (req: Seen) => {
  if (/\/(generate-image-v2|edit-image-pixen)$/.test(req.path)) return { json: { background_job_id: "job-1" } };
  if (req.path.endsWith("/background-jobs/job-1")) {
    return { json: { status: "completed", last_response: { images: Array.from({ length: count }, () => ({ type: "base64", base64: image() })) } } };
  }
  return defaultReply(req);
};

async function start(page: Page, handle: Parameters<typeof mockProviders>[1] = jobs()): Promise<Seen[]> {
  const seen = await mockProviders(page, handle);
  await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
  await openApp(page);
  await setUpKey(page, "PixelLab", KEY);
  return seen;
}

const canvas = (page: Page) => shadow(page).locator(".stage canvas");
const phase = (page: Page) => shadow(page).locator(".ai-bar").getAttribute("data-phase");
const rail = (page: Page, tool: string) => shadow(page).locator(`.rail [data-tool="${tool}"]`);

/** A drawing to change, then back to Generate. */
async function art(page: Page): Promise<void> {
  await canvas(page).focus();
  await page.keyboard.press("b");
  await drawLine(page, [2, 2], [12, 12]);
  await drawLine(page, [1, 28], [30, 28]);
  await page.keyboard.press("p");
}

async function dragBox(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const a = await docToClient(page, ...from);
  const b = await docToClient(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}

/** A provider whose POSTs wait for `gate.open()` once `gate.hold` is set. */
function gated(count = 1) {
  const gate = { hold: false, open: () => {} };
  const handle = async (req: Seen) => {
    if (req.method === "POST" && gate.hold) await new Promise<void>((r) => { gate.open = r; });
    return jobs(count)(req);
  };
  return { gate, handle };
}

/** Every visible control of the options bar lies inside it, clear of its rounded ends; returns their boxes. */
async function insideBar(page: Page): Promise<Array<{ name: string; x: number; y: number; width: number; height: number }>> {
  const ed = shadow(page);
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  const bar = (await ed.locator(".bar.ctx").boundingBox())!;
  const out = [];
  for (const el of await ed.locator(".ai-bar button, .ai-bar .ai-fee").all()) {
    const b = await el.boundingBox();
    if (!b || !b.width || !(await el.isVisible())) continue;
    const name = (await el.getAttribute("aria-label")) ?? (await el.textContent()) ?? "";
    // The bar is a capsule: a control must clear its round ends by a few pixels.
    expect(b.x, name).toBeGreaterThanOrEqual(bar.x + 4);
    expect(b.x + b.width, name).toBeLessThanOrEqual(bar.x + bar.width - 4);
    expect(b.y, name).toBeGreaterThanOrEqual(bar.y - 0.5);
    expect(b.y + b.height, name).toBeLessThanOrEqual(bar.y + bar.height + 0.5);
    out.push({ name, ...b });
  }
  return out;
}

test.describe("Generate round 6 QA: small embeds (touch)", () => {
  test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  for (const [width, height] of [[280, 480], [320, 560], [375, 812]] as const) {
    test(`at ${width}×${height} nothing in the bar clips while it runs or with two results; results are 44 px targets (H1, H2, M1, D9)`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const { gate, handle } = gated();
      await start(page, handle);
      const ed = shadow(page);
      await generate(page, "a red apple");
      await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
      gate.hold = true;
      await ed.getByRole("button", { name: /^Try again/ }).click();
      await expect.poll(() => phase(page)).toBe("running");
      const running = await insideBar(page);
      expect(running.map((c) => c.name)).toContain("Stop");
      gate.open();
      await expect.poll(() => phase(page)).toBe("results");
      const results = await insideBar(page);
      // No ‹ ›: the count opens the sheet; Discard is never a × (it reads as Deselect). The words come back from
      // "Change the words" (M4); under 340 px it takes Before's place (holding the count shows the picture before).
      const before = width >= 340 ? ["Before"] : [];
      expect(results.map((c) => c.name.trim())).toEqual(["Change the words", expect.stringMatching(/^Result 2 of 2/), ...before, expect.stringMatching(/^Try again/), "Discard", "Keep"]);
      for (const c of results) expect(Math.min(c.width, c.height), c.name).toBeGreaterThanOrEqual(44);
      if (width >= 320) await expect(ed.getByRole("button", { name: "Discard" })).toContainText("Discard");
    });
  }
});

test.describe("Generate round 6 QA: rewording on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  test("with results the words come back for another try, and the paid results stay (M4)", async ({ page }) => {
    const seen = await start(page);
    const ed = shadow(page);
    await generate(page, "a red apple");
    await ed.getByRole("button", { name: /^Try again/ }).tap();
    await expect(ed.locator(".ai-count")).toHaveText("2/2");
    await expect(prompt(page)).toBeHidden();
    // Leaving the words unsent goes back to the results.
    await ed.getByRole("button", { name: "Change the words" }).tap();
    await expect(prompt(page)).toBeVisible();
    await expect(prompt(page)).toBeFocused();
    await prompt(page).evaluate((el) => (el as HTMLElement).blur());
    await expect(prompt(page)).toBeHidden();
    await expect(ed.locator(".ai-count")).toHaveText("2/2");
    // A reworded try adds to them.
    await ed.getByRole("button", { name: "Change the words" }).tap();
    await prompt(page).fill("a green apple");
    const before = generations(seen).length;
    await ed.locator(".ai-go").tap();
    await expect(ed.locator(".ai-count")).toHaveText("3/3");
    expect(generations(seen).length).toBe(before + 1);
    expect(generations(seen).at(-1)!.body).toContain("a green apple");
  });
});

test.describe("Generate round 6 QA: phone targets", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  test("every control in the ▾ popover is a 44 px target on a phone (M1)", async ({ page }) => {
    await start(page);
    const ed = shadow(page);
    await ed.getByRole("button", { name: "Tool options" }).first().click();
    const pop = ed.locator(".ai-pop");
    await expect(pop).toBeVisible();
    const more = ed.getByRole("button", { name: "More" });
    if ((await more.count()) && (await more.getAttribute("aria-expanded")) !== "true") await more.click();
    // The popover's opening animation is over.
    await page.waitForTimeout(500);
    const small: string[] = [];
    for (const el of await pop.locator("button, select, input, [role=radio], a").all()) {
      if (!(await el.isVisible())) continue;
      const r = (await el.boundingBox())!;
      if (Math.min(r.width, r.height) < 43.5) small.push(`${(await el.getAttribute("aria-label")) ?? (await el.textContent())?.trim()} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    expect(small).toEqual([]);
  });
});

test.describe("Generate round 6 QA: phone results", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  test("a sheet the person opened stays open when the next result arrives (M3)", async ({ page }) => {
    const { gate, handle } = gated();
    await start(page, handle);
    const ed = shadow(page);
    await generate(page, "a red apple");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await ed.getByRole("button", { name: /^Try again/ }).click();
    await expect(ed.locator(".ai-count")).toBeVisible();
    await ed.locator(".ai-count").click();
    const sheet = ed.locator(".ai-strip.ai-sheet");
    await expect(sheet.locator(".ai-thumb")).toHaveCount(2);
    gate.hold = true;
    await ed.getByRole("button", { name: /^Try again/ }).click();
    await expect.poll(() => phase(page)).toBe("running");
    await expect(sheet.locator(".ai-pending")).toHaveCount(1);
    gate.open();
    await expect.poll(() => phase(page)).toBe("results");
    await expect(sheet.locator(".ai-thumb")).toHaveCount(3);
  });

  for (const [count, size] of [[2, 32], [24, 32], [2, 64]] as const) {
    test(`a sheet of ${count} on a ${size}² drawing sits in empty canvas, as wide as its results, and the zoom stays (M5)`, async ({ page }) => {
      await start(page, jobs(count));
      const ed = shadow(page);
      if (size !== 32) {
        await page.evaluate((s) => (document.querySelector("pixiful-editor") as unknown as { newDocument(w: number, h: number): Promise<void> }).newDocument(s, s), size);
      }
      await ed.getByRole("button", { name: "Tool options" }).first().tap();
      await ed.getByRole("radio", { name: "Best", exact: true }).tap();
      await page.keyboard.press("Escape");
      await generate(page, "a red apple");
      await expect(ed.locator(".ai-count")).toBeVisible();
      const view = await canvas(page).getAttribute("data-view");
      await ed.locator(".ai-count").tap();
      const sheet = ed.locator(".ai-strip.ai-sheet");
      await expect(sheet.locator(".ai-thumb")).toHaveCount(count);
      await page.waitForTimeout(300);
      const s = (await sheet.boundingBox())!;
      const top = await docToClient(page, -0.5, -0.5), bottom = await docToClient(page, size - 0.5, size - 0.5);
      // Clear of the whole drawing (a new picture fills it).
      expect(s.y >= bottom.y - 0.5 || s.y + s.height <= top.y + 0.5, JSON.stringify({ s, top, bottom })).toBe(true);
      expect(await canvas(page).getAttribute("data-view")).toBe(view);
      // As wide as its results, centered.
      const thumbs = await sheet.locator(".ai-thumb").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().right));
      expect(s.x + s.width - Math.max(...thumbs)).toBeLessThanOrEqual(12);
      expect(Math.abs(s.x + s.width / 2 - 375 / 2)).toBeLessThanOrEqual(2);
    });
  }
});

test.describe("Generate round 6 QA: must fix", () => {
  test("after setup the canvas has focus, so a tool letter picks a tool; one Esc closes the list and leaves the field (D2, F6)", async ({ page }) => {
    const seen = await start(page);
    await expect(canvas(page)).toBeFocused();
    await page.keyboard.press("b");
    await expect(rail(page, "pencil")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("p");
    // / opens the field and its Try one list; one Esc closes the list and returns to the canvas.
    await page.keyboard.press("/");
    await expect(prompt(page)).toBeFocused();
    await expect(shadow(page).locator(".ai-suggest")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(shadow(page).locator(".ai-suggest")).toHaveCount(0);
    await expect(canvas(page)).toBeFocused();
    await page.keyboard.press("b");
    await expect(rail(page, "pencil")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("p");
    await expect(prompt(page)).toHaveValue("");
    expect(generations(seen)).toHaveLength(0);
  });

  test("Esc never discards paid results; Delete does, and Ctrl+Z brings them back (F4)", async ({ page }) => {
    await start(page);
    const ed = shadow(page);
    await generate(page, "a red square");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await ed.getByRole("button", { name: "Try again" }).click();
    await expect.poll(() => phase(page)).toBe("results");
    await expect(ed.locator(".ai-strip .ai-thumb")).toHaveCount(2);
    // Focus on a bar button (as after a click on the count or Try again), then Esc: nothing is thrown away.
    await ed.getByRole("button", { name: "Try again" }).focus();
    await page.keyboard.press("Escape");
    await canvas(page).focus();
    await page.keyboard.press("Escape");
    expect(await phase(page)).toBe("results");
    await expect(ed.locator(".ai-strip .ai-thumb")).toHaveCount(2);
    await page.keyboard.press("Delete");
    await expect.poll(() => phase(page)).toBe("idle");
    await page.keyboard.press("Control+z");
    await expect.poll(() => phase(page)).toBe("results");
    await expect(ed.locator(".ai-strip .ai-thumb")).toHaveCount(2);
    // The Discard button too, and Undo from the toolbar's route (Ctrl+Z) again.
    await ed.getByRole("button", { name: "Discard" }).click();
    await expect.poll(() => phase(page)).toBe("idle");
    await canvas(page).focus();
    await page.keyboard.press("Control+z");
    await expect.poll(() => phase(page)).toBe("results");
  });

  test("an empty (fully transparent) result is never offered: all empty says so at once, some empty are left out (F2)", async ({ page }) => {
    const blank = pngBase64(32, 32, () => [0, 0, 0, 0]);
    let images = [blank];
    const seen = await start(page, (req) => {
      if (req.method === "POST" && req.path.startsWith("api.pixellab.ai")) return { json: { images: images.map((base64) => ({ type: "base64", base64 })), usage: { usd: 0.008 } } };
      return defaultReply(req);
    });
    const ed = shadow(page);
    await generate(page, "a small blue gem");
    await expect.poll(() => generations(seen).length).toBe(1);
    // Said on arrival, with what it cost and a wording tip; nothing to Keep.
    await expect(ed.locator(".ai-float-text")).toContainText("The result was empty.");
    await expect(ed.locator(".ai-float-text")).toContainText("It cost 1¢.");
    await expect(ed.getByRole("button", { name: "Keep" })).toHaveCount(0);
    expect(await phase(page)).toBe("idle");
    // Two back, one empty: only the drawn one is offered.
    images = [blank, sprite(32, 32)];
    await prompt(page).fill("a small red gem");
    await prompt(page).press("Enter");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await expect(ed.locator(".ai-strip")).toHaveCount(0);
    await expect(ed.locator(".ai-float")).toBeHidden();
  });

  test("Keep as a new layer opens no panel and moves nothing; a toast offers Show (D1)", async ({ page }) => {
    await start(page);
    const ed = shadow(page);
    await art(page);
    const view = () => canvas(page).getAttribute("data-view");
    // A box edit keeps its result as a new layer above the art.
    await dragBox(page, [14, 2], [28, 14]);
    await generate(page, "a small red hat");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    const zoom = await view();
    const bar = await ed.locator(".bar.ctx").boundingBox();
    await ed.getByRole("button", { name: "Keep" }).click();
    await expect.poll(async () => (await project(page)).layers).toBe(2);
    const toast = ed.locator(".ai-offer");
    await expect(toast).toContainText("Added as a new layer");
    await page.waitForTimeout(300);
    await expect(ed.locator(".layer").first()).toBeHidden();
    expect(await view()).toBe(zoom);
    expect(await ed.locator(".bar.ctx").boundingBox()).toEqual(bar);
    await toast.getByRole("button", { name: "Show" }).click();
    await expect(ed.locator(".layer").first()).toBeVisible();
  });

  for (const [width, height] of [[1920, 1080], [1280, 800], [1024, 768]] as const) {
    test(`at ${width}×${height} the result strip sits 12 px beside the art and never covers Layers or another panel (F1, D4)`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await start(page, jobs(1));
      const ed = shadow(page);
      await ed.getByRole("button", { name: "Layers", exact: true }).click();
      const layers = ed.getByRole("complementary", { name: "Layers" });
      await expect(layers).toBeVisible();
      await generate(page, "a red square");
      await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
      await ed.getByRole("button", { name: "Try again" }).click();
      const strip = ed.locator(".ai-strip");
      await expect(strip.locator(".ai-thumb")).toHaveCount(2);
      await page.waitForTimeout(100);
      const s = (await strip.boundingBox())!;
      const hit = (r: { x: number; y: number; width: number; height: number }) => s.x < r.x + r.width && s.x + s.width > r.x && s.y < r.y + r.height && s.y + s.height > r.y;
      for (const el of await ed.locator(".app > .float").all()) {
        const r = await el.boundingBox();
        if (r && r.width && r.height) expect(hit(r), await el.getAttribute("class") ?? "").toBe(false);
      }
      const art = await page.evaluate(() => {
        const c = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
        const [x, y, z, dpr] = c.dataset.view!.split(",").map(Number) as [number, number, number, number];
        const r = c.getBoundingClientRect();
        return { x: r.left + x / dpr, y: r.top + y / dpr, width: (32 * z) / dpr, height: (32 * z) / dpr };
      });
      expect(hit(art)).toBe(false);
      // Beside the art, level with its top where Layers leaves room (at 1024 it starts under the panel).
      expect(Math.abs(s.x - (art.x + art.width + 12))).toBeLessThanOrEqual(1);
      if (width > 1024) expect(Math.abs(s.y - art.y)).toBeLessThanOrEqual(1);
    });
  }

  test("a box edit's thumbnails show the box and 2 px around it; a new picture's show the whole canvas (D3)", async ({ page }) => {
    await start(page);
    const ed = shadow(page);
    const sizes = () => ed.locator(".ai-strip .ai-thumb canvas").evaluateAll((list) => list.map((c) => [(c as HTMLCanvasElement).width, (c as HTMLCanvasElement).height]));
    await generate(page, "a red square");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await ed.getByRole("button", { name: "Try again" }).click();
    await expect(ed.locator(".ai-strip .ai-thumb canvas")).toHaveCount(2);
    const whole = await sizes();
    expect(whole[0]![0]).toBeGreaterThan(20);
    await ed.getByRole("button", { name: "Keep" }).click();
    await expect.poll(() => phase(page)).toBe("idle");
    await dragBox(page, [10, 4], [19, 11]);
    await expect(ed.locator(".ai-bar input, .ai-bar textarea").first()).toHaveAttribute("placeholder", /10 × 8/);
    await generate(page, "a small red hat");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await ed.getByRole("button", { name: "Try again" }).click();
    await expect(ed.locator(".ai-strip .ai-thumb canvas")).toHaveCount(2);
    expect(await sizes()).toEqual([[14, 12], [14, 12]]);
  });

  test("on a wide editor the count opens every result as a grid by the bar; Esc closes it back to the count (F3)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page, jobs(64));
    const ed = shadow(page);
    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await ed.getByRole("radio", { name: "Best", exact: true }).click();
    await page.keyboard.press("Escape");
    await generate(page, "a red square");
    const count = ed.locator(".ai-count");
    await expect(count).toBeVisible();
    await expect(count).toHaveAttribute("aria-expanded", "false");
    await count.click();
    await expect(count).toHaveAttribute("aria-expanded", "true");
    const grid = ed.locator(".ai-strip.ai-grid");
    await expect(grid).toBeVisible();
    await expect(grid.locator('[aria-selected="true"]')).toBeFocused();
    // Every result shows at once, inside the grid and the editor.
    const g = (await grid.boundingBox())!;
    expect(g.y + g.height).toBeLessThanOrEqual(800);
    for (const t of await grid.locator(".ai-thumb").all()) {
      const b = (await t.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(g.x);
      expect(b.y + b.height).toBeLessThanOrEqual(g.y + g.height + 0.5);
    }
    await page.keyboard.press("ArrowDown");
    await expect(count).toContainText(/^\d+ of 64/);
    const at = Number((await count.textContent())!.split(" ")[0]);
    expect(at).toBeGreaterThan(2);
    await page.keyboard.press("Escape");
    await expect(grid).toHaveCount(0);
    await expect(count).toBeFocused();
    await expect(count).toHaveAttribute("aria-expanded", "false");
    expect(await phase(page)).toBe("results");
  });

  test("16 or more results take two columns beside the art (F1, D4)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page, jobs(16));
    const ed = shadow(page);
    // The Pro model answers a small canvas with many results.
    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await ed.locator(".ai-pop").getByText("Best", { exact: true }).click();
    await page.keyboard.press("Escape");
    await generate(page, "a cat");
    const strip = ed.locator(".ai-strip");
    await expect(strip.locator(".ai-thumb")).toHaveCount(16);
    await expect(strip).toHaveClass(/ai-col2/);
    const xs = new Set(await strip.locator(".ai-thumb").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().left))));
    expect(xs.size).toBe(2);
  });
});

test.describe("Generate round 6 QA: the canvas tag and the working box", () => {
  /** How many canvas pixels are the (default, blue) accent: the working box's ants; the art here is black and the paper gray. */
  const accentPixels = (page: Page) => page.evaluate(async () => {
    const c = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    // As the page composites it, whatever the render backend.
    const read = (c as unknown as Record<symbol, (x: number, y: number, w: number, h: number) => Uint8ClampedArray | Promise<Uint8ClampedArray>>)[Symbol.for("pixiful.readScreen")]!;
    const d = await read(0, 0, c.width, c.height);
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 2]! - d[i]! > 100) n++;
    return n;
  });

  test("while a box edit runs its outline is accent ants, unlike idle, even under reduced motion (D6)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const { gate, handle } = gated();
    await start(page, handle);
    await art(page);
    await dragBox(page, [14, 2], [28, 14]);
    await page.waitForTimeout(100);
    const idle = await accentPixels(page);
    gate.hold = true;
    await generate(page, "a small red hat");
    await expect.poll(() => phase(page)).toBe("running");
    await page.waitForTimeout(100);
    expect(await accentPixels(page)).toBeGreaterThan(idle + 40);
  });

});

test.describe("Generate round 6 QA: the canvas tag on a small touch embed", () => {
  test.use({ viewport: { width: 280, height: 480 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  test("on a 280 px touch embed the running tag is never wider than the canvas and stays on it (D6, F5)", async ({ page }) => {
    const { gate, handle } = gated();
    await start(page, handle);
    const ed = shadow(page);
    const tag = ed.locator(".ai-tag");
    await art(page);
    await page.clock.install();
    gate.hold = true;
    await generate(page, "a hat");
    await expect.poll(() => phase(page)).toBe("running");
    await page.clock.fastForward(65_000);
    await expect(tag).toHaveText(/taking longer than usual$/);
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    const t = (await tag.boundingBox())!;
    const c = (await canvas(page).boundingBox())!;
    expect(t.x).toBeGreaterThanOrEqual(c.x);
    expect(t.x + t.width).toBeLessThanOrEqual(c.x + c.width);
    expect(t.y).toBeGreaterThanOrEqual(c.y);
    expect(await tag.evaluate((el) => getComputedStyle(el).textOverflow)).toBe("ellipsis");
    gate.open();
  });
});

test.describe("Generate round 6 QA: tooltips", () => {
  test("no tip pops over the canvas after Try again or Stop when the pointer hasn't moved (D7, F10)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const { gate, handle } = gated();
    await start(page, handle);
    const ed = shadow(page);
    const tip = ed.locator(".tip");
    await generate(page, "a red apple");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    gate.hold = true;
    const again = (await ed.getByRole("button", { name: /^Try again/ }).boundingBox())!;
    await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2);
    await page.mouse.down();
    await page.mouse.up();
    await expect.poll(() => phase(page)).toBe("running");
    await page.waitForTimeout(900);
    await expect(tip).toBeHidden();
    gate.open();
    await expect.poll(() => phase(page)).toBe("results");
    await page.waitForTimeout(900);
    await expect(tip).toBeHidden();
    // A real move over a control still shows its tip.
    const keep = (await ed.getByRole("button", { name: "Keep" }).boundingBox())!;
    await page.mouse.move(keep.x + keep.width / 2, keep.y + keep.height / 2, { steps: 4 });
    await expect(tip).toBeVisible();
  });
});

test.describe("Generate round 6 QA: tooltips on touch", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  test("tapping Generate, Try again and Stop never shows a tip (D7)", async ({ page }) => {
    const { gate, handle } = gated();
    await start(page, handle);
    const ed = shadow(page);
    const tip = ed.locator(".tip");
    await prompt(page).tap();
    await prompt(page).fill("a red apple");
    await ed.locator(".ai-go").tap();
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await page.waitForTimeout(700);
    await expect(tip).toBeHidden();
    gate.hold = true;
    await ed.getByRole("button", { name: /^Try again/ }).tap();
    await expect.poll(() => phase(page)).toBe("running");
    await page.waitForTimeout(700);
    await expect(tip).toBeHidden();
    await ed.getByRole("button", { name: "Stop" }).tap();
    await page.waitForTimeout(700);
    await expect(tip).toBeHidden();
    gate.open();
  });
});

test.describe("Generate round 6 QA: long words on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  test("words and the box placeholder that don't fit end in an ellipsis, never mid-letter (M7)", async ({ page }) => {
    const { gate, handle } = gated();
    await start(page, handle);
    const ed = shadow(page);
    const words = ed.locator(".ai-words");
    /** The words over the field: on its box, cut by an ellipsis. */
    const cut = async (text: string) => {
      await expect(words).toBeVisible();
      await expect(words).toHaveText(text);
      const w = (await words.boundingBox())!, f = (await prompt(page).boundingBox())!;
      expect(Math.abs(w.x - f.x) + Math.abs(w.y - f.y) + Math.abs(w.width - f.width)).toBeLessThanOrEqual(1);
      expect(await words.evaluate((el) => [getComputedStyle(el).textOverflow, el.scrollWidth > el.clientWidth])).toEqual(["ellipsis", true]);
    };
    const long = "a tiny knight in silver armor holding a glowing blue sword, side view, with a red cape";
    await prompt(page).tap();
    await prompt(page).fill(long);
    // Typing shows the field itself.
    await expect(words).toBeHidden();
    gate.hold = true;
    await ed.locator(".ai-go").tap();
    await expect.poll(() => phase(page)).toBe("running");
    await cut(long);
    gate.open();
    await expect.poll(() => phase(page)).toBe("results");
    await cut(long);
    await ed.getByRole("button", { name: "Discard" }).tap();
    await prompt(page).fill("");
    await canvas(page).focus();
    await dragBox(page, [3, 3], [24, 20]);
    await expect(prompt(page)).toHaveAttribute("placeholder", /\(22 × 18\)/);
    await cut((await prompt(page).getAttribute("placeholder"))!);
  });
});

/** Tool options ▾ › More › Clean up (no words), then Generate. */
async function cleanUp(page: Page): Promise<void> {
  const ed = shadow(page);
  await ed.getByRole("button", { name: "Tool options" }).first().click();
  const more = ed.getByRole("button", { name: "More" });
  if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
  const now = ed.locator(".options-pop [data-now]").filter({ has: page.locator('text="Clean up"') });
  if (await now.count()) return now.click();
  await ed.getByRole("radio", { name: /^Clean up…?$/ }).click();
  if (await ed.locator(".options-pop").count()) await page.keyboard.press("Escape");
  await expect(ed.locator(".options-pop")).toHaveCount(0);
  await ed.locator(".ai-go").click();
}

test.describe("Generate round 6 QA: an action's results", () => {
  test("keep the action's name, with the controls at the bar's end as in the idle bar (F7)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page);
    const ed = shadow(page);
    await art(page);
    const idleGo = (await ed.locator(".bar.ctx .ai-go").boundingBox())!;
    await cleanUp(page);
    const keep = ed.getByRole("button", { name: "Keep" });
    await expect(keep).toBeVisible();
    await expect(ed.getByRole("group", { name: "Action: Clean up" })).toBeVisible();
    // No × to clear it mid-results: Discard does that.
    await expect(ed.getByRole("button", { name: "Clear Clean up" })).toBeHidden();
    const k = (await keep.boundingBox())!;
    expect(Math.abs(k.x + k.width - (idleGo.x + idleGo.width))).toBeLessThanOrEqual(2);
    await insideBar(page);
  });
});

test.describe("Generate round 6 QA: an action's results on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  test("keep the action's name and fit the bar (F7)", async ({ page }) => {
    await start(page);
    const ed = shadow(page);
    await art(page);
    await cleanUp(page);
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await expect(ed.getByRole("group", { name: "Action: Clean up" })).toBeVisible();
    await expect(ed.getByRole("button", { name: "Change the words" })).toBeHidden();
    await insideBar(page);
  });
});

test.describe("Generate round 6 QA: what a run cost", () => {
  test("Keep and Try again say what this one cost and what another costs, with no dot at a line's end (D10)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page);
    const ed = shadow(page);
    const tip = ed.locator(".tip");
    await generate(page, "a red apple");
    const keep = ed.getByRole("button", { name: "Keep" });
    await expect(keep).toBeVisible();
    const line = /^This one: 0\.6¢ · Again: ≈ 1–2¢$/;
    await keep.hover();
    await expect.poll(() => tip.locator(".tip-about").textContent().catch(() => "")).toMatch(line);
    await page.mouse.move(5, 400);
    await expect(tip).toBeHidden();
    await ed.getByRole("button", { name: /^Try again/ }).hover();
    await expect.poll(() => tip.locator(".tip-about").textContent().catch(() => "")).toMatch(line);
  });
});

/** How far the price's own text starts past the field's end. */
async function feeGap(page: Page): Promise<number> {
  const field = (await prompt(page).boundingBox())!;
  const left = await shadow(page).locator(".bar.ctx .ai-fee").evaluate((el) => {
    const r = document.createRange();
    r.selectNodeContents(el.firstChild!);
    return r.getBoundingClientRect().left;
  });
  return left - (field.x + field.width);
}

test.describe("Generate round 6 QA: the model's name and the price", () => {
  test('"PixelLab · Fast" is evenly spaced and the price keeps clear of the field (D8)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page);
    const ed = shadow(page);
    expect(await feeGap(page)).toBeGreaterThanOrEqual(6);
    // The name's words sit together: the room another tier's name holds goes after them.
    const gap = await ed.locator(".bar.ctx .ai-chip .dropdown-content").evaluate((el) => {
      const r = document.createRange();
      r.selectNodeContents(el.querySelector(".ai-w1")!.firstChild!);
      const w1 = r.getBoundingClientRect().right;
      r.selectNodeContents(el.querySelector(".ai-wr")!.firstChild!);
      return r.getBoundingClientRect().left - w1;
    });
    expect(gap).toBeLessThanOrEqual(1);
  });
});

test.describe("Generate round 6 QA: the price on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  test("the price keeps clear of the field (D8)", async ({ page }) => {
    await start(page);
    expect(await feeGap(page)).toBeGreaterThanOrEqual(6);
  });
});

test.describe("Generate round 6 QA: a long paste", () => {
  test("shows whole lines only, keeps the caret in view and says when it was cut at 1,000 characters (F8)", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page);
    const ed = shadow(page);
    const field = prompt(page);
    await field.click();
    const words = Array.from({ length: 120 }, (_, i) => `word${i}`).join(" ");
    await page.evaluate((t) => navigator.clipboard.writeText(t), words + " " + words);
    await page.keyboard.press("ControlOrMeta+v");
    await expect(field).toHaveAttribute("data-scroll", "");
    expect((await field.inputValue()).length).toBe(1000);
    await expect(ed.locator(".feedback")).toContainText("cut at 1,000 characters");
    const m = await field.evaluate((el: HTMLTextAreaElement) => ({ client: el.clientHeight, top: el.scrollTop, height: el.scrollHeight, pad: getComputedStyle(el).paddingTop }));
    // Exactly three lines in view: nothing of a fourth.
    expect(m.pad).toBe("0px");
    expect(m.client).toBe(60);
    // The caret, at the end, is in view.
    expect(m.top + m.client).toBeGreaterThanOrEqual(m.height - 1);
  });
});

test.describe("Generate round 6 QA: asking for words", () => {
  test('"Describe what you want first." goes once the person types or leaves the field, and the shake ends (low)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page);
    const ed = shadow(page);
    const field = prompt(page);
    const ask = "Describe what you want first.";
    await ed.locator(".bar.ctx .ai-go").click();
    await expect(field).toHaveAttribute("placeholder", ask);
    await expect(field).toHaveClass(/ai-shake/);
    await page.waitForTimeout(500);
    await expect(field).not.toHaveClass(/ai-shake/);
    await page.keyboard.type("a");
    await expect(field).not.toHaveAttribute("placeholder", ask);
    await field.fill("");
    await ed.locator(".bar.ctx .ai-go").click();
    await expect(field).toHaveAttribute("placeholder", ask);
    await page.keyboard.press("Escape");
    await expect(field).not.toBeFocused();
    await expect(field).not.toHaveAttribute("placeholder", ask);
  });
});

test.describe("Generate round 6 QA: polish", () => {
  test("the Try one list is as wide as its rows, not the field; in forced colors the field keeps an edge (F13, low)", async ({ page }) => {
    // Wide enough that the field clears 500px beside the top-right bars on any platform's fonts.
    await page.setViewportSize({ width: 1440, height: 800 });
    await start(page);
    const ed = shadow(page);
    await prompt(page).click();
    const list = ed.locator(".ai-suggest");
    await expect(list).toBeVisible();
    const l = (await list.boundingBox())!, f = (await prompt(page).boundingBox())!;
    expect(f.width).toBeGreaterThan(500);
    expect(l.width).toBeLessThan(f.width * 0.75);
    await page.emulateMedia({ forcedColors: "active" });
    expect(await prompt(page).evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("1px");
  });

  test("the current thumbnail's ring is an outline clear of its art (low)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page);
    const ed = shadow(page);
    await generate(page, "a red apple");
    await ed.getByRole("button", { name: "Try again" }).click();
    // The second result rebuilds the strip: measure after it lands, not a thumbnail it replaces.
    await expect(ed.locator(".ai-strip .ai-thumb:not(.ai-pending)")).toHaveCount(2);
    const cur = ed.locator('.ai-strip .ai-thumb[aria-selected="true"]');
    await expect(cur).toBeVisible();
    expect(await cur.evaluate((el) => [getComputedStyle(el).outlineStyle, getComputedStyle(el).outlineWidth, getComputedStyle(el).paddingTop])).toEqual(["solid", "2px", "4px"]);
  });
});
