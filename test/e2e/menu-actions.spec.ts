import { copyFile, readFile, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { click, expectNoErrors, openApp, pixelAt, shadow } from "./helpers.js";

const item = (page: Page, name: string) => shadow(page).getByRole("menuitem", { name, exact: true });
const checkbox = (page: Page, name: string) => shadow(page).getByRole("menuitemcheckbox", { name, exact: true });

async function main(page: Page, ...path: string[]) {
  await shadow(page).locator(".doc-btn").click();
  for (const name of path) await item(page, name).click();
}

async function enableFileInjection(page: Page, browserName: string) {
  if (browserName !== "firefox") return;
  // Headless Firefox cancels its native picker before Playwright can inject the selected file.
  await page.addInitScript(() => document.addEventListener("cancel", (event) => {
    if (event.target instanceof HTMLInputElement && event.target.type === "file") event.stopPropagation();
  }, true));
}

test("file and drawing commands create, rename, resize, save, reopen and export", async ({ page, browserName }, info) => {
  await enableFileInjection(page, browserName);
  await page.addInitScript(() => Object.defineProperty(window, "showSaveFilePicker", { value: undefined }));
  const { errors } = await openApp(page);
  const editor = shadow(page);
  await main(page, "New…");
  const newDrawing = editor.getByRole("dialog", { name: "New drawing" });
  await newDrawing.getByRole("button", { name: "16 × 16" }).click();
  await newDrawing.getByRole("button", { name: "Create" }).click();
  await main(page, "Drawing", "Rename…");
  const rename = editor.getByRole("dialog", { name: "Rename drawing" });
  await rename.getByRole("textbox", { name: "Name" }).fill("Menu-sketch");
  await rename.getByRole("button", { name: "Rename" }).click();
  await expect(page).toHaveTitle(/Menu-sketch · Pixiful/);
  await main(page, "Drawing");
  await expect(item(page, "Canvas size…")).toHaveAccessibleDescription("16 × 16");
  await item(page, "Canvas size…").click();
  const resize = editor.getByRole("dialog", { name: "Canvas size" });
  await resize.getByRole("spinbutton", { name: "Width in pixels" }).fill("20");
  await resize.getByRole("button", { name: "Apply" }).click();
  await main(page);
  const saved = page.waitForEvent("download");
  await item(page, "Save project").click();
  const project = await saved;
  expect(project.suggestedFilename()).toBe("Menu-sketch.pixiful");
  const path = info.outputPath("Reopened-sketch.pixiful");
  await copyFile(await project.path(), path);
  await main(page);
  const open = page.waitForEvent("filechooser");
  await item(page, "Open…").click();
  await (await open).setFiles(path);
  await expect(page).toHaveTitle(/Reopened-sketch · Pixiful/);
  await main(page, "Drawing");
  await expect(item(page, "Canvas size…")).toHaveAccessibleDescription("20 × 16");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await main(page, "Export…");
  const exportDialog = editor.getByRole("dialog", { name: "Export" });
  const exported = page.waitForEvent("download");
  await exportDialog.getByRole("button", { name: "Download" }).click();
  expect((await exported).suggestedFilename()).toBe("Reopened-sketch.png");
  await expectNoErrors(errors);
});

test("Export downloads a .pixiful project that reopens, and older .pxproj projects still open", async ({ page, browserName }, info) => {
  await enableFileInjection(page, browserName);
  const { errors } = await openApp(page);
  const editor = shadow(page);
  await main(page, "New…");
  const newDrawing = editor.getByRole("dialog", { name: "New drawing" });
  await newDrawing.getByRole("button", { name: "16 × 16" }).click();
  await newDrawing.getByRole("button", { name: "Create" }).click();
  await click(page, 3, 4);
  await main(page, "Export…");
  const exportDialog = editor.getByRole("dialog", { name: "Export" });
  const format = exportDialog.getByRole("combobox", { name: "Format" });
  await expect(format.getByRole("option", { name: "Pixiful project (.pixiful)" })).toHaveCount(1);
  await format.selectOption("pixiful");
  // A project keeps the drawing at its own size: no scale applies.
  await expect(exportDialog.getByRole("radiogroup", { name: "Scale" })).toBeHidden();
  await exportDialog.getByRole("textbox", { name: "File name" }).fill("Exported-project");
  const exported = page.waitForEvent("download");
  await exportDialog.getByRole("button", { name: "Download" }).click();
  const project = await exported;
  expect(project.suggestedFilename()).toBe("Exported-project.pixiful");
  expect(JSON.parse(await readFile(await project.path(), "utf8")).format).toBe("pixel-editor-project");
  const path = info.outputPath("Exported-project.pixiful");
  await copyFile(await project.path(), path);
  // Undo the dot, so only the opened project can bring it back.
  await main(page, "Edit");
  await editor.getByRole("menuitem", { name: /^Undo/ }).click();
  expect((await pixelAt(page, 3, 4))[3]).toBe(0);
  await main(page);
  let chooser = page.waitForEvent("filechooser");
  await item(page, "Open…").click();
  await (await chooser).setFiles(path);
  await expect(page).toHaveTitle(/Exported-project · Pixiful/);
  expect((await pixelAt(page, 3, 4))[3]).toBe(255);
  // A project saved before .pixiful keeps opening, and its name loses the old extension.
  const legacy = info.outputPath("Older-project.pxproj");
  await copyFile(path, legacy);
  await main(page);
  chooser = page.waitForEvent("filechooser");
  await item(page, "Open…").click();
  await (await chooser).setFiles(legacy);
  await expect(page).toHaveTitle(/Older-project · Pixiful/);
  expect((await pixelAt(page, 3, 4))[3]).toBe(255);
  await expectNoErrors(errors);
});

test("Save writes a .pixiful project through the save picker, and dropped .pixiful and .PXPROJ files open", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "The save picker is Chromium's File System Access API.");
  await page.addInitScript(() => {
    const w = window as unknown as { pickerCalls: unknown[]; written: string[] };
    w.pickerCalls = [];
    w.written = [];
    Object.defineProperty(window, "showSaveFilePicker", {
      value: async (opts: { suggestedName: string; types: Array<{ accept: Record<string, string[]> }> }) => {
        w.pickerCalls.push({ name: opts.suggestedName, accept: opts.types[0]!.accept });
        return {
          name: opts.suggestedName,
          createWritable: async () => ({ write: async (b: Blob) => void w.written.push(await b.text()), close: async () => {} }),
        };
      },
    });
  });
  const { errors } = await openApp(page);
  await click(page, 2, 3);
  await page.keyboard.press("Control+s");
  await expect.poll(() => page.evaluate(() => (window as unknown as { written: string[] }).written.length)).toBe(1);
  const { pickerCalls, written } = await page.evaluate(() => {
    const w = window as unknown as { pickerCalls: unknown[]; written: string[] };
    return { pickerCalls: w.pickerCalls, written: w.written };
  });
  expect(pickerCalls).toEqual([{ name: "Untitled.pixiful", accept: { "application/vnd.pixiful+json": [".pixiful", ".pxproj"] } }]);
  expect(JSON.parse(written[0]!).format).toBe("pixel-editor-project");
  await expect(page).toHaveTitle(/^Untitled · Pixiful/); // saved: no unsaved dot
  const drop = (name: string) => shadow(page).locator(".stage").evaluate((stage, [text, name]) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], name));
    stage.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, bubbles: true, cancelable: true }));
    stage.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, [written[0]!, name] as const);
  for (const name of ["Dropped.pixiful", "Dropped-older.PXPROJ"]) {
    // Clear the dot first, so only the dropped project can bring it back.
    await main(page, "Edit", "Select all");
    await main(page, "Edit", "Erase selection");
    expect((await pixelAt(page, 2, 3))[3]).toBe(0);
    await drop(name);
    // The erase left unsaved changes, so opening asks first.
    await shadow(page).getByRole("dialog", { name: "Discard unsaved changes?" }).getByRole("button", { name: "Discard" }).click();
    await expect(page).toHaveTitle(new RegExp(`^${name.slice(0, name.lastIndexOf("."))} · Pixiful`));
    expect((await pixelAt(page, 2, 3))[3]).toBe(255);
  }
  await expectNoErrors(errors);
});

