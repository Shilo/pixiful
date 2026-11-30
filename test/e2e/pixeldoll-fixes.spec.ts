/**
 * Regressions from PixelDoll's dogfood of 00200d2, in the full-chrome editor turned into a host
 * session through the controller (the standalone app page, so the native toolbar is present).
 */
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers.js";

type Ctl = Record<string, (...a: unknown[]) => unknown>;

function ctl<T>(page: Page, body: string): Promise<T> {
  return page.evaluate(`(async () => { const c = await document.querySelector("pixel-editor").getController(); ${body} })()`) as Promise<T>;
}

/** A host session like PixelDoll's: a 10×10 document, a writable 4×4 piece at (2,3) with four opaque pixels on its bottom row. */
async function loadBounded(page: Page, extra = "") {
  await ctl(page, `
    const row = new Uint8ClampedArray(4 * 4 * 4);
    for (let x = 0; x < 4; x++) row.set([200, 40 + x * 50, 40, 255], (3 * 4 + x) * 4);
    window.__ids = c.load({
      width: 10, height: 10, layers: [{ key: "gear" }], frames: [{ key: "f1" }, { key: "f2" }],
      cels: [{ layer: "gear", frame: "f1", x: 2, y: 3, width: 4, height: 4, data: row }],
      policy: { preset: "fixed-structure" }, drafts: { wrist: { x: 1 } },
    });
    ${extra}
    return null;`);
  await page.waitForTimeout(50);
}

const opaque = (page: Page) => ctl<number>(page, `const m = c.mapping(); const d = c.readCel({ layerId: m.layers.gear, frameId: m.frames.f1 }).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n;`);
const live = (page: Page) => page.locator("pixel-editor").locator(".sr-only[aria-live]");
async function client(page: Page, x: number, y: number) {
  return ctl<{ x: number; y: number }>(page, `return c.documentToClient({ x: ${x}, y: ${y} });`);
}

test.describe("1. bounded transforms", () => {
  test("Rotate keeps an overhanging block floating, shows its overhang, refuses Enter, and Escape puts it back", async ({ page }) => {
    await openApp(page);
    await loadBounded(page, `c.setTool("move");`);
    const seq = await ctl<number>(page, "return c.getState().sequence;");
    await page.locator("pixel-editor .stage canvas").focus();
    await page.locator("pixel-editor").getByRole("button", { name: /Rotate/ }).first().click();
    expect(await ctl<number>(page, "return c.getState().sequence;")).toBe(seq); // nothing committed
    expect(await opaque(page)).toBe(4);
    await page.locator("pixel-editor .stage canvas").focus();
    await page.keyboard.press("Enter"); // explicit placement: refused, still floating
    await expect(page.locator("pixel-editor .notice")).toContainText("outside this piece");
    expect(await ctl<number>(page, "return c.getState().sequence;")).toBe(seq);
    await page.keyboard.press("Escape");
    expect(await opaque(page)).toBe(4);
    expect(await ctl<boolean>(page, "return c.getState().canUndo;")).toBe(false);
  });

  test("a tool change while an overhanging block floats puts it back, never clips it", async ({ page }) => {
    await openApp(page);
    await loadBounded(page, `c.setTool("move");`);
    await page.locator("pixel-editor").getByRole("button", { name: /Rotate/ }).first().click();
    await ctl(page, `c.setTool("pencil"); return null;`);
    expect(await opaque(page)).toBe(4);
    expect(await ctl<boolean>(page, "return c.getState().canUndo;")).toBe(false);
  });
});

