/**
 * Round 6 of the Generate tool (docs/research/ai/ux-decision.md, round 6 rulings): the Stop guard,
 * keyboard focus, results kept on screen through a re-run, Undo of Keep, the wider and growing
 * prompt, the canvas tag and the polish items. Every provider request is mocked (ai-helpers.ts).
 */
import { expect, test, type Page } from "@playwright/test";
import { defaultReply, generate, mockProviders, prompt, setUpKey, sprite, type Seen } from "./ai-helpers.js";
import { docToClient, drawLine, openApp, shadow } from "./helpers.js";

test.use({ serviceWorkers: "block" });
test.skip(({ browserName }) => browserName !== "chromium", "mocked network flows run once");

const KEY = "pl-test-KEYMARKER-1234";
const generations = (seen: Seen[]) => seen.filter((s) => s.method === "POST");

/** PixelLab's jobs (Pro, layer edits) answered at once with `count` results; the rest as by default. */
const jobs = (count = 1) => (req: Seen) => {
  if (/\/(generate-image-v2|edit-image-pixen)$/.test(req.path)) return { json: { background_job_id: "job-1" } };
  if (req.path.endsWith("/background-jobs/job-1")) {
    return { json: { status: "completed", last_response: { images: Array.from({ length: count }, () => ({ type: "base64", base64: sprite(32, 32) })) } } };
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

/** Tool options ▾ › More › an action with words, armed (not run). */
async function arm(page: Page, name: string): Promise<void> {
  const ed = shadow(page);
  await ed.getByRole("button", { name: "Tool options" }).first().click();
  const more = ed.getByRole("button", { name: "More" });
  if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
  await ed.getByRole("radio", { name: new RegExp(`^${name}…?$`) }).click();
  if (await ed.locator(".options-pop").count()) await page.keyboard.press("Escape");
  await expect(ed.getByRole("group", { name: `Action: ${name}` })).toBeVisible();
}

const canvas = (page: Page) => shadow(page).locator(".stage canvas");
const view = (page: Page) => canvas(page).getAttribute("data-view");

/** The stage canvas's pixel over document pixel (x, y), as drawn (the preview included). */
async function shown(page: Page, x: number, y: number): Promise<number[]> {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  return page.evaluate(([px, py]: [number, number]) => {
    const c = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    const [panX, panY, zoom] = c.dataset.view!.split(",").map(Number) as [number, number, number];
    return [...c.getContext("2d")!.getImageData(Math.floor(panX + (px + 0.5) * zoom), Math.floor(panY + (py + 0.5) * zoom), 1, 1).data];
  }, [x, y] as [number, number]);
}

/** A provider whose POSTs wait for `gate.open()` once `gate.hold` is set. */
function gated() {
  const gate = { hold: false, open: () => {} };
  const handle = async (req: Seen) => {
    if (req.method === "POST" && gate.hold) await new Promise<void>((r) => { gate.open = r; });
    return jobs()(req);
  };
  return { gate, handle };
}
const phase = (page: Page) => shadow(page).locator(".ai-bar").getAttribute("data-phase");

test.describe("Generate round 6: bugs", () => {
  test("a double click on Generate starts one run; Stop works after its first 600 ms (A1)", async ({ page }) => {
    let release = () => {};
    const seen = await start(page, async (req) => {
      if (req.method === "POST") await new Promise<void>((r) => { release = r; setTimeout(r, 4000); });
      return defaultReply(req);
    });
    await prompt(page).fill("a gem");
    await shadow(page).locator(".ai-go").dblclick();
    await expect.poll(() => phase(page)).toBe("running");
    await page.waitForTimeout(1000);
    // The second press of the double click landed on Stop and did nothing: still running, one request.
    expect(await phase(page)).toBe("running");
    expect(generations(seen)).toHaveLength(1);
    await shadow(page).getByRole("button", { name: "Stop" }).click();
    await expect.poll(() => phase(page)).toBe("idle");
    release();
    expect(generations(seen)).toHaveLength(1);
  });

  test("P then a tool letter picks that tool and types nothing; Esc in the prompt returns to the canvas (A2)", async ({ page }) => {
    const seen = await start(page);
    const ed = shadow(page);
    const rail = (tool: string) => ed.locator(`.rail [data-tool="${tool}"]`);
    await canvas(page).focus();
    await page.keyboard.press("b");
    await page.keyboard.press("p");
    await expect(rail("generate")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("b");
    await expect(rail("pencil")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("p");
    await expect(rail("generate")).toHaveAttribute("aria-pressed", "true");
    await expect(prompt(page)).toHaveValue("");
    // Into the field on purpose, then Esc: focus is on the canvas inside the editor, not the page.
    await page.keyboard.press("Enter");
    await page.keyboard.type("a gem");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(canvas(page)).toBeFocused();
    expect(await page.evaluate(() => document.activeElement?.tagName.toLowerCase())).toBe("pixiful-editor");
    await page.keyboard.press("b");
    await expect(rail("pencil")).toHaveAttribute("aria-pressed", "true");
    expect(generations(seen)).toHaveLength(0);
  });

  test("a re-run keeps the shown result and the strip, with one pending thumbnail, and the zoom never changes (A3)", async ({ page }) => {
    const { gate, handle } = gated();
    await start(page, handle);
    const ed = shadow(page);
    const zoom = await view(page);
    await generate(page, "a red square");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    const result = await shown(page, 16, 16);
    expect(result[3]).toBe(255);
    expect(await view(page)).toBe(zoom);
    gate.hold = true;
    await ed.locator(".ai-again").click();
    await expect.poll(() => phase(page)).toBe("running");
    // While it works: the result is still drawn, the strip shows it and one pending thumbnail.
    expect(await shown(page, 16, 16)).toEqual(result);
    const strip = ed.locator(".ai-strip");
    await expect(strip.locator(".ai-thumb")).toHaveCount(2);
    await expect(strip.locator(".ai-pending")).toHaveCount(1);
    expect(await view(page)).toBe(zoom);
    gate.open();
    await expect.poll(() => phase(page)).toBe("results");
    await expect(strip.locator(".ai-thumb")).toHaveCount(2);
    await expect(strip.locator(".ai-pending")).toHaveCount(0);
    expect(await view(page)).toBe(zoom);
    // The strip sits clear of the drawing.
    const art = await page.evaluate(() => {
      const c = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
      const [panX, panY, z] = c.dataset.view!.split(",").map(Number) as [number, number, number];
      const r = c.getBoundingClientRect(), k = r.width / c.width;
      return { x: r.left + panX * k, y: r.top + panY * k, width: 32 * z * k, height: 32 * z * k };
    });
    const b = (await strip.boundingBox())!;
    expect(b.x >= art.x + art.width || b.x + b.width <= art.x || b.y >= art.y + art.height || b.y + b.height <= art.y).toBe(true);
    await ed.getByRole("button", { name: "Keep" }).click();
    await expect(strip).toHaveCount(0);
    expect(await view(page)).toBe(zoom);
  });

  test("Keep leaves the words; Undo of Keep brings the results back and Redo takes them away (A4)", async ({ page }) => {
    await start(page);
    const ed = shadow(page);
    await generate(page, "a red square");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await ed.locator(".ai-again").click();
    await expect(ed.locator(".ai-strip .ai-thumb")).toHaveCount(2);
    await ed.getByRole("button", { name: "Keep" }).click();
    await expect(ed.getByRole("button", { name: "Keep" })).toHaveCount(0);
    await expect(prompt(page)).toHaveValue("a red square");
    await expect(canvas(page)).toBeFocused();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await expect(ed.locator(".ai-strip .ai-thumb")).toHaveCount(2);
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(ed.getByRole("button", { name: "Keep" })).toHaveCount(0);
    // Another step after the Keep: its results are gone for good.
    await page.keyboard.press("ControlOrMeta+z");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await ed.getByRole("button", { name: "Keep" }).click();
    await page.keyboard.press("b");
    await drawLine(page, [1, 1], [3, 1]);
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("p");
    await expect(ed.getByRole("button", { name: "Keep" })).toHaveCount(0);
  });

  test("the \"AI result ready\" offer goes once Generate is back (A4)", async ({ page }) => {
    const { gate, handle } = gated();
    await start(page, handle);
    const ed = shadow(page);
    gate.hold = true;
    await generate(page, "a gem");
    await expect.poll(() => phase(page)).toBe("running");
    await canvas(page).focus();
    await page.keyboard.press("b");
    gate.open();
    const offer = ed.locator(".ai-offer").filter({ hasText: "AI result ready" });
    await expect(offer).toBeVisible();
    await page.keyboard.press("p");
    await expect(offer).toBeHidden();
    await ed.getByRole("button", { name: "Keep" }).click();
    await expect(offer).toBeHidden();
  });
});

test.describe("Generate round 6: the prompt", () => {
  test("the field takes the bar's free width at every size, with no overflow; Deselect is the bar's last control (B5)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page);
    const ed = shadow(page);
    const fits = async () => {
      expect(await ed.locator(".ai-bar").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      expect(await ed.locator(".bar.ctx").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      // Clear of the top groups on either side.
      const c = (await ed.locator(".bar.ctx").boundingBox())!;
      for (const side of [".bar.lead", ".bar.quick-actions"]) {
        const b = (await ed.locator(side).boundingBox())!;
        expect(c.x >= b.x + b.width || c.x + c.width <= b.x || c.y >= b.y + b.height).toBe(true);
      }
    };
    const width = async () => (await prompt(page).boundingBox())!.width;
    await fits();
    const at1280 = await width();
    expect(at1280).toBeGreaterThan(339);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect.poll(width).toBeGreaterThan(at1280);
    await fits();
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect.poll(width).toBeGreaterThanOrEqual(239);
    await fits();
    // An armed action reads in full at 1280, and with a box the Deselect × comes last.
    await page.setViewportSize({ width: 1280, height: 800 });
    await art(page);
    await arm(page, "Draw in this style");
    await dragBox(page, [4, 4], [20, 18]);
    const cut = await ed.locator(".ai-act > span").evaluate((el) => [...el.children].some((c) => c.scrollWidth > c.clientWidth + 1));
    expect(cut).toBe(false);
    const last = await ed.locator(".ai-rest").evaluate((el) => (el.lastElementChild as HTMLElement).getAttribute("aria-label"));
    expect(last).toBe("Deselect");
    await fits();
  });

  test("the focused prompt grows to three lines over the canvas, then scrolls; one line otherwise (B6)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const seen = await start(page);
    const ed = shadow(page);
    const field = prompt(page);
    const bar = ed.locator(".bar.ctx");
    const barHeight = (await bar.boundingBox())!.height;
    const one = (await field.boundingBox())!.height;
    const height = async () => (await field.boundingBox())!.height;
    await field.click();
    await field.fill("a tiny knight in silver armor holding a glowing blue sword, side view, with a red cape, standing on a small grassy hill");
    await expect.poll(height).toBeGreaterThan(one + 10);
    const two = await height();
    await field.fill("a tiny knight in silver armor holding a glowing blue sword, side view, with a red cape, standing on a small grassy hill ".repeat(4));
    await expect.poll(height).toBeGreaterThan(two);
    const three = await height();
    expect(three).toBeLessThanOrEqual(one + 2 * 20 + 1);
    expect(await field.evaluate((t) => t.scrollHeight > t.clientHeight)).toBe(true);
    // The bar itself keeps its height: the field is drawn over the canvas.
    expect((await bar.boundingBox())!.height).toBe(barHeight);
    // Blur: one line again.
    await canvas(page).focus();
    await expect.poll(height).toBe(one);
    // Pasted lines become one; Enter during IME composition sends nothing; Enter sends.
    await field.click();
    await field.fill("");
    await page.keyboard.insertText("a red\nhat");
    await expect(field).toHaveValue("a red hat");
    await field.evaluate((t) => t.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, composed: true })));
    expect(generations(seen)).toHaveLength(0);
    await page.keyboard.press("Enter");
    await expect.poll(() => phase(page)).toBe("results");
    expect(generations(seen)).toHaveLength(1);
    // With results it never grows.
    await field.click();
    await field.fill("a tiny knight in silver armor holding a glowing blue sword, side view, with a red cape, standing on a hill");
    await expect.poll(height).toBe(one);
    await ed.getByRole("button", { name: "Discard" }).click();
    // ↑ at the start recalls the last words; ↑ in the middle only moves the caret.
    await field.fill("a blue gem");
    await field.press("Home");
    await field.press("ArrowRight");
    await field.press("ArrowUp");
    await expect(field).toHaveValue("a blue gem");
    await field.fill("");
    await field.press("ArrowUp");
    await expect(field).toHaveValue("a red hat");
  });

  test("over a box near the bar the grown prompt keeps to two lines (B6)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page);
    await dragBox(page, [4, 0], [20, 10]);
    const field = prompt(page);
    const one = (await field.boundingBox())!.height;
    await field.click();
    await field.fill("a tiny knight in silver armor holding a glowing blue sword, side view, with a red cape, standing on a small grassy hill ".repeat(4));
    await expect.poll(async () => (await field.boundingBox())!.height).toBeGreaterThan(one);
    expect((await field.boundingBox())!.height).toBeLessThanOrEqual(one + 20 + 1);
  });
});

