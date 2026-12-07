/**
 * Progress while Generate works (docs/research/ai/ux-decision.md, progress ruling): Stop's busy arc,
 * the rail's time while away, "Taking longer than usual" said once, PixelLab's picture so far shown
 * faintly in place (never kept), and the running field's words drawn once on a phone. Every provider
 * request is mocked (ai-helpers.ts).
 */
import { expect, test, type Page } from "@playwright/test";
import { defaultReply, generate, mockProviders, pngBase64, prompt, setUpKey, sprite, type Seen } from "./ai-helpers.js";
import { drawLine, openApp, shadow } from "./helpers.js";

test.use({ serviceWorkers: "block" });
test.skip(({ browserName }) => browserName !== "chromium", "mocked network flows run once");

const KEY = "pl-test-KEYMARKER-1234";
/** A blue square on clear: the picture so far, unlike the result's red one. */
const BLUE = pngBase64(32, 32, (x, y) => (x >= 8 && x < 24 && y >= 8 && y < 24 ? [0x30, 0x60, 0xe0, 255] : [0, 0, 0, 0]));

async function start(page: Page, handle: Parameters<typeof mockProviders>[1] = defaultReply): Promise<Seen[]> {
  const seen = await mockProviders(page, handle);
  await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
  await openApp(page);
  await setUpKey(page, "PixelLab", KEY);
  return seen;
}

/** POSTs wait for `gate.open()` once `gate.hold` is set. */
function gated() {
  const gate = { hold: false, open: () => {} };
  const handle = async (req: Seen) => {
    if (req.method === "POST" && gate.hold) await new Promise<void>((r) => { gate.open = r; });
    return defaultReply(req);
  };
  return { gate, handle };
}

/** A layer edit's job: it sends the picture so far on every poll until `job.end` says how it ends. */
function previewJob() {
  const job: { end: "" | "done" | "failed" } = { end: "" };
  const handle = (req: Seen) => {
    if (req.path.endsWith("/edit-image-pixen")) return { json: { background_job_id: "job-1" } };
    if (req.path.endsWith("/background-jobs/job-1")) {
      if (req.method === "DELETE") return { json: {} };
      if (job.end === "failed") return { json: { status: "failed", last_response: { type: "message_done", error: "The worker stopped" } } };
      if (job.end === "done") return { json: { status: "completed", usage: { type: "usd", usd: 0.007 }, last_response: { type: "message_done", image: { type: "base64", base64: sprite(32, 32) } } } };
      return { json: { status: "processing", last_response: { type: "message_progress_image", progress: 0.13, image: { type: "base64", base64: BLUE } } } };
    }
    return defaultReply(req);
  };
  return { job, handle };
}

const canvas = (page: Page) => shadow(page).locator(".stage canvas");
const phase = (page: Page) => shadow(page).locator(".ai-bar").getAttribute("data-phase");

/** Art to change (a layer edit), then back to Generate. */
async function art(page: Page): Promise<void> {
  await canvas(page).focus();
  await page.keyboard.press("b");
  await drawLine(page, [2, 2], [12, 12]);
  await page.keyboard.press("p");
}

/** The stage canvas's pixel over document pixel (x, y), as drawn. */
async function shown(page: Page, x: number, y: number): Promise<number[]> {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  return page.evaluate(([px, py]: [number, number]) => {
    const c = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    const [panX, panY, zoom] = c.dataset.view!.split(",").map(Number) as [number, number, number];
    return [...c.getContext("2d")!.getImageData(Math.floor(panX + (px + 0.5) * zoom), Math.floor(panY + (py + 0.5) * zoom), 1, 1).data];
  }, [x, y] as [number, number]);
}

/** Everything the live region says from now on. */
async function listen(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const live = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".app > [role=status][aria-live]")!;
    const said: string[] = ((window as unknown as { __said: string[] }).__said = []);
    new MutationObserver(() => said.push((live.textContent ?? "").trim())).observe(live, { childList: true, characterData: true, subtree: true });
  });
  return () => page.evaluate(() => (window as unknown as { __said: string[] }).__said);
}

