/**
 * Host controller and viewport hooks in a real browser, through the generic
 * host example (examples/host-controller/src/host-app.js) served as the
 * no-build static page with the built library.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildIdentity } from "../../scripts/release-plan.mjs";
import { screenAt } from "./helpers.js";

const repo = resolve(import.meta.dirname, "../..");
const types: Record<string, string> = { ".js": "text/javascript", ".css": "text/css", ".map": "application/json" };

test("Help copies the running build and optional host details", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text: string) => Reflect.set(window, "copiedBuildDetails", text) },
    });
  });
  await page.goto("healthz");
  const modulePath = "/lib/index.js";
  const { version, details } = await page.evaluate(async (path) => {
    const editor: typeof import("../../src/index.js") = await import(path);
    return { version: editor.pixifulVersion, details: editor.pixifulVersionDetails };
  }, modulePath);
  expect(version).toBeTruthy();
  // Read by global-setup.ts before the browsers start (see there for why not here).
  const commit = process.env.PIXIFUL_E2E_COMMIT;
  if (commit === undefined) throw new Error("PIXIFUL_E2E_COMMIT is unset: run this suite through playwright.config.ts");
  expect(details).toBe(`Pixiful ${version}${commit ? ` (https://github.com/Shilo/pixiful/commit/${commit.slice(0, 7)})` : ""}`);
  for (const hostBuildDetailsPosition of [undefined, "after", "before"] as const) {
    const displayVersion = hostBuildDetailsPosition ? "Sprite Tools 2.1" : undefined;
    const hostBuildDetails = displayVersion ? ["Sprite Tools 2.1 (https://example.com/commit/abc1234)", ""] : [];
    await page.evaluate(async ({ modulePath, displayVersion, hostBuildDetails, hostBuildDetailsPosition }) => {
      const { createPixelEditor }: typeof import("../../src/index.js") = await import(modulePath);
      document.body.replaceChildren();
      document.body.style.height = "100vh";
      await createPixelEditor(document.body, { displayVersion, hostBuildDetails, hostBuildDetailsPosition });
    }, { modulePath, displayVersion, hostBuildDetails, hostBuildDetailsPosition });
    const editor = page.locator("pixiful-editor");
    await editor.locator(".doc-btn").click();
    await editor.getByRole("menuitem", { name: "Help", exact: true }).click();
    const help = editor.getByRole("menu", { name: "Help" });
    const versionRow = help.getByRole("menuitem", { name: `Pixiful ${displayVersion ?? version}`, exact: true });
    await expect(versionRow).toHaveAccessibleDescription("Copy version details");
    await expect(versionRow.locator(".menu-icon svg")).toBeVisible();
    await expect(versionRow.locator(".menu-action-icon svg")).toBeVisible();
    await expect(help.getByRole("separator")).toHaveCount(1);
    await versionRow.press("Enter");
    const expected = hostBuildDetailsPosition === "before"
      ? [...hostBuildDetails.filter(Boolean), details] : [details, ...hostBuildDetails.filter(Boolean)];
    expect(await page.evaluate(() => Reflect.get(window, "copiedBuildDetails"))).toBe(expected.join("\n"));
    await expect(editor.locator(".notice")).toHaveText("Version details copied.");
  }
  expect(await page.evaluate(async (path) => (await import(path)).pixifulVersion, modulePath)).toBe(version);
  await page.goto("pixiful/");
  await page.waitForFunction(() => document.body.classList.contains("ready"));
  const standalone = page.locator("pixiful-editor");
  await standalone.locator(".doc-btn").click();
  await standalone.getByRole("menuitem", { name: "Help", exact: true }).click();
  const standaloneHelp = standalone.getByRole("menu", { name: "Help" });
  await standaloneHelp.getByRole("menuitem", { name: `Pixiful ${version}`, exact: true }).click();
  expect(await page.evaluate(() => Reflect.get(window, "copiedBuildDetails"))).toBe(details);
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw new DOMException("Blocked", "NotAllowedError"); };
  });
  await standalone.locator(".doc-btn").click();
  await standalone.getByRole("menuitem", { name: "Help", exact: true }).click();
  await standaloneHelp.getByRole("menuitem", { name: `Pixiful ${version}`, exact: true }).click();
  await expect(standalone.locator(".notice")).toHaveText("Could not copy version details.");
});

test("the element asks the host to store unsaved work when the page is unloaded or frozen", async ({ page }) => {
  await page.goto("healthz");
  const asked = await page.evaluate(async (path) => {
    const { createPixelEditor }: typeof import("../../src/index.js") = await import(path);
    document.body.style.height = "100vh";
    const el = await createPixelEditor(document.body);
    const reasons: string[] = [];
    el.addEventListener("persistrequest", (e) => reasons.push(e.detail.reason));
    window.dispatchEvent(new Event("pagehide")); // nothing unsaved: not asked
    el.markUnsaved();
    window.dispatchEvent(new Event("pagehide"));
    document.dispatchEvent(new Event("freeze")); // the same departure with the same work
    window.dispatchEvent(new Event("pageshow"));
    document.dispatchEvent(new Event("freeze"));
    el.remove();
    await new Promise((r) => setTimeout(r));
    window.dispatchEvent(new Event("pageshow"));
    window.dispatchEvent(new Event("pagehide")); // removed: its listeners are gone
    return reasons;
  }, "/lib/index.js");
  expect(asked).toEqual(["pagehide", "freeze"]);
});

test("a fixed-structure host previews and downloads exactly one supplied image", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 390 });
  await page.goto("healthz");
  const suggested = `${"🎨".repeat(49)} - Approved crop`;
  const expected = await page.evaluate(async ({ path, suggested }) => {
    const { createPixelEditor }: typeof import("../../src/index.js") = await import(path);
    const canvas = document.createElement("canvas");
    canvas.width = 2;
    canvas.height = 3;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "green";
    ctx.fillRect(0, 0, 2, 3);
    const encoded = canvas.toDataURL("image/jpeg");
    const blob = await (await fetch(encoded)).blob();
    document.body.replaceChildren();
    document.body.style.height = "100vh";
    const editor = await createPixelEditor(document.body, {
      onSave: () => { throw new Error("Export must not save"); },
      imageDownload: { prepare: () => ({ blob, filename: `${suggested}.jpeg`, label: "Approved crop" }) },
    });
    (await editor.getController()).load({ width: 8, height: 8, layers: [{ key: "a" }], frames: [{ key: "1" }], policy: { preset: "fixed-structure" } });
    return encoded.split(",")[1]!;
  }, { path: "/lib/index.js", suggested });

  const editor = page.locator("pixiful-editor");
  await editor.locator(".doc-btn").click();
  await expect(editor.getByRole("menuitem", { name: "Download project file" })).toHaveCount(0);
  await editor.getByRole("menuitem", { name: "Export…", exact: true }).click();
  const dialog = editor.getByRole("dialog", { name: "Export" });
  await expect(dialog.getByText("Approved crop")).toBeVisible();
  const preview = dialog.getByRole("img", { name: "Image to download" });
  await expect(preview).toBeVisible();
  await expect(dialog.getByText("JPEG · 2 × 3 px")).toBeVisible();
  expect(await preview.evaluate(async (img) => {
    const file = await fetch((img as HTMLImageElement).src);
    return Array.from(new Uint8Array(await file.arrayBuffer()));
  })).toEqual([...Buffer.from(expected, "base64")]);
  await expect(dialog.getByRole("button", { name: "Copy image" })).toHaveCount(0);
  const filename = dialog.getByRole("textbox", { name: "File name" });
  await expect(filename).toHaveValue(suggested);
  const inputBounds = (await filename.boundingBox())!;
  const actionsBounds = (await dialog.locator(".actions").boundingBox())!;
  expect(inputBounds.y + inputBounds.height).toBeLessThanOrEqual(actionsBounds.y);
  await filename.fill("Edited-catalog");
  await filename.press("Enter");
  await expect(dialog).toBeVisible();
  const pending = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download" }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("Edited-catalog.jpg");
  expect(readFileSync((await download.path())!).toString("base64")).toBe(expected);
  await expect(dialog).toHaveCount(0);
});

test("host image preparation is cancelled on Escape and session replacement", async ({ page }) => {
  await page.goto("healthz");
  await page.evaluate(async (path) => {
    const { createPixelEditor }: typeof import("../../src/index.js") = await import(path);
    const request = { count: 0, signal: null as AbortSignal | null, resolve: null as ((value: import("../../src/index.js").HostImageDownload) => void) | null };
    Reflect.set(window, "downloadPreparation", request);
    document.body.replaceChildren();
    document.body.style.height = "100vh";
    await createPixelEditor(document.body, { imageDownload: {
      prepare: (signal) => {
        request.count++;
        request.signal = signal;
        return new Promise((resolve) => { request.resolve = resolve; });
      },
    } });
  }, "/lib/index.js");
  const editor = page.locator("pixiful-editor");
  const toolbar = editor.getByRole("button", { name: "Export", exact: true });
  const dialog = editor.getByRole("dialog", { name: "Export" });
  await toolbar.click();
  await expect(dialog.getByRole("button", { name: "Download" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(toolbar).toBeFocused();
  expect(await page.evaluate(() => Reflect.get(window, "downloadPreparation").signal.aborted)).toBe(true);

  await toolbar.press("ControlOrMeta+Shift+E");
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, "downloadPreparation").count)).toBe(2);
  await page.evaluate(async () => {
    const editor = document.querySelector("pixiful-editor") as import("../../src/index.js").PixelEditorElement;
    const result = Reflect.get(window, "downloadPreparation");
    (await editor.getController()).load({ width: 8, height: 8, layers: [{ key: "a" }], frames: [{ key: "1" }] });
    result.resolve({ blob: new Blob([], { type: "image/png" }), filename: "stale" });
  });
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => Reflect.get(window, "downloadPreparation").signal.aborted)).toBe(true);

  await toolbar.click();
  await page.evaluate(() => Reflect.get(window, "downloadPreparation").resolve({ blob: new Blob([], { type: "image/svg+xml" }), filename: "invalid" }));
  await expect(dialog.getByRole("status")).toContainText("Could not prepare the image");
  await expect(dialog.getByRole("button", { name: "Download" })).toBeDisabled();
  await expect(dialog.getByRole("img")).toHaveCount(0);
});

async function openHost(page: Page) {
  const errors: string[] = [];
  await page.route("**/examples/static-site/vendor/pixiful/**", (route) => {
    const rel = new URL(route.request().url()).pathname.split("/vendor/pixiful/")[1]!;
    const ext = rel.slice(rel.lastIndexOf("."));
    route.fulfill({ body: readFileSync(join(repo, "dist", rel)), contentType: types[ext] ?? "application/octet-stream" });
  });
  await page.route("**/examples/static-site/host-app.js", (r) => r.fulfill({ body: readFileSync(join(repo, "examples/host-controller/src/host-app.js")), contentType: "text/javascript" }));
  await page.route("**/examples/static-site/host.css", (r) => r.fulfill({ body: readFileSync(join(repo, "examples/host-controller/src/host.css")), contentType: "text/css" }));
  await page.goto("examples/static-site/host.html");
  // Clear storage once the first load has finished, so the reload never aborts its lazy imports.
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  await page.evaluate(() => localStorage.clear());
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.reload();
  await page.waitForFunction(() => document.body.dataset.ready === "true");
  await settle(page);
  return { errors };
}