test("Edit applies selection and history commands to the current pixels", async ({ page }) => {
  await openApp(page);
  const editor = shadow(page);
  await click(page, 5, 5);
  await main(page, "Edit");
  for (const command of ["Cut", "Deselect", "Select everything else", "Erase selection"]) {
    await expect(item(page, command)).toBeDisabled();
  }
  await item(page, "Copy").click();
  await expect(editor.locator(".notice")).toHaveText("Copied layer");
  await main(page, "Edit", "Select all");
  await main(page, "Edit", "Copy");
  await expect(editor.locator(".notice")).toHaveText("Copied selection");
  await main(page, "Edit", "Cut");
  expect((await pixelAt(page, 5, 5))[3]).toBe(0);
  await main(page, "Edit");
  await editor.getByRole("menuitem", { name: /^Undo/ }).click();
  expect((await pixelAt(page, 5, 5))[3]).toBe(255);
  await main(page, "Edit");
  await editor.getByRole("menuitem", { name: /^Redo/ }).click();
  expect((await pixelAt(page, 5, 5))[3]).toBe(0);
  await click(page, 5, 5);
  await main(page, "Edit", "Select all");
  await main(page, "Edit", "Deselect");
  await main(page, "Edit");
  await expect(item(page, "Erase selection")).toBeDisabled();
  await item(page, "Select all").click();
  await main(page, "Edit", "Select everything else");
  await main(page, "Edit");
  await expect(item(page, "Erase selection")).toBeDisabled();
  await item(page, "Select all").click();
  await main(page, "Edit", "Erase selection");
  expect((await pixelAt(page, 5, 5))[3]).toBe(0);
  // Paste places what Cut took (the whole layer) back where it was.
  await main(page, "Edit", "Paste");
  await expect.poll(async () => (await pixelAt(page, 5, 5))[3]).toBe(255);
});