test.describe("3. one Undo rule for live gestures", () => {
  test("Ctrl+Z during a host drag cancels the drag once; nothing earlier is undone and release commits nothing", async ({ page }) => {
    await openApp(page);
    await loadBounded(page, `
      c.execute({ type: "draft", label: "Right wrist", set: { wrist: { x: 2 } } });
      window.__log = [];
      c.setInteraction({ label: "Joints", begin() { return {
        update() {}, commit() { window.__log.push("commit"); c.execute({ type: "draft", label: "Drag", set: { wrist: { x: 9 } } }); },
        cancel(r) { window.__log.push("cancel:" + r); },
      }; } });`);
    const a = await client(page, 5, 5);
    await page.locator("pixel-editor .stage canvas").focus();
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 20, a.y + 10, { steps: 3 });
    await page.keyboard.press("ControlOrMeta+z");
    await page.mouse.up();
    expect(await page.evaluate(() => (window as unknown as { __log: string[] }).__log)).toEqual(["cancel:undo"]);
    expect(await ctl(page, `return c.getDraft("wrist");`)).toEqual({ x: 2 });
    expect(await ctl(page, `return c.getState().undoLabel;`)).toBe("Right wrist");
    await expect(live(page)).toHaveText(/Cancelled/);
    // The next Undo reverses the previous committed edit.
    await page.keyboard.press("ControlOrMeta+z");
    expect(await ctl(page, `return c.getDraft("wrist");`)).toEqual({ x: 1 });
  });

  test("the controller's undo() and the toolbar follow the same rule", async ({ page }) => {
    await openApp(page);
    await loadBounded(page, `
      c.execute({ type: "draft", label: "Right wrist", set: { wrist: { x: 2 } } });
      window.__log = [];
      c.setInteraction({ label: "Joints", begin() { return { update() {}, commit() { window.__log.push("commit"); }, cancel(r) { window.__log.push("cancel:" + r); } }; } });`);
    const a = await client(page, 5, 5);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 10, a.y, { steps: 2 });
    const r = await ctl<{ ok: boolean; changed: boolean }>(page, "return c.undo();");
    await page.mouse.up();
    expect(r).toMatchObject({ ok: true, changed: false });
    expect(await page.evaluate(() => (window as unknown as { __log: string[] }).__log)).toEqual(["cancel:undo"]);
    expect(await ctl(page, `return c.getDraft("wrist");`)).toEqual({ x: 2 });
    // With nothing live, the toolbar's Undo undoes.
    await page.locator("pixel-editor").getByRole("button", { name: "Undo", exact: true }).click();
    expect(await ctl(page, `return c.getDraft("wrist");`)).toEqual({ x: 1 });
  });

  test("Ctrl+Z during a Pencil stroke cancels the stroke and says so, not 'Undid <previous>'", async ({ page }) => {
    await openApp(page);
    await loadBounded(page, `c.execute({ type: "draft", label: "Right wrist", set: { wrist: { x: 2 } } }); c.setTool("pencil");`);
    const a = await client(page, 3.5, 4.5);
    const b = await client(page, 4.5, 4.5);
    await page.locator("pixel-editor .stage canvas").focus();
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 2 });
    await page.keyboard.press("ControlOrMeta+z");
    await page.mouse.up();
    await expect(live(page)).toHaveText(/Stroke cancelled/);
    expect(await ctl(page, `return c.getDraft("wrist");`)).toEqual({ x: 2 });
    expect(await ctl(page, `return c.getState().undoLabel;`)).toBe("Right wrist");
    expect(await opaque(page)).toBe(4);
  });
});

test.describe("4. host Save control and file actions", () => {
  test("setSaveControl shows Save; it requests the host's save; pending, error and retry are shown", async ({ page }) => {
    const { errors } = await openApp(page);
    let downloads = 0;
    page.on("download", () => downloads++);
    await loadBounded(page, `
      window.__saves = 0;
      c.subscribe((e) => { if (e.type === "save-requested") window.__saves++; });
      c.setSaveControl({ visible: true, label: "Save to Studio" });`);
    const ed = page.locator("pixel-editor");
    const save = ed.getByRole("button", { name: "Save to Studio" });
    await expect(save).toBeVisible();
    await save.click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __saves: number }).__saves)).toBe(1);
    await ctl(page, `c.setSaveState({ status: "saving" }); return null;`);
    await expect(ed.locator(".save-btn")).toHaveText("Saving…");
    await expect(ed.locator(".save-btn")).toBeDisabled();
    await page.locator("pixel-editor .stage canvas").focus();
    await page.keyboard.press("ControlOrMeta+s"); // no second request while saving
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => (window as unknown as { __saves: number }).__saves)).toBe(1);
    await ctl(page, `c.setSaveState({ status: "error", message: "Studio could not save. Try again." }); return null;`);
    await expect(ed.locator(".notice")).toContainText("Studio could not save");
    await expect(save).toBeEnabled();
    await save.click(); // retry
    await expect.poll(() => page.evaluate(() => (window as unknown as { __saves: number }).__saves)).toBe(2);
    await ctl(page, `c.setSaveState({ status: "saved" }); return null;`);
    await expect(ed.locator(".notice")).toContainText("Saved");
    expect(downloads).toBe(0);
    expect(errors).toEqual([]);
  });

  test("under fixed structure, Export and the file and structure rows are not offered", async ({ page }) => {
    await openApp(page);
    await loadBounded(page, `c.setSaveControl({ visible: true });`);
    const ed = page.locator("pixel-editor");
    await expect(ed.getByRole("button", { name: "Export", exact: true })).toBeHidden();
    await ed.locator(".doc-btn").click();
    for (const name of [/^New/, /^Open/, /^Canvas size/, /^Export/, /Download project file/]) {
      await expect(ed.getByRole("menuitem", { name })).toHaveCount(0);
    }
    await expect(ed.getByRole("menuitem", { name: /^Save/ })).toHaveCount(1);
  });
});

