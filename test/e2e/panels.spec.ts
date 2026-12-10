import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { shadow } from "./helpers.js";

let entryFile: string;
const modules = new Map<string, string>();

test.beforeAll(async () => {
  const entry = fileURLToPath(new URL("./fixtures/panel-probe.ts", import.meta.url));
  const result = await build({ configFile: false, logLevel: "error", build: {
    write: false, target: "es2022", lib: { entry, formats: ["es"] },
  } });
  const bundle = Array.isArray(result) ? result[0]! : result;
  if (!("output" in bundle)) throw new Error("Expected a panel probe bundle");
  for (const file of bundle.output) {
    if (file.type !== "chunk") continue;
    modules.set(file.fileName, file.code);
    if (file.isEntry) entryFile = file.fileName;
  }
});

test.beforeEach(async ({ page }) => {
  await page.route("**/panel-probe/*.js", (route) => {
    const fileName = new URL(route.request().url()).pathname.split("/").at(-1)!;
    return route.fulfill({ contentType: "text/javascript", body: modules.get(fileName)! });
  });
  await page.route(/\/panel-probe\.html(?:\?|$)/, (route) => route.fulfill({ contentType: "text/html", body: `<!doctype html>
    <style>body{margin:0} pixiful-editor{display:block;width:100vw;height:100vh}</style>
    <pixiful-editor></pixiful-editor><script type="module" src="/panel-probe/${entryFile}"></script>` }));
});

test("one registration connects a new panel to both menus, docking, and its live launcher", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/panel-probe.html");
  const editor = shadow(page);
  await expect(editor).toHaveAttribute("data-ready", "");
  const shortcut = editor.getByRole("button", { name: "Inspector", exact: true });
  const panel = editor.getByRole("complementary", { name: "Inspector" });
  const launcher = editor.getByRole("button", { name: "Open Inspector panel" });
  const note = editor.getByRole("textbox", { name: "Inspector note" });
  await expect(shortcut).toHaveAttribute("aria-pressed", "false");
  await editor.getByRole("button", { name: "Panels", exact: true }).click();
  const item = editor.getByRole("menuitemcheckbox", { name: "Inspector" });
  await item.click();
  await expect(item).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(shortcut).toHaveAttribute("aria-pressed", "true");
  await expect(panel).toHaveAttribute("data-docked", "");
  await expect(launcher).toBeHidden();
  await note.fill("Keep this field");
  const layersToggle = editor.getByRole("button", { name: "Layers", exact: true });
  await layersToggle.click();
  const layers = editor.getByRole("complementary", { name: "Layers" });
  await expect(layers).toHaveAttribute("data-docked", "");
  await expect.poll(() => panel.evaluate((el) => {
    const app = el.closest(".app")!;
    const rect = el.getBoundingClientRect();
    const collides = (left: number, top: number, right: number, bottom: number) =>
      rect.left < right && rect.right > left && rect.top < bottom && rect.bottom > top;
    const canvas = app.querySelector<HTMLCanvasElement>(".stage canvas")!;
    const [panX, panY, zoom, dpr] = canvas.dataset.view!.split(",").map(Number) as [number, number, number, number];
    const stage = canvas.getBoundingClientRect();
    return !collides(stage.left + panX / dpr, stage.top + panY / dpr,
      stage.left + (panX + 32 * zoom) / dpr, stage.top + (panY + 32 * zoom) / dpr)
      && [...app.querySelectorAll<HTMLElement>(":scope > .float")].every((other) => {
        if (other === el || !other.offsetHeight || getComputedStyle(other).visibility === "hidden") return true;
        const b = other.getBoundingClientRect();
        return !collides(b.left, b.top, b.right, b.bottom);
      });
  })).toBe(true);
  await layersToggle.click();
  await expect(layers).toBeHidden();

  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "View", exact: true }).press("ArrowRight");
  await editor.getByRole("menuitem", { name: "Panels", exact: true }).press("ArrowRight");
  await expect(item).toHaveAttribute("aria-checked", "true");
  await item.click();
  await expect(shortcut).toHaveAttribute("aria-pressed", "false");
  await expect(panel).toBeHidden();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await shortcut.click();
  await expect(panel).toBeVisible();

  const canvas = editor.getByRole("application");
  await canvas.press("f");
  await expect(panel).toBeHidden();
  await page.keyboard.press("f");
  await expect(panel).toBeVisible();
  await expect(shortcut).toHaveAttribute("aria-pressed", "true");

  await page.setViewportSize({ width: 425, height: 142 });
  await expect(launcher).toBeVisible();
  await expect(panel).toBeHidden();
  await launcher.press("Enter");
  await expect(editor.getByRole("dialog", { name: "Inspector" })).toBeVisible();
  await expect(note).toBeFocused();
  await expect(note).toHaveValue("Keep this field");
  await note.click();
  await page.keyboard.press("Escape");
  await expect(launcher).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(panel).toHaveAttribute("data-docked", "");
  await expect(note).toBeFocused();
  await expect(note).toHaveValue("Keep this field");

  await layersToggle.click();
  await expect(layers).toBeVisible();
  await note.focus();
  await page.setViewportSize({ width: 200, height: 100 });
  const overflow = editor.getByRole("region", { name: "Workspace controls" });
  await expect(overflow.getByRole("textbox", { name: "Inspector note" })).toHaveValue("Keep this field");
  await expect(note).toBeFocused();
  const overflowLayers = overflow.getByRole("complementary", { name: "Layers" });
  await expect.poll(async () => (await overflowLayers.boundingBox())?.width ?? 0).toBeGreaterThan(130);
  await overflowLayers.getByRole("button", { name: "New layer" }).click();
  await expect(overflowLayers.locator(".layer")).toHaveCount(2);
  await note.focus();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(overflow).toBeHidden();
  await expect(panel).toHaveAttribute("data-docked", "");
  await expect(note).toHaveValue("Keep this field");
  await expect(note).toBeFocused();
  await layersToggle.click();
  await expect(layers).toBeHidden();

  const setAvailable = (available: boolean) => editor.evaluate((host, value) => {
    host.toggleAttribute("data-inspector-unavailable", !value);
    host.dispatchEvent(new Event("availabilitychange"));
  }, available);
  await page.setViewportSize({ width: 425, height: 142 });
  await launcher.press("Enter");
  await expect(note).toBeFocused();
  await setAvailable(false);
  await expect(editor.getByRole("dialog", { name: "Inspector" })).toBeHidden();
  await expect(shortcut).toBeHidden();
  await expect(launcher).toBeHidden();
  await editor.getByRole("button", { name: "Panels", exact: true }).click();
  await expect(item).toHaveCount(0);
  await page.keyboard.press("Escape");
  await setAvailable(true);
  await expect(shortcut).toHaveAttribute("aria-pressed", "true");
  await expect(launcher).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  // Its menu group is in the Main menu's Panels, as every panel's is.
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Panels", exact: true }).press("ArrowRight");
  await editor.getByRole("menuitem", { name: "Inspector", exact: true }).press("ArrowRight");
  await editor.getByRole("menuitem", { name: "Clear note", exact: true }).click();
  await expect(note).toHaveValue("");
  expect(errors).toEqual([]);
});