test("Layers runs shared commands and refreshes history after changing transparency", async ({ page, browserName }, info) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  const { errors } = await openApp(page);
  const editor = shadow(page);
  await main(page, "Panels", "Layers", "New layer");
  const layerPanel = editor.getByRole("complementary", { name: "Layers" });
  const layerActions = layerPanel.getByRole("button", { name: "Layers menu" });
  await expect(layerPanel.locator(".layer")).toHaveCount(2);
  await layerActions.click();
  await expect(item(page, "New layer")).toHaveCount(0);
  // The row has its own visibility and lock buttons, so its menu leaves them out.
  await expect(checkbox(page, "Hide layer")).toHaveCount(0);
  if (browserName === "chromium") await page.screenshot({ path: info.outputPath("layer-actions.png") });
  await item(page, "Rename layer").click();
  await layerPanel.getByRole("textbox", { name: "Layer name" }).fill("Ink");
  await layerPanel.getByRole("textbox", { name: "Layer name" }).press("Enter");
  await main(page, "Panels", "Layers", "Duplicate layer");
  await expect(layerPanel.locator(".layer")).toHaveCount(3);
  await layerActions.click();
  await item(page, "Opacity…").click();
  const opacity = editor.getByRole("dialog", { name: "Layer opacity" });
  await opacity.getByRole("slider").fill("65");
  await opacity.getByRole("button", { name: "Set" }).click();
  await main(page, "Panels", "Layers");
  await checkbox(page, "Draw only on existing pixels").click();
  await expect(editor.getByRole("menu")).toHaveCount(0);
  await main(page, "Edit");
  await expect(item(page, "Undo Draw only on existing pixels")).toBeEnabled();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await main(page, "Panels", "Layers");
  await expect(checkbox(page, "Draw only on existing pixels")).toBeChecked();
  await item(page, "Move down").click();
  await main(page, "Panels", "Layers", "Move up");
  await layerActions.click();
  await item(page, "Merge with layer below").click();
  await expect(layerPanel.locator(".layer")).toHaveCount(2);
  await main(page, "Panels", "Layers", "Delete layer");
  await expect(layerPanel.locator(".layer")).toHaveCount(1);
  await main(page, "Panels", "Layers");
  await expect(item(page, "Delete layer")).toBeDisabled();
  await checkbox(page, "Hide layer").click();
  await expect(checkbox(page, "Hide layer")).toBeChecked();
  await expect(layerPanel.locator(".layer.hidden-layer")).toHaveCount(1);
  await checkbox(page, "Lock layer").click();
  await expect(checkbox(page, "Lock layer")).toBeChecked();
  await expect(layerPanel.getByText("Locked · Hidden", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expectNoErrors(errors);
});

test("Animate and its menu share editing commands and keep Edit rows stable during playback", async ({ page, browserName }, info) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  const { errors } = await openApp(page);
  const editor = shadow(page);
  await main(page, "Panels", "Animate", "New frame");
  const frameList = editor.getByRole("listbox", { name: "Frames" });
  await expect(frameList.getByRole("option")).toHaveCount(2);
  await main(page, "Panels", "Animate", "Duplicate frame");
  await expect(frameList.getByRole("option")).toHaveCount(3);
  await main(page, "Panels", "Animate", "Previous frame");
  await expect(frameList.getByRole("option", { selected: true })).toHaveAccessibleName(/2/);
  await main(page, "Panels", "Animate", "Next frame");
  await expect(frameList.getByRole("option", { selected: true })).toHaveAccessibleName(/3/);
  await main(page, "Panels", "Animate");
  await checkbox(page, "Onion skin").click();
  await expect(checkbox(page, "Onion skin")).toBeChecked();
  await item(page, "Play").click();
  await main(page, "Edit");
  for (const command of ["Select all", "Select everything else", "Deselect", "Erase selection"]) {
    await expect(item(page, command)).toBeDisabled();
  }
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await main(page, "Panels", "Animate", "Pause");
  await frameList.getByRole("option", { name: "Frame 3", exact: true }).click();
  await main(page, "Panels", "Animate", "Frame duration…");
  const duration = editor.getByRole("dialog", { name: "Frame duration" });
  await duration.getByRole("spinbutton").fill("250");
  await duration.getByRole("button", { name: "Set" }).click();
  const frameActions = editor.getByRole("button", { name: "Animate menu" });
  await frameActions.click();
  if (browserName === "chromium") await page.screenshot({ path: info.outputPath("frame-actions.png") });
  await item(page, "Move earlier").click();
  await frameActions.click();
  await item(page, "Move later").click();
  await main(page, "Panels", "Animate", "Delete frame");
  await expect(frameList.getByRole("option")).toHaveCount(2);
  await expectNoErrors(errors);
});

