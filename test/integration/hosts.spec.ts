import { expect, test, type Page } from "@playwright/test";
import type { PixelEditorElement } from "../../src/index.js";
import { docToClient } from "../e2e/helpers.js";

/** Draw inside the fitted artwork, which can be offset by the editor's panels. */
async function drawInEditor(page: Page) {
  const { width, height } = await page.locator("pixiful-editor").evaluate(async (el) => {
    await customElements.whenDefined(el.localName);
    const editor = el as PixelEditorElement;
    await editor.ready;
    return editor.info!;
  });
  const x = Math.floor(width / 2);
  const y = Math.floor(height / 2);
  const start = await docToClient(page, x, y);
  const end = await docToClient(page, Math.min(x + 2, width - 1), y);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 6 });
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
  await expect(page.locator("pixiful-editor")).toBeVisible();
  expect(scripts.length).toBeGreaterThan(before); // editor chunk fetched on demand
  await drawInEditor(page);
  await page.locator("pixiful-editor").getByRole("button", { name: "Use this avatar" }).click();
  await expect(page.locator("#status")).toHaveText("Saved 16×16 avatar.");
  await expect(page.locator("pixiful-editor")).toHaveCount(0); // released after closing
  expect(await page.evaluate(() => localStorage.getItem("avatar")?.startsWith("data:image/png"))).toBe(true);
  expect(errors).toEqual([]);
});

test("vanilla JS: closing without saving resolves null", async ({ page }) => {
  await page.goto("vanilla-js/");
  await page.getByRole("button", { name: "Edit avatar" }).click();
  await page.locator("pixiful-editor").getByRole("button", { name: "Close Pixiful" }).click();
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
  const info = await page.evaluate(() => (document.querySelector("pixiful-editor") as unknown as { info: { width: number } }).info);
  expect(info.width).toBe(24);
  // the restored project contains the drawn pixels
  const hasInk = await page.evaluate(async () => {
    const el = document.querySelector("pixiful-editor") as unknown as { exportImage(): Promise<Blob> };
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
  await page.locator("pixiful-editor").getByRole("button", { name: "Upload" }).click();
  await expect(page.getByRole("img", { name: "Uploaded icon" })).toBeVisible();
  await expect(page.locator("main > p[role=status]")).toHaveText("Up to date");
  // StrictMode mounts effects twice: exactly one editor must remain
  await expect(page.locator("pixiful-editor")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("Static no-build page: declarative element and save event", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("static-site/");
  await drawInEditor(page);
  await page.locator("pixiful-editor").getByRole("button", { name: "Save tile" }).click();
  await expect(page.locator("#log")).toContainText("byte PNG");
  // Host page styles do not leak in, and editor styles do not leak out.
  const bodyFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  expect(bodyFont).toContain("system-ui");
  const headerBg = await page.evaluate(() => getComputedStyle(document.querySelector("header")!).backgroundColor);
  expect(headerBg).toBe("rgba(0, 0, 0, 0)");
  expect(errors).toEqual([]);
});

test("Static no-build page: lazy GIF worker runs and the library leaves service workers alone", async ({ page }) => {
  const scripts: string[] = [];
  await page.addInitScript(() => {
    let registrations = 0;
    if (navigator.serviceWorker) {
      const register = navigator.serviceWorker.register.bind(navigator.serviceWorker);
      navigator.serviceWorker.register = (...args) => { registrations++; return register(...args); };
    }
    const stats = { get registrations() { return registrations; }, workerReplies: 0 };
    Object.assign(window, { pixifulTestStats: stats });
    window.Worker = class extends Worker {
      constructor(...args: ConstructorParameters<typeof Worker>) {
        super(...args);
        this.addEventListener("message", () => stats.workerReplies++);
      }
    };
  });
  page.on("request", (request) => scripts.push(request.url()));
  await page.goto("static-site/");
  await expect(page.locator("pixiful-editor .stage canvas")).toBeVisible();
  expect(scripts.some((url) => url.includes("/chunks/mount-"))).toBe(true);
  expect(scripts.some((url) => url.includes("/chunks/gif-encode-"))).toBe(false);
  await drawInEditor(page);
  await page.keyboard.press("Alt+n");
  await drawInEditor(page);
  const result = await page.evaluate(async () => {
    const editor = document.querySelector("pixiful-editor") as unknown as { exportImage(options: object): Promise<Blob> };
    const gif = await editor.exportImage({ format: "gif" });
    const stats = (window as unknown as { pixifulTestStats: { registrations: number; workerReplies: number } }).pixifulTestStats;
    return { header: await gif.slice(0, 6).text(), registrations: stats.registrations, workerReplies: stats.workerReplies };
  });
  expect(result).toEqual({ header: "GIF89a", registrations: 0, workerReplies: 1 });
  expect(scripts.some((url) => url.includes("/chunks/gif-encode-"))).toBe(true);
});

/** Shared checks for the host controller example (bundled and no-build). */
async function exerciseHostExample(page: Page, path: string) {
  // Clear storage once the first load has finished, so the reload never aborts its lazy imports.
  await page.goto(path);
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  await page.evaluate(() => localStorage.clear());
  const errors = trackErrors(page);
  await page.reload();
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  const ctl = (fn: string) => page.evaluate(`(async () => { const c = await document.querySelector("pixiful-editor").getController(); ${fn} })()`);
  const hip = (await ctl(`return c.getDraft("guides").find((g) => g.id === "hip");`)) as { x: number; y: number };
  // Drag a guide with the host tool.
  await page.getByRole("button", { name: "Guides" }).click();
  const a = (await ctl(`return c.documentToClient({ x: ${hip.x}, y: ${hip.y} });`)) as { x: number; y: number };
  const b = (await ctl(`return c.documentToClient({ x: ${hip.x + 1}, y: ${hip.y} });`)) as { x: number; y: number };
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => ctl(`return c.getDraft("guides").find((g) => g.id === "hip").x;`)).toBe(hip.x + 1);
  // Draw on the front arm; Undo twice reverts both, in order.
  await page.getByRole("button", { name: "Pencil" }).click();
  const p = (await ctl("return c.documentToClient({ x: 21.5, y: 14.5 });")) as { x: number; y: number };
  await page.mouse.click(p.x, p.y);
  expect(await ctl("return c.getState().undoLabel;")).toBe("Draw");
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await ctl(`return c.getDraft("guides").find((g) => g.id === "hip").x;`)).toBe(hip.x);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#status")).toContainText("Saved to this browser's local storage");
  expect(errors).toEqual([]);
}

test("Host controller example (bundled TypeScript): guide tool, shared Undo and save", async ({ page }) => {
  await exerciseHostExample(page, "host-controller/");
});

test("Host controller example (no-build static page with an import map): same host logic", async ({ page }) => {
  const scripts: string[] = [];
  page.on("request", (r) => r.resourceType() === "script" && scripts.push(r.url()));
  await exerciseHostExample(page, "static-site/host.html");
  expect(scripts.some((s) => /vendor\/pixiful\/chunks\/mount-/.test(s))).toBe(true); // lazy chunk loaded from the copied package
});