/** Waits two frames so the canvas has painted. */
const settle = (page: Page) => page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

/** Runs code with the controller (`c`) in the page. */
function withCtl<T>(page: Page, fn: string): Promise<T> {
  return page.evaluate(`(async () => { const c = await document.querySelector("pixiful-editor").getController(); ${fn} })()`) as Promise<T>;
}

const state = (page: Page) => withCtl<{ sequence: number; target: { layerId: string; frameId: string }; displayFrameId: string; playing: boolean; undoLabel: string | null; zoom: number; hostTool: string | null }>(page, "return c.getState();");
const guide = (page: Page, id: string) => withCtl<{ x: number; y: number }>(page, `return c.getDraft("guides").find((g) => g.id === "${id}");`);
const clientOf = (page: Page, x: number, y: number) => withCtl<{ x: number; y: number }>(page, `return c.documentToClient({ x: ${x}, y: ${y} });`);

/** RGBA on screen at the center of document pixel (x, y), read from the editor's canvas. */
async function screenPixel(page: Page, x: number, y: number): Promise<number[]> {
  await settle(page);
  return screenAt(page, x, y);
}

async function dragDoc(page: Page, from: [number, number], to: [number, number], opts: { steps?: number; release?: boolean } = {}) {
  const a = await clientOf(page, ...from);
  const b = await clientOf(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: opts.steps ?? 6 });
  if (opts.release !== false) await page.mouse.up();
}

test.describe("host controller example", () => {
  test("source and preview render through one transform; the preview is read-only", async ({ page }) => {
    const { errors } = await openHost(page);
    // Shirt pixel of the body (protected context) in Walk 4.
    expect(await screenPixel(page, 14, 12)).toEqual([51, 102, 204, 255]);
    await page.getByRole("button", { name: "Show preview" }).click();
    expect(await screenPixel(page, 14, 12)).toEqual([46, 158, 107, 255]);
    const seq = (await state(page)).sequence;
    await page.getByRole("button", { name: "Pencil" }).click();
    await dragDoc(page, [20, 14], [22, 14]);
    expect((await state(page)).sequence).toBe(seq);
    await expect(page.locator("#status")).toContainText("Preview is read-only");
    await page.getByRole("button", { name: "Show source artwork" }).click();
    await dragDoc(page, [20, 14], [22, 14]);
    expect((await state(page)).sequence).toBe(seq + 1);
    // The preview recomposes from the edited source; the source itself holds the exact color.
    await page.getByRole("button", { name: "Show preview" }).click();
    expect(await screenPixel(page, 14, 12)).toEqual([46, 158, 107, 255]);
    expect(errors).toEqual([]);
  });

  test("a guide drags with the pointer as one Undo step; empty taps are inert; Escape cancels", async ({ page }) => {
    const { errors } = await openHost(page);
    await page.getByRole("button", { name: "Guides" }).click();
    expect((await state(page)).hostTool).toBe("Guides");
    const hip = await guide(page, "hip");
    const seq = (await state(page)).sequence;
    // Empty tap: nothing happens (no pencil, no history).
    const empty = await clientOf(page, 3, 3);
    await page.mouse.click(empty.x, empty.y);
    expect((await state(page)).sequence).toBe(seq);
    // Drag Hip by (+2, +1).
    await dragDoc(page, [hip.x, hip.y], [hip.x + 2, hip.y + 1]);
    await expect.poll(() => guide(page, "hip")).toEqual({ id: "hip", name: "Hip", x: hip.x + 2, y: hip.y + 1 });
    expect((await state(page)).undoLabel).toBe("Move guide Hip");
    // Escape mid-drag cancels: the guide stays, no history entry.
    const seq2 = (await state(page)).sequence;
    await dragDoc(page, [hip.x + 2, hip.y + 1], [hip.x + 6, hip.y + 4], { release: false });
    await page.keyboard.press("Escape");
    await page.mouse.up();
    expect(await guide(page, "hip")).toMatchObject({ x: hip.x + 2, y: hip.y + 1 });
    expect((await state(page)).sequence).toBe(seq2);
    await expect(page.locator("#status")).toContainText("cancelled (escape)");
    await page.getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => guide(page, "hip")).toMatchObject({ x: hip.x, y: hip.y });
    expect(errors).toEqual([]);
  });

  test("overlapping guides: the selected one is dragged, and hit testing follows zoom and pan", async ({ page }) => {
    await openHost(page);
    await page.getByRole("button", { name: "Guides" }).click();
    await page.getByRole("group", { name: "Choose a guide" }).getByRole("button", { name: "Back hand" }).click();
    const back = await guide(page, "hand-back");
    // Zoom in twice and pan; the overlay and hit testing use the same transform.
    const canvas = page.locator("pixiful-editor .stage canvas");
    await canvas.focus();
    await page.keyboard.press("+");
    await page.keyboard.press("+");
    await withCtl(page, "return null;");
    await dragDoc(page, [back.x, back.y], [back.x - 1, back.y - 1]);
    await expect.poll(() => guide(page, "hand-back")).toMatchObject({ x: back.x - 1, y: back.y - 1 });
    expect(await guide(page, "hand")).toMatchObject({ x: 21.5, y: 19 }); // the overlapping one did not move
  });

  test("playback shows other frames without moving the edit cursor; a tap pauses without painting", async ({ page }) => {
    await openHost(page);
    const before = await state(page);
    await page.getByRole("button", { name: "Pencil" }).click();
    await page.getByRole("button", { name: "Play" }).click();
    await expect.poll(async () => (await state(page)).displayFrameId).not.toBe(before.target.frameId);
    expect((await state(page)).target).toEqual(before.target);
    const p = await clientOf(page, 20, 14);
    await page.mouse.click(p.x, p.y);
    const after = await state(page);
    expect(after.playing).toBe(false);
    expect(after.sequence).toBe(before.sequence);
    expect(after.displayFrameId).toBe(before.target.frameId);
    await expect(page.locator("#scope")).toContainText("Walk 4");
  });

  test("standing reference visit: nudge a guide, come back to the same target and zoom", async ({ page }) => {
    await openHost(page);
    const canvas = page.locator("pixiful-editor .stage canvas");
    await canvas.focus();
    await page.keyboard.press("+");
    const before = await state(page);
    const refBytes = await withCtl<string>(page, "const m = c.mapping(); return [...c.readCel({ layerId: m.layers.body, frameId: m.frames.standing }).data].join();");
    await page.getByRole("button", { name: "Edit standing reference" }).click();
    await expect(page.locator("#scope")).toContainText("editing Body (reference) in Standing reference");
    const shoulder = await guide(page, "shoulder");
    await page.getByRole("button", { name: "Shoulder" }).click();
    await page.getByRole("button", { name: "Nudge right" }).click();
    await expect.poll(() => guide(page, "shoulder")).toMatchObject({ x: shoulder.x + 0.25 });
    // Painting the protected reference is refused.
    await page.getByRole("button", { name: "Pencil" }).click();
    await dragDoc(page, [14, 12], [15, 12]);
    await expect(page.locator("#status")).toContainText("reference context");
    await page.getByRole("button", { name: "Back to frame" }).click();
    const after = await state(page);
    expect(after.target).toEqual(before.target);
    expect(after.zoom).toBe(before.zoom);
    expect(await withCtl<string>(page, "const m = c.mapping(); return [...c.readCel({ layerId: m.layers.body, frameId: m.frames.standing }).data].join();")).toBe(refBytes);
  });

  test("one Undo timeline across a stroke, a cel move and a guide edit", async ({ page }) => {
    await openHost(page);
    const read = () => withCtl<string>(page, "const s = c.getState(); return [...c.readCel(s.target).data].join();");
    const original = await read();
    await page.getByRole("button", { name: "Pencil" }).click();
    await dragDoc(page, [20, 14], [22, 14]);
    const drawn = await read();
    await page.getByRole("button", { name: "Move", exact: true }).click();
    await dragDoc(page, [20, 14], [20, 15]);
    await page.getByRole("button", { name: "Hip" }).click();
    await page.getByRole("button", { name: "Nudge down" }).click();
    const labels: string[] = [];
    for (let i = 0; i < 3; i++) {
      labels.push((await state(page)).undoLabel ?? "");
      await page.getByRole("button", { name: "Undo" }).click();
    }
    expect(labels).toEqual(["Move guide Hip", "Move", "Draw"]);
    expect(await read()).toBe(original);
    await page.getByRole("button", { name: "Redo" }).click();
    expect(await read()).toBe(drawn);
  });

  test("fixed structure and replacement are refused from keyboard, drop and element methods", async ({ page }) => {
    const { errors } = await openHost(page);
    const seq = (await state(page)).sequence;
    const canvas = page.locator("pixiful-editor .stage canvas");
    await canvas.focus();
    await page.keyboard.press("Shift+N"); // new layer
    await page.keyboard.press("Alt+N"); // new frame
    await page.keyboard.press("g"); // Fill is not allowed
    const refused = await page.evaluate(async () => {
      const el = document.querySelector("pixiful-editor") as unknown as { open(s: unknown): Promise<void>; newDocument(): Promise<void>; setTool(t: string): void };
      const out: string[] = [];
      for (const f of [() => el.open(new ImageData(2, 2)), () => el.newDocument(), async () => el.setTool("fill")]) {
        try {
          await f();
          out.push("ok");
        } catch (e) {
          out.push((e as { reason?: { code: string } }).reason?.code ?? String(e));
        }
      }
      // A dropped file is refused too.
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array([137, 80, 78, 71])], "x.png", { type: "image/png" }));
      const stage = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage")!;
      stage.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
      return out;
    });
    expect(refused).toEqual(["replace-disabled", "replace-disabled", "tool-disabled"]);
    await settle(page);
    const s = await state(page);
    expect(s.sequence).toBe(seq);
    expect(await withCtl<number>(page, "return c.getState().layers.length;")).toBe(3);
    expect(await withCtl<number>(page, "return c.getState().frames.length;")).toBe(5);
    expect(errors).toEqual([]);
  });

  test("save acknowledges the captured state and the saved draft reloads", async ({ page }) => {
    await openHost(page);
    await page.getByRole("button", { name: "Hip" }).click();
    await page.getByRole("button", { name: "Nudge right" }).click();
    const hip = await guide(page, "hip");
    // A slow host save: the edit below lands while it is in flight.
    await page.locator("#save").evaluate((b) => ((b as HTMLElement).dataset.delay = "2500"));
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("#status")).toHaveText("Saving…");
    await page.getByRole("button", { name: "Nudge down" }).click(); // edit during the save
    await expect(page.locator("#status")).toContainText("newer changes are not saved yet", { timeout: 10_000 });
    expect(await withCtl<boolean>(page, "return c.getState().dirty;")).toBe(true);
    await page.reload();
    await page.waitForFunction(() => document.body.dataset.ready === "true");
    expect(await guide(page, "hip")).toMatchObject({ x: hip.x, y: hip.y });
  });

  test("removing the element disposes the controller and its hooks; re-inserting keeps the work", async ({ page }) => {
    await openHost(page);
    await page.getByRole("button", { name: "Hip" }).click();
    await page.getByRole("button", { name: "Nudge right" }).click();
    const result = await page.evaluate(async () => {
      const el = document.querySelector("pixiful-editor") as unknown as HTMLElement & { getController(): Promise<{ active: boolean; getState(): { sessionId: string; canUndo: boolean } }> };
      const old = await el.getController();
      const session = old.getState().sessionId;
      const parent = el.parentElement!;
      el.remove();
      await new Promise((r) => setTimeout(r, 20));
      const inactive = !old.active;
      parent.append(el);
      const next = await el.getController();
      return { inactive, same: next.getState().sessionId === session, canUndo: next.getState().canUndo };
    });
    expect(result).toEqual({ inactive: true, same: true, canUndo: true });
  });
});