test.describe("Generate round 6: phones", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  // Checked on an Android phone: the bar docks above the on-screen keyboard, so the prompt grows up
  // as on a desktop, never past the visible page.
  test("on a phone the prompt docks in the bar and grows up within the visible page (B6)", async ({ page }) => {
    await start(page);
    const ed = shadow(page);
    await expect(ed.locator(".bar.ctx")).not.toHaveAttribute("data-launcher", "");
    const field = prompt(page);
    await expect(field).toBeVisible();
    const one = (await field.boundingBox())!;
    await field.tap();
    await field.fill("a tiny knight in silver armor holding a glowing blue sword, side view, with a red cape, standing on a small grassy hill");
    await expect.poll(async () => (await field.boundingBox())!.height).toBeGreaterThan(one.height + 10);
    const grown = (await field.boundingBox())!;
    expect(grown.y + grown.height).toBeCloseTo(one.y + one.height, 0);
    expect(grown.y).toBeGreaterThanOrEqual(0);
  });
});

test.describe("Generate round 6: phone widths", () => {
  test.use({ hasTouch: true, isMobile: true, deviceScaleFactor: 2.25 });

  // Each width a phone browser reports: the bar fills the row but never asks for more (it was folded
  // behind Tool options on a 448 px Android phone, whose 0.5 px border drew thinner than here; no border
  // gives the same inner width).
  for (const width of [360, 393, 412, 430, 448]) {
    test(`at ${width} px the Generate bar is docked, not folded (B6)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 880 });
      await start(page);
      await page.evaluate(() => {
        const root = document.querySelector("pixiful-editor")!.shadowRoot!;
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(".bar.ctx { border-width: 0 !important; }");
        root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
      });
      await page.setViewportSize({ width, height: 879 });
      const ed = shadow(page);
      await expect(ed.locator(".bar.ctx")).not.toHaveAttribute("data-launcher", "");
      await expect(prompt(page)).toBeVisible();
    });
  }
});

test.describe("Generate round 6: progress", () => {
  test("the bar keeps the words and Stop while it runs; the canvas tag names the scope, then the time against the usual (C7, C8, C9)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const { gate, handle } = gated();
    await start(page, handle);
    const ed = shadow(page);
    const tag = ed.locator(".ai-tag");
    // Nothing drawn: a new drawing.
    await expect(tag).toHaveText("New");
    await expect(tag).toHaveAttribute("aria-hidden", "true");
    await expect(prompt(page)).toHaveAttribute("aria-description", "Draws something new");
    await art(page);
    await expect(tag).toHaveText("Layer 1");
    await expect(prompt(page)).toHaveAttribute("aria-description", "Changes Layer 1");
    // An empty layer over the art: the whole picture (the round 6 audit's invisible case).
    await page.keyboard.press("Shift+n");
    await expect(tag).toHaveText("Whole picture");
    await page.keyboard.press("ControlOrMeta+z");
    await canvas(page).focus();
    await dragBox(page, [8, 10], [27, 27]);
    const size = /\((\d+) × (\d+)\)/.exec((await prompt(page).getAttribute("placeholder")) ?? "")!;
    await expect(tag).toHaveText(`${size[1]} × ${size[2]}`);
    await expect(prompt(page)).toHaveAttribute("aria-description", `Changes the box, ${size[1]} by ${size[2]}`);
    // Just above the box's corner, clear of it.
    const boxTop = await docToClient(page, 8, 10);
    let t = (await tag.boundingBox())!;
    expect(t.y + t.height).toBeLessThanOrEqual(boxTop.y);
    expect(await tag.evaluate((el) => el.getAnimations().length)).toBe(0);
    await page.clock.install();
    gate.hold = true;
    await generate(page, "a hat");
    await expect.poll(() => phase(page)).toBe("running");
    // No "Drawing… N s" in the bar: the words stay and the button reads Stop.
    await expect(ed.locator(".ai-bar .ai-status")).toHaveCount(0);
    await expect(prompt(page)).toBeVisible();
    await expect(ed.locator(".ai-stop")).toHaveAccessibleName("Stop");
    await page.clock.fastForward(3000);
    // Against Fast's usual time from live runs (C9), then past its range.
    await expect(tag).toHaveText(new RegExp(`^${size[1]} × ${size[2]} · [34] s · usually ~20 s$`));
    t = (await tag.boundingBox())!;
    expect(t.y + t.height).toBeLessThanOrEqual(boxTop.y);
    await page.clock.fastForward(58_000);
    await expect(tag).toHaveText(new RegExp(`^${size[1]} × ${size[2]} · 1:0[0-9] · taking longer than usual$`));
    gate.open();
    await expect.poll(() => phase(page)).toBe("results");
    // Hidden while the result is judged.
    await expect(tag).toHaveCount(0);
  });

  test("at the canvas's top edge the tag never covers the box: it sits outside it, clear of the bar (C8, round 6 QA D6)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page);
    const ed = shadow(page);
    await dragBox(page, [0, 0], [10, 10]);
    const tag = ed.locator(".ai-tag");
    await expect(tag).toHaveText(/× /);
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    const t = (await tag.boundingBox())!;
    const bar = (await ed.locator(".bar.ctx").boundingBox())!;
    // The box's edges on screen (docToClient gives a cell's center).
    const a = await docToClient(page, -0.5, -0.5), b = await docToClient(page, 10.5, 10.5);
    const over = t.x < b.x - 0.5 && t.x + t.width > a.x + 0.5 && t.y < b.y - 0.5 && t.y + t.height > a.y + 0.5;
    expect(over).toBe(false);
    const overBar = t.x < bar.x + bar.width && t.x + t.width > bar.x && t.y < bar.y + bar.height && t.y + t.height > bar.y;
    expect(overBar).toBe(false);
  });
});

test.describe("Generate round 6: polish", () => {
  /** Tool options ▾ › Model › a model. */
  async function pickModel(page: Page, name: string): Promise<void> {
    const ed = shadow(page);
    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await ed.getByRole("radio", { name, exact: true }).click();
    await page.keyboard.press("Escape");
  }

  for (const [width, height] of [[1280, 800], [1440, 900], [768, 1024]] as const) {
    test(`at ${width}×${height} results past the strip's room show the count and a fade; fewer show neither (D10)`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      let n = 2;
      await start(page, (req) => jobs(n)(req));
      const ed = shadow(page);
      await pickModel(page, "Best");
      await generate(page, "a knight");
      const strip = ed.locator(".ai-strip");
      await expect(strip.locator(".ai-thumb")).toHaveCount(2);
      await expect(ed.locator(".ai-count")).toBeHidden();
      await expect(strip).not.toHaveAttribute("data-after", "");
      // Two columns beside the art hold 18 (round 6 QA, D4): 64 are past any room.
      n = 62;
      await ed.locator(".ai-again").click();
      await expect(strip.locator(".ai-thumb")).toHaveCount(64);
      await expect(ed.locator(".ai-count")).toBeVisible();
      await expect(ed.locator(".ai-count")).toHaveText("3 of 64");
      await expect(strip).toHaveAttribute("data-after", "");
      await ed.getByRole("button", { name: "Previous result" }).click();
      await ed.getByRole("button", { name: "Previous result" }).click();
      await ed.getByRole("button", { name: "Previous result" }).click();
      await expect(ed.locator(".ai-count")).toHaveText("64 of 64");
      await expect(strip).toHaveAttribute("data-before", "");
    });
  }
});

