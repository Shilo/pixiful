/**
 * Regressions from PixelDoll's dogfood of 00200d2, in the full-chrome editor turned into a host
 * session through the controller (the standalone app page, so the native toolbar is present).
 */
import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers.js";

type Ctl = Record<string, (...a: unknown[]) => unknown>;

function ctl<T>(page: Page, body: string): Promise<T> {
  return page.evaluate(`(async () => { const c = await document.querySelector("pixiful-editor").getController(); ${body} })()`) as Promise<T>;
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
const live = (page: Page) => page.locator("pixiful-editor").locator(".sr-only[aria-live]");
async function client(page: Page, x: number, y: number) {
  return ctl<{ x: number; y: number }>(page, `return c.documentToClient({ x: ${x}, y: ${y} });`);
}

/**
 * Chromium reports "ResizeObserver loop completed with undelivered notifications" only as a window
 * "error" event: no console message and no Playwright page error. Collect it from the page itself.
 */
async function watchLoopErrors(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { loopErrors: string[] };
    w.loopErrors = [];
    addEventListener("error", (e) => /ResizeObserver/.test(e.message) && w.loopErrors.push(e.message));
  });
}
const loopErrors = (page: Page) => page.evaluate(() => (window as unknown as { loopErrors?: string[] }).loopErrors ?? ["(not watched)"]);