test.describe("host tool gesture lifecycle", () => {
  test("blur, a built-in tool shortcut and removal each end a guide drag with one cancel and no edit", async ({ page }) => {
    await openHost(page);
    await page.getByRole("button", { name: "Guides" }).click();
    const hip = await guide(page, "hip");
    const seq = (await state(page)).sequence;
    const cancels = () => page.evaluate(() => (window as unknown as { __cancels?: string[] }).__cancels ?? []);
    await withCtl(page, `c.subscribe((e) => { if (e.type === "cancelled") (window.__cancels ??= []).push(e.reason); }); return null;`);
    // Blur.
    await dragDoc(page, [hip.x, hip.y], [hip.x + 3, hip.y], { release: false });
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await page.mouse.up();
    // A built-in tool shortcut (B = Pencil) mid-drag: the host tool ends and the release does not paint.
    await page.getByRole("button", { name: "Guides" }).click();
    await page.locator("pixiful-editor .stage canvas").focus();
    await dragDoc(page, [hip.x, hip.y], [hip.x + 3, hip.y], { release: false });
    await page.keyboard.press("b");
    await page.mouse.up();
    await expect.poll(cancels).toEqual(["blur", "tool-change"]);
    expect((await state(page)).hostTool).toBeNull();
    expect((await state(page)).sequence).toBe(seq);
    expect(await guide(page, "hip")).toMatchObject({ x: hip.x, y: hip.y });
  });

  test("a second finger takes over a one-finger guide drag (Chromium touch)", async ({ browserName, page }) => {
    test.skip(browserName !== "chromium", "multi-touch is driven through the Chrome DevTools Protocol");
    await openHost(page);
    await page.getByRole("button", { name: "Guides" }).click();
    const hip = await guide(page, "hip");
    const seq = (await state(page)).sequence;
    await withCtl(page, `c.subscribe((e) => { if (e.type === "cancelled") (window.__cancels ??= []).push(e.reason); }); return null;`);
    const a = await clientOf(page, hip.x, hip.y);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", points: Array<{ x: number; y: number; id: number }>) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    await touch("touchStart", [{ x: a.x, y: a.y, id: 1 }]);
    await touch("touchMove", [{ x: a.x + 20, y: a.y, id: 1 }]);
    await touch("touchStart", [{ x: a.x + 20, y: a.y, id: 1 }, { x: a.x + 120, y: a.y + 60, id: 2 }]);
    await touch("touchMove", [{ x: a.x + 10, y: a.y, id: 1 }, { x: a.x + 160, y: a.y + 90, id: 2 }]);
    await touch("touchEnd", []);
    await expect.poll(() => page.evaluate(() => (window as unknown as { __cancels?: string[] }).__cancels ?? [])).toEqual([expect.stringMatching(/pinch|second-pointer/)]);
    expect((await state(page)).sequence).toBe(seq);
    expect(await guide(page, "hip")).toMatchObject({ x: hip.x, y: hip.y });
  });
});

test("choosing a frame during playback stops playback on the chosen frame", async ({ page }) => {
  await openHost(page);
  await page.getByRole("button", { name: "Play" }).click();
  await expect.poll(async () => (await state(page)).playing).toBe(true);
  await page.locator("#frame").selectOption("walk-2");
  await expect.poll(async () => (await state(page)).playing).toBe(false);
  const s = await state(page);
  expect(s.displayFrameId).toBe(s.target.frameId);
  await expect(page.locator("#scope")).toContainText("Walk 2");
});

test.describe("review fixes", () => {
  test("file shortcuts never download, pick or export in a host session; Ctrl+S asks the host to save", async ({ page }) => {
    const { errors } = await openHost(page);
    let downloads = 0;
    let choosers = 0;
    page.on("download", () => downloads++);
    page.on("filechooser", () => choosers++);
    await page.getByRole("button", { name: "Hip" }).click();
    await page.getByRole("button", { name: "Nudge right" }).click();
    await page.locator("pixiful-editor .stage canvas").focus();
    await page.keyboard.press("ControlOrMeta+s");
    await expect(page.locator("#status")).toContainText("Saved to this browser's local storage");
    await page.locator("pixiful-editor .stage canvas").focus();
    await page.keyboard.press("ControlOrMeta+o");
    await page.keyboard.press("ControlOrMeta+Shift+e");
    await page.keyboard.press("ControlOrMeta+Alt+n");
    await page.waitForTimeout(300);
    expect(downloads).toBe(0);
    expect(choosers).toBe(0);
    expect(await page.locator("pixiful-editor").evaluate((el) => el.shadowRoot!.querySelectorAll("dialog[open]").length)).toBe(0);
    expect(errors).toEqual([]);
  });

  test("an image open still loading cannot replace a session the host loaded afterwards", async ({ page }) => {
    await openHost(page);
    const png = await page.evaluate(async () => {
      const c = document.createElement("canvas");
      c.width = c.height = 4;
      const b = await new Promise<Blob>((r) => c.toBlob((x) => r(x!), "image/png"));
      return [...new Uint8Array(await b.arrayBuffer())];
    });
    await page.route("**/slow.png", async (route) => {
      await new Promise((r) => setTimeout(r, 800));
      await route.fulfill({ body: Buffer.from(png), contentType: "image/png" });
    });
    const result = await page.evaluate(async () => {
      const el = document.querySelector("pixiful-editor") as unknown as { open(s: string): Promise<void>; getController(): Promise<{ setPolicy(p: unknown): void; load(i: unknown): { sessionId: string }; getState(): { sessionId: string; width: number } }> };
      const c = await el.getController();
      c.setPolicy(null); // replacement allowed when the open starts
      const pending = el.open(new URL("slow.png", location.href).href).catch((e) => String(e));
      const ids = c.load({ width: 8, height: 8, layers: [{ key: "a" }], frames: [{ key: "1" }], policy: { preset: "fixed-structure" } });
      await pending;
      return { same: c.getState().sessionId === ids.sessionId, width: c.getState().width };
    });
    expect(result).toEqual({ same: true, width: 8 });
  });

  test("the keyboard crosshair never paints while a host tool is active or during playback", async ({ page }) => {
    await openHost(page);
    const seq = (await state(page)).sequence;
    await page.getByRole("button", { name: "Pencil" }).click();
    await page.getByRole("button", { name: "Guides" }).click();
    const canvas = page.locator("pixiful-editor .stage canvas");
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Pencil" }).click();
    await page.getByRole("button", { name: "Play" }).click();
    await canvas.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    expect((await state(page)).sequence).toBe(seq);
  });

  test("an interaction removed inside begin() gets exactly one cancel and no commit", async ({ page }) => {
    await openHost(page);
    await withCtl(page, `window.__log = []; c.setInteraction({ label: "Once", begin() { c.setInteraction(null); return { update() {}, commit() { window.__log.push("commit"); }, cancel(r) { window.__log.push("cancel:" + r); } }; } }); return null;`);
    const p = await clientOf(page, 5, 5);
    await page.mouse.click(p.x, p.y);
    expect(await page.evaluate(() => (window as unknown as { __log: string[] }).__log)).toEqual(["cancel:tool-change"]);
  });

  test("a declined touch on blank space still lets a second finger pinch-zoom (Chromium touch)", async ({ browserName, page }) => {
    test.skip(browserName !== "chromium", "multi-touch is driven through the Chrome DevTools Protocol");
    await openHost(page);
    await page.getByRole("button", { name: "Guides" }).click();
    const zoom = (await state(page)).zoom;
    const a = await clientOf(page, 3, 3);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", points: Array<{ x: number; y: number; id: number }>) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    await touch("touchStart", [{ x: a.x, y: a.y, id: 1 }]);
    await touch("touchStart", [{ x: a.x, y: a.y, id: 1 }, { x: a.x + 40, y: a.y + 40, id: 2 }]);
    for (let i = 1; i <= 6; i++) await touch("touchMove", [{ x: a.x - i * 20, y: a.y - i * 20, id: 1 }, { x: a.x + 40 + i * 20, y: a.y + 40 + i * 20, id: 2 }]);
    await touch("touchEnd", []);
    await expect.poll(async () => (await state(page)).zoom).toBeGreaterThan(zoom);
  });

  test("an older, slower save never overwrites a newer one in storage", async ({ page }) => {
    await openHost(page);
    await page.getByRole("button", { name: "Hip" }).click();
    const save = page.getByRole("button", { name: "Save" });
    await page.getByRole("button", { name: "Nudge right" }).click();
    await page.locator("#save").evaluate((b) => ((b as HTMLElement).dataset.delay = "5000"));
    await save.click(); // older, slow
    await page.getByRole("button", { name: "Nudge right" }).click();
    const newest = await guide(page, "hip");
    await page.locator("#save").evaluate((b) => ((b as HTMLElement).dataset.delay = "50"));
    await save.click(); // newer, fast
    await expect(page.locator("#status")).toContainText("finished after a newer one", { timeout: 15_000 });
    await page.reload();
    await page.waitForFunction(() => document.body.dataset.ready === "true");
    expect(await guide(page, "hip")).toMatchObject({ x: newest.x, y: newest.y });
  });

  test("an overlay that leaves save() unmatched and throws cannot clip later drawing", async ({ page }) => {
    await openHost(page);
    const before = await screenPixel(page, 14, 12);
    await withCtl(page, `c.addOverlay({ render(o) { o.ctx.save(); o.ctx.beginPath(); o.ctx.rect(0, 0, 1, 1); o.ctx.clip(); throw new Error("overlay bug"); } }, { order: -1 }); c.invalidateOverlays(); return null;`);
    await settle(page);
    await withCtl(page, `c.invalidateDisplay(); return null;`);
    expect(await screenPixel(page, 14, 12)).toEqual(before);
  });
});

