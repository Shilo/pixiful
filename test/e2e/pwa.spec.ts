import { expect, test, type Page } from "@playwright/test";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { writeOfflineWorker } from "../../app/pwa-build.js";
import { APP, click, pixelAt } from "./helpers.js";

async function waitForControl(page: Page, url: string) {
  await page.goto(url);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.waitForFunction(() => document.body.classList.contains("ready") && !!navigator.serviceWorker.controller);
}

test("installs under the Pages subpath and opens and exports GIFs offline", async ({ page, context }) => {
  await waitForControl(page, APP);
  const manifest = await page.evaluate(async () => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!;
    const manifest = await (await fetch(link.href)).json();
    return { start: new URL(manifest.start_url, link.href).pathname, icons: manifest.icons, display: manifest.display };
  });
  expect(manifest.start).toBe(`/${APP}`);
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons.map((icon: { sizes: string; purpose: string }) => [icon.sizes, icon.purpose])).toEqual([
    ["192x192", "any"], ["512x512", "any"], ["512x512", "maskable"],
  ]);
  await context.setOffline(true);
  const offline = await context.newPage();
  await offline.goto(page.url());
  await offline.waitForFunction(() => document.body.classList.contains("ready"));
  for (const icon of manifest.icons) {
    const size = await offline.evaluate(async (path) => {
      const img = await createImageBitmap(await (await fetch(path)).blob());
      return `${img.width}x${img.height}`;
    }, icon.src);
    expect(size).toBe(icon.sizes);
  }
  await click(offline, 4, 4);
  await offline.keyboard.press("Alt+n");
  await click(offline, 5, 5);
  const header = await offline.evaluate(async () => {
    const editor = document.querySelector("pixiful-editor") as unknown as { exportImage(options: object): Promise<Blob> };
    const gif = await editor.exportImage({ format: "gif" });
    return gif.slice(0, 6).text();
  });
  expect(header).toBe("GIF89a");
});

test("an incomplete update is rejected and Update now applies a complete one once it is the last tab", async ({ page, context }) => {
  const initial = resolve("dist-app");
  const next = mkdtempSync(join(tmpdir(), "pixiful-update-"));
  const index = join(next, "index.html");
  cpSync(initial, next, { recursive: true });
  writeFileSync(index, readFileSync(index, "utf8").replace("<body>", '<body data-updated="true">'));
  writeOfflineWorker(next);
  let build = initial;
  let partial = false;
  const types: Record<string, string> = { ".js": "text/javascript", ".html": "text/html", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    if (!path.startsWith(`/${APP}`)) return res.writeHead(404).end();
    const file = path.slice(APP.length + 1) || "index.html";
    const root = partial && file === "index.html" ? initial : build;
    try {
      const bytes = readFileSync(join(root, file));
      res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" }).end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(0);
  try {
    await new Promise<void>((ready) => server.once("listening", ready));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No test server port");
    const url = `http://localhost:${address.port}/${APP}`;
    await waitForControl(page, url);
    const other = await context.newPage();
    await other.goto(url);
    build = next;
    partial = true;
    const installUpdate = () => page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      const outcome = new Promise<ServiceWorkerState>((resolve) => {
        reg.addEventListener("updatefound", () => {
          const worker = reg.installing!;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" || worker.state === "redundant") resolve(worker.state);
          });
        }, { once: true });
      });
      await reg.update().catch(() => {});
      return outcome;
    });
    expect(await installUpdate()).toBe("redundant");
    await expect(page.locator("#update-notice")).toBeHidden();

    partial = false;
    await page.bringToFront();
    await click(page, 4, 4);
    const ink = await pixelAt(page, 4, 4);
    expect(ink[3]).toBe(255);
    await expect.poll(() => page.evaluate(() => new Promise<boolean>((resolve) => {
      const request = indexedDB.open("pixel-editor", 2);
      request.onerror = () => resolve(false);
      request.onsuccess = () => {
        const db = request.result;
        const read = db.transaction("autosave").objectStore("autosave").get("current");
        read.onsuccess = () => { db.close(); resolve(!!read.result?.seq); };
        read.onerror = () => { db.close(); resolve(false); };
      };
    }))).toBe(true);
    // Returning to the tab can already have started the successful retry.
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update().catch(() => {}); });
    await expect(page.getByText("Update ready.")).toBeVisible();
    await expect(page.locator("body")).not.toHaveAttribute("data-updated");
    expect(await pixelAt(page, 4, 4)).toEqual(ink);

    await other.reload(); // a refresh alone keeps the old build
    await expect(other.locator("body")).not.toHaveAttribute("data-updated");
    await expect(other.getByText("Update ready.")).toBeVisible();
    await other.getByRole("button", { name: "Later" }).click();
    await expect(other.locator("#update-notice")).toBeHidden();

    // Another open tab would lose the old build's files, so it has to close first.
    await page.getByRole("button", { name: "Update now" }).click();
    await expect(page.getByText("Close your other Pixiful tab or window, then update.")).toBeVisible();
    await expect(page.locator("body")).not.toHaveAttribute("data-updated");
    expect(await page.evaluate(() => (document.querySelector("pixiful-editor") as HTMLElement).inert)).toBe(false);
    await other.close();

    // A backup that cannot be written stops the update before the new version activates.
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      (window as unknown as { restorePut: () => void }).restorePut = () => { IDBObjectStore.prototype.put = put; };
      IDBObjectStore.prototype.put = () => { throw new DOMException("Quota exceeded", "QuotaExceededError"); };
    });
    await page.getByRole("button", { name: "Update now" }).click();
    await expect(page.getByText("Couldn’t back up your drawing. Save your work (Ctrl+S), then update.")).toBeVisible();
    expect(await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting)).toBe(true);
    expect(await page.evaluate(() => (document.querySelector("pixiful-editor") as HTMLElement).inert)).toBe(false);
    await expect(page.locator("body")).not.toHaveAttribute("data-updated");
    await page.evaluate(() => (window as unknown as { restorePut: () => void }).restorePut());

    // The drawing has unsaved edits: the reload must neither prompt nor lose them.
    await page.getByRole("button", { name: "Update now" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-updated", "true");
    await page.waitForFunction(() => document.body.classList.contains("ready"));
    expect(await pixelAt(page, 4, 4)).toEqual(ink);
    await expect(page.locator("#update-notice")).toBeHidden();
  } finally {
    server.close();
    rmSync(next, { recursive: true, force: true });
  }
});
