import { expect, test, type Locator, type Page } from "@playwright/test";
import { docToClient, expectNoErrors, openApp, pixelAt, shadow } from "./helpers.js";

// Zen mode: docs/design/zen-mode.md.

const view = (page: Page) => page.evaluate(() => document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas")!.getAttribute("data-view"));
const peek = (editor: Locator) => editor.locator(".app").evaluate((app) => (app as HTMLElement).dataset.zenPeek ?? "");

async function settle(page: Page) {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}

const edgesOf = (editor: Locator) => editor.locator("[data-zen-edges]").evaluateAll((groups) => Object.fromEntries(groups.map((g) =>
  [g.getAttribute("aria-label"), (g as HTMLElement).dataset.zenEdges])));

type ZenNote = { kind: "move" | "change"; t: number; peek: string; fresh: boolean; x: number };

/**
 * Records pointer moves and peek changes with their in-page times, so timing is
 * measured where it happens rather than across slow round trips to the browser.
 */
async function recordZen(editor: Locator) {
  await editor.locator(".app").evaluate((app) => {
    const log: ZenNote[] = [];
    (window as unknown as { zenLog: ZenNote[] }).zenLog = log;
    const note = (kind: ZenNote["kind"], x = NaN) => log.push({ kind, t: performance.now(), peek: (app as HTMLElement).dataset.zenPeek ?? "", fresh: app.hasAttribute("data-zen-fresh"), x });
    // Capture on the app runs before the editor's own listener, so a move is noted before what it causes.
    app.addEventListener("pointermove", (e) => note("move", (e as PointerEvent).clientX), true);
    new MutationObserver(() => note("change")).observe(app, { attributes: true, attributeFilter: ["data-zen-peek", "data-zen-fresh"] });
  });
}
const takeZenLog = (page: Page) => page.evaluate(() => (window as unknown as { zenLog: ZenNote[] }).zenLog.splice(0));
/** Milliseconds from the last move to `x` until the peek first read `want`. */
function delay(log: ZenNote[], x: number, want: string): number {
  const moved = log.findLast((n) => n.kind === "move" && n.x === x);
  const changed = log.find((n) => n.kind === "change" && n.t >= (moved?.t ?? Infinity) && n.peek === want);
  if (!moved || !changed) throw new Error(`no change to "${want}" after a move to ${x}: ${JSON.stringify(log)}`);
  return changed.t - moved.t;
}
/** Dispatches pointer moves inside the page, optionally after an in-page pause. */
const hoverIn = (editor: Locator, moves: Array<{ x: number; y: number; type?: string; after?: number }>) =>
  editor.locator(".app").evaluate(async (app, list) => {
    for (const m of list) {
      if (m.after) await new Promise((r) => setTimeout(r, m.after));
      app.dispatchEvent(new PointerEvent("pointermove", { pointerType: m.type ?? "mouse", clientX: m.x, clientY: m.y, buttons: 0, bubbles: true, composed: true }));
    }
  }, moves);

/** The editor inside a page at left 100, top 80, 720 × 520, so the pointer can leave it. */
async function embed(page: Page, options: Record<string, unknown> = {}) {
  await page.goto("healthz");
  await page.evaluate(async (opts) => {
    const modulePath = "/lib/index.js";
    const { createPixelEditor }: typeof import("../../src/index.js") = await import(modulePath);
    const box = document.createElement("div");
    box.style.cssText = "position:absolute;left:100px;top:80px;width:720px;height:520px";
    document.body.replaceChildren(box);
    await createPixelEditor(box, opts);
  }, options);
  const editor = page.locator("pixiful-editor");
  const rail = editor.getByRole("toolbar", { name: "Tools" });
  await expect(rail).toBeVisible();
  await editor.locator(".stage canvas").focus();
  await page.keyboard.press("f");
  await expect(rail).toBeHidden();
  return { editor, rail };
}

test.describe("zen mode on desktop", () => {
  test("the toolbar button, F, the menus and Esc enter and leave it, and the artwork grows", async ({ page }) => {
    const { errors } = await openApp(page);
    const editor = shadow(page);
    const toggle = editor.locator(".bar.trail").getByRole("button", { name: "Zen mode", exact: true });
    const exit = editor.getByRole("button", { name: "Exit zen mode", exact: true });
    const rail = editor.getByRole("toolbar", { name: "Tools" });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await settle(page);
    const before = await view(page);

    await toggle.click();
    await expect(rail).toBeHidden();
    await expect(exit).toBeVisible();
    await expect(editor.locator(".doc-btn")).toBeVisible();
    await expect(editor.locator(".notice")).toHaveText("Zen mode. Point at any edge for controls. F or Esc to exit.");
    // The toolbar button steps back with its bar, pressed.
    await expect(editor.locator(".zen-btn")).toHaveAttribute("aria-pressed", "true");
    // The artwork takes the room the controls left.
    await expect.poll(async () => Number((await view(page))!.split(",")[2])).toBeGreaterThan(Number(before!.split(",")[2]));

    await exit.click();
    await expect(rail).toBeVisible();
    await expect(exit).toBeHidden();
    await expect.poll(() => view(page)).toBe(before);

    // The Panels button lists it under the panels.
    await editor.getByRole("button", { name: "Panels", exact: true }).click();
    const panels = editor.getByRole("menu", { name: "Panels", exact: true });
    await panels.getByRole("menuitemcheckbox", { name: "Zen mode" }).click();
    await expect(rail).toBeHidden();
    await expect(panels).toBeHidden();

    // View lists it as a checkbox, with the Panels submenu still available.
    await editor.locator(".doc-btn").click();
    await editor.getByRole("menuitem", { name: "View", exact: true }).click();
    const viewMenu = editor.getByRole("menu", { name: "View", exact: true });
    await expect(viewMenu.getByRole("menuitem", { name: "Panels", exact: true })).toBeVisible();
    const row = viewMenu.getByRole("menuitemcheckbox", { name: "Zen mode" });
    await expect(row).toHaveAttribute("aria-checked", "true");
    await expect(row.locator(".kbd")).toHaveText("F");
    await row.click();
    await expect(rail).toBeVisible();

    await editor.locator(".stage canvas").focus();
    await page.keyboard.press("f");
    await expect(rail).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(rail).toBeVisible();
    await expectNoErrors(errors);
  });

  test("resting on an edge shows its groups over the artwork, and they leave with the pointer", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const rail = editor.getByRole("toolbar", { name: "Tools" });
    const colors = editor.getByRole("toolbar", { name: "Colors" });
    const options = editor.getByRole("toolbar", { name: "Tool options" });
    await page.keyboard.press("f");
    await expect(rail).toBeHidden();
    await settle(page);
    const fitted = await view(page);
    const { width, height } = page.viewportSize()!;

    // Each group belongs to the edge it docks along; with no side panel open, the corner
    // groups touching the right edge answer it too.
    expect(await edgesOf(editor)).toMatchObject({
      Tools: "left", Colors: "bottom", "Tool options": "top", View: "bottom right", Document: "top", "Panels and output": "top right",
    });

    // A pass across the edge is not a reach for it.
    await hoverIn(editor, [{ x: 200, y: height / 2 }, { x: 2, y: height / 2 }, { x: 200, y: height / 2 }]);
    await page.waitForTimeout(400);
    expect(await peek(editor)).toBe("");

    // A rest is: the edge appears after the dwell, not before.
    await recordZen(editor);
    await page.mouse.move(2, height / 2);
    await expect(rail).toBeVisible();
    await expect.poll(() => peek(editor)).toBe("left");
    expect(delay(await takeZenLog(page), 2, "left")).toBeGreaterThanOrEqual(240);
    await expect(colors).toBeHidden();
    expect(await peek(editor)).toBe("left");
    // Peeking never moves the artwork.
    expect(await view(page)).toBe(fitted);
    // The pointer can travel onto the group, and the group stays while it is there.
    const eraser = editor.getByRole("button", { name: "Eraser", exact: true });
    await eraser.hover();
    await page.waitForTimeout(900);
    await expect(rail).toBeVisible();
    await eraser.click();
    await expect(eraser).toHaveAttribute("aria-pressed", "true");

    // Leaving for the artwork hides it after a short grace.
    await takeZenLog(page);
    await page.mouse.move(width / 2, height / 2);
    await expect(rail).toBeHidden({ timeout: 2000 });
    expect(delay(await takeZenLog(page), width / 2, "")).toBeGreaterThanOrEqual(590);

    // Straight from one edge to another: the new one shows and the old one leaves.
    await page.mouse.move(width / 2, height - 2);
    await expect(colors).toBeVisible();
    await page.mouse.move(width / 2, 2);
    await expect(options).toBeVisible();
    await expect(colors).toBeHidden({ timeout: 2000 });
    // Esc closes a peek first, then leaves zen mode.
    await page.keyboard.press("Escape");
    await expect(options).toBeHidden();
    expect(await peek(editor)).toBe("");
    await expect(editor.getByRole("button", { name: "Exit zen mode", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(rail).toBeVisible();
    await expect(editor.getByRole("button", { name: "Exit zen mode", exact: true })).toBeHidden();
  });

  test("a stroke that reaches an edge never opens a peek", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const rail = editor.getByRole("toolbar", { name: "Tools" });
    await page.keyboard.press("f");
    await expect(rail).toBeHidden();
    const a = await docToClient(page, 2, 16);
    const { height } = page.viewportSize()!;
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(2, height / 2, { steps: 8 });
    await page.waitForTimeout(500);
    await expect(rail).toBeHidden();
    await page.mouse.up();
    // Released on the edge: still no peek until the pointer comes back to it.
    await page.mouse.move(3, height / 2);
    await page.waitForTimeout(500);
    await expect(rail).toBeHidden();
    await page.mouse.move(200, height / 2);
    await page.mouse.move(2, height / 2);
    await expect(rail).toBeVisible();
    expect((await pixelAt(page, 2, 16))[3]).toBe(255);
  });

  test("a peeked group's menu keeps it showing, and drawing ends the peek", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const colors = editor.getByRole("toolbar", { name: "Colors" });
    await page.keyboard.press("f");
    const { width, height } = page.viewportSize()!;
    await page.mouse.move(width / 2, height - 2);
    await expect(colors).toBeVisible();
    await editor.locator(".well").click();
    const picker = editor.locator(".pop .colors");
    await expect(picker).toBeVisible();
    // The pointer rests over the artwork while the color sheet is open.
    const p = await docToClient(page, 20, 4);
    await page.mouse.move(p.x, p.y);
    await page.waitForTimeout(1000);
    await expect(colors).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    // Keyboard focus went back to the color well: its group stays until Esc closes the peek.
    await page.waitForTimeout(1000);
    await expect(colors).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(colors).toBeHidden();

    // Closed with the pointer instead, the group leaves once the pointer is away from it.
    await page.mouse.move(width / 2, height - 2);
    await expect(colors).toBeVisible();
    await editor.locator(".well").click();
    await expect(picker).toBeVisible();
    await editor.locator(".well").click();
    await expect(picker).toBeHidden();
    await page.mouse.move(p.x, p.y);
    await expect(colors).toBeHidden({ timeout: 2000 });

    // Pick a swatch in a peek, then draw: the peek leaves and the stroke lands in that color.
    await page.mouse.move(width / 2, height - 2);
    await expect(colors).toBeVisible();
    const swatch = colors.locator(".quick .swatch").nth(3);
    await swatch.click();
    const q = await docToClient(page, 6, 6);
    await page.mouse.click(q.x, q.y);
    await expect(colors).toBeHidden();
    expect((await pixelAt(page, 6, 6))[3]).toBe(255);
  });

  test("open side panels and the timeline are reached from their edges", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    await editor.locator(".bar.trail").getByRole("button", { name: "Layers", exact: true }).click();
    await editor.locator(".bar.trail").getByRole("button", { name: "Animate", exact: true }).click();
    const layers = editor.getByRole("complementary", { name: "Layers" });
    const timeline = editor.getByRole("region", { name: "Animate" });
    await expect(layers).toBeVisible();
    await expect(timeline).toBeVisible();
    // WebKit leaves focus on the page after a button click, so give it to the editor first.
    await editor.locator(".stage canvas").focus();
    await page.keyboard.press("f");
    await expect(layers).toBeHidden();
    await expect(timeline).toBeHidden();
    await expect(editor.locator("#layers-panel")).toHaveAttribute("data-zen-edges", "right");
    await expect(editor.locator(".app > .timeline")).toHaveAttribute("data-zen-edges", "bottom");
    // A side panel owns the right edge, so the corner bars no longer answer it.
    expect(await edgesOf(editor)).toMatchObject({ "Panels and output": "top", View: "bottom" });
    const { width, height } = page.viewportSize()!;
    await page.mouse.move(width - 2, height / 2);
    await expect(layers).toBeVisible();
    await expect(editor.getByRole("button", { name: "Export", exact: true })).toBeHidden();
    await layers.getByRole("button", { name: "New layer", exact: true }).click();
    await expect(layers.locator(".layer")).toHaveCount(2);
    await page.mouse.move(width / 2, height - 2);
    await expect(timeline).toBeVisible();
    await expect(layers).toBeHidden();
    await timeline.getByRole("button", { name: "New frame", exact: true }).click();
    await expect(timeline.locator(".frame")).toHaveCount(2);
    // Leaving restores both panels in place.
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(layers).toBeVisible();
    await expect(timeline).toBeVisible();
  });

  test("the edge strip is generous unless the editor meets a real wall in full screen", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const rail = editor.getByRole("toolbar", { name: "Tools" });
    await page.keyboard.press("f");
    await expect(rail).toBeHidden();
    const { height } = page.viewportSize()!;
    // A windowed browser lets the pointer overshoot: 32 px reach for the edge.
    await page.mouse.move(400, height / 2);
    await page.mouse.move(40, height / 2);
    await page.waitForTimeout(600);
    await expect(rail).toBeHidden();
    await page.mouse.move(28, height / 2);
    await expect(rail).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(rail).toBeHidden();

    // In true full screen the edge stops the pointer, so the strip is thin.
    await page.evaluate(() => Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => document.body }));
    await page.mouse.move(400, height / 2);
    await page.mouse.move(20, height / 2);
    await page.waitForTimeout(600);
    await expect(rail).toBeHidden();
    await page.mouse.move(4, height / 2);
    await expect(rail).toBeVisible();
  });

  test("a shown edge stays while the pointer is within its band, along the whole edge", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const rail = editor.getByRole("toolbar", { name: "Tools" });
    await page.keyboard.press("f");
    await expect(rail).toBeHidden();
    const { height } = page.viewportSize()!;
    await page.mouse.move(2, height / 2);
    await expect.poll(() => peek(editor)).toBe("left");
    await expect(rail).toBeVisible();
    const inner = (await rail.boundingBox())!;
    const right = inner.x + inner.width;
    // Just past the rail, over the artwork: still shown.
    await page.mouse.move(right + 24, height / 2);
    await page.waitForTimeout(1000);
    await expect(rail).toBeVisible();
    // Sliding along the edge, far from the rail itself: still shown.
    await page.mouse.move(right + 24, height - 40, { steps: 5 });
    await page.waitForTimeout(1000);
    await expect(rail).toBeVisible();
    // Back in before the grace runs out cancels the hide (the pause runs in the page, so it
    // always ends before the grace that started with it).
    await hoverIn(editor, [{ x: right + 80, y: height / 2 }, { x: right + 10, y: height / 2, after: 300 }]);
    await page.waitForTimeout(900);
    await expect(rail).toBeVisible();
    // Beyond the band: it leaves after the grace.
    await recordZen(editor);
    await page.mouse.move(right + 80, height / 2);
    await expect(rail).toBeHidden({ timeout: 2000 });
    expect(delay(await takeZenLog(page), right + 80, "")).toBeGreaterThanOrEqual(590);
  });

  test("a corner shows both edges, and each leaves on its own", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const rail = editor.getByRole("toolbar", { name: "Tools" });
    const options = editor.getByRole("toolbar", { name: "Tool options" });
    await page.keyboard.press("f");
    await expect(rail).toBeHidden();
    await expect(options).toBeHidden();
    const { width } = page.viewportSize()!;
    await page.mouse.move(200, 300);
    await page.mouse.move(4, 4);
    await expect.poll(() => peek(editor)).toContain("left");
    await expect(rail).toBeVisible();
    await expect(options).toBeVisible();
    expect((await peek(editor)).split(" ").sort()).toEqual(["left", "top"]);
    // Along the top edge, away from the rail: the left edge leaves, the top stays.
    await page.mouse.move(width / 2, 4, { steps: 8 });
    await expect(rail).toBeHidden({ timeout: 2000 });
    await expect(options).toBeVisible();
    expect(await peek(editor)).toBe("top");
  });

  test("with no side panel the right edge brings the corner bars, with one it brings the panel", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const exportBtn = editor.getByRole("button", { name: "Export", exact: true });
    const zoom = editor.getByRole("toolbar", { name: "View" });
    await page.keyboard.press("f");
    const { width, height } = page.viewportSize()!;
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.move(width - 4, height / 2);
    await expect(exportBtn).toBeVisible();
    await expect(zoom).toBeVisible();
    expect(await peek(editor)).toBe("right");
    // Reach the Panels menu from there and open Layers without leaving zen mode.
    await editor.getByRole("button", { name: "Panels", exact: true }).click();
    await editor.getByRole("menu", { name: "Panels", exact: true }).getByRole("menuitemcheckbox", { name: "Layers" }).click();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(exportBtn).toBeHidden();
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.move(width - 4, height / 2);
    await expect(editor.getByRole("complementary", { name: "Layers" })).toBeVisible();
    await expect(exportBtn).toBeHidden();
    await expect(zoom).toBeHidden();
  });

  test("a panel turned on from the menus shows on its edge for a moment, then tucks away", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const layers = editor.locator("#layers-panel");
    await page.keyboard.press("f");
    await expect(editor.getByRole("toolbar", { name: "Tools" })).toBeHidden();
    await editor.locator(".doc-btn").click();
    await editor.getByRole("menuitem", { name: "View", exact: true }).click();
    await editor.getByRole("menu", { name: "View", exact: true }).getByRole("menuitem", { name: "Panels", exact: true }).click();
    const panels = editor.getByRole("menu", { name: "Panels", exact: true });
    await panels.getByRole("menuitemcheckbox", { name: "Layers" }).click();
    // It appears behind the open menu, on the edge it lives on.
    await expect(layers).toBeVisible();
    expect(await peek(editor)).toBe("right");
    await page.waitForTimeout(1500);
    await expect(layers).toBeVisible();
    // Closing the menus leaves it in view a moment longer, then it goes like any peek.
    for (let i = 0; i < 3 && await editor.locator(".app > .pop").count(); i++) await page.keyboard.press("Escape");
    await expect(editor.locator(".app > .pop")).toHaveCount(0);
    await page.waitForTimeout(600);
    await expect(layers).toBeVisible();
    await expect(layers).toBeHidden({ timeout: 4000 });
    expect(await peek(editor)).toBe("");
  });

  test("a Panels and output bar turned off stays off in zen mode, and turning it on shows it", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const output = editor.getByRole("toolbar", { name: "Panels and output" });
    const zoom = editor.getByRole("toolbar", { name: "View" });
    const viewPanels = async () => {
      await editor.locator(".doc-btn").click();
      await editor.getByRole("menuitem", { name: "View", exact: true }).click();
      await editor.getByRole("menu", { name: "View", exact: true }).getByRole("menuitem", { name: "Panels", exact: true }).click();
      return editor.getByRole("menu", { name: "Panels", exact: true }).getByRole("menuitemcheckbox", { name: "Panels and output", exact: true });
    };
    const closeMenus = async () => {
      for (let i = 0; i < 3 && await editor.locator(".app > .pop").count(); i++) await page.keyboard.press("Escape");
      await expect(editor.locator(".app > .pop")).toHaveCount(0);
    };
    await (await viewPanels()).click();
    await closeMenus();
    await expect(output).toBeHidden();
    await editor.locator(".stage canvas").focus();
    await page.keyboard.press("f");
    await expect(editor.getByRole("toolbar", { name: "Tools" })).toBeHidden();
    // The right edge still brings Zoom, but never the bar the user turned off.
    const { width, height } = page.viewportSize()!;
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.move(width - 4, 8);
    await expect(zoom).toBeVisible();
    await expect(output).toBeHidden();
    await page.mouse.move(width / 2, height / 2);
    await expect(zoom).toBeHidden();
    // Turned back on from the menus, it shows on its edge for a moment.
    await (await viewPanels()).click();
    await expect(output).toBeVisible();
    await closeMenus();
    // Away from the top band (the Main menu sits in it), the brief reveal ends like any peek.
    await page.mouse.move(width / 2, height / 2);
    await expect(output.getByRole("button", { name: "Export" })).toBeHidden({ timeout: 4000 });
    await page.keyboard.press("f");
    await expect(output.getByRole("button", { name: "Export" })).toBeVisible();
  });

  test("the controls that stay never trigger a peek and never move", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const exit = editor.getByRole("button", { name: "Exit zen mode", exact: true });
    // An edit brings Undo and Redo into the bar.
    const a = await docToClient(page, 4, 4);
    await page.mouse.click(a.x, a.y);
    await editor.locator(".stage canvas").focus();
    await page.keyboard.press("f");
    await expect(editor.getByRole("toolbar", { name: "Tools" })).toBeHidden();
    const box = (await exit.boundingBox())!;
    // Resting on Exit, inside the top strip, is reaching for Exit: no peek.
    await page.mouse.move(box.x + box.width / 2, box.y + 4);
    await page.waitForTimeout(700);
    expect(await peek(editor)).toBe("");
    // A top peek from elsewhere brings Undo back after Exit, so Exit stays put and live.
    const { width } = page.viewportSize()!;
    await page.mouse.move(width / 2, 4);
    await expect.poll(() => peek(editor)).toContain("top");
    await expect(editor.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
    expect((await exit.boundingBox())!.x).toBe(box.x);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await exit.click();
    await expect(editor.getByRole("toolbar", { name: "Tools" })).toBeVisible();
    expect((await pixelAt(page, 4, 4))[3]).toBe(255);
  });

  test("keyboard users reach each hidden edge through its handle", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const colors = editor.getByRole("toolbar", { name: "Colors" });
    await page.keyboard.press("f");
    await expect(colors).toBeHidden();
    const handle = editor.locator('.zen-handle[data-edge="bottom"]');
    // Without touch the handle cannot be seen or pressed until it has keyboard focus.
    expect(await handle.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe("none");
    await handle.focus();
    await page.keyboard.press("Enter");
    await expect(colors).toBeVisible();
    // Focus moves into the revealed controls, and the peek stays while it is there.
    await expect.poll(() => editor.evaluate((el) => !!el.shadowRoot!.activeElement?.closest(".palette, .zoom, .bar"))).toBe(true);
    await page.waitForTimeout(1000);
    await expect(colors).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(colors).toBeHidden();
    expect(await peek(editor)).toBe("");

    // The top handle skips the controls that never hid (Main menu, Exit).
    await editor.locator('.zen-handle[data-edge="top"]').focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => peek(editor)).toBe("top");
    const focused = await editor.evaluate((el) => {
      const a = el.shadowRoot!.activeElement as HTMLElement | null;
      return { kept: !!a?.closest(".doc-btn, .zen-exit"), group: a?.closest(".app > .float")?.getAttribute("aria-label") ?? "" };
    });
    expect(focused.kept).toBe(false);
    expect(focused.group).not.toBe("");
    // A keyboard peek follows focus: once focus leaves its groups, it goes.
    await editor.locator(".stage canvas").focus();
    await expect.poll(() => peek(editor), { timeout: 3000 }).toBe("");
  });

  test("a peek left behind by a resize leaves", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    await editor.locator(".bar.trail").getByRole("button", { name: "Layers", exact: true }).click();
    await editor.locator(".stage canvas").focus();
    await page.keyboard.press("f");
    await expect(editor.getByRole("toolbar", { name: "Tools" })).toBeHidden();
    const { width, height } = page.viewportSize()!;
    await page.mouse.move(700, height / 2);
    await page.mouse.move(width - 4, height / 2);
    await expect.poll(() => peek(editor)).toBe("right");
    // Over the Layers panel, in its band.
    await page.mouse.move(width - 60, height / 2);
    await page.waitForTimeout(800);
    expect(await peek(editor)).toBe("right");
    // The window widens under a still pointer: the right edge and its band move away from it.
    await page.setViewportSize({ width: width + 400, height });
    await expect.poll(() => peek(editor), { timeout: 3000 }).toBe("");
  });

  test("a middle-button pan keeps the peek; a press to draw ends it", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const rail = editor.getByRole("toolbar", { name: "Tools" });
    await page.keyboard.press("f");
    await expect(rail).toBeHidden();
    const { height } = page.viewportSize()!;
    await page.mouse.move(2, height / 2);
    await expect.poll(() => peek(editor)).toBe("left");
    const box = (await rail.boundingBox())!;
    const x = box.x + box.width + 20;
    await page.mouse.move(x, height / 2);
    await page.mouse.down({ button: "middle" });
    await page.mouse.move(x + 10, height / 2 + 10);
    await page.mouse.up({ button: "middle" });
    expect(await peek(editor)).toBe("left");
    await page.mouse.down();
    await page.mouse.up();
    expect(await peek(editor)).toBe("");
  });

  test("a pen hovering at an edge rests a little longer before the peek", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const rail = editor.getByRole("toolbar", { name: "Tools" });
    await page.keyboard.press("f");
    await expect(rail).toBeHidden();
    const { height } = page.viewportSize()!;
    await recordZen(editor);
    await hoverIn(editor, [{ x: 400, y: height / 2, type: "pen" }, { x: 4, y: height / 2, type: "pen" }]);
    await expect.poll(() => peek(editor)).toBe("left");
    expect(delay(await takeZenLog(page), 4, "left")).toBeGreaterThanOrEqual(390);
  });

  test("the entry hint stays long enough to read and leaves once the controls come back", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const notice = editor.locator(".notice");
    await page.mouse.move(700, 450);
    await page.keyboard.press("f");
    await expect(notice).toBeVisible();
    await page.waitForTimeout(4500);
    await expect(notice).toBeVisible();
    await expect(notice).toBeHidden({ timeout: 3000 });

    // Leave and enter again: the first peek dismisses it.
    await page.keyboard.press("f");
    await page.keyboard.press("f");
    await expect(notice).toHaveText(/Point at any edge/);
    await page.mouse.move(2, 450);
    await expect(editor.getByRole("toolbar", { name: "Tools" })).toBeVisible();
    await expect(notice).toBeHidden();
  });
});