test("a gesture whose target changes inside begin() is cancelled once and never commits", async ({ page }) => {
  await openHost(page);
  await withCtl(page, `window.__log = []; const m = c.mapping(); c.setInteraction({ label: "Hop", begin() { c.setTarget({ layerId: m.layers["back-arm"], frameId: m.frames["walk-1"] }); return { update() {}, commit() { window.__log.push("commit"); }, cancel(r) { window.__log.push("cancel:" + r); } }; } }); return null;`);
  const p = await clientOf(page, 5, 5);
  await page.mouse.click(p.x, p.y);
  expect(await page.evaluate(() => (window as unknown as { __log: string[] }).__log)).toEqual(["cancel:target-change"]);
});

test("the packaged library exports a GIF through its inlined worker (no sourceMappingURL in the package)", async ({ page }) => {
  await page.addInitScript(() => {
    const W = window.Worker;
    (window as unknown as { __workers: number }).__workers = 0;
    window.Worker = class extends W {
      constructor(url: string | URL, opts?: WorkerOptions) {
        super(url, opts);
        (window as unknown as { __workers: number }).__workers++;
      }
    } as typeof Worker;
  });
  const { errors } = await openHost(page);
  const out = await page.evaluate(async () => {
    const el = document.querySelector("pixiful-editor") as unknown as { exportImage(o: { format: string }): Promise<Blob> };
    const b = await el.exportImage({ format: "gif" });
    const head = new TextDecoder().decode(new Uint8Array(await b.slice(0, 6).arrayBuffer()));
    return { head, size: b.size, workers: (window as unknown as { __workers: number }).__workers };
  });
  expect(out.head).toBe("GIF89a");
  expect(out.size).toBeGreaterThan(100);
  expect(out.workers).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("with a fixed palette, Alt-clicking a swatch shows a notice and throws nothing", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("pixiful/");
  await page.waitForFunction(() => document.body.classList.contains("ready"));
  await page.evaluate(async () => {
    const el = document.querySelector("pixiful-editor") as unknown as { getController(): Promise<{ setPolicy(p: unknown): void }> };
    (await el.getController()).setPolicy({ capabilities: { palette: false } });
  });
  const ed = page.locator("pixiful-editor");
  await ed.locator(".well").first().click();
  const swatch = ed.locator(".swatches .swatch[data-hex]:not(.clear)").first();
  await swatch.click({ modifiers: ["Alt"] });
  await expect(ed.locator(".notice")).toContainText("palette is fixed");
  expect(errors).toEqual([]);
});

test.describe("iteration 6 merge, peer review", () => {
  test("a collapsed dock still shows the editor's tool while a host tool is active, and it opens the tool list", async ({ page }) => {
    await page.setViewportSize({ width: 280, height: 280 });
    await page.goto("pixiful/");
    await page.waitForFunction(() => document.body.classList.contains("ready"));
    const ed = page.locator("pixiful-editor");
    await expect(ed.locator(".app")).toHaveClass(/tools-collapsed/);
    await page.evaluate(async () => {
      const el = document.querySelector("pixiful-editor") as unknown as { getController(): Promise<{ setInteraction(i: unknown): void }> };
      (await el.getController()).setInteraction({ label: "Guides", begin: () => undefined });
    });
    const visible = ed.locator(".rail > button[data-tool]:visible");
    await expect(visible).toHaveCount(1);
    await visible.click();
    await expect(ed.locator(".tools-pop button")).not.toHaveCount(0);
  });

  test("a fixed palette hides the actions it would refuse", async ({ page }) => {
    await page.goto("pixiful/");
    await page.waitForFunction(() => document.body.classList.contains("ready"));
    await page.evaluate(async () => {
      const el = document.querySelector("pixiful-editor") as unknown as { getController(): Promise<{ setPolicy(p: unknown): void }> };
      (await el.getController()).setPolicy({ capabilities: { palette: false } });
    });
    const ed = page.locator("pixiful-editor");
    await ed.locator(".well").first().click();
    await expect(ed.locator(".swatch.add")).toBeHidden();
    await expect(ed.locator(".swatches .swatch[data-hex]:not(.clear)").first()).not.toHaveAttribute("data-tip", /removes it/);
  });

  test("the editor's first-run cue never shows in a host session", async ({ page }) => {
    await openHost(page);
    await withCtl(page, `c.load({ width: 8, height: 8, layers: [{ key: "a" }], frames: [{ key: "1" }] }); return null;`);
    await expect(page.locator("pixiful-editor").locator(".start-hint")).toBeHidden();
  });
});

type NativeChromeFixture = {
  controller: import("../../src/index.js").HostEditorController;
  refresh(updated?: boolean, toolControls?: "paired" | "disabled" | "removed", status?: string): void;
  reconnect(): Promise<boolean>;
  calls: string[];
};

declare global {
  interface Window {
    nativeChrome: NativeChromeFixture;
  }
}

/** A full-viewport host dialog, with the same public library an embed loads. */
async function openNativeChrome(page: Page, status?: string) {
  await page.goto("healthz");
  await page.evaluate(async (status) => {
    const modulePath = "/lib/index.js";
    const { createPixelEditor }: typeof import("../../src/index.js") = await import(modulePath);
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-label", "Edit animation");
    dialog.style.cssText = "position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0";
    document.body.replaceChildren(dialog);
    dialog.showModal();

    const calls: string[] = [];
    const editor = await createPixelEditor(dialog, {
      closeLabel: "Close animation editor",
      onClose: () => calls.push("close"),
    });
    // Model the host's dismissal path so that a leaked Escape is observable.
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      calls.push("cancel");
    });
    const controller = await editor.getController();
    controller.load({
      width: 32,
      height: 32,
      layers: [{ key: "body" }],
      frames: [{ key: "walk-1" }, { key: "walk-2" }],
      policy: { preset: "fixed-structure" },
    });
    controller.setSaveControl({ label: "Save changes" });
    controller.subscribe((event) => {
      if (event.type === "save-requested") calls.push("save");
    });

    const interaction: import("../../src/index.js").ViewportInteraction = {
      label: "Adjust joints",
      begin: () => undefined,
    };
    controller.setHostTools([{ button: { label: "Adjust joints", icon: ["M4 12h16"] }, interaction }]);

    const refresh: NativeChromeFixture["refresh"] = (updated = false, toolControls, feedback = status) => {
      controller.setHostChrome({
        controls: [
          {
            id: "state", kind: "select", label: "State", value: "base",
            options: [{ value: "base", label: "Base" }, { value: "armored", label: "Armored" }],
            onChange: (value) => { calls.push("state:" + value); },
          },
          {
            id: "move", kind: "select", label: "Move", value: updated ? "standing" : "walk",
            options: [
              { value: "walk", label: "Walk" },
              { value: "standing", label: "Standing joints" },
              { value: "attack", label: "Attack", disabled: true },
            ],
            onChange: (value) => { calls.push((updated ? "updated move:" : "move:") + value); },
          },
          {
            id: "direction", kind: "select", label: "Direction", value: "south",
            options: [{ value: "south", label: "South" }, { value: "north", label: "North" }],
            onChange: (value) => { calls.push("direction:" + value); },
          },
        ],
        toolOptions: {
          tool: interaction,
          controls: toolControls === "removed" ? [] : [{
            id: "snap", kind: "button", label: "Snap to pixels", pressed: updated,
            disabled: toolControls === "disabled",
            onClick: () => { calls.push(updated ? "updated snap" : "snap"); },
          }, ...(toolControls ? [{
            id: "reset", kind: "button" as const, label: "Reset joints",
            onClick: () => { calls.push("reset"); },
          }] : [])],
          details: Array.from({ length: 40 }, (_, index) => "Joint " + (index + 1) + " · x 12, y 15"),
        },
        ...(feedback ? { status: { text: feedback } } : {}),
      });
    };
    const reconnect = async () => {
      const disposed = new Promise<void>((resolve) => {
        controller.subscribe((event) => {
          if (event.type === "disposed") resolve();
        });
      });
      editor.remove();
      await disposed;
      dialog.append(editor);
      return (await editor.getController()) !== controller;
    };
    window.nativeChrome = { controller, refresh, reconnect, calls };
    refresh();
  }, status);
  const editor = page.locator("pixiful-editor");
  await expect(editor.getByRole("combobox", { name: "Direction" })).toBeVisible();
  return editor;
}