test("a panel can grow vertically and opt out of artwork clearance without opting out of docking", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto("/panel-probe.html?overlay");
  const editor = shadow(page);
  const canvas = editor.locator(".stage canvas");
  const inspector = editor.getByRole("complementary", { name: "Inspector" });
  const layers = editor.getByRole("complementary", { name: "Layers" });
  await expect(editor).toHaveAttribute("data-ready", "");
  await expect.poll(() => canvas.evaluate((el) => {
    const [, , , dpr, w, h] = (el.getAttribute("data-view") ?? "").split(",").map(Number);
    return [w! / dpr!, h! / dpr!];
  })).toEqual([900, 900]);
  const initial = (await canvas.getAttribute("data-view"))!;

  await editor.getByRole("button", { name: "Inspector", exact: true }).click();
  await expect(inspector).toHaveAttribute("data-artwork-overlay", "");
  await expect(inspector).toHaveAttribute("data-docked", "");
  await inspector.evaluate((el: HTMLElement) => { el.style.height = "420px"; });
  await expect.poll(async () => (await inspector.boundingBox())?.height).toBeCloseTo(420, 0);
  await expect(canvas).toHaveAttribute("data-view", initial);

  await inspector.evaluate((el) => el.removeAttribute("data-artwork-overlay"));
  await expect(canvas).not.toHaveAttribute("data-view", initial);
  const reserved = (await canvas.getAttribute("data-view"))!;
  await inspector.evaluate((el: HTMLElement) => { el.style.height = "120px"; });
  await expect.poll(async () => (await inspector.boundingBox())?.height).toBeCloseTo(120, 0);
  await expect(canvas).not.toHaveAttribute("data-view", reserved);
  await inspector.evaluate((el) => el.setAttribute("data-artwork-overlay", ""));
  await expect(canvas).toHaveAttribute("data-view", initial);

  await editor.getByRole("button", { name: "Layers", exact: true }).click();
  await inspector.evaluate((el: HTMLElement) => { el.style.height = "420px"; });
  await expect(layers).toHaveAttribute("data-docked", "");
  await expect.poll(async () => {
    const [a, b] = await Promise.all([inspector.boundingBox(), layers.boundingBox()]);
    return !!a && !!b && (a.y + a.height <= b.y || b.y + b.height <= a.y);
  }).toBe(true);

  await editor.getByRole("button", { name: "Layers", exact: true }).click();
  await page.setViewportSize({ width: 425, height: 142 });
  const launcher = editor.getByRole("button", { name: "Open Inspector panel" });
  await expect(launcher).toBeVisible();
  await expect(launcher).not.toHaveAttribute("data-artwork-overlay", "");
  await launcher.click();
  await expect(editor.getByRole("dialog", { name: "Inspector" })).toBeVisible();
});