test("Panels groups follow defaults and View and Help stay within a narrow editor", async ({ page, browserName }, info) => {
  await page.setViewportSize({ width: 390, height: 660 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { errors } = await openApp(page);
  const editor = shadow(page);
  await editor.evaluate((el) => el.setAttribute("theme", "light"));
  const panels = editor.getByRole("menu", { name: "Panels", exact: true });
  await editor.getByRole("button", { name: "Panels", exact: true }).click();
  const rows = () => panels.evaluate((menu) => Array.from(menu.children).map((el) =>
    el.matches("hr") ? "|" : el.querySelector(".menu-label")?.textContent));
  // The hint, the checkboxes, then each panel's own group.
  const expected = [undefined, "Tools", "Tool options", "Colors", "Zoom", "Quick actions", "|", "Layers", "Animate", "|",
    "Document", "Tools", "Tool options", "Colors", "Zoom", "Quick actions", "Layers", "Animate"];
  // The Panels button lists exactly what Main › Panels lists.
  expect(await rows()).toEqual(expected);
  await expect(checkbox(page, "Quick actions")).toHaveAttribute("aria-disabled", "true");
  for (const name of ["Tools", "Tool options", "Colors", "Zoom", "Layers", "Animate"]) {
    const toggle = checkbox(page, name);
    const before = await toggle.getAttribute("aria-checked");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", before === "true" ? "false" : "true");
    expect(await rows()).toEqual(expected);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", before!);
  }
  await page.keyboard.press("Escape");
  await main(page, "View");
  await checkbox(page, "Rulers").click();
  await expect(checkbox(page, "Rulers")).toBeChecked();
  await checkbox(page, "Rulers").click();
  await expect(checkbox(page, "Rulers")).not.toBeChecked();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await main(page, "Panels");
  const fromMain = await rows();
  expect(fromMain[0] === "Back to Main" ? fromMain.slice(2) : fromMain).toEqual(expected);
  await expect(panels).toBeInViewport({ ratio: 1 });
  if (browserName === "chromium") await page.screenshot({ path: info.outputPath("panels-light.png") });
  await page.keyboard.press("Escape");
  await item(page, "Help").click();
  const help = editor.getByRole("menu", { name: "Help", exact: true });
  await expect(help).toHaveAccessibleDescription(/^Pixiful (?:\d+\.\d+\.\d+|dev)/);
  await expect(help).toBeInViewport({ ratio: 1 });
  for (const name of ["Pixiful.app website", "Source code on GitHub", "Report a problem"]) {
    const link = item(page, name);
    await expect(link).toHaveAccessibleDescription("Opens in a new tab");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link.locator(".menu-external svg")).toBeVisible();
  }
  if (browserName === "chromium") await page.screenshot({ path: info.outputPath("help-light.png") });
  await item(page, "Shortcuts and gestures").click();
  await expect(editor.getByRole("dialog", { name: "Shortcuts and gestures" })).toBeVisible();
  await expectNoErrors(errors);
});

test("Zoom commands change the same view from Main and the readout", async ({ page }) => {
  await openApp(page);
  const editor = shadow(page);
  const readout = editor.getByRole("button", { name: /^Zoom:/ });
  await main(page, "View", "Zoom", "Actual size (1×)");
  await expect(readout).toHaveText("1×");
  await readout.click();
  await item(page, "Zoom in").click();
  await expect(readout).not.toHaveText("1×");
  await main(page, "View", "Zoom", "Zoom out");
  await expect(readout).toHaveText("1×");
  await readout.click();
  await item(page, "Fit").click();
  await expect(readout).not.toHaveText("1×");
});

test("Main can rename a layer when a short editor puts Layers behind a launcher", async ({ page }) => {
  await page.setViewportSize({ width: 425, height: 142 });
  await openApp(page);
  const editor = shadow(page);
  await main(page, "Panels", "Layers", "Rename layer");
  const dialog = editor.getByRole("dialog", { name: "Rename layer" });
  const input = dialog.getByRole("textbox", { name: "Layer name" });
  await expect(input).toBeFocused();
  await input.fill("Short layout");
  await dialog.getByRole("button", { name: "Rename" }).click();
  await expect(dialog).toBeHidden();
  const launcher = editor.getByRole("button", { name: "Open Layers panel" });
  await launcher.click();
  await expect(editor.getByRole("dialog", { name: "Layers" }).getByText("Short layout", { exact: true })).toBeVisible();
});

test("Palette actions share file and replacement commands with Main", async ({ page, browserName }, info) => {
  await enableFileInjection(page, browserName);
  const { errors } = await openApp(page);
  const editor = shadow(page);
  await click(page, 5, 5);
  const path = info.outputPath("sample.hex");
  await writeFile(path, "#FF7700\n#009955\n");
  await editor.locator(".well").click();
  await editor.getByRole("button", { name: "Palette actions" }).click();
  const picker = page.waitForEvent("filechooser");
  await item(page, "Load palette…").click();
  await (await picker).setFiles(path);
  await expect(editor.locator(".notice")).toHaveText("Loaded 2 colors");
  await main(page, "Panels", "Colors");
  const download = page.waitForEvent("download");
  await item(page, "Save palette").click();
  expect((await download).suggestedFilename()).toBe("Untitled.hex");
  await expect(editor.locator(".notice")).toHaveText("Saved palette as Untitled.hex");
  await main(page, "Panels", "Colors", "Replace with artwork colors");
  const paletteSize = () => editor.evaluate(async (el) => {
    const blob = await (el as unknown as { getProject(): Promise<Blob> }).getProject();
    return (JSON.parse(await blob.text()) as { palette: string[] }).palette.length;
  });
  expect(await paletteSize()).toBe(1);
  await main(page, "Panels", "Colors", "Restore default palette");
  expect(await paletteSize()).toBeGreaterThan(2);
  await expectNoErrors(errors);
});

test("an outside press closes a dialog only when the press starts outside it", async ({ page }) => {
  await openApp(page);
  const editor = shadow(page);
  await main(page, "Drawing", "Rename…");
  const dialog = editor.getByRole("dialog", { name: "Rename drawing" });
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  // A gesture that starts inside the dialog and ends on the scrim keeps it open: a click that
  // lands outside after a drag must not dismiss the window the person was working in.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(8, 8);
  await page.mouse.up();
  await expect(dialog).toBeVisible();
  // A press that starts on the scrim closes it at once.
  await page.mouse.move(8, 8);
  await page.mouse.down();
  await expect(dialog).toBeHidden();
  await page.mouse.up();
});
