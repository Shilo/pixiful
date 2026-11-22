import { expect, test, type Page } from "@playwright/test";

/** Draw one pixel in the middle of the editor canvas found inside `pixel-editor`. */
async function drawInEditor(page: Page) {
  const canvas = page.locator("pixel-editor .stage canvas");
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  const cx = box.x + box.width / 2 + 8;
  const cy = box.y + box.height / 2 + 8;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 40, cy + 10, { steps: 6 });
  await page.mouse.up();
}

function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
}

test("vanilla JS: editor chunk is lazy; editImage resolves with the saved PNG", async ({ page }) => {
  const errors = trackErrors(page);
  const scripts: string[] = [];
  page.on("request", (r) => r.resourceType() === "script" && scripts.push(r.url()));
  await page.goto("vanilla-js/");
  await expect(page.locator("#avatar")).toBeVisible();
  const before = scripts.length;
  expect(scripts.some((s) => /mount/.test(s))).toBe(false); // nothing heavy loaded yet
  await page.getByRole("button", { name: "Edit avatar" }).click();
  await expect(page.locator("pixel-editor")).toBeVisible();
  expect(scripts.length).toBeGreaterThan(before); // editor chunk fetched on demand
  await drawInEditor(page);
  await page.locator("pixel-editor").getByRole("button", { name: "Use this avatar" }).click();
  await expect(page.locator("#status")).toHaveText("Saved 16×16 avatar.");
  await expect(page.locator("pixel-editor")).toHaveCount(0); // released after closing
  expect(await page.evaluate(() => localStorage.getItem("avatar")?.startsWith("data:image/png"))).toBe(true);
  expect(errors).toEqual([]);
});

test("vanilla JS: closing without saving resolves null", async ({ page }) => {
  await page.goto("vanilla-js/");
  await page.getByRole("button", { name: "Edit avatar" }).click();
  await page.locator("pixel-editor").getByRole("button", { name: "Close editor" }).click();
  await expect(page.locator("#status")).toHaveText("Edit cancelled.");
});

test("TypeScript: host-owned project persistence survives reload", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("typescript/");
  await expect(page.locator("#state")).toHaveText("Ready");
  await drawInEditor(page);
  await expect(page.locator("#state")).toHaveText("Unsaved changes");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(page.locator("#state")).toContainText("All changes saved");
  await page.reload();
  await expect(page.locator("#state")).toHaveText("Ready");
  const info = await page.evaluate(() => (document.querySelector("pixel-editor") as unknown as { info: { width: number } }).info);
  expect(info.width).toBe(24);
  // the restored project contains the drawn pixels
  const hasInk = await page.evaluate(async () => {
    const el = document.querySelector("pixel-editor") as unknown as { exportImage(): Promise<Blob> };
    const bmp = await createImageBitmap(await el.exportImage());
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bmp, 0, 0);
    return ctx.getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0);
  });
  expect(hasInk).toBe(true);
  expect(errors).toEqual([]);
});

test("React: wrapper mounts, reports dirty state and uploads", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("react/");
  await expect(page.locator("main > p[role=status]")).toHaveText("Up to date");
  await drawInEditor(page);
  await expect(page.locator("main > p[role=status]")).toHaveText("Unsaved changes");
  await page.locator("pixel-editor").getByRole("button", { name: "Upload" }).click();
  await expect(page.getByRole("img", { name: "Uploaded icon" })).toBeVisible();
  await expect(page.locator("main > p[role=status]")).toHaveText("Up to date");
  // StrictMode mounts effects twice: exactly one editor must remain
  await expect(page.locator("pixel-editor")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("Static no-build page: declarative element and save event", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("static-site/");
  await drawInEditor(page);
  await page.locator("pixel-editor").getByRole("button", { name: "Save tile" }).click();
  await expect(page.locator("#log")).toContainText("byte PNG");
  // Host page styles do not leak in, and editor styles do not leak out.
  const bodyFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  expect(bodyFont).toContain("system-ui");
  const headerBg = await page.evaluate(() => getComputedStyle(document.querySelector("header")!).backgroundColor);
  expect(headerBg).toBe("rgba(0, 0, 0, 0)");
  expect(errors).toEqual([]);
});