test.describe("zen mode inside a page", () => {
  test("the strip sits inside the editor's edge", async ({ page }) => {
    const { rail } = await embed(page);
    // 20 px inside the editor's left edge: within the strip.
    await page.mouse.move(400, 340);
    await page.mouse.move(120, 340);
    await expect(rail).toBeVisible();
  });

  test("with minimal chrome, pointing at Exit zen mode never covers it with a peek", async ({ page }) => {
    const { editor, rail } = await embed(page, { chrome: "minimal" });
    const exit = editor.getByRole("button", { name: "Exit zen mode", exact: true });
    await expect(exit).toBeVisible();
    const box = (await exit.boundingBox())!;
    await page.mouse.move(400, 340);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(700);
    expect(await peek(editor)).toBe("");
    // A top peek from elsewhere on the edge brings Tool options a row lower, clear of Exit.
    await page.mouse.move(250, 340);
    await page.mouse.move(250, 84);
    await expect.poll(() => peek(editor)).toContain("top");
    const options = (await editor.getByRole("toolbar", { name: "Tool options" }).boundingBox())!;
    expect(options.y).toBeGreaterThanOrEqual(box.y + box.height);
    await exit.click();
    await expect(rail).toBeVisible();
  });

  test("overshooting an edge and coming straight back reveals it at once", async ({ page }) => {
    const { editor, rail } = await embed(page);
    await recordZen(editor);
    await page.mouse.move(400, 340);
    // Out through the left edge onto the page, and straight back in: no rest needed.
    await page.mouse.move(60, 340);
    await page.mouse.move(110, 340);
    await expect.poll(() => peek(editor)).toBe("left");
    await expect.poll(() => editor.locator(".app").evaluate((app) => app.hasAttribute("data-zen-fresh"))).toBe(false);
    const log = await takeZenLog(page);
    expect(delay(log, 110, "left")).toBeLessThan(100);
    // A press racing the reveal reaches the artwork for a moment.
    const fresh = log.findIndex((n) => n.kind === "change" && n.fresh);
    expect(fresh).toBeGreaterThanOrEqual(0);
    const settled = log.slice(fresh).find((n) => n.kind === "change" && !n.fresh);
    expect(settled!.t - log[fresh]!.t).toBeGreaterThanOrEqual(140);
    await expect(rail).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(rail).toBeHidden();

    // Too late, or back through another edge: the ordinary rest applies.
    await page.mouse.move(400, 340);
    await page.mouse.move(60, 340);
    await page.waitForTimeout(1200);
    await takeZenLog(page);
    await page.mouse.move(110, 340);
    await expect.poll(() => peek(editor)).toBe("left");
    expect(delay(await takeZenLog(page), 110, "left")).toBeGreaterThanOrEqual(240);
    await page.keyboard.press("Escape");
    await expect(rail).toBeHidden();
    await page.mouse.move(400, 340);
    await page.mouse.move(60, 340);
    await page.mouse.move(400, 300);
    await page.mouse.move(400, 90);
    await expect.poll(() => peek(editor)).toBe("top");
    expect(delay(await takeZenLog(page), 400, "top")).toBeGreaterThanOrEqual(240);
    await page.keyboard.press("Escape");
    // Leaving alone reveals nothing.
    await page.mouse.move(400, 340);
    await page.mouse.move(60, 340);
    await page.waitForTimeout(600);
    expect(await peek(editor)).toBe("");
  });

  test("leaving through a shown edge holds it until the pointer returns; leaving elsewhere does not", async ({ page }) => {
    const { editor, rail } = await embed(page);
    await page.mouse.move(400, 340);
    await page.mouse.move(110, 340);
    await expect(rail).toBeVisible();
    await page.mouse.move(60, 340);
    await page.waitForTimeout(1200);
    await expect(rail).toBeVisible();
    // Back over the artwork, away from the band: it leaves.
    await page.mouse.move(400, 340);
    await expect(rail).toBeHidden({ timeout: 2000 });

    await page.mouse.move(110, 340);
    await expect(rail).toBeVisible();
    await page.mouse.move(400, 340);
    await page.mouse.move(880, 340);
    await expect(rail).toBeHidden({ timeout: 2000 });
    expect(await peek(editor)).toBe("");
  });
});

