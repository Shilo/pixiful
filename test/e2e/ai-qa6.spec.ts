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
});