test.describe("Generate round 6: phone polish", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("the run button's glyph differs from the Generate tool's wand (D11)", async ({ page }) => {
    await start(page);
    const ed = shadow(page);
    const go = ed.locator(".ai-bar .ai-go");
    await expect(go.locator("svg")).toBeVisible();
    const tool = await ed.locator('.rail [data-tool="generate"] svg').first().innerHTML();
    expect(await go.locator("svg").innerHTML()).not.toBe(tool);
    expect(Math.min(...Object.values((await go.boundingBox())!).slice(2))).toBeGreaterThanOrEqual(44);
  });
});

test.describe("Generate round 6: one door", () => {
  test("the model's name is a label; the tool's ▾ is the one way to the settings (D12)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page);
    const ed = shadow(page);
    const chip = ed.locator(".ai-chip");
    await expect(chip).toHaveText("PixelLab · Fast", { useInnerText: true });
    expect(await chip.evaluate((el) => el.tagName)).toBe("SPAN");
    await chip.click();
    await expect(ed.locator(".options-pop")).toHaveCount(0);
    await expect(ed.locator('.ai-bar [aria-haspopup]')).toHaveCount(0);
    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await expect(ed.locator(".options-pop")).toBeVisible();
  });
});

test.describe("Generate round 6: legible and calm", () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
    a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

  test("the price reads at label size and color; the empty-prompt hint isn't error red (D12)", async ({ page }) => {
    await start(page);
    const ed = shadow(page);
    const fee = ed.locator(".ai-bar .ai-fee").first();
    await expect(fee).toBeVisible();
    const look = await fee.evaluate((el) => {
      const probe = (v: string) => { const s = document.createElement("span"); s.style.color = `var(${v})`; el.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };
      return { size: parseFloat(getComputedStyle(el).fontSize), color: getComputedStyle(el).color, label: probe("--pixiful-label"), danger: probe("--pixiful-danger") };
    });
    expect(look.size).toBeGreaterThanOrEqual(12);
    expect(look.color).toBe(look.label);
    const field = prompt(page);
    await field.focus();
    await field.press("Enter");
    await expect(field).toHaveClass(/ai-need/);
    expect(await field.evaluate((el) => getComputedStyle(el, "::placeholder").color)).not.toBe(look.danger);
  });

  test("after a failure the tip says Try again, and tips stay off the problem card and the results (D12)", async ({ page }) => {
    let fail = true;
    await start(page, (req) => (fail && req.method === "POST" ? { status: 503, json: { detail: "busy" } } : jobs(2)(req)));
    const ed = shadow(page);
    const tip = ed.locator(".app > .tip");
    const field = prompt(page);
    await field.fill("a gem");
    await field.press("Enter");
    const card = ed.locator(".ai-float");
    await expect(card).toBeVisible();
    const again = ed.locator(".ai-bar .ai-again");
    await expect(again).toHaveClass(/primary/);
    expect(await again.getAttribute("data-tip")).not.toMatch(/same words|settings|again$/i);
    expect((await again.getAttribute("data-tip"))!.split("|")[0]).toBe("Try again");
    // Every control in the bar: its tip, if it shows, leaves the card readable.
    for (const control of await ed.locator(".ai-bar [data-tip]:visible").all()) {
      await control.hover();
      await page.waitForTimeout(700);
      if (await tip.isVisible()) expect(overlaps((await tip.boundingBox())!, (await card.boundingBox())!)).toBe(false);
    }
    fail = false;
    await page.mouse.move(0, 0);
    await again.click();
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await ed.locator(".ai-again").click();
    const strip = ed.locator(".ai-strip");
    await expect(strip.locator(".ai-thumb")).toHaveCount(2);
    for (const control of await ed.locator(".ai-bar [data-tip]:visible").all()) {
      await control.hover();
      await page.waitForTimeout(700);
      if (await tip.isVisible()) expect(overlaps((await tip.boundingBox())!, (await strip.boundingBox())!)).toBe(false);
    }
  });
});