test.describe("zen mode on touch", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 760 } });

  test("edge handles bring their controls in and drawing sends them away", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const rail = editor.getByRole("toolbar", { name: "Tools" });
    const colors = editor.getByRole("toolbar", { name: "Colors" });
    await editor.locator(".bar.trail").getByRole("button", { name: "Zen mode", exact: true }).tap();
    await expect(rail).toBeHidden();
    await expect(editor.locator(".notice")).toHaveText("Zen mode. Tap or swipe a handle for controls. Four-finger tap to exit.");
    const bottom = editor.getByRole("button", { name: "Show the bottom controls" });
    const top = editor.getByRole("button", { name: "Show the top controls" });
    await expect(bottom).toBeVisible();
    await expect(top).toBeVisible();
    await expect(editor.getByRole("button", { name: "Show the left controls" })).toBeHidden();
    // Large enough for a fingertip (WCAG 2.5.8, Apple and Material targets).
    const bottomBox = (await bottom.boundingBox())!;
    expect(bottomBox.width).toBeGreaterThanOrEqual(96);
    expect(bottomBox.height).toBeGreaterThanOrEqual(48);
    await expect(editor.getByRole("button", { name: "Show the right controls" })).toBeHidden();
    // Handles sit clear of the controls that stay.
    const exitBox = (await editor.getByRole("button", { name: "Exit zen mode" }).boundingBox())!;
    const topBox = (await top.boundingBox())!;
    expect(topBox.x >= exitBox.x + exitBox.width || topBox.x + topBox.width <= exitBox.x).toBe(true);

    await bottom.tap();
    await expect(rail).toBeVisible();
    await expect(colors).toBeVisible();
    // The open handle rides above its controls and closes them.
    const close = editor.getByRole("button", { name: "Hide the bottom controls" });
    await expect(close).toHaveAttribute("aria-expanded", "true");
    expect((await close.boundingBox())!.y + 48).toBeLessThanOrEqual((await rail.boundingBox())!.y + 1);
    // A handle's peek stays until it is dismissed.
    await page.waitForTimeout(1200);
    await expect(rail).toBeVisible();
    await editor.getByRole("button", { name: "Eraser", exact: true }).tap();
    await expect(rail).toBeVisible();
    await editor.getByRole("button", { name: "Pencil", exact: true }).tap();
    const p = await docToClient(page, 4, 4);
    await page.touchscreen.tap(p.x, p.y);
    await expect(rail).toBeHidden();
    expect((await pixelAt(page, 4, 4))[3]).toBe(255);

    // Two edges open at once; each handle closes only its own.
    await top.tap();
    await bottom.tap();
    await expect(editor.getByRole("button", { name: "Export", exact: true })).toBeVisible();
    await expect(rail).toBeVisible();
    await editor.getByRole("button", { name: "Hide the top controls" }).tap();
    await expect(editor.getByRole("button", { name: "Export", exact: true })).toBeHidden();
    await expect(rail).toBeVisible();
    await expect(top).toBeVisible();
    await editor.getByRole("button", { name: "Hide the bottom controls" }).tap();
    await expect(rail).toBeHidden();
    // A handle is a button for the keyboard too; Esc closes what it opened.
    await editor.getByRole("button", { name: "Show the bottom controls" }).focus();
    await page.keyboard.press("Enter");
    await expect(rail).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(rail).toBeHidden();

    await editor.getByRole("button", { name: "Exit zen mode" }).tap();
    await expect(rail).toBeVisible();
    await expect(editor.locator(".zen-handle:visible")).toHaveCount(0);
  });

  test("a short drag on a handle opens or closes its edge, and a pinch keeps the peek", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "touch drags are driven through the Chromium DevTools protocol");
    await openApp(page);
    const editor = shadow(page);
    const rail = editor.getByRole("toolbar", { name: "Tools" });
    await editor.locator(".bar.trail").getByRole("button", { name: "Zen mode", exact: true }).tap();
    await expect(rail).toBeHidden();
    const cdp = await page.context().newCDPSession(page);
    const drag = async (from: { x: number; y: number }, dx: number, dy: number) => {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from.x, y: from.y, id: 1 }] });
      for (let i = 1; i <= 4; i++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x + dx * i / 4, y: from.y + dy * i / 4, id: 1 }] });
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    const center = async (l: Locator) => {
      const b = (await l.boundingBox())!;
      return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
    };
    // Drag the bottom handle up: the bottom controls come in.
    await drag(await center(editor.getByRole("button", { name: "Show the bottom controls" })), 0, -30);
    await expect(rail).toBeVisible();
    // Drag the open handle back down: they leave.
    await drag(await center(editor.getByRole("button", { name: "Hide the bottom controls" })), 0, 30);
    await expect(rail).toBeHidden();

    // A two-finger pinch on the artwork keeps the peek; one finger draws and ends it.
    await editor.getByRole("button", { name: "Show the bottom controls" }).tap();
    await expect(rail).toBeVisible();
    const a = await docToClient(page, 10, 10);
    const p1 = { x: Math.round(a.x), y: Math.round(a.y), id: 1 };
    const p2 = { x: Math.round(a.x + 40), y: Math.round(a.y + 40), id: 2 };
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [p1] });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [p1, p2] });
    for (let i = 1; i <= 4; i++) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...p1, x: p1.x - i * 10, y: p1.y - i * 10 }, { ...p2, x: p2.x + i * 10, y: p2.y + i * 10 }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(400);
    await expect(rail).toBeVisible();
    // The pinch zoomed in: tap the middle of the artwork, clear of the controls that stay.
    const q = await docToClient(page, 16, 16);
    await page.touchscreen.tap(q.x, q.y);
    await expect(rail).toBeHidden();
    expect((await pixelAt(page, 16, 16))[3]).toBe(255);
  });

  test("a four-finger tap toggles zen mode without drawing", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "multi-touch is driven through the Chromium DevTools protocol");
    await openApp(page);
    const editor = shadow(page);
    const rail = editor.getByRole("toolbar", { name: "Tools" });
    const a = await docToClient(page, 5, 5);
    const cdp = await page.context().newCDPSession(page);
    const tap = async (n: number) => {
      const pts = Array.from({ length: n }, (_, i) => ({ x: Math.round(a.x + i * 30), y: Math.round(a.y + 20), id: i + 1 }));
      for (let i = 1; i <= n; i++) await cdp.send("Input.dispatchTouchEvent", { type: i === 1 ? "touchStart" : "touchMove", touchPoints: pts.slice(0, i) });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    await tap(4);
    await expect(rail).toBeHidden();
    await tap(4);
    await expect(rail).toBeVisible();
    expect((await pixelAt(page, 5, 6))[3]).toBe(0);
    await expect(editor.locator(".notice")).not.toContainText("Undo");
  });
});