test.describe("2. compact embeds: fit and hit targets", () => {
  test("full chrome with Save, Close and two frames keeps the artwork visible and every control reachable, cold and on resize", async ({ page }) => {
    const { readFileSync } = await import("node:fs");
    const { join, resolve } = await import("node:path");
    const repo = resolve(import.meta.dirname, "../..");
    await page.route("**/compact/lib/**", (route) => {
      const rel = new URL(route.request().url()).pathname.split("/compact/lib/")[1]!;
      route.fulfill({ body: readFileSync(join(repo, "dist", rel)), contentType: rel.endsWith(".js") ? "text/javascript" : "application/octet-stream" });
    });
    await page.route("**/compact/index.html", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset=utf-8>
<style>body{margin:0} #box{width:425px;height:142px}</style><div id=box></div>
<script type=module>
import { createPixelEditor } from "./lib/index.js";
const el = await createPixelEditor(document.querySelector("#box"), { width: 32, height: 32, saveLabel: "Save", onSave: () => {}, onClose: () => {} });
const c = await el.getController();
const px = new Uint8ClampedArray(32 * 32 * 4); for (let i = 0; i < 32 * 32; i++) px.set([200, 80, 40, 255], i * 4);
c.load({ width: 32, height: 32, layers: [{ key: "a" }], frames: [{ key: "1" }, { key: "2" }], cels: [{ layer: "a", frame: "1", width: 32, height: 32, data: px }], policy: { preset: "fixed-structure" } });
c.setSaveControl({ visible: true, label: "Save" });
window.ready = true;
</script>` }));
    await page.goto("compact/index.html");
    await page.waitForFunction(() => (window as unknown as { ready: boolean }).ready);
    const check = async (w: number, hgt: number, label: string) => {
      await page.evaluate(([bw, bh]) => ((document.querySelector("#box") as HTMLElement).style.cssText = `width:${bw}px;height:${bh}px`), [w, hgt] as const);
      await page.waitForTimeout(400);
      const r = await page.evaluate(() => {
        const el = document.querySelector("pixel-editor")!;
        const root = el.shadowRoot!;
        const host = el.getBoundingClientRect();
        const at = (b: DOMRect) => root.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) as HTMLElement | null;
        const canvas = root.querySelector(".stage canvas") as HTMLCanvasElement;
        const [panX, panY, zoom, dpr] = canvas.dataset.view!.split(",").map(Number) as number[];
        const cr = canvas.getBoundingClientRect();
        const ax = cr.left + (panX! + 16 * zoom!) / dpr!;
        const ay = cr.top + (panY! + 16 * zoom!) / dpr!;
        const art = root.elementFromPoint(ax, ay) as HTMLElement | null;
        const save = root.querySelector(".save-btn") as HTMLElement;
        const close = root.querySelector('[aria-label="Close editor"]') as HTMLElement;
        return {
          artOnCanvas: art === canvas && ax >= host.left && ax <= host.right && ay >= host.top && ay <= host.bottom,
          save: at(save.getBoundingClientRect()) === save,
          close: !!close && at(close.getBoundingClientRect())?.closest('[aria-label="Close editor"]') === close,
        };
      });
      expect(r, label).toEqual({ artOnCanvas: true, save: true, close: true });
    };
    await check(425, 142, "cold 425×142 (844×390 landscape panel)");
    await check(665, 420, "grow to 665×420");
    await check(273, 221, "shrink to 273×221 (320×568 portrait panel)");
    await check(665, 420, "grow again");
    await check(425, 142, "shrink to 425×142");
    await check(320, 240, "320×240");
  });
});
