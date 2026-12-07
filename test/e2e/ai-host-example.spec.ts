/**
 * The no-build AI host example (examples/ai-host/) with the built library:
 * a host-run provider shows Generate at start-up, notice: false skips the
 * first-run notice, allow.commit keeps results on a new layer, and
 * onActivity reports start, result and commit, and the page's own sign-in
 * is followed through Sign in. No network, no key.
 */
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { project, prompt } from "./ai-helpers.js";
import { shadow } from "./helpers.js";

const repo = resolve(import.meta.dirname, "../..");
const types: Record<string, string> = { ".js": "text/javascript", ".css": "text/css", ".map": "application/json" };

test("a host provider generates without a key or a notice and reports its activity", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // The example expects dist/ copied to ./vendor/pixiful/; serve it from the build instead.
  await page.route("**/examples/ai-host/vendor/pixiful/**", (route) => {
    const rel = new URL(route.request().url()).pathname.split("/vendor/pixiful/")[1]!;
    route.fulfill({ body: readFileSync(join(repo, "dist", rel)), contentType: types[rel.slice(rel.lastIndexOf("."))] ?? "application/octet-stream" });
  });
  const external: string[] = [];
  page.on("request", (r) => !r.url().startsWith("http://localhost") && external.push(r.url()));
  await page.goto("examples/ai-host/");
  await page.waitForFunction(() => document.body.dataset.ready === "true");

  const ed = shadow(page);
  const generate = ed.getByRole("button", { name: "Generate", exact: true });
  await expect(generate).toBeVisible();
  await generate.click();
  await prompt(page).fill("stripes");
  await prompt(page).press("Enter");
  await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
  // notice: false: the host says it, so no first-run toast and no dialog.
  await expect(ed.getByRole("dialog")).toHaveCount(0);
  await expect(ed.locator(".ai-offer")).toBeHidden();
  await ed.getByRole("button", { name: "Keep" }).click();
  await expect(ed.getByRole("button", { name: "Keep" })).toBeHidden();

  expect((await project(page)).layers).toBe(2);
  const log = page.locator("#activity li");
  await expect(log).toHaveCount(3);
  await expect(log.nth(0)).toContainText('commit ai-');
  await expect(log.nth(0)).toContainText('"mode":"new-layer"');
  await expect(log.nth(1)).toContainText("result ai-");
  await expect(log.nth(2)).toContainText('"provider":"demo-patterns"');

  // The page's own sign-in: signed out, Generate says the page's words and offers Sign in; signing in carries on.
  await page.locator("#signed-in").uncheck();
  await prompt(page).fill("checks");
  await prompt(page).press("Enter");
  await expect(ed.locator(".ai-float-text")).toHaveText("Sign in to the demo to make patterns.");
  await ed.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("#signed-in")).toBeFocused();
  await page.locator("#signed-in").check();
  await expect(ed.locator(".ai-float-text")).toBeHidden();
  await prompt(page).press("Enter");
  await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});
