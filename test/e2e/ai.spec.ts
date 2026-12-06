/**
 * The Generate tool end to end (docs/research/ai/ux-decision.md): the off
 * state, setup, the first-send notice, create / box edit / actions / frames,
 * job queue and Stop, other providers, errors, and where keys may and may
 * not go. Every provider request is mocked (ai-helpers.ts).
 */
import { expect, test, type Page } from "@playwright/test";
import { defaultReply, flat, generate, mockProviders, openGenerateRow, project, prompt, PROVIDERS, setUpKey, sprite, type Seen } from "./ai-helpers.js";
import { docToClient, drawLine, openApp, shadow } from "./helpers.js";

test.use({ serviceWorkers: "block" });

const KEY = "pl-test-KEYMARKER-1234";
const generations = (seen: Seen[]) => seen.filter((s) => s.method === "POST");

async function dragBox(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const a = await docToClient(page, ...from);
  const b = await docToClient(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}

/** A drawing to change: a diagonal line and a bar across the bottom. */
async function drawSomething(page: Page): Promise<void> {
  await shadow(page).locator(".stage canvas").focus();
  await page.keyboard.press("b");
  await drawLine(page, [2, 2], [12, 12]);
  await drawLine(page, [1, 28], [30, 28]);
}

test.describe("AI off", () => {
  test("an embed without the ai option shows no row, no tool and makes no provider request", async ({ page }) => {
    const seen = await mockProviders(page);
    await page.route("**/ai-off/index.html", (route) => route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset=utf-8><style>body{margin:0} #box{width:900px;height:640px}</style><div id=box></div>
<script type=module>
import { createPixelEditor } from "/lib/index.js";
window.el = await createPixelEditor(document.querySelector("#box"), { width: 16, height: 16 });
window.ready = true;
</script>`,
    }));
    await page.goto("ai-off/index.html");
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready);
    const ed = shadow(page);
    await expect(ed.locator(".rail")).toBeVisible();
    await expect(ed.locator('[data-tool="generate"]')).toHaveCount(0);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await ed.locator(".doc-btn").click();
    await ed.getByRole("menuitem", { name: "Edit", exact: true }).click();
    await expect(ed.getByRole("menuitem", { name: "Copy" })).toBeVisible();
    await expect(ed.getByRole("menuitem", { name: /Generate/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
    expect(seen).toEqual([]);
  });
});

test.describe("Generate tool", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "mocked network flows run once");

  test("setup from the Edit row: check the key, the tool appears selected, the prompt is focused", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    const ed = shadow(page);
    await expect(ed.locator('[data-tool="generate"]')).toBeHidden();
    // Nothing AI-related is fetched before the person asks for it.
    expect(seen).toEqual([]);
    await openGenerateRow(page);
    const dialog = ed.getByRole("dialog", { name: "AI providers" });
    await expect(dialog.getByRole("radio", { name: /PixelLab/ })).toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: "Remember on this device" })).toBeChecked();
    const input = dialog.locator('input[type="password"]');
    await expect(input).toHaveAttribute("autocomplete", "off");
    await expect(input).toHaveAttribute("spellcheck", "false");
    await setUpKey(page, "PixelLab", KEY);
    expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual(["GET api.pixellab.ai/v2/balance"]);
    expect(seen[0]!.headers.authorization).toBe(`Bearer ${KEY}`);
    await expect(prompt(page)).toBeFocused();
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe what to draw");
    await expect(ed.locator(".toast").getByText("AI is ready. Generate is at the end of your tools (P).")).toBeVisible();
    // The Edit row now selects the tool, and P works from the canvas.
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("b");
    await expect(ed.locator('[data-tool="generate"]')).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("p");
    await expect(ed.locator('[data-tool="generate"]')).toHaveAttribute("aria-pressed", "true");
    // Reopening the dialog shows the saved key masked.
    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await ed.getByRole("button", { name: "AI providers…" }).click();
    await expect(dialog.getByText("Saved · ends in …1234")).toBeVisible();
    await expect(dialog.getByText(KEY)).toHaveCount(0);
    await expect(dialog.getByText("Ready · $24.21 credits")).toBeVisible();
  });

  test("a rejected key keeps the dialog open with a plain message", async ({ page }) => {
    await mockProviders(page, (req) => (req.path.endsWith("/balance") ? { status: 401, json: { detail: "Invalid token" } } : defaultReply(req)));
    await openApp(page);
    await openGenerateRow(page);
    const dialog = shadow(page).getByRole("dialog", { name: "AI providers" });
    await dialog.locator('input[type="password"]').fill(KEY);
    await dialog.getByRole("button", { name: "Check and save" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("That key didn't work with PixelLab.");
    await expect(dialog.getByText("Rejected")).toBeVisible();
    await expect(shadow(page).locator('[data-tool="generate"]')).toBeHidden();
  });

  test("the notice shows once; Cancel sends nothing; create, Keep adds one layer and Undo removes it", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    await prompt(page).fill("a sword");
    await prompt(page).press("Enter");
    const notice = ed.getByRole("dialog", { name: "Send to PixelLab?" });
    await expect(notice).toContainText("api.pixellab.ai");
    await expect(notice).toContainText("Pixiful is not affiliated with PixelLab");
    await notice.getByRole("button", { name: "Cancel" }).click();
    await expect(notice).toBeHidden();
    expect(generations(seen)).toEqual([]);
    await generate(page, "a sword", "send");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await expect(ed.locator(".ai-count")).toBeVisible();
    expect(generations(seen).map((s) => s.path)).toEqual(["api.pixellab.ai/v2/create-image-pixflux"]);
    expect(JSON.parse(generations(seen)[0]!.body)).toMatchObject({ description: "a sword", no_background: true });
    // The preview is not in the document yet.
    expect((await project(page)).layers).toBe(1);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("Enter");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeHidden();
    expect((await project(page)).layers).toBe(2);
    await expect(ed.locator(".layer").filter({ hasText: "Generated: a sword" })).toHaveCount(1);
    const px = await flat(page);
    expect(px.data[(16 * 32 + 16) * 4 + 3]).toBe(255);
    // Second run: no notice this time.
    await generate(page, "a shield");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await expect(ed.getByRole("dialog", { name: /^Send to/ })).toHaveCount(0);
    await ed.getByRole("button", { name: "Discard" }).click();
    expect((await project(page)).layers).toBe(2);
    // Undo from the canvas (in the prompt, Ctrl+Z undoes typing).
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("ControlOrMeta+z");
    expect((await project(page)).layers).toBe(1);
    expect((await flat(page)).data.every((v, i) => i % 4 !== 3 || v === 0)).toBe(true);
  });

  test("a box edit changes only the box: pixels outside stay byte-identical", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    await drawSomething(page);
    const before = await flat(page);
    await setUpKey(page, "PixelLab", KEY);
    await dragBox(page, [14, 4], [22, 12]);
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe what goes in the box");
    await generate(page, "a red hat", "send");
    await shadow(page).getByRole("button", { name: "Keep" }).click();
    expect(generations(seen).map((s) => s.path)).toEqual(["api.pixellab.ai/v2/inpaint"]);
    const after = await flat(page);
    let changed = 0;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const i = (y * 32 + x) * 4;
        const same = [0, 1, 2, 3].every((k) => after.data[i + k] === before.data[i + k]);
        const inside = x >= 14 && x <= 22 && y >= 4 && y <= 12;
        if (!inside) expect(same, `pixel ${x},${y}`).toBe(true);
        else if (!same) changed++;
      }
    }
    expect(changed).toBeGreaterThan(0);
  });

  test("a PixelLab job shows its place in line; Stop cancels it remotely", async ({ page }) => {
    const seen = await mockProviders(page, (req) => {
      if (req.path.endsWith("/generate-image-v2")) return { json: { background_job_id: "job-7" } };
      if (req.path.endsWith("/background-jobs/job-7") && req.method === "GET") return { json: { status: "processing", last_response: { queue_position: 2 } } };
      if (req.method === "DELETE") return { json: {} };
      return defaultReply(req);
    });
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await ed.getByRole("radio", { name: "Pixel art Pro", exact: true }).click();
    await page.keyboard.press("Escape");
    await generate(page, "a knight", "send");
    await expect(ed.locator(".ai-status").getByText(/2nd in line/)).toBeVisible();
    await expect(ed.locator('[data-tool="generate"]')).toHaveAttribute("data-ai-state", "running");
    await ed.getByRole("button", { name: "Stop" }).click();
    await expect(ed.locator(".toast").getByText("Stopped. PixelLab may still bill for this request.")).toBeVisible();
    await expect.poll(() => seen.some((s) => s.method === "DELETE" && s.path.endsWith("/background-jobs/job-7"))).toBe(true);
    await expect(ed.locator(".ai-go")).toBeVisible();
    await expect(ed.locator('[data-tool="generate"]')).not.toHaveAttribute("data-ai-state", "running");
  });

  test("More › Remove background and Animate (frames) adapt the bar and commit", async ({ page }) => {
    const seen = await mockProviders(page, (req) => {
      if (req.path.endsWith("/remove-background")) return { json: { image: { type: "base64", base64: sprite(32, 32) } } };
      if (req.path.endsWith("/animate-with-text-v3")) return { json: { background_job_id: "anim" } };
      if (req.path.endsWith("/background-jobs/anim")) {
        return { json: { status: "completed", last_response: { images: [0, 1, 2, 3].map(() => ({ type: "base64", base64: sprite(32, 32) })) } } };
      }
      return defaultReply(req);
    });
    await openApp(page);
    await drawSomething(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    const options = ed.getByRole("button", { name: "Tool options" }).first();
    await options.click();
    await ed.getByRole("button", { name: "More" }).click();
    await ed.getByRole("radio", { name: "Remove background" }).click();
    await page.keyboard.press("Escape");
    await expect(prompt(page)).toHaveAttribute("placeholder", /optional/);
    await ed.getByRole("button", { name: "Remove background" }).click();
    await ed.getByRole("dialog", { name: "Send to PixelLab?" }).getByRole("button", { name: "Send" }).click();
    await ed.getByRole("button", { name: "Keep" }).click();
    expect(generations(seen).at(-1)!.path).toBe("api.pixellab.ai/v2/remove-background");

    await options.click();
    await ed.getByRole("radio", { name: "Animate" }).click();
    await page.keyboard.press("Escape");
    await generate(page, "walking");
    await expect(ed.getByText("4 frames")).toBeVisible();
    const frames = (await project(page)).frames;
    await ed.getByRole("button", { name: "Add frames" }).click();
    await expect.poll(async () => (await project(page)).frames).toBe(frames + 4);
  });

  test("OpenAI and Gemini create; Gemini's flat background is keyed out", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    const ed = shadow(page);
    await setUpKey(page, "OpenAI", "sk-test-0123456789abcdefghijKEY");
    await generate(page, "a tree", "send");
    await ed.getByRole("button", { name: "Keep" }).click();
    expect(generations(seen).map((s) => s.path)).toEqual(["api.openai.com/v1/images/generations"]);
    expect((await project(page)).layers).toBe(2);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("ControlOrMeta+z");
    expect((await project(page)).layers).toBe(1);

    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await ed.getByRole("button", { name: "AI providers…" }).click();
    await setUpKey(page, "Gemini", "gm-test-KEY-0123456789");
    await generate(page, "a cloud", "send");
    await ed.getByRole("button", { name: "Keep" }).click();
    const gem = generations(seen).at(-1)!;
    expect(gem.path).toMatch(/generativelanguage\.googleapis\.com\/v1beta\/models\/.+:generateContent/);
    expect(gem.url).not.toContain("KEY");
    expect(gem.headers["x-goog-api-key"]).toBe("gm-test-KEY-0123456789");
    const px = await flat(page);
    expect(px.data[3], "corner keyed out").toBe(0);
    expect(px.data[(16 * 32 + 16) * 4 + 3], "subject kept").toBe(255);
  });

  test("402 and 429 show plain messages", async ({ page }) => {
    let status = 402;
    await mockProviders(page, (req) => (req.method === "POST" ? { status, json: { detail: "no" }, headers: status === 429 ? { "retry-after": "30" } : {} } : defaultReply(req)));
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    await generate(page, "a cat", "send");
    await expect(ed.locator(".ai-status.ai-error")).toContainText("Your PixelLab account is out of credit.");
    await expect(ed.getByRole("link", { name: "Open PixelLab" })).toBeVisible();
    status = 429;
    await generate(page, "a cat");
    await expect(ed.locator(".ai-status.ai-error")).toContainText("PixelLab is busy or you've hit its rate limit.");
  });

  test("keys: localStorage only when remembered, never in the project, exports or URLs", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY, false);
    const stores = () => page.evaluate(() => ({ local: JSON.stringify({ ...localStorage }), session: JSON.stringify({ ...sessionStorage }) }));
    let s = await stores();
    expect(s.local).not.toContain("KEYMARKER");
    expect(s.session).toContain("KEYMARKER");
    expect(s.local).toContain('"pixiful:ai:ready":"1"');
    await generate(page, "a gem", "send");
    await shadow(page).getByRole("button", { name: "Keep" }).click();
    const p = await project(page);
    expect(p.text).not.toContain("KEYMARKER");
    const exported = await page.evaluate(async () => {
      const el = document.querySelector("pixiful-editor") as unknown as { exportImage(): Promise<Blob> };
      return new TextDecoder("latin1").decode(await (await el.exportImage()).arrayBuffer());
    });
    expect(exported).not.toContain("KEYMARKER");
    expect(seen.every((r) => !r.url.includes("KEYMARKER"))).toBe(true);
    // Remembered: the device copy replaces the tab copy.
    await shadow(page).getByRole("button", { name: "Tool options" }).first().click();
    await shadow(page).getByRole("button", { name: "AI providers…" }).click();
    await setUpKey(page, "PixelLab", KEY, true);
    s = await stores();
    expect(s.local).toContain("KEYMARKER");
    expect(s.session).not.toContain("KEYMARKER");
  });

  test("compact 280×280: Generate fills the tool grid and the prompt sits above the dock", async ({ page }) => {
    await mockProviders(page);
    await page.setViewportSize({ width: 280, height: 280 });
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:ready", "1"));
    await openApp(page);
    const ed = shadow(page);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    // AI was set up before, but this browser has no key: the bar offers to add one.
    await expect(ed.getByText("Add a key to start.")).toBeVisible();
    await ed.getByRole("button", { name: "Add key" }).click();
    const dialog = ed.getByRole("dialog", { name: "AI providers" });
    await expect(dialog).toBeVisible();
    await dialog.locator('input[type="password"]').fill(KEY);
    await dialog.getByRole("button", { name: "Check and save" }).click();
    await expect(dialog).toBeHidden();
    const field = prompt(page);
    await expect(field).toBeVisible();
    const box = (await field.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(280);
    expect(box.y + box.height).toBeLessThanOrEqual(280);
    await expect(ed.locator(".ai-go")).toBeVisible();
    // The tool itself sits in the compact tool grid, inside the editor.
    const tool = (await ed.locator('[data-tool="generate"]').first().boundingBox())!;
    expect(tool.x + tool.width).toBeLessThanOrEqual(280);
    expect(tool.y + tool.height).toBeLessThanOrEqual(280);
    // Results need more room than the slot above the dock has: the bar moves into Tool options ▾,
    // where Keep, Discard and paging stay one tap away.
    await generate(page, "a gem", "send");
    await expect(ed.locator(".ai-bar")).toHaveAttribute("data-phase", "results");
    const keep = ed.getByRole("button", { name: "Keep" });
    if (!(await keep.isVisible())) await ed.locator(".quick-options").click();
    await expect(ed.locator(".options-pop .ai-bar, .bar.ctx .ai-bar")).toContainText("1 of 1");
    const keepBox = (await keep.boundingBox())!;
    expect(keepBox.x + keepBox.width).toBeLessThanOrEqual(280);
    expect(keepBox.y + keepBox.height).toBeLessThanOrEqual(280);
    await keep.click();
    await expect.poll(async () => (await project(page)).layers).toBe(2);
  });

  test("setup only talks to the chosen provider, never with the key in a URL", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    expect(seen.length).toBeGreaterThan(0);
    for (const r of seen) expect(PROVIDERS.test(r.url) && !r.url.includes(KEY)).toBe(true);
  });
});
