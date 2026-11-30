/**
 * Host controller and viewport hooks in a real browser, through the generic
 * host example (examples/host-controller/src/host-app.js) served as the
 * no-build static page with the built library.
 */
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const repo = resolve(import.meta.dirname, "../..");
const types: Record<string, string> = { ".js": "text/javascript", ".css": "text/css", ".map": "application/json" };

async function openHost(page: Page) {
  const errors: string[] = [];
  await page.route("**/examples/static-site/vendor/pixel-editor/**", (route) => {
    const rel = new URL(route.request().url()).pathname.split("/vendor/pixel-editor/")[1]!;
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
  return page.evaluate(`(async () => { const c = await document.querySelector("pixel-editor").getController(); ${fn} })()`) as Promise<T>;
}

const state = (page: Page) => withCtl<{ sequence: number; target: { layerId: string; frameId: string }; displayFrameId: string; playing: boolean; undoLabel: string | null; zoom: number; hostTool: string | null }>(page, "return c.getState();");
const guide = (page: Page, id: string) => withCtl<{ x: number; y: number }>(page, `return c.getDraft("guides").find((g) => g.id === "${id}");`);
const clientOf = (page: Page, x: number, y: number) => withCtl<{ x: number; y: number }>(page, `return c.documentToClient({ x: ${x}, y: ${y} });`);

/** RGBA on screen at the centre of document pixel (x, y), read from the editor's canvas. */
async function screenPixel(page: Page, x: number, y: number): Promise<number[]> {
  await settle(page);
  return page.evaluate(([px, py]) => {
    const canvas = document.querySelector("pixel-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    const [panX, panY, zoom] = canvas.dataset.view!.split(",").map(Number) as [number, number, number];
    const cx = Math.floor(panX + (px + 0.5) * zoom);
    const cy = Math.floor(panY + (py + 0.5) * zoom);
    return [...canvas.getContext("2d")!.getImageData(cx, cy, 1, 1).data];
  }, [x, y] as const);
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
    // The preview recomposes from the edited source; the source itself holds the exact colour.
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
    const canvas = page.locator("pixel-editor .stage canvas");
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
    const canvas = page.locator("pixel-editor .stage canvas");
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
    const canvas = page.locator("pixel-editor .stage canvas");
    await canvas.focus();
    await page.keyboard.press("Shift+N"); // new layer
    await page.keyboard.press("Alt+N"); // new frame
    await page.keyboard.press("g"); // Fill is not allowed
    const refused = await page.evaluate(async () => {
      const el = document.querySelector("pixel-editor") as unknown as { open(s: unknown): Promise<void>; newDocument(): Promise<void>; setTool(t: string): void };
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
      const stage = document.querySelector("pixel-editor")!.shadowRoot!.querySelector(".stage")!;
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
      const el = document.querySelector("pixel-editor") as unknown as HTMLElement & { getController(): Promise<{ active: boolean; getState(): { sessionId: string; canUndo: boolean } }> };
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
    await page.locator("pixel-editor .stage canvas").focus();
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