test("a state change that leaves every layout input alone does not lay out the chrome", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/panel-probe.html");
  await expect(shadow(page)).toHaveAttribute("data-ready", "");
  type Probe = { probeWorkspace: { editor: { setPrimary(c: number): void; setTool(t: string): boolean; setActiveFrame(id: string): void }; layoutChrome(...args: unknown[]): void }; layouts: number };
  await page.evaluate(() => {
    const w = window as unknown as Probe;
    const ws = w.probeWorkspace;
    const layout = ws.layoutChrome;
    w.layouts = 0;
    ws.layoutChrome = function (this: unknown, ...args: unknown[]) {
      w.layouts++;
      return layout.apply(this, args);
    };
  });
  // Layouts after the change settles (two frames cover the observers' coalesced frame).
  const layoutsAfter = (change: string) => page.evaluate(async (change) => {
    const w = window as unknown as Probe;
    const settle = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await settle();
    const before = w.layouts;
    const ed = w.probeWorkspace.editor;
    if (change === "color") ed.setPrimary(0xff3366cc);
    else ed.setTool("fill");
    await settle();
    return w.layouts - before;
  }, change);
  expect(await layoutsAfter("color")).toBe(0);
  // The tool options bar gets new content: that is a layout input.
  expect(await layoutsAfter("tool")).toBeGreaterThan(0);
});

test("a host chrome change during a stroke lays out the chrome when the stroke ends, not before", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/panel-probe.html");
  await expect(shadow(page)).toHaveAttribute("data-ready", "");
  type Point = { x: number; y: number; button: number; shift: boolean; alt: boolean; ctrl: boolean };
  type Probe = { probeWorkspace: {
    editor: { stroking: boolean; pointerDown(p: Point): void; pointerMove(p: Point): void; pointerUp(p: Point): void };
    controller(): Promise<{ setHostChrome(chrome: unknown): void }>;
    layoutChrome(...args: unknown[]): void;
  }; layouts: number };
  const result = await page.evaluate(async () => {
    const w = window as unknown as Probe;
    const ws = w.probeWorkspace;
    const controller = await ws.controller();
    const layout = ws.layoutChrome;
    w.layouts = 0;
    ws.layoutChrome = function (this: unknown, ...args: unknown[]) {
      w.layouts++;
      return layout.apply(this, args);
    };
    const settle = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const at = (x: number): Point => ({ x, y: 2.5, button: 0, shift: false, alt: false, ctrl: false });
    await settle();
    ws.editor.pointerDown(at(2.5));
    await settle();
    const before = w.layouts;
    // A host chrome layout change that resizes no group, so no observer lays out on its own.
    controller.setHostChrome({ renameLayers: true });
    ws.editor.pointerMove(at(3.5));
    await settle();
    const during = w.layouts - before;
    const stroking = ws.editor.stroking;
    ws.editor.pointerUp(at(3.5));
    await settle();
    return { stroking, during, after: w.layouts - before - during };
  });
  expect(result.stroking).toBe(true);
  expect(result.during).toBe(0);
  expect(result.after).toBeGreaterThan(0);
});

test("a registered panel gets the shared handle, docks and resize edges from registration alone", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/panel-probe.html");
  const editor = shadow(page);
  await expect(editor).toHaveAttribute("data-ready", "");
  await editor.getByRole("button", { name: "Inspector", exact: true }).click();
  const panel = editor.getByRole("complementary", { name: "Inspector" });
  await expect(panel).toHaveAttribute("data-docked", "");
  // Its menu (from `menu`) and the window rows every panel shares.
  const handle = panel.getByRole("button", { name: "Inspector menu" });
  await handle.click();
  const menu = editor.getByRole("menu", { name: "Inspector menu" });
  await expect(menu.getByRole("menuitem", { name: "Clear note" })).toBeVisible();
  await expect(menu.getByRole("menuitemradio", { name: "Place on the right" })).toHaveAttribute("aria-checked", "true");
  await menu.getByRole("menuitemradio", { name: "Place on the left" }).click();
  await expect(panel).toHaveAttribute("data-dock-edge", "left");
  await expect(panel.getByRole("separator", { name: "Inspector width" })).toBeVisible();
  await expect(panel.getByRole("separator", { name: "Inspector height" })).toBeVisible();
  // Kept under the panel's own id, apart from Layers.
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("pixiful-panels") ?? "{}"));
  expect(saved).toEqual({ inspector: { dock: "left" } });
  expect(errors).toEqual([]);
});