const nativeChromeCalls = (page: Page) => page.evaluate(() => window.nativeChrome.calls);

async function chooseNativeTool(editor: Locator, name: string, current: string) {
  const tool = editor.getByRole("button", { name, exact: true });
  if (!await tool.isVisible()) await editor.getByRole("button", { name: current, exact: true }).click();
  await tool.click();
}

test.describe("native host chrome", () => {
  for (const [layout, size] of Object.entries({ desktop: { width: 1200, height: 700 }, phone: { width: 390, height: 568 } })) {
    test(`${layout}: reveals the host's selected layer inside Layers`, async ({ page }) => {
      const editor = await openNativeChrome(page);
      await page.setViewportSize(size);
      const list = editor.getByRole("list", { name: "Layers" });
      await page.evaluate(() => window.nativeChrome.controller.load({
        width: 32,
        height: 32,
        layers: Array.from({ length: 32 }, (_, i) => ({ key: `layer-${i}`, name: `Layer ${i}` })),
        frames: [{ key: "first" }, { key: "second" }],
        target: { layer: "layer-0", frame: "first" },
        policy: { preset: "fixed-structure" },
      }));
      if (layout === "phone") {
        await expect(list).toBeHidden();
        await editor.getByRole("button", { name: "Layers", exact: true }).click();
      }
      const reveal = async (layer: number) => {
        const row = list.getByRole("button", { name: `Layer ${layer}`, exact: true });
        await expect(row).toHaveAttribute("aria-current", "true");
        await expect.poll(() => row.evaluate((el) => {
          const list = el.closest(".layer-list")!;
          const row = el.closest(".layer")!.getBoundingClientRect();
          const top = list.getBoundingClientRect().top + list.clientTop;
          return {
            above: Math.max(0, Math.floor(top - row.top)),
            below: Math.max(0, Math.floor(row.bottom - top - list.clientHeight)),
          };
        })).toEqual({ above: 0, below: 0 });
        await expect(row).toBeInViewport();
      };
      const target = (layer: number, frame: string) => page.evaluate(({ layer, frame }) => {
        const controller = window.nativeChrome.controller;
        const { layers, frames } = controller.mapping();
        controller.setTarget({ layerId: layers[`layer-${layer}`]!, frameId: frames[frame]! });
      }, { layer, frame });
      await reveal(0);
      const facing = editor.getByRole("combobox", { name: "Direction" });
      await facing.focus();
      const fit = () => page.evaluate(() => window.nativeChrome.controller.documentToClient({ x: 0, y: 0 }));
      const before = await fit();
      await target(31, "first");
      await reveal(31);
      await expect(facing).toBeFocused();
      expect(await fit()).toEqual(before);

      // Browsing a different part of the list should survive a frame-only target change.
      const scrolled = await list.evaluate((el) => {
        el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
        return el.scrollTop;
      });
      expect(scrolled).toBeGreaterThan(0);
      await target(31, "second");
      expect(await list.evaluate(async (el) => {
        await new Promise(requestAnimationFrame);
        return el.scrollTop;
      })).toBe(scrolled);
    });
  }

  test("switching layers retains their thumbnail canvases and keyboard focus", async ({ page }) => {
    const editor = await openNativeChrome(page);
    await page.evaluate(() => window.nativeChrome.controller.load({
      width: 32,
      height: 32,
      layers: [{ key: "body", name: "Body" }, { key: "coat", name: "Coat" }],
      frames: [{ key: "walk" }],
      policy: { preset: "fixed-structure" },
    }));
    const thumbs = editor.locator(".layer-list canvas");
    const layers = editor.getByRole("list", { name: "Layers" });
    if (!(await layers.isVisible())) await editor.getByRole("button", { name: "Layers", exact: true }).click();
    await expect(thumbs).toHaveCount(2);
    const original = await thumbs.elementHandles();
    const body = layers.getByRole("button", { name: "Body", exact: true });
    const coat = layers.getByRole("button", { name: "Coat", exact: true });
    await body.click();
    await expect(body).toHaveAttribute("aria-current", "true");
    await body.press("ArrowUp");
    await expect(coat).toBeFocused();
    await expect(coat).toHaveAttribute("aria-current", "true");
    await expect(body).not.toHaveAttribute("aria-current", "true");
    expect(await thumbs.evaluateAll((nodes, oldNodes) => nodes.every((node, index) => node === oldNodes[index]), original)).toBe(true);
  });

  test("fullscreen keeps the modal editor visible", async ({ page }) => {
    const editor = await openNativeChrome(page);
    test.skip(!(await page.evaluate(() => document.fullscreenEnabled)), "Fullscreen is unavailable");
    await page.evaluate(() => window.nativeChrome.controller.setHostChrome({
      fullscreen: { enterLabel: "Enter full screen", exitLabel: "Exit full screen" },
    }));
    const documentMenu = editor.locator(".doc-btn");
    await documentMenu.click();
    await editor.getByRole("menuitem", { name: "View", exact: true }).click();
    await editor.getByRole("menuitem", { name: "Screen", exact: true }).click();
    await editor.getByRole("menuitem", { name: "Enter full screen" }).click();
    await expect.poll(() => editor.evaluate((el) => document.fullscreenElement === el)).toBe(true);
    await expect(editor.getByRole("button", { name: "Close animation editor" })).toBeInViewport();
    await documentMenu.click();
    await editor.getByRole("menuitem", { name: "View", exact: true }).click();
    await editor.getByRole("menuitem", { name: "Screen", exact: true }).click();
    await editor.getByRole("menuitem", { name: "Exit full screen" }).click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
    await expect(editor).toBeVisible();
    expect(await nativeChromeCalls(page)).toEqual([]);
  });

  test("a very short host keeps Main menu and native selectors reachable", async ({ page }) => {
    await page.setViewportSize({ width: 425, height: 142 });
    const editor = await openNativeChrome(page);
    await editor.locator(".doc-btn").click();
    await expect(editor.getByRole("menu", { name: "Main", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await editor.getByRole("combobox", { name: "Direction" }).selectOption("north");
    await expect.poll(() => nativeChromeCalls(page)).toContain("direction:north");
  });

  for (const { layout, width, height, hasTouch } of [
    { layout: "desktop", width: 1440, height: 900, hasTouch: false },
    { layout: "compact portrait", width: 320, height: 568, hasTouch: true },
    { layout: "short landscape", width: 844, height: 390, hasTouch: true },
  ]) {
    test.describe(layout, () => {
      test.use({ viewport: { width, height }, hasTouch });

      test("artwork controls fit beside tool options and the first stroke keeps its position", async ({ page }) => {
        const editor = await openNativeChrome(page);
        await page.evaluate(() => {
          const { controller } = window.nativeChrome;
          controller.setTool("pencil");
          controller.setHostChrome({
            controls: [
              { id: "artwork", kind: "select", label: "Artwork", value: "walk",
                options: [{ value: "walk", label: "Walk" }], onChange: () => {} },
              { id: "facing", kind: "select", label: "Facing", value: "south",
                options: [{ value: "south", label: "South" }], onChange: () => {} },
            ],
          });
        });
        await settle(page);

        const selectors = editor.locator(".host-controls");
        const options = editor.locator(".bar.ctx:visible, .options-more:visible");
        const artwork = editor.getByRole("combobox", { name: "Artwork" });
        const facing = editor.getByRole("combobox", { name: "Facing" });
        await artwork.click({ trial: true });
        await facing.click({ trial: true });
        if (width > 640) {
          const selectorBox = (await selectors.boundingBox())!;
          const optionsBox = (await options.boundingBox())!;
          expect(Math.abs(selectorBox.y - optionsBox.y)).toBeLessThan(1);
          expect(optionsBox.x).toBeGreaterThan(selectorBox.x + selectorBox.width);
          await expect(options).toBeInViewport({ ratio: 1 });
        } else {
          await expect(options).toHaveCount(0);
          await expect(editor.getByRole("button", { name: "Tool options" })).toBeVisible();
        }

        const geometry = () => page.evaluate(() => {
          const { controller } = window.nativeChrome;
          const { width, height, zoom } = controller.getState();
          const root = document.querySelector("pixiful-editor")!.shadowRoot!;
          return {
            lead: root.querySelector(".bar.lead")!.getBoundingClientRect().toJSON(),
            selectors: root.querySelector(".host-controls")!.getBoundingClientRect().toJSON(),
            start: controller.documentToClient({ x: 0, y: 0 }),
            end: controller.documentToClient({ x: width, y: height }),
            zoom,
          };
        });
        const before = await geometry();
        expect(await page.evaluate(() => window.nativeChrome.controller.getState().canUndo)).toBe(false);
        const point = await clientOf(page, 16.5, 16.5);
        await page.mouse.click(point.x, point.y);
        await expect.poll(() => page.evaluate(() => window.nativeChrome.controller.getState().canUndo)).toBe(true);
        await settle(page);
        expect(await geometry()).toEqual(before);
      });

      test("feedback preserves canvas, artboard and toolbar geometry", async ({ page }) => {
        const editor = await openNativeChrome(page);
        const canvas = editor.getByRole("application");
        const status = editor.getByRole("status");
        const hostFeedback = editor.locator(".host-status");
        const geometry = async () => {
          await settle(page);
          return canvas.evaluate((element: HTMLCanvasElement) => {
            const { controller } = window.nativeChrome;
            const { width, height, zoom } = controller.getState();
            const root = element.getRootNode() as ShadowRoot;
            const toolbars = root.querySelectorAll("[role=toolbar], .host-controls, .options-more");
            return {
              canvas: element.getBoundingClientRect().toJSON(),
              backingSize: [element.width, element.height],
              artboard: {
                start: controller.documentToClient({ x: 0, y: 0 }),
                end: controller.documentToClient({ x: width, y: height }),
                zoom,
              },
              toolbars: [...toolbars].map((bar) => bar.getBoundingClientRect().toJSON()),
            };
          });
        };
        const receivesCanvasInput = (feedback: Locator) => feedback.evaluate((element) => {
          const { left, top, width, height } = element.getBoundingClientRect();
          const root = element.getRootNode() as ShadowRoot;
          return root.elementFromPoint(left + width / 2, top + height / 2) === root.querySelector(".stage canvas");
        });
        const setStatus = (text: string) => page.evaluate((text) => {
          window.nativeChrome.refresh(false, undefined, text);
        }, text);
        const showStatus = async (text: string) => {
          await setStatus(text);
          await expect(hostFeedback).toBeVisible();
          await expect(hostFeedback).toHaveText(text);
          await expect(status.filter({ hasText: text })).toHaveText(text);
          expect(await receivesCanvasInput(hostFeedback)).toBe(true);
        };

        const fitted = await geometry();
        expect(fitted.canvas).toMatchObject({ x: 0, y: 0, width, height });
        expect(fitted.artboard.start.x).toBeGreaterThanOrEqual(0);
        expect(fitted.artboard.start.y).toBeGreaterThanOrEqual(0);
        expect(fitted.artboard.end.x).toBeLessThanOrEqual(width);
        expect(fitted.artboard.end.y).toBeLessThanOrEqual(height);

        const longStatus = "The standing reference is ready. Joint adjustments apply to the current frame only, and the artwork in the other frames stays in its current position.";
        for (const text of ["Reference ready", longStatus]) {
          await showStatus(text);
          expect(await geometry()).toEqual(fitted);
          const toast = (await hostFeedback.boundingBox())!;
          expect(toast.x).toBeGreaterThanOrEqual(fitted.canvas.left);
          expect(toast.y).toBeGreaterThanOrEqual(fitted.canvas.top);
          expect(toast.x + toast.width).toBeLessThanOrEqual(fitted.canvas.right + 1);
          expect(toast.y + toast.height).toBeLessThanOrEqual(fitted.canvas.bottom + 1);
        }
        await setStatus("");
        await expect(hostFeedback).toBeHidden();
        await expect(status.filter({ hasText: longStatus })).toHaveCount(0);
        expect(await geometry()).toEqual(fitted);

        await canvas.press("=");
        const zoomed = await geometry();
        expect(zoomed.artboard.zoom).toBeGreaterThan(fitted.artboard.zoom);
        const center = await clientOf(page, 16, 16);
        await page.mouse.move(center.x, center.y);
        await page.mouse.down({ button: "middle" });
        await page.mouse.move(center.x + 24, center.y + 16, { steps: 3 });
        await page.mouse.up({ button: "middle" });
        const adjusted = await geometry();
        expect(adjusted.artboard.start.x).toBeGreaterThan(zoomed.artboard.start.x);
        expect(adjusted.artboard.start.y).toBeGreaterThan(zoomed.artboard.start.y);
        await showStatus(longStatus);
        expect(await geometry()).toEqual(adjusted);

        await page.evaluate(() => window.nativeChrome.controller.fit());
        const refitted = await geometry();
        const save = editor.getByRole("button", { name: "Save changes" });
        await save.click();
        expect(await nativeChromeCalls(page)).toEqual(["save"]);
        const saveError = "Could not save the current frame. Try again.";
        await page.evaluate((message) => {
          window.nativeChrome.controller.setSaveState({ status: "error", message });
        }, saveError);
        const notice = editor.locator(".notice");
        await expect(notice).toBeVisible();
        await expect(notice).toHaveText(saveError);
        await expect(editor.locator('[role="status"], [aria-live="polite"]').filter({ hasText: saveError })).toHaveText(saveError);
        expect(await receivesCanvasInput(notice)).toBe(true);
        expect(await geometry()).toEqual(refitted);
        await save.click({ trial: true });
        await editor.getByRole("combobox", { name: "Direction" }).click({ trial: true });

        await page.evaluate(() => {
          const { controller } = window.nativeChrome;
          controller.setSaveState({ status: "idle" });
          controller.setSaveControl({ label: "Save changes", feedback: "button" });
        });
        await expect(notice).toBeHidden({ timeout: 8000 });
        const withSaveIndicator = await geometry();
        const centered = (selector: string) => save.evaluate((button, selector) => {
          const face = [...button.querySelectorAll<HTMLElement>(selector)]
            .find((element) => element.getClientRects().length && getComputedStyle(element).visibility === "visible")!;
          const midpoint = (element: Element) => {
            const rect = element.getBoundingClientRect();
            return rect.left + rect.width / 2;
          };
          return Math.abs(midpoint(button) - midpoint(face));
        }, selector);
        const indicator = save.locator(".save-indicator");
        await expect(indicator).toBeHidden();
        expect(await centered(".save-glyph > svg")).toBeLessThan(1);
        for (const state of ["saving", "saved", "error"] as const) {
          const description = state === "saving" ? "Saving…" : state === "saved" ? "Saved" : saveError;
          await page.evaluate(({ state, description }) => {
            window.nativeChrome.controller.setSaveControl({
              label: "Save changes", feedback: "button", detail: "Recovery draft available.",
            });
            window.nativeChrome.controller.setSaveState({ status: state, message: description });
          }, { state, description });
          await expect(save).toHaveAccessibleDescription(new RegExp("S\\. " + description.replace(".", "\\.") + " Recovery draft available\\."));
          await expect(save).toHaveAttribute("aria-busy", String(state === "saving"));
          await expect(indicator).toBeVisible();
          expect(await centered(".save-indicator")).toBeLessThan(1);
          await expect(save.locator(".save-glyph > svg")).toBeHidden();
          await expect(notice).toBeHidden();
          expect(await geometry()).toEqual(withSaveIndicator);
        }
        await editor.locator(".doc-btn").click();
        const menu = editor.getByRole("menu");
        const draftNote = menu.getByText("Recovery draft available.", { exact: true });
        await expect(draftNote).toBeVisible();
        await expect(menu.getByRole("menuitem", { name: "Recovery draft available." })).toHaveCount(0);
        await expect(editor.locator(".pop")).toBeInViewport({ ratio: 1 });
        await menu.getByRole("menuitem", { name: "Help", exact: true }).click({ trial: true });
      });
    });
  }

  test("zen mode retains the host's Save, Close and timeline selector", async ({ page }) => {
    await page.setViewportSize({ width: 500, height: 520 });
    const editor = await openNativeChrome(page);
    await page.evaluate(() => window.nativeChrome.controller.setHostChrome({
      timelineControls: [{ id: "clip", kind: "select", label: "Clip", value: "walk", options: [{ value: "walk", label: "Walk" }], onChange: () => {} }],
    }));
    const doc = editor.locator(".doc-btn");
    await doc.press("f");
    await expect(editor.locator(".app.zen-mode")).toHaveCount(1);
    await expect(editor.locator(".bar.lead .zen-btn")).toBeVisible();
    await expect(doc).toBeFocused();
    await expect(doc).toBeVisible();
    await expect(editor.getByRole("button", { name: "Save changes" })).toBeVisible();
    await expect(editor.getByRole("button", { name: "Close animation editor" })).toBeVisible();
    await expect(editor.getByRole("combobox", { name: "Clip" })).toBeVisible();
    await expect(editor.locator(".rail")).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(doc).toBeFocused();
    await expect(editor.locator(".rail")).toBeVisible();
    expect(await page.evaluate(() => window.nativeChrome.calls)).not.toContain("cancel");
  });

  test("host timeline and layer growth preserve a fitted view when the canvas is clear", async ({ page }) => {
    const editor = await openNativeChrome(page);
    await page.evaluate(() => {
      const { controller } = window.nativeChrome;
      controller.setPolicy(null);
      controller.setHostChrome({ timelineControls: [
        { id: "clip", kind: "select", label: "Clip", value: "walk", options: [{ value: "walk", label: "Walk" }], onChange: () => {} },
      ] });
    });
    await editor.getByRole("button", { name: "Layers", exact: true }).click();
    const canvas = editor.getByRole("application");
    const layers = editor.getByRole("complementary", { name: "Layers" });
    await expect(layers).toBeVisible();
    await settle(page);
    const view = await canvas.getAttribute("data-view");
    await editor.getByRole("button", { name: "New frame", exact: true }).click();
    await expect(editor.getByRole("option", { name: "Frame 3" })).toBeVisible();
    await layers.getByRole("button", { name: "New layer", exact: true }).click();
    await expect(layers.locator(".layer")).toHaveCount(2);
    await settle(page);
    await expect(canvas).toHaveAttribute("data-view", view!);
  });

  test("timeline selectors, fitted view and fixed structure stay usable", async ({ page }) => {
    const editor = await openNativeChrome(page);
    await page.evaluate(() => {
      const { controller } = window.nativeChrome;
      const occurrences = controller.getState().frames.map(({ id }) => ({ frameId: id }));
      controller.setClips([{ key: "walk", name: "Walk · South", occurrences }]);
      controller.setActiveClip("walk");
      controller.setHostChrome({
        fitLabel: "Fit artwork",
        paintPalette: ["#e06050", "#173477"],
        timelineControls: [
          { id: "animation", kind: "select", label: "Animation", value: "walk",
            options: [{ value: "walk", label: "Walk" }, { value: "long", label: "Long cross punch" }], onChange: () => {} },
          { id: "facing", kind: "select", label: "Facing", value: "south",
            options: [{ value: "south", label: "South" }, { value: "north-east", label: "North-east" }], onChange: () => {} },
        ],
      });
    });
    const animation = editor.getByRole("combobox", { name: "Animation" });
    const facing = editor.getByRole("combobox", { name: "Facing" });
    const fit = editor.getByRole("button", { name: "Fit artwork" });
    const filmstrip = editor.getByRole("listbox", { name: "Walk · South: frames" });
    await expect(filmstrip).toBeVisible();
    await expect(editor.locator(".host-controls")).toBeHidden();
    await expect(editor.locator(".clip-name")).toBeHidden();
    await expect(editor.locator(".quick .swatch")).toHaveCount(2);
    await expect(editor.locator(".quick .swatch").first()).toHaveAttribute("data-hex", "#e06050");
    await expect(editor.locator(".well")).toHaveAttribute("aria-label", "Colors: primary #173477, secondary #e06050");
    // Fixed frames leave the strip only its handle's window rows.
    await expect(editor.getByRole("button", { name: "Animate menu" })).toBeVisible();
    await expect(editor.getByRole("button", { name: /^(New|Duplicate|Delete) frame$/ })).toHaveCount(0);
    await expect(editor.getByRole("spinbutton", { name: "Frame duration in milliseconds" })).toHaveCount(0);
    await expect(animation).toBeInViewport({ ratio: 1 });
    await expect(facing).toBeInViewport({ ratio: 1 });
    for (const dropdown of [animation, facing]) {
      const style = await dropdown.evaluate((field) => {
        const { appearance, alignItems } = getComputedStyle(field);
        const fieldRect = field.getBoundingClientRect();
        const arrowRect = field.parentElement!.querySelector(".dropdown-chevron svg")!.getBoundingClientRect();
        const alignment = fieldRect.top + fieldRect.height / 2 - (arrowRect.top + arrowRect.height / 2);
        return { appearance, alignItems, height: fieldRect.height, alignment, chevronSize: arrowRect.width, inset: fieldRect.right - arrowRect.right };
      });
      if (style.appearance === "base-select") expect(style.alignItems).toBe("center");
      expect(style.height).toBe(28);
      expect(Math.abs(style.alignment)).toBeLessThan(1);
      expect(style.chevronSize).toBe(14);
      expect(style.inset).toBeCloseTo(6);
    }

    const canvas = editor.getByRole("application");
    await fit.click();
    await settle(page);
    const geometry = () => page.evaluate(() => {
      const c = window.nativeChrome.controller;
      return { origin: c.documentToClient({ x: 0, y: 0 }), zoom: c.getState().zoom };
    });
    const fitted = await geometry();
    await page.evaluate(() => window.nativeChrome.controller.setTool("move"));
    await settle(page);
    expect(await geometry()).toEqual(fitted);
    await page.evaluate(() => window.nativeChrome.controller.setTool("pencil"));
    await settle(page);
    expect(await geometry()).toEqual(fitted);
    await canvas.press("=");
    const center = await clientOf(page, 16, 16);
    await page.mouse.move(center.x, center.y);
    await page.mouse.down({ button: "middle" });
    await page.mouse.move(center.x + 20, center.y + 10);
    await page.mouse.up({ button: "middle" });
    const adjusted = await geometry();
    expect(adjusted).not.toEqual(fitted);
    await page.mouse.click(center.x, center.y, { button: "middle" });
    expect(await geometry()).toEqual(adjusted);
    await page.mouse.click(center.x, center.y, { button: "middle" });
    await expect.poll(geometry).toEqual(fitted);

    await page.mouse.click(center.x, center.y, { button: "middle" });
    await page.mouse.wheel(0, -100);
    await expect.poll(geometry).not.toEqual(fitted);
    const afterWheel = await geometry();
    await page.mouse.click(center.x, center.y, { button: "middle" });
    expect(await geometry()).toEqual(afterWheel);

    const timeline = editor.getByRole("button", { name: "Animate", exact: true });
    await timeline.click();
    await expect(filmstrip).toBeHidden();
    await expect(animation).toBeVisible();
    await timeline.click();
    await expect(filmstrip).toBeVisible();
    await page.setViewportSize({ width: 320, height: 568 });
    const overflow = editor.getByRole("button", { name: "Animate menu" });
    await overflow.click();
    const menu = editor.getByRole("menu");
    // The frame steps the strip has no room for, and Hide (every panel menu ends with it).
    await expect(menu.getByRole("menuitem")).toHaveCount(3);
    await expect(menu.getByRole("menuitem", { name: /^(Previous|Next) frame/ })).toHaveCount(2);
    await expect(menu.getByRole("menuitem", { name: "Hide Animate" })).toHaveCount(1);
    await expect(menu.getByRole("menuitemcheckbox", { name: "Onion skin", exact: true })).toHaveCount(1);
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(overflow).toBeVisible();
    await expect(menu).toBeHidden();
    await animation.focus();
    await page.evaluate(() => window.nativeChrome.controller.setActiveClip(null));
    await expect(animation).toBeFocused();
    await expect(filmstrip).toBeHidden();
    for (const [width, height] of [[320, 568], [844, 390]]) {
      await page.setViewportSize({ width: width!, height: height! });
      await expect(animation).toBeInViewport({ ratio: 1 });
      await expect(facing).toBeInViewport({ ratio: 1 });
      await expect(fit).toBeInViewport({ ratio: 1 });
    }
  });

  test("keyboard paint rejection announces the reason instead of success", async ({ page }) => {
    const editor = await openNativeChrome(page);
    await page.evaluate(() => {
      const { controller } = window.nativeChrome;
      controller.setTool("pencil");
      controller.setPolicy({ preset: "fixed-structure", previewPaint: () => "Choose an approved shade." });
    });
    const canvas = editor.getByRole("application");
    await canvas.press("Enter");
    await canvas.press("Enter");
    await expect(editor.getByRole("status").filter({ hasText: "Choose an approved shade." })).toHaveText("Choose an approved shade.");
    expect(await page.evaluate(() => window.nativeChrome.controller.getState().canUndo)).toBe(false);
  });

  test("named selectors route the user's changes alongside the native Close action", async ({ page }) => {
    const editor = await openNativeChrome(page);
    const move = editor.getByRole("combobox", { name: "Move", exact: true });
    await expect(move).toHaveValue("walk");
    await expect(move.locator("option", { hasText: "Attack" })).toBeDisabled();
    await expect(editor.getByRole("combobox", { name: "Direction" })).toHaveValue("south");
    await expect(editor.getByRole("combobox", { name: "State" })).toHaveValue("base");
    expect(await nativeChromeCalls(page)).toEqual([]);

    await move.selectOption({ label: "Standing joints" });
    await editor.getByRole("combobox", { name: "Direction" }).selectOption({ label: "North" });
    await editor.getByRole("combobox", { name: "State" }).selectOption({ label: "Armored" });
    await editor.getByRole("button", { name: "Close animation editor" }).click();
    expect(await nativeChromeCalls(page)).toEqual(["move:standing", "direction:north", "state:armored", "close"]);
  });

  test.describe("compact touch layout", () => {
    test.use({ hasTouch: true });

    for (const { width, height } of [{ width: 320, height: 568 }, { width: 844, height: 390 }]) {
      test(`the host controls remain reachable at ${width} × ${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        const editor = await openNativeChrome(page);
        const selectorNames = ["State", "Move", "Direction"];
        const actionNames = ["Save changes", "Close animation editor"];
        const selectors = selectorNames.map((name) => editor.getByRole("combobox", { name, exact: true }));
        const actions = actionNames.map((name) => editor.getByRole("button", { name, exact: true }));
        const coarse = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
        for (const control of [...selectors, ...actions, editor.getByRole("button", { name: "Pencil", exact: true })]) {
          await expect(control).toBeInViewport({ ratio: 1 });
          await control.click({ trial: true });
          if (coarse) {
            // Its resting size: an icon button scales as it appears and when pressed (styles.ts), and a box measured in the
            // last frames of that animation comes out a fraction of a pixel short.
            await control.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished.catch(() => {}))));
            const box = (await control.boundingBox())!;
            expect(box.height).toBeGreaterThanOrEqual(44);
            expect(box.width).toBeGreaterThanOrEqual(44);
          }
        }

        const names = [...selectorNames, ...actionNames];
        const focusable = [...selectors, ...actions].map((control) => control.and(editor.locator(":focus")));
        const reached = new Set<string>();
        for (let i = 0; i < 40 && reached.size < names.length; i++) {
          await page.keyboard.press("Tab");
          const focused = await Promise.all(focusable.map((control) => control.count()));
          focused.forEach((count, index) => { if (count === 1) reached.add(names[index]!); });
        }
        expect([...reached].sort()).toEqual([...names].sort());
        const close = actions[1]!;
        await close.focus();
        await page.keyboard.press("Enter");
        await close.tap();
        expect(await nativeChromeCalls(page)).toEqual(["close", "close"]);
      });
    }

    test("a long mirror action stays visible beside the two selectors at 320px", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      const editor = await openNativeChrome(page);
      const label = "Nordwesten bearbeiten (Quelle für Südwesten)";
      await page.evaluate((label) => {
        const { controller, calls } = window.nativeChrome;
        const art = "Außergewöhnlich langer Artworkname";
        controller.setHostChrome({
          controls: [
            { id: "source", kind: "select", label: "Animation", value: "walk",
              options: [{ value: "walk", label: art }], onChange: () => {} },
            { id: "direction", kind: "select", label: "Blickrichtung", value: "sw",
              options: [{ value: "sw", label: "Südwesten (gespiegelt)" }], onChange: () => {} },
            { id: "mirror", kind: "button", label, icon: "flipH", onClick: () => { calls.push("mirror"); } },
          ],
        });
        const app = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector<HTMLElement>(".app")!;
        app.style.setProperty("--pixiful-safe-l", "12px");
        app.style.setProperty("--pixiful-safe-r", "10px");
      }, label);
      const controls = editor.locator(".host-controls");
      const mirror = controls.getByRole("button", { name: label });
      const fields = controls.getByRole("combobox");
      await expect(fields).toHaveCount(2);
      await expect.poll(() => controls.evaluate((row) => {
        const bounds = row.getBoundingClientRect();
        return row.scrollWidth <= row.clientWidth && bounds.left >= 12 && bounds.right <= 310;
      })).toBe(true);
      await expect(mirror).toBeInViewport({ ratio: 1 });
      for (const control of [fields.nth(0), fields.nth(1), mirror]) {
        await control.click({ trial: true });
        if (await page.evaluate(() => matchMedia("(pointer: coarse)").matches)) {
          const { width, height } = (await control.boundingBox())!;
          expect(Math.min(width, height)).toBeGreaterThanOrEqual(44);
        }
      }
      await expect(mirror).toHaveText(label);
      expect(await mirror.locator("span").last().evaluate((text) => {
        const range = document.createRange();
        range.selectNodeContents(text);
        const button = text.parentElement!.getBoundingClientRect();
        return [...range.getClientRects()].every((line) => line.left >= button.left && line.right <= button.right);
      })).toBe(true);
      await mirror.tap();
      expect(await nativeChromeCalls(page)).toEqual(["mirror"]);
    });

    test("a long German Save label stays the icon's full name and tooltip", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      const editor = await openNativeChrome(page);
      const label = "In „Der Wanderer mit dem sehr langen Namen und dem Stahlschwert“ speichern";
      await page.evaluate((label) => {
        window.nativeChrome.controller.setSaveControl({ label, compactLabel: "Speichern" });
      }, label);
      const save = editor.getByRole("button", { name: label, exact: true });
      await expect(save.locator(".save-glyph > svg")).toBeVisible();
      expect((await save.boundingBox())!.width).toBeLessThan(60);
      await expect(save).toHaveAttribute("data-tip", new RegExp("^" + label));
      await expect(save).toBeInViewport({ ratio: 1 });
      await save.tap();
      expect(await nativeChromeCalls(page)).toEqual(["save"]);
    });

    test("native Options stays usable in short landscape", async ({ page }) => {
      const editor = await openNativeChrome(page, "Joint adjustments are applied to the current frame.");
      await page.evaluate(() => {
        const controller = window.nativeChrome.controller;
        const occurrences = controller.getState().frames.map(({ id }) => ({ frameId: id }));
        controller.setClips([{ key: "walk", name: "Walk", occurrences }]);
        controller.setActiveClip("walk");
      });
      const frames = editor.getByRole("listbox", { name: "Walk: frames" });
      await expect(frames).toBeVisible();
      await page.evaluate(() => window.nativeChrome.controller.setActiveClip(null));
      await expect(editor.getByRole("button", { name: "Animate", exact: true })).toBeHidden();
      await expect(editor.locator(".timeline")).toBeHidden();
      await page.setViewportSize({ width: 844, height: 390 });
      await chooseNativeTool(editor, "Adjust joints", "Pencil");
      const trigger = editor.getByRole("button", { name: /^(Tool|More) options$/ });
      await expect(trigger).toBeInViewport({ ratio: 1 });
      await trigger.tap();
      const options = editor.getByRole("dialog", { name: "Tool options" });
      await expect.poll(async () => {
        const { left, right } = await page.evaluate(() => {
          const controller = window.nativeChrome.controller;
          return {
            left: controller.documentToClient({ x: 0, y: 0 }).x,
            right: controller.documentToClient({ x: controller.getState().width, y: 0 }).x,
          };
        });
        const bounds = await options.boundingBox();
        return !!bounds && (bounds.x >= right || bounds.x + bounds.width <= left);
      }).toBe(true);
      const inline = editor.getByRole("toolbar", { name: "Tool options" }).getByRole("button", { name: "Snap to pixels" });
      const snap = options.getByRole("button", { name: "Snap to pixels" });
      if (await snap.isVisible()) {
        await expect(snap).toBeFocused();
        await snap.tap();
      }
      await trigger.tap();
      await expect(options).toHaveCount(0);
      await expect(trigger).toBeFocused();
      if (await inline.isVisible()) await inline.tap();
      expect(await nativeChromeCalls(page)).toEqual(["snap"]);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.evaluate(() => window.nativeChrome.controller.setActiveClip("walk"));
      await expect(frames).toBeVisible();
    });
  });

  test("refreshing a focused selector applies the new value and invokes the current callback once", async ({ page }) => {
    const editor = await openNativeChrome(page);
    const move = editor.getByRole("combobox", { name: "Move", exact: true });
    await move.focus();
    await page.evaluate(() => window.nativeChrome.refresh(true));
    await expect(move).toBeFocused();
    await expect(move).toHaveValue("standing");
    expect(await nativeChromeCalls(page)).toEqual([]);
    await move.selectOption("walk");
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => nativeChromeCalls(page)).toEqual(["updated move:walk", "save"]);
  });

  test("host tool options scroll without zooming and Escape returns focus without closing the host", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const editor = await openNativeChrome(page);
    await chooseNativeTool(editor, "Adjust joints", "Pencil");
    const trigger = editor.getByRole("button", { name: /^(More options|Tool options)$/ });
    await trigger.click();
    const snap = editor.getByRole("button", { name: "Snap to pixels" });
    await expect(snap).toBeFocused();
    await expect(snap).toHaveAttribute("aria-pressed", "false");
    await page.evaluate(() => window.nativeChrome.refresh(true));
    await expect(snap).toBeFocused();
    await expect(snap).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Enter");
    expect(await nativeChromeCalls(page)).toEqual(["updated snap"]);
    await editor.getByRole("button", { name: "Close animation editor" }).click({ trial: true });

    const zoom = () => page.evaluate(() => window.nativeChrome.controller.getState().zoom);
    await settle(page);
    const before = await zoom();
    const scroll = editor.locator(".pop").filter({ has: page.getByRole("button", { name: "Snap to pixels" }) });
    // Use the editor popover's own scroll surface, above the canvas that would otherwise zoom.
    await scroll.hover();
    await page.mouse.wheel(0, 420);
    await expect.poll(() => scroll.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    expect(await zoom()).toBe(before);

    await page.keyboard.press("Escape");
    await expect(snap).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(page.getByRole("dialog", { name: "Edit animation" })).toBeVisible();
    expect(await nativeChromeCalls(page)).toEqual(["updated snap"]);

    await chooseNativeTool(editor, "Pencil", "Adjust joints");
    await trigger.click();
    await expect(editor.getByRole("dialog", { name: "Tool options" })).toBeVisible();
    await expect(snap).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect.poll(() => nativeChromeCalls(page)).toEqual(["updated snap", "cancel"]);
  });

  test("Options keeps focus when the host disables or removes the active control", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const editor = await openNativeChrome(page);
    await chooseNativeTool(editor, "Adjust joints", "Pencil");
    const trigger = editor.getByRole("button", { name: "Tool options", exact: true });
    await trigger.click();
    const options = editor.getByRole("dialog", { name: "Tool options" });
    await expect(options.getByRole("button", { name: "Snap to pixels" })).toBeFocused();
    await page.evaluate(() => window.nativeChrome.refresh(false, "paired"));
    await page.evaluate(() => window.nativeChrome.refresh(false, "disabled"));
    const adjacent = options.getByRole("button", { name: "Reset joints" });
    await expect(adjacent).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(adjacent).toBeFocused();

    await page.evaluate(() => window.nativeChrome.refresh(false, "removed"));
    await expect(adjacent).toHaveCount(0);
    await expect(options).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(options).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(await nativeChromeCalls(page)).toEqual([]);
  });

  test("repeated host nudges preserve built-in Move actions and the open Options focus", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const editor = await openNativeChrome(page);
    await page.evaluate(() => {
      const { controller } = window.nativeChrome;
      let steps = 0;
      const publish = () => controller.setHostChrome({
        toolOptions: {
          tool: "move",
          controls: [{
            id: "nudge", kind: "button", label: "Nudge right",
            onClick: () => { steps++; publish(); },
          }],
        },
        status: { text: "Horizontal offset: " + steps + " px" },
      });
      publish();
    });
    await chooseNativeTool(editor, "Move", "Pencil");
    const trigger = editor.getByRole("button", { name: "Tool options", exact: true });
    await trigger.click();
    const options = editor.getByRole("dialog", { name: "Tool options" });
    const nudge = options.getByRole("button", { name: "Nudge right" });
    const flip = options.getByRole("button", { name: "Flip horizontally" });
    await expect(flip).toBeVisible();
    await nudge.focus();
    await page.keyboard.press("Enter");
    await expect(nudge).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(nudge).toBeFocused();
    await expect(flip).toBeVisible();
    await expect(editor.getByRole("status").filter({ hasText: "Horizontal offset:" })).toHaveText("Horizontal offset: 2 px");

    const dismiss = () => page.evaluate(() => window.nativeChrome.controller.dismissTransient());
    expect(await dismiss()).toBe(true);
    await expect(options).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(await dismiss()).toBe(false);
    expect(await nativeChromeCalls(page)).toEqual([]);
  });

  test("clearing and disconnecting remove native controls without retaining their callbacks", async ({ page }) => {
    const editor = await openNativeChrome(page);
    const move = editor.getByRole("combobox", { name: "Move", exact: true });
    await move.focus();
    await page.evaluate(() => window.nativeChrome.controller.setHostChrome(null));
    await expect(move).toHaveCount(0);
    await expect(editor.getByRole("button", { name: "Close animation editor" })).toBeVisible();
    expect(await nativeChromeCalls(page)).toEqual([]);

    await page.evaluate(() => window.nativeChrome.refresh());
    await expect(move).toBeVisible();
    await editor.getByRole("button", { name: "Adjust joints", exact: true }).click();
    await editor.getByRole("button", { name: /^(More options|Tool options)$/ }).click();
    const options = editor.getByRole("dialog", { name: "Tool options" });
    await expect(options.getByText("Joint 1 · x 12, y 15", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.nativeChrome.reconnect())).toBe(true);
    await expect(move).toHaveCount(0);
    await expect(options).toHaveCount(0);
    await editor.getByRole("button", { name: "Close animation editor" }).click();
    expect(await nativeChromeCalls(page)).toEqual(["close"]);
  });

  test("standalone editor keeps its usual chrome without host configuration", async ({ page }) => {
    await page.goto("pixiful/");
    const editor = page.locator("pixiful-editor");
    await expect(editor.getByRole("toolbar", { name: "Document" })).toBeVisible();
    await expect(editor.getByRole("button", { name: "Export" })).toBeVisible();
    await expect(editor.getByRole("button", { name: /Close/ })).toHaveCount(0);
    await expect(editor.getByRole("combobox", { name: /^(State|Move|Direction)$/ })).toHaveCount(0);
  });
});