test.describe("Generate progress: Stop and the rail", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("Stop keeps its word and name, with a square in a spinning arc; the arc is still under reduced motion", async ({ page }) => {
    const { gate, handle } = gated();
    await start(page, handle);
    const ed = shadow(page);
    gate.hold = true;
    await generate(page, "a gem");
    await expect.poll(() => phase(page)).toBe("running");
    const stop = ed.locator(".ai-stop");
    await expect(stop).toHaveAccessibleName("Stop");
    await expect(stop.locator(".ai-word")).toHaveText("Stop");
    await expect(stop.locator(".ai-word")).toBeVisible();
    const busy = stop.locator(".ai-busy");
    await expect(busy).toHaveAttribute("aria-hidden", "true");
    expect((await busy.boundingBox())!.width).toBe(16);
    const spinning = () => busy.evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length);
    expect(await spinning()).toBe(1);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect.poll(spinning).toBe(0);
    gate.open();
    await expect.poll(() => phase(page)).toBe("results");
    await expect(ed.locator(".ai-busy")).toHaveCount(0);
  });

  test("away from the tool, the rail's name and tip carry the time it has run; back to plain when it ends", async ({ page }) => {
    const { gate, handle } = gated();
    await start(page, handle);
    const ed = shadow(page);
    const rail = ed.locator('.rail [data-tool="generate"]');
    const tip = (await rail.getAttribute("data-tip"))!;
    await page.clock.install();
    gate.hold = true;
    await generate(page, "a gem");
    await expect.poll(() => phase(page)).toBe("running");
    await expect(rail).toHaveAttribute("aria-label", "Generate (working)");
    await canvas(page).focus();
    await page.keyboard.press("b");
    await page.clock.fastForward(42_000);
    await expect(rail).toHaveAttribute("aria-label", /^Generate \(working, 0:4[2-3]\)$/);
    expect(await rail.getAttribute("data-tip")).toBe(tip.replace(/^[^|]*/, (await rail.getAttribute("aria-label"))!));
    await page.clock.fastForward(20_000);
    await expect(rail).toHaveAttribute("aria-label", /^Generate \(working, 1:0[2-3]\)$/);
    // An open tip follows the rail: the time ticks, then "result ready" (walkthrough shot 45 kept "working").
    await rail.hover();
    await page.clock.fastForward(1_000);
    const shownTip = ed.locator(".tip .tip-name");
    await expect(shownTip).toHaveText(/^Generate \(working, 1:0\d\)$/);
    gate.open();
    await expect(rail).toHaveAttribute("aria-label", "Generate (result ready)");
    await expect(rail).toHaveAttribute("data-tip", tip.replace(/^[^|]*/, "Generate (result ready)"));
    await expect(shownTip).toHaveText("Generate (result ready)");
  });

  test("past the usual time, \"Taking longer than usual\" is said once", async ({ page }) => {
    const { gate, handle } = gated();
    await start(page, handle);
    const said = await listen(page);
    await page.clock.install();
    gate.hold = true;
    await generate(page, "a gem");
    await expect.poll(() => phase(page)).toBe("running");
    // Fast's range ends at 60 s (TIME_HINTS).
    await page.clock.fastForward(50_000);
    expect((await said()).filter((t) => t.startsWith("Taking longer"))).toHaveLength(0);
    await page.clock.fastForward(15_000);
    await expect(shadow(page).locator(".ai-tag")).toHaveText(/taking longer than usual$/);
    await page.clock.fastForward(10_000);
    expect((await said()).filter((t) => t.startsWith("Taking longer"))).toEqual(["Taking longer than usual"]);
    gate.open();
    await expect.poll(() => phase(page)).toBe("results");
  });
});

test.describe("Generate progress: the picture so far", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("PixelLab's mid-run picture shows faintly in place with \"preview\" on the tag; the result replaces it", async ({ page }) => {
    const { job, handle } = previewJob();
    await start(page, handle);
    await art(page);
    const before = await shown(page, 16, 16);
    await generate(page, "make it blue");
    const tag = shadow(page).locator(".ai-tag");
    await expect(tag).toHaveText(/^Layer 1 · \d+ s · preview$/, { timeout: 10_000 });
    expect(await phase(page)).toBe("running");
    const faint = await shown(page, 16, 16);
    expect(faint).not.toEqual(before);
    // Faint: the blue over what is there, not the blue itself; nothing to keep yet.
    expect(faint[2]!).toBeGreaterThan(faint[0]!);
    expect(faint[0]!).toBeGreaterThan(0x30);
    await expect(shadow(page).locator(".ai-keep")).toHaveCount(0);
    job.end = "done";
    await expect.poll(() => phase(page), { timeout: 15_000 }).toBe("results");
    const result = await shown(page, 16, 16);
    expect(result[0]!).toBeGreaterThan(result[2]!);
  });

  test("Stop clears the picture so far", async ({ page }) => {
    const { handle } = previewJob();
    const seen = await start(page, handle);
    await art(page);
    const before = await shown(page, 16, 16);
    await generate(page, "make it blue");
    await expect(shadow(page).locator(".ai-tag")).toHaveText(/· preview$/, { timeout: 10_000 });
    await shadow(page).getByRole("button", { name: "Stop" }).click();
    await expect.poll(() => phase(page)).toBe("idle");
    expect(await shown(page, 16, 16)).toEqual(before);
    await expect.poll(() => seen.some((s) => s.method === "DELETE")).toBe(true);
  });

  test("a failed job clears the picture so far and shows the problem", async ({ page }) => {
    const { job, handle } = previewJob();
    await start(page, handle);
    await art(page);
    const before = await shown(page, 16, 16);
    await generate(page, "make it blue");
    await expect(shadow(page).locator(".ai-tag")).toHaveText(/· preview$/, { timeout: 10_000 });
    job.end = "failed";
    await expect.poll(() => phase(page), { timeout: 15_000 }).toBe("idle");
    await expect(shadow(page).locator(".ai-float-text")).toContainText("The worker stopped");
    expect(await shown(page, 16, 16)).toEqual(before);
  });
});

test.describe("Generate progress: phones", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("Stop is the square in the arc alone, 44 px, named Stop; the running field's words are drawn once", async ({ page }) => {
    const { gate, handle } = gated();
    await start(page, handle);
    const ed = shadow(page);
    gate.hold = true;
    const field = prompt(page);
    await field.tap();
    await field.fill("a tiny knight in silver armor holding a glowing blue sword, side view, with a red cape");
    await page.keyboard.press("Enter");
    await expect.poll(() => phase(page)).toBe("running");
    const stop = ed.locator(".ai-stop");
    await expect(stop).toHaveAccessibleName("Stop");
    await expect(stop.locator(".ai-word")).toBeHidden();
    await expect(stop.locator(".ai-busy")).toBeVisible();
    const box = (await stop.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    // The words show once: the field's own are see-through under the one-line copy (the 375 overlap).
    await expect(ed.locator(".ai-words")).toBeVisible();
    expect(await field.evaluate((el) => getComputedStyle(el).color)).toBe("rgba(0, 0, 0, 0)");
    gate.open();
    await expect.poll(() => phase(page)).toBe("results");
  });
});