test.describe("zen mode on a touch tablet", () => {
  test.use({ hasTouch: true, viewport: { width: 1180, height: 820 } });

  test("Tools docked on the left get a left handle, and an open side panel a right one", async ({ page }) => {
    await openApp(page);
    const editor = shadow(page);
    const rail = editor.getByRole("toolbar", { name: "Tools" });
    await editor.locator(".bar.trail").getByRole("button", { name: "Layers", exact: true }).tap();
    await editor.locator(".bar.trail").getByRole("button", { name: "Zen mode", exact: true }).tap();
    await expect(rail).toBeHidden();
    const left = editor.getByRole("button", { name: "Show the left controls" });
    const right = editor.getByRole("button", { name: "Show the right controls" });
    await expect(left).toBeVisible();
    await expect(right).toBeVisible();
    // Side handles start inside the edge, clear of the system's back swipe.
    expect((await left.boundingBox())!.x).toBeGreaterThanOrEqual(8);
    await left.tap();
    await expect(rail).toBeVisible();
    await right.tap();
    await expect(editor.getByRole("complementary", { name: "Layers" })).toBeVisible();
    await expect(rail).toBeVisible();
    // A mouse on the same touch laptop peeks the top and leaves: the handle-opened edges stay.
    await hoverIn(editor, [{ x: 600, y: 400 }, { x: 600, y: 4 }]);
    await expect.poll(() => peek(editor)).toContain("top");
    await hoverIn(editor, [{ x: 600, y: 400 }]);
    await expect.poll(() => peek(editor), { timeout: 3000 }).not.toContain("top");
    expect((await peek(editor)).split(" ").sort()).toEqual(["left", "right"]);
  });
});