test.describe("1. bounded transforms", () => {
  test("Rotate keeps an overhanging block floating, shows its overhang, refuses Enter, and Escape puts it back", async ({ page }) => {
    await openApp(page);
    await loadBounded(page, `c.setTool("move");`);
    const seq = await ctl<number>(page, "return c.getState().sequence;");
    await page.locator("pixiful-editor .stage canvas").focus();
    await page.locator("pixiful-editor").getByRole("button", { name: /Rotate/ }).first().click();
    expect(await ctl<number>(page, "return c.getState().sequence;")).toBe(seq); // nothing committed
    expect(await opaque(page)).toBe(4);
    await page.locator("pixiful-editor .stage canvas").focus();
    await page.keyboard.press("Enter"); // explicit placement: refused, still floating
    await expect(page.locator("pixiful-editor .notice")).toContainText("outside this piece");
    expect(await ctl<number>(page, "return c.getState().sequence;")).toBe(seq);
    await page.keyboard.press("Escape");
    expect(await opaque(page)).toBe(4);
    expect(await ctl<boolean>(page, "return c.getState().canUndo;")).toBe(false);
  });

  test("a tool change while an overhanging block floats puts it back, never clips it", async ({ page }) => {
    await openApp(page);
    await loadBounded(page, `c.setTool("move");`);
    await page.locator("pixiful-editor").getByRole("button", { name: /Rotate/ }).first().click();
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
    await page.locator("pixiful-editor .stage canvas").focus();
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
    await page.locator("pixiful-editor").getByRole("button", { name: "Undo", exact: true }).click();
    expect(await ctl(page, `return c.getDraft("wrist");`)).toEqual({ x: 1 });
  });

  test("Ctrl+Z during a Pencil stroke cancels the stroke and says so, not 'Undid <previous>'", async ({ page }) => {
    await openApp(page);
    await loadBounded(page, `c.execute({ type: "draft", label: "Right wrist", set: { wrist: { x: 2 } } }); c.setTool("pencil");`);
    const a = await client(page, 3.5, 4.5);
    const b = await client(page, 4.5, 4.5);
    await page.locator("pixiful-editor .stage canvas").focus();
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
      c.subscribe((e) => { if (e.type === "save-requested") window.__saves++; });`);
    const ed = page.locator("pixiful-editor");
    // A host session shows Save by default (this app labels it "Save project"); setSaveControl names it, or hides it.
    await expect(ed.getByRole("button", { name: "Save project", exact: true })).toBeVisible();
    await ctl(page, `c.setSaveControl({ visible: false }); return null;`);
    await expect(ed.locator(".save-btn")).toBeHidden();
    await ctl(page, `c.setSaveControl({ visible: true, label: "Save to Studio" }); return null;`);
    const save = ed.getByRole("button", { name: "Save to Studio" });
    await expect(save).toBeVisible();
    await save.click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __saves: number }).__saves)).toBe(1);
    await ctl(page, `c.setSaveState({ status: "saving" }); return null;`);
    await expect(ed.locator(".save-btn")).toHaveAccessibleName("Saving…");
    await expect(ed.locator(".save-btn .save-indicator")).toHaveAttribute("data-state", "saving");
    await expect(ed.locator(".save-btn")).toHaveAttribute("aria-disabled", "true");
    await page.locator("pixiful-editor .stage canvas").focus();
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
    const ed = page.locator("pixiful-editor");
    await expect(ed.getByRole("button", { name: "Export", exact: true })).toBeHidden();
    await ed.locator(".doc-btn").click();
    for (const name of [/^New/, /^Open/, /^Canvas size/, /^Export/, /Download project file/]) {
      await expect(ed.getByRole("menuitem", { name })).toHaveCount(0);
    }
    await expect(ed.getByRole("menuitem", { name: /^Save/ })).toHaveCount(1);
  });
});

test.describe("2. compact embeds: fit and hit targets", () => {
  /** A PixelDoll-like host: full chrome, host Save, Close, two frames, in a sized box. */
  async function openCompact(page: Page, docW = 32, docH = 32, frames = 2) {
    // Any page error (including "ResizeObserver loop completed with undelivered notifications") fails the test.
    page.on("pageerror", (e) => {
      throw new Error(`page error: ${String(e)}`);
    });
    const roErrors: string[] = [];
    page.on("console", (m) => /ResizeObserver/.test(m.text()) && roErrors.push(m.text()));
    (page as unknown as { roErrors: string[] }).roErrors = roErrors;
    await watchLoopErrors(page);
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
const W = ${docW}, H = ${docH};
const el = await createPixelEditor(document.querySelector("#box"), { width: W, height: H, saveLabel: "Save", onSave: () => {}, onClose: () => {} });
const c = await el.getController();
const px = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) px.set([200, 80, 40, 255], i * 4);
c.load({ width: W, height: H, layers: [{ key: "a" }], frames: Array.from({ length: ${frames} }, (_, i) => ({ key: String(i) })), cels: [{ layer: "a", frame: "0", width: W, height: H, data: px }], policy: { preset: "fixed-structure" } });
c.setSaveControl({ visible: true, label: "Save" });
window.ready = true;
</script>` }));
    await page.goto("compact/index.html");
    await page.waitForFunction(() => (window as unknown as { ready: boolean }).ready);
  }

  async function resizeCompact(page: Page, width: number, height: number) {
    await page.locator("#box").evaluate((box: HTMLElement, [w, h]) => {
      box.style.width = `${w}px`;
      box.style.height = `${h}px`;
    }, [width, height] as const);
  }

  /**
   * At the box size: the artwork is fully on the canvas and clear of controls (sampled on a grid),
   * every visible control's center hit-tests as itself after scrolling if needed,
   * and no visible group leaves the editor.
   */
  async function check(page: Page, w: number, hgt: number, label: string) {
    await resizeCompact(page, w, hgt);
    const measure = () => page.evaluate(() => {
      const el = document.querySelector("pixiful-editor")!;
      const root = el.shadowRoot!;
      const host = el.getBoundingClientRect();
      const canvas = root.querySelector(".stage canvas") as HTMLCanvasElement;
      const [panX, panY, zoom, dpr, viewWidth, viewHeight] = canvas.dataset.view!.split(",").map(Number) as number[];
      const cr = canvas.getBoundingClientRect();
      const doc = (canvas.getAttribute("aria-label") ?? "").match(/(\d+) by (\d+)/)!;
      const dw = Number(doc[1]) * zoom! / dpr!;
      const dh = Number(doc[2]) * zoom! / dpr!;
      const x0 = cr.left + panX! / dpr!;
      const y0 = cr.top + panY! / dpr!;
      let total = 0;
      let clear = 0;
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
        const x = x0 + ((i + 0.5) / 8) * dw;
        const y = y0 + ((j + 0.5) / 8) * dh;
        total++;
        if (x >= host.left && x <= host.right && y >= host.top && y <= host.bottom && root.elementFromPoint(x, y) === canvas) clear++;
      }
      const buttons = [...root.querySelectorAll<HTMLElement>(".app > .float button")].filter((b) => {
        const s = getComputedStyle(b);
        const rect = b.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && s.visibility !== "hidden" && !b.closest("[hidden]") && !b.closest(".frame-list") && !b.closest(".quick");
      });
      const overflow = root.querySelector<HTMLElement>(".dock-overflow:not([hidden])");
      const scrollTop = overflow?.scrollTop ?? 0;
      const scrollLeft = overflow?.scrollLeft ?? 0;
      const blocked = buttons.filter((b) => {
        // A short host can put the same controls in a scrollable dock.
        if (overflow?.contains(b)) {
          const dock = overflow.getBoundingClientRect();
          const button = b.getBoundingClientRect();
          overflow.scrollTop += button.top + button.height / 2 - dock.top - overflow.clientHeight / 2;
          overflow.scrollLeft += button.left + button.width / 2 - dock.left - overflow.clientWidth / 2;
        }
        const rect = b.getBoundingClientRect();
        const hit = root.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return !(hit === b || b.contains(hit));
      }).map((b) => b.getAttribute("aria-label") ?? b.textContent);
      if (overflow) {
        overflow.scrollTop = scrollTop;
        overflow.scrollLeft = scrollLeft;
      }
      const outside = [...root.querySelectorAll<HTMLElement>(".app > .float")].filter((g) => !g.hidden && getComputedStyle(g).display !== "none" && g.offsetWidth).filter((g) => {
        const b = g.getBoundingClientRect();
        return b.top < host.top - 1 || b.left < host.left - 1 || b.bottom > host.bottom + 1 || b.right > host.right + 1;
      }).map((g) => g.className);
      const names = buttons.map((b) => b.getAttribute("aria-label") ?? b.textContent ?? "");
      return { artClear: clear / total, blocked, outside, names, size: [viewWidth! / dpr!, viewHeight! / dpr!] };
    });
    let names: string[] = [];
    await expect(async () => {
      const r = await measure();
      expect(r.size, `${label}: canvas view matches the host`).toEqual([w, hgt]);
      expect(r.artClear, `${label}: artwork clear of controls`).toBeGreaterThanOrEqual(0.95);
      expect(r.blocked, `${label}: controls covered`).toEqual([]);
      expect(r.outside, `${label}: groups outside the editor`).toEqual([]);
      for (const name of ["Save", "Close Pixiful"]) expect(r.names, `${label}: ${name} reachable`).toContain(name);
      names = r.names;
    }).toPass({ timeout: 3_000 });
    return names;
  }

  test("cold opens and live resizes in both directions keep the artwork clear and every control reachable", async ({ page }) => {
    await openCompact(page);
    await check(page, 425, 142, "cold 425×142 (the 844×390 landscape panel)");
    await check(page, 665, 420, "grow to 665×420");
    await check(page, 273, 221, "shrink to 273×221 (the 320×568 portrait panel)");
    await check(page, 665, 420, "grow again");
    await check(page, 425, 142, "shrink to 425×142");
    await check(page, 320, 240, "320×240");
    expect((page as unknown as { roErrors: string[] }).roErrors).toEqual([]);
    expect(await loopErrors(page)).toEqual([]);
  });

  test("short hosts keep Animate enabled and expose the live timeline from its launcher", async ({ page }) => {
    await openCompact(page);
    await check(page, 390, 142, "Animate enabled");
    const ed = page.locator("pixiful-editor");
    const toggle = ed.locator('[data-panel-shortcut="timeline"]');
    const launcher = ed.getByRole("button", { name: "Open Animate panel" });
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await launcher.click();
    const dialog = ed.getByRole("dialog", { name: "Animate" });
    await expect(dialog.getByRole("listbox", { name: "Frames" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(launcher).toBeFocused();

    await toggle.click();
    await expect(launcher).toBeHidden();
    await toggle.click();
    await expect(launcher).toBeVisible();
    await check(page, 665, 420, "grown");
    await expect(ed.getByRole("region", { name: "Animate" })).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
  });

  test("opening Layers on a short host preserves Animate", async ({ page }) => {
    await openCompact(page);
    const ed = page.locator("pixiful-editor");
    const layersToggle = ed.locator('[data-panel-shortcut="layers"]');
    await layersToggle.click();
    await expect(layersToggle).toHaveAttribute("aria-pressed", "true");
    await expect(ed.locator('[data-panel-shortcut="timeline"]')).toHaveAttribute("aria-pressed", "true");
    await check(page, 425, 142, "both panels enabled");
    await check(page, 390, 142, "both panels in a narrower host");
    // Leave vertical room for the launcher while keeping the embed compact.
    const layersLauncher = ed.getByRole("button", { name: "Open Layers panel" });
    await resizeCompact(page, 425, 200);
    await expect(layersLauncher).toBeVisible();
    await check(page, 665, 420, "both panels docked");
    await expect(ed.getByRole("complementary", { name: "Layers" })).toBeVisible();
    await expect(ed.getByRole("region", { name: "Animate" })).toBeVisible();
    await ed.locator(".layer.selected .layer-select").focus();
    await resizeCompact(page, 425, 200);
    await expect(layersLauncher).toBeFocused();
  });

  test("the Layers launcher reveals a deep host target when opened and when redocked", async ({ page }) => {
    await openCompact(page);
    const editor = page.locator("pixiful-editor");
    await editor.evaluate(async (el) => {
      const c = await (el as import("../../src/index.js").PixelEditorElement).getController();
      c.load({
        width: 32,
        height: 32,
        layers: Array.from({ length: 32 }, (_, i) => ({ key: `layer-${i}`, name: `Layer ${i}` })),
        frames: [{ key: "first" }, { key: "second" }],
        target: { layer: "layer-0", frame: "first" },
        policy: { preset: "fixed-structure" },
      });
    });
    await editor.locator('[data-panel-shortcut="layers"]').click();
    await resizeCompact(page, 425, 200);
    const launcher = editor.getByRole("button", { name: "Open Layers panel" });
    const list = editor.getByRole("list", { name: "Layers" });
    await expect(list).toBeHidden();
    await launcher.click();
    const selected = (name: string) => list.getByRole("button", { name, exact: true });
    await expect(selected("Layer 0")).toHaveAttribute("aria-current", "true");
    await expect(selected("Layer 0")).toBeInViewport();

    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
    await editor.evaluate(async (el) => {
      const c = await (el as import("../../src/index.js").PixelEditorElement).getController();
      const { layers, frames } = c.mapping();
      c.setTarget({ layerId: layers["layer-31"]!, frameId: frames.first! });
    });
    await resizeCompact(page, 665, 420);
    await expect(selected("Layer 31")).toHaveAttribute("aria-current", "true");
    await expect(selected("Layer 31")).toBeInViewport();
  });

  test("tool options stay reachable on very short compact hosts", async ({ page }) => {
    await openCompact(page);
    for (const [w, hgt] of [[425, 142], [425, 200]] as const) {
      const names = await check(page, w, hgt, `${w}×${hgt}`);
      expect(names, `${w}×${hgt}: Tool options`).toContain("Tool options");
    }
  });

  test("selection actions stay reachable when the inline bar cannot dock", async ({ page }) => {
    await openCompact(page);
    const ed = page.locator("pixiful-editor");
    await ed.locator("canvas[data-view]").focus();
    await page.keyboard.press("ControlOrMeta+a");
    await check(page, 560, 142, "selection with no inline lane");
    await expect(ed.getByRole("toolbar", { name: "Tool options", exact: true })).toBeHidden();
    await ed.locator(".palette").getByRole("button", { name: "Tool options" }).click();
    const options = ed.getByRole("dialog", { name: "Tool options" });
    await options.getByRole("button", { name: "Deselect", exact: true }).click();
    await expect(options.getByRole("button", { name: "Deselect", exact: true })).toBeHidden();
  });

  test("a wide document is fitted beside the dock, not under it (128×32 at 273×142)", async ({ page }) => {
    await openCompact(page, 128, 32);
    await check(page, 273, 142, "128×32 at 273×142");
  });

  test("a 280×280 embed with two frames keeps its timeline", async ({ page }) => {
    await openCompact(page);
    await check(page, 280, 280, "280×280");
    await expect(page.locator("pixiful-editor").locator(".timeline")).toBeVisible();
  });
});

test.describe("review of 9da84d8", () => {
  test("Save is refused (not silently put back) while an overhanging block floats", async ({ page }) => {
    await openApp(page);
    await loadBounded(page, `window.__saves = 0; c.subscribe((e) => { if (e.type === "save-requested") window.__saves++; }); c.setTool("move"); c.setSaveControl({ visible: true });`);
    await page.locator("pixiful-editor").getByRole("button", { name: /Rotate/ }).first().click();
    await page.locator("pixiful-editor .stage canvas").focus();
    await page.keyboard.press("ControlOrMeta+s");
    await expect(page.locator("pixiful-editor .notice")).toContainText("Place the selection inside the piece");
    expect(await page.evaluate(() => (window as unknown as { __saves: number }).__saves)).toBe(0);
    // The block is still floating: Escape puts it back, then Save is sent.
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => page.evaluate(() => (window as unknown as { __saves: number }).__saves)).toBe(1);
    expect(await opaque(page)).toBe(4);
  });

  test("Redo waits while a block floats", async ({ page }) => {
    await openApp(page);
    await loadBounded(page, `c.execute({ type: "draft", label: "Right wrist", set: { wrist: { x: 2 } } }); c.undo(); c.setTool("move");`);
    await page.locator("pixiful-editor").getByRole("button", { name: /Rotate/ }).first().click(); // overhangs: floating
    await page.locator("pixiful-editor .stage canvas").focus();
    await page.keyboard.press("ControlOrMeta+Shift+z"); // redo: ignored while floating
    expect(await ctl(page, `return c.getDraft("wrist");`)).toEqual({ x: 1 });
    await page.keyboard.press("ControlOrMeta+z");
    await expect(live(page)).toHaveText(/Selection put back/);
    expect(await opaque(page)).toBe(4);
  });

  test("Undo of a floating paste says 'Paste cancelled'", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "a synthetic Ctrl+V only fires a paste event in Chromium");
    await openApp(page);
    await loadBounded(page, `c.setTool("move");`);
    await page.locator("pixiful-editor .stage canvas").focus();
    await page.keyboard.press("ControlOrMeta+c");
    await page.keyboard.press("ControlOrMeta+v");
    await expect.poll(() => ctl(page, "return c.getState().dirty;")).toBe(true);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(live(page)).toHaveText(/Paste cancelled/);
  });

  test("a successful acknowledgeSaved ends 'Saving…' even if the host forgets setSaveState", async ({ page }) => {
    await openApp(page);
    await loadBounded(page, `c.setSaveControl({ visible: true }); c.execute({ type: "draft", label: "x", set: { a: 1 } });`);
    await ctl(page, `window.__snap = c.capture(); c.setSaveState({ status: "saving" }); return null;`);
    await expect(page.locator("pixiful-editor .save-btn")).toHaveAttribute("aria-disabled", "true");
    await ctl(page, `c.acknowledgeSaved(window.__snap.token); return null;`);
    await expect(page.locator("pixiful-editor .save-btn")).not.toHaveAttribute("aria-disabled");
    await ctl(page, `c.setSaveState({ status: "saving" }); c.load({ width: 4, height: 4, layers: [{ key: "a" }], frames: [{ key: "1" }] }); return null;`);
    await expect(page.locator("pixiful-editor .save-btn")).toBeEnabled(); // a new session starts idle
  });
});

