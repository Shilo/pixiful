import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { parseAseprite } from "../../src/io/aseprite/reader.js";
import { click, expectNoErrors, openApp, shadow } from "./helpers.js";

const fixture = join(import.meta.dirname, "..", "fixtures", "aseprite", "linked-tags-slices.aseprite");
const item = (page: Page, name: string) => shadow(page).getByRole("menuitem", { name, exact: true });

async function main(page: Page, ...path: string[]) {
  await shadow(page).locator(".doc-btn").click();
  for (const name of path) await item(page, name).click();
}

async function openFixture(page: Page, browserName: string) {
  if (browserName === "firefox") {
    // Headless Firefox cancels its native picker before Playwright can inject the selected file.
    await page.addInitScript(() => document.addEventListener("cancel", (event) => {
      if (event.target instanceof HTMLInputElement && event.target.type === "file") event.stopPropagation();
    }, true));
  }
  const { errors } = await openApp(page);
  await main(page);
  const chooser = page.waitForEvent("filechooser");
  await item(page, "Open…").click();
  await (await chooser).setFiles(fixture);
  await expect(page).toHaveTitle(/linked-tags-slices · Pixiful/);
  return errors;
}

test("an opened Aseprite file saves back to Aseprite with its tags and slices", async ({ page, browserName }) => {
  await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { value: undefined }));
  const errors = await openFixture(page, browserName);
  await click(page, 1, 1);
  await main(page);
  const saved = page.waitForEvent("download");
  await item(page, "Save project").click();
  const download = await saved;
  expect(download.suggestedFilename()).toBe("linked-tags-slices.aseprite");
  const file = parseAseprite(new Uint8Array(await readFile(await download.path())));
  const original = parseAseprite(new Uint8Array(await readFile(fixture)));
  expect(file.frames.length).toBe(original.frames.length);
  expect(file.tags.map((t) => [t.from, t.to])).toEqual(original.tags.map((t) => [t.from, t.to]));
  expect(file.slices.length).toBe(original.slices.length);
  // Export offers the same file.
  await main(page, "Export…");
  const dialog = shadow(page).getByRole("dialog", { name: "Export" });
  await dialog.getByRole("combobox", { name: "Format" }).selectOption("aseprite");
  await expect(dialog.getByRole("radiogroup", { name: "Scale" })).toBeHidden();
  const exported = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download" }).click();
  expect((await exported).suggestedFilename()).toBe("linked-tags-slices.aseprite");
  await expectNoErrors(errors);
});

test("Save offers Aseprite first for an Aseprite file and writes the format of the chosen file", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "The save picker is Chromium's File System Access API.");
  await page.addInitScript(() => {
    const w = window as unknown as { pickerCalls: unknown[]; written: number[][] };
    w.pickerCalls = [];
    w.written = [];
    Object.defineProperty(window, "showSaveFilePicker", {
      value: async (opts: { suggestedName: string; types: Array<{ description: string; accept: Record<string, string[]> }> }) => {
        w.pickerCalls.push({ name: opts.suggestedName, types: opts.types.map((t) => t.description), accept: opts.types.map((t) => t.accept) });
        return {
          name: opts.suggestedName,
          createWritable: async () => ({
            write: async (b: Blob) => void w.written.push([...new Uint8Array(await b.arrayBuffer()).slice(0, 6)]),
            close: async () => {},
          }),
        };
      },
    });
  });
  const errors = await openFixture(page, browserName);
  await click(page, 1, 1);
  await page.keyboard.press("Control+s");
  await expect.poll(() => page.evaluate(() => (window as unknown as { written: number[][] }).written.length)).toBe(1);
  const { pickerCalls, written } = await page.evaluate(() => {
    const w = window as unknown as { pickerCalls: unknown[]; written: number[][] };
    return { pickerCalls: w.pickerCalls, written: w.written };
  });
  expect(pickerCalls).toEqual([{
    name: "linked-tags-slices.aseprite",
    types: ["Aseprite sprite", "Pixiful project"],
    accept: [{ "application/x-aseprite": [".aseprite", ".ase"] }, { "application/vnd.pixiful+json": [".pixiful", ".pxproj"] }],
  }]);
  // Aseprite's magic number (0xA5E0) at byte 4.
  expect(written[0]!.slice(4)).toEqual([0xe0, 0xa5]);
  await expectNoErrors(errors);
});