test("the controls rest once the pointer is still, counted from the last move, and a stream of moves sets no timer per move", async ({ page }) => {
  await openApp(page);
  const editor = shadow(page);
  await page.keyboard.press("f");
  await expect(editor.getByRole("toolbar", { name: "Tools" })).toBeHidden();
  const r = await editor.locator(".app").evaluate(async (app) => {
    const el = app as HTMLElement;
    let rested = NaN;
    new MutationObserver(() => {
      if (el.hasAttribute("data-zen-idle") && Number.isNaN(rested)) rested = performance.now();
    }).observe(el, { attributes: true, attributeFilter: ["data-zen-idle"] });
    const move = (x: number) => el.dispatchEvent(new PointerEvent("pointermove", { pointerType: "touch", clientX: x, clientY: 300, bubbles: true, composed: true }));
    // A burst of moves (a drag's worth): the wake is per move, its timer is not.
    const real = window.setTimeout;
    let timers = 0;
    window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => (timers++, real(fn, ms, ...args))) as typeof setTimeout;
    for (let i = 0; i < 100; i++) move(300 + i);
    window.setTimeout = real;
    // One more move later: the rest is counted from it, not from the burst.
    await new Promise((done) => real(done, 1500));
    move(420);
    const last = performance.now();
    await new Promise((done) => real(done, 3300));
    const restedAfter = rested - last;
    move(430);
    return { timers, restedAfter, awake: !el.hasAttribute("data-zen-idle") };
  });
  expect(r.timers).toBeLessThanOrEqual(1);
  expect(r.restedAfter).toBeGreaterThanOrEqual(2490);
  expect(r.restedAfter).toBeLessThan(3300);
  expect(r.awake).toBe(true);
});