test.describe("PixelDoll recheck of 3539fb3: Escape inside a host dialog", () => {
  /** The editor in a native modal <dialog>, as PixelDoll's Studio sheet hosts it. */
  async function openInDialog(page: Page) {
    const { readFileSync } = await import("node:fs");
    const { join, resolve } = await import("node:path");
    const repo = resolve(import.meta.dirname, "../..");
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.route("**/sheet/lib/**", (route) => {
      const rel = new URL(route.request().url()).pathname.split("/sheet/lib/")[1]!;
      route.fulfill({ body: readFileSync(join(repo, "dist", rel)), contentType: rel.endsWith(".js") ? "text/javascript" : "application/octet-stream" });
    });
    await page.route("**/sheet/index.html", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset=utf-8>
<style>body{margin:0} dialog{width:665px;height:420px;padding:0}</style>
<dialog id=sheet><div id=box style="width:100%;height:100%"></div></dialog>
<script type=module>
import { createPixelEditor } from "./lib/index.js";
const sheet = document.querySelector("#sheet");
window.cancels = 0;
sheet.addEventListener("cancel", () => window.cancels++);
sheet.showModal();
const el = await createPixelEditor(document.querySelector("#box"), { width: 32, height: 32, onClose: () => {} });
const c = await el.getController();
c.load({ width: 32, height: 32, layers: [{ key: "a" }], frames: [{ key: "1" }, { key: "2" }], policy: { preset: "fixed-structure" } });
c.setSaveControl({ visible: true });
window.ready = true;
</script>` }));
    await page.goto("sheet/index.html");
    await page.waitForFunction(() => (window as unknown as { ready: boolean }).ready);
    return { errors };
  }
  const sheetOpen = (page: Page) => page.evaluate(() => (document.querySelector("#sheet") as HTMLDialogElement).open);

  test("Escape closes the editor's Document menu and nothing else; focus returns to its button", async ({ page }) => {
    const { errors } = await openInDialog(page);
    const ed = page.locator("pixiful-editor");
    await ed.locator(".doc-btn").click();
    await expect(ed.getByRole("menuitem", { name: /^Save/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(ed.getByRole("menu")).toHaveCount(0);
    expect(await sheetOpen(page)).toBe(true);
    expect(await page.evaluate(() => (window as unknown as { cancels: number }).cancels)).toBe(0);
    expect(await ed.evaluate((el) => (el.shadowRoot!.activeElement as HTMLElement | null)?.classList.contains("doc-btn"))).toBe(true);
    expect(errors).toEqual([]);
  });

  test("Escape in an editor popover or field is consumed; with nothing open in the editor, Escape reaches the host", async ({ page }) => {
    const { errors } = await openInDialog(page);
    const ed = page.locator("pixiful-editor");
    // A field inside the color popover: one Escape closes the popover (focus returns to the well).
    await ed.locator(".well").first().click();
    await ed.locator(".pop input").first().focus();
    await page.keyboard.press("Escape");
    await expect(ed.locator(".pop")).toHaveCount(0);
    expect(await sheetOpen(page)).toBe(true);
    expect(await page.evaluate(() => (window as unknown as { cancels: number }).cancels)).toBe(0);
    // A live stroke: Escape cancels it, and the sheet stays.
    await ctl(page, `c.setTool("pencil"); return null;`);
    const a = await client(page, 10, 10);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 30, a.y, { steps: 3 });
    await page.keyboard.press("Escape");
    await page.mouse.up();
    expect(await sheetOpen(page)).toBe(true);
    // Nothing open or live in the editor: Escape is the host's (its dialog may close).
    await page.locator("pixiful-editor .stage canvas").focus();
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => (window as unknown as { cancels: number }).cancels)).toBe(1);
    expect(errors).toEqual([]);
  });
});

test.describe("PixelDoll recheck of 943de09: ResizeObserver loop", () => {
  /**
   * PixelDoll's Studio case: the editor in a modal <dialog> sheet sized from the window, full chrome,
   * host Save, two frames. The window goes 1440×900 → 844×390 → 320×568 → 1440×900 → 844×390, and at
   * each size Save is pressed twice: "Saving…", an aborted write, a retry, "Saved". On 943de09 the
   * Save label's changes resized Quick actions and fired the loop error four times in Chromium.
   */
  test("host resizes and Save state changes never trigger a ResizeObserver loop error", async ({ page }) => {
    await watchLoopErrors(page);
    const { readFileSync } = await import("node:fs");
    const { join, resolve } = await import("node:path");
    const repo = resolve(import.meta.dirname, "../..");
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route("**/studio/lib/**", (route) => {
      const rel = new URL(route.request().url()).pathname.split("/studio/lib/")[1]!;
      route.fulfill({ body: readFileSync(join(repo, "dist", rel)), contentType: rel.endsWith(".js") ? "text/javascript" : "application/octet-stream" });
    });
    await page.route("**/studio/index.html", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset=utf-8>
<style>body{margin:0} dialog{width:min(900px,calc(100vw - 24px));height:calc(100vh - 24px);max-width:none;max-height:none;padding:0;border:0}
@media (max-height:500px){dialog{width:calc(100vw - 420px);height:calc(100vh - 248px)}}
@media (max-width:500px){dialog{width:calc(100vw - 47px);height:calc(100vh - 347px)}}</style>
<dialog id=sheet><div id=box style="width:100%;height:100%"></div></dialog>
<script type=module>
import { createPixelEditor } from "./lib/index.js";
document.querySelector("#sheet").showModal();
const el = await createPixelEditor(document.querySelector("#box"), { width: 32, height: 32, onClose: () => {} });
const c = await el.getController();
const px = new Uint8ClampedArray(32 * 32 * 4); for (let i = 0; i < 1024; i++) px.set([200, 80, 40, 255], i * 4);
c.load({ width: 32, height: 32, layers: [{ key: "a" }], frames: [{ key: "1" }, { key: "2" }], cels: [{ layer: "a", frame: "1", width: 32, height: 32, data: px }], policy: { preset: "fixed-structure" } });
c.setSaveControl({ visible: true, label: "Save" });
window.saves = 0;
c.subscribe((e) => {
  if (e.type !== "save-requested") return;
  c.setSaveState({ status: "saving" });
  setTimeout(() => c.setSaveState(window.saves++ % 2 === 0 ? { status: "error", message: "Write aborted" } : { status: "saved" }), 300);
});
window.ready = true;
</script>` }));
    await page.goto("studio/index.html");
    await page.waitForFunction(() => (window as unknown as { ready: boolean }).ready);
    const save = page.locator("pixiful-editor").locator(".save-btn");
    for (const [width, height] of [[1440, 900], [844, 390], [320, 568], [1440, 900], [844, 390]] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(400);
      for (let i = 0; i < 2; i++) {
        await save.click();
        await page.waitForTimeout(500);
      }
    }
    expect(await page.evaluate(() => (window as unknown as { saves: number }).saves)).toBe(10);
    expect(await loopErrors(page)).toEqual([]);
    expect(errors).toEqual([]);
  });
});
