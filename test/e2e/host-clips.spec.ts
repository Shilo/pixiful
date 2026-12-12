/**
 * Scoped clips and native host tools in a real browser, from the built library: the filmstrip, stepping
 * and playback stay within the active clip; a repeated position edits its one source frame; a host tool
 * (Joints) sits in the native rail on desktop and in the dock and tools popover on phones.
 */
import { expect, test, type Page } from "@playwright/test";

const JOINT_ICON = ["M12 3v5", "M12 16v5", "M3 12h5", "M16 12h5", "M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0"];

/**
 * A PixelDoll-like working set: frames a–e, Walk = b, c, b, d (b repeats), Punch = e, a = Standing outside
 * every clip. Each frame has a distinct opaque color so the canvas shows which frame is on screen.
 */
async function open(page: Page, box = "width:100vw;height:100vh") {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const { readFileSync } = await import("node:fs");
  const { join, resolve } = await import("node:path");
  const repo = resolve(import.meta.dirname, "../..");
  await page.route("**/clips/lib/**", (route) => {
    const rel = new URL(route.request().url()).pathname.split("/clips/lib/")[1]!;
    route.fulfill({ body: readFileSync(join(repo, "dist", rel)), contentType: rel.endsWith(".js") ? "text/javascript" : "application/octet-stream" });
  });
  await page.route("**/clips/index.html", (r) => r.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<style>body{margin:0} #box{${box}}</style><div id=box></div>
<script type=module>
import { createPixelEditor } from "./lib/index.js";
const el = await createPixelEditor(document.querySelector("#box"), { width: 8, height: 8, onClose: () => {} });
const c = await el.getController();
const colors = { a: [0, 0, 0], b: [200, 40, 40], c: [40, 200, 40], d: [40, 40, 200], e: [200, 200, 40] };
const cels = Object.entries(colors).map(([k, rgb]) => {
  const data = new Uint8ClampedArray(8 * 8 * 4);
  for (let i = 0; i < 64; i++) data.set([...rgb, 255], i * 4);
  return { layer: "gear", frame: k, width: 8, height: 8, data };
});
const ids = c.load({ width: 8, height: 8, layers: [{ key: "gear" }], frames: Object.keys(colors).map((key) => ({ key, duration: 120 })), cels, policy: { preset: "fixed-structure" } });
const F = ids.frames;
window.F = F;
window.L = ids.layers.gear;
window.c = c;
window.log = [];
c.subscribe((e) => window.log.push(e));
c.setClips([
  { key: "walk", name: "Walk · east", occurrences: [{ frameId: F.b }, { frameId: F.c }, { frameId: F.b, label: "1′" }, { frameId: F.d }] },
  { key: "punch", name: "Cross punch", occurrences: [{ frameId: F.e }] },
]);
c.setActiveClip("walk");
window.jointsBegan = 0;
c.setHostTools([{ button: { label: "Joints", icon: ${JSON.stringify(JOINT_ICON)}, key: "J", about: "Place and move joints" }, interaction: { label: "Joints", cursor: "crosshair", begin: () => { window.jointsBegan++; } } }]);
window.ready = true;
</script>` }));
  await page.goto("clips/index.html");
  await page.waitForFunction(() => (window as unknown as { ready: boolean }).ready);
  return { errors };
}

type W = { c: { getState(): Record<string, unknown> & { target: { frameId: string; layerId: string }; displayFrameId: string }; readCel(a: unknown): { data: Uint8ClampedArray } }; F: Record<string, string>; L: string; log: Array<Record<string, unknown>> };
const state = (page: Page) => page.evaluate(() => {
  const w = window as unknown as W;
  const s = w.c.getState();
  const name = (id: string) => Object.keys(w.F).find((k) => w.F[k] === id);
  return { frame: name(s.target.frameId), occ: s.activeOccurrence as number | null, clip: s.activeClip as string | null, shown: name(s.displayFrameId), shownOcc: s.displayOccurrence as number | null, playing: s.playing as boolean, hostTool: s.hostTool as string | null };
});
const ed = (page: Page) => page.locator("pixiful-editor");

test.describe("scoped clips", () => {
  test("the filmstrip shows the active clip's positions, a repeated frame once per position, under the clip's name", async ({ page }) => {
    const { errors } = await open(page);
    const tiles = ed(page).locator(".frame-list .frame");
    await expect(tiles).toHaveCount(4);
    await expect(ed(page).locator(".timeline .clip-name")).toHaveText("Walk · east");
    expect(await tiles.locator(".num").allTextContents()).toEqual(["1", "2", "1′", "4"]);
    await expect(tiles.nth(2)).toHaveAttribute("aria-label", /Walk · east, 3 of 4 \(1′\): frame 2, the same frame as 1/);
    await expect(tiles.nth(0)).toHaveAttribute("aria-selected", "true");
    expect(errors).toEqual([]);
  });

  test("long clips label repeats by first position and update the current tile after a wrap", async ({ page }) => {
    const { errors } = await open(page);
    await page.evaluate(() => {
      const w = window as unknown as W & { c: { setClips(c: unknown): void; setActiveClip(k: string, o: number): void } };
      const occurrences = Array.from({ length: 65 }, (_, i) => ({
        frameId: i % 2 ? w.F.b : w.F.d, label: i === 64 ? "End" : undefined,
      }));
      w.c.setClips([{ key: "loop", name: "Loop", occurrences }]);
      w.c.setActiveClip("loop", 64);
    });
    const tiles = ed(page).locator(".frame-list .frame");
    await expect(tiles).toHaveCount(65);
    await expect(tiles.last()).toHaveAttribute("aria-label", "Loop, 65 of 65 (End): frame 4, the same frame as 1");
    await expect(tiles.nth(63)).toHaveAttribute("aria-label", "Loop, 64 of 65: frame 2, the same frame as 2");
    await tiles.last().focus();
    await page.keyboard.press(".");
    await expect(tiles.first()).toBeFocused();
    await expect(tiles.first()).toHaveAttribute("aria-selected", "true");
    await expect(tiles.first()).toHaveAttribute("aria-label", "Loop, 1 of 65: frame 4");
    expect(errors).toEqual([]);
  });

  test("repeated filmstrip canvases preserve partial alpha and empty frames", async ({ page }) => {
    const { errors } = await open(page);
    await page.evaluate(() => {
      const { c } = window as unknown as { c: {
        load(doc: unknown): { frames: { ink: string; blank: string } };
        setClips(clips: unknown): void;
        setActiveClip(key: string): void;
      } };
      const data = new Uint8ClampedArray(8 * 8 * 4);
      data.set([255, 0, 0, 128]);
      const { frames } = c.load({
        width: 8, height: 8, layers: [{ key: "art" }], frames: [{ key: "ink" }, { key: "blank" }],
        cels: [{ layer: "art", frame: "ink", width: 8, height: 8, data }],
        policy: { preset: "fixed-structure" },
      });
      const occurrences = Array.from({ length: 65 }, (_, i) => ({ frameId: i % 2 ? frames.blank : frames.ink }));
      c.setClips([{ key: "alpha", name: "Alpha", occurrences }]);
      c.setActiveClip("alpha");
    });
    const previews = ed(page).locator(".frame-list canvas[data-frame]");
    await expect(previews).toHaveCount(65);
    // Wait for the app to choose its context before the test reads any pixels.
    await expect.poll(() => previews.evaluateAll((nodes) => nodes.every((node) =>
      (node as HTMLCanvasElement).style.getPropertyValue("--pixiful-checker-size") !== "",
    ))).toBe(true);
    const pixels = await previews.evaluateAll((nodes) => nodes.map((node) =>
      Array.from((node as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, 1, 1).data),
    ));
    expect(pixels).toEqual(Array.from({ length: 65 }, (_, i) => i % 2 ? [0, 0, 0, 0] : [255, 0, 0, 128]));
    expect(errors).toEqual([]);
  });

  test("stepping with , and . stays in the clip and wraps; the Standing frame and other clips are never reached", async ({ page }) => {
    await open(page);
    await ed(page).locator(".stage canvas").focus();
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press(".");
      const s = await state(page);
      seen.push(`${s.frame}@${s.occ}`);
    }
    expect(seen).toEqual(["c@1", "b@2", "d@3", "b@0", "c@1", "b@2"]);
    await expect(ed(page).locator(".frame-list .frame").nth(2)).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press(",");
    await page.keyboard.press(",");
    await page.keyboard.press(",");
    expect(await state(page)).toMatchObject({ frame: "d", occ: 3 });
  });

  test("playback plays the clip's positions only, marks the position playing, and pause returns to the edit target", async ({ page }) => {
    await open(page);
    // Every mark change is recorded in the page as it happens, with the position the editor reports then,
    // so the check does not depend on sampling (a busy machine can skip an overdue step).
    await page.evaluate(() => {
      const w = window as unknown as W & { marks: Array<{ tiles: string[]; occ: unknown }> };
      w.marks = [];
      const list = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".frame-list")!;
      new MutationObserver(() => {
        const tiles = [...list.querySelectorAll<HTMLElement>(".frame.frame-playing")].map((t) => t.dataset.occ!);
        w.marks.push({ tiles, occ: w.c.getState().displayOccurrence });
      }).observe(list, { subtree: true, attributes: true, attributeFilter: ["class"] });
    });
    await ed(page).locator(".timeline button[aria-label='Play']").click();
    // Play until each position has been shown at least once (four 120 ms steps make one loop).
    const shownPositions = () => page.evaluate(() => {
      const w = window as unknown as W;
      const name = (id: string) => Object.keys(w.F).find((k) => w.F[k] === id);
      return w.log.filter((e) => e.type === "playback" && e.playing).map((e) => `${name(e.displayFrameId as string)}@${e.occurrence}`);
    });
    await expect.poll(async () => [...new Set(await shownPositions())].sort(), { timeout: 10_000 }).toEqual(["b@0", "b@2", "c@1", "d@3"]);
    // Only the clip's positions, each with its own frame: never Standing (a) or Cross punch (e).
    for (const s of await shownPositions()) expect(["b@0", "c@1", "b@2", "d@3"]).toContain(s);
    // At most one tile is marked, and it is the position on screen.
    const marks = await page.evaluate(() => (window as unknown as { marks: Array<{ tiles: string[]; occ: unknown }> }).marks);
    expect(marks.length).toBeGreaterThan(0);
    for (const m of marks) {
      expect(m.tiles.length).toBeLessThanOrEqual(1);
      if (m.tiles.length) expect(m.tiles[0]).toBe(String(m.occ));
    }
    expect(new Set(marks.flatMap((m) => m.tiles)).size).toBeGreaterThanOrEqual(3);
    await ed(page).locator(".timeline button[aria-label='Pause']").click();
    expect(await state(page)).toMatchObject({ playing: false, frame: "b", occ: 0, shownOcc: null });
  });

  test("a repeated position edits its source frame: drawing at position 3 changes frame b, seen at position 1 too", async ({ page }) => {
    await open(page);
    await ed(page).locator(".frame-list .frame").nth(2).click();
    expect(await state(page)).toMatchObject({ frame: "b", occ: 2 });
    // Paint one pixel at (3, 3) with the Pencil (the default color, not frame b's red).
    await page.evaluate(() => (window as unknown as { c: { setTool(t: string): void } }).c.setTool("pencil"));
    const p = await page.evaluate(() => (window as unknown as { c: { documentToClient(p: { x: number; y: number }): { x: number; y: number } } }).c.documentToClient({ x: 3.5, y: 3.5 }));
    await page.mouse.click(p.x, p.y);
    const px = (frame: string) => page.evaluate((f) => {
      const w = window as unknown as W;
      const d = w.c.readCel({ layerId: w.L, frameId: w.F[f] }).data;
      return [...d.slice((3 * 8 + 3) * 4, (3 * 8 + 3) * 4 + 4)];
    }, frame);
    const painted = await px("b");
    expect(painted).not.toEqual([200, 40, 40, 255]);
    // Back to position 1: the same frame, the same pixel.
    await ed(page).locator(".frame-list .frame").nth(0).click();
    expect(await state(page)).toMatchObject({ frame: "b", occ: 0 });
    expect(await px("b")).toEqual(painted);
    // Frames c and d are unchanged.
    expect(await px("c")).toEqual([40, 200, 40, 255]);
    expect(await px("d")).toEqual([40, 40, 200, 255]);
  });

  test("on a narrow phone a long clip scrolls inside the timeline, which stays on screen, and the current position is shown", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const { errors } = await open(page);
    // An eight-position walk: b c b d, twice.
    await page.evaluate(() => {
      const w = window as unknown as W & { c: { setClips(c: unknown): void; setActiveClip(k: string, o?: number): void } };
      const o = [w.F.b, w.F.c, w.F.b, w.F.d, w.F.b, w.F.c, w.F.b, w.F.d].map((frameId) => ({ frameId }));
      w.c.setClips([{ key: "walk8", name: "Walk", occurrences: o }]);
      w.c.setActiveClip("walk8", 7);
    });
    await expect(ed(page).locator(".frame-list .frame")).toHaveCount(8);
    const fit = await ed(page).locator(".app").evaluate((app) => {
      const root = app.getRootNode() as ShadowRoot;
      const a = app.getBoundingClientRect();
      const tl = root.querySelector(".timeline")!.getBoundingClientRect();
      const list = root.querySelector(".frame-list")!.getBoundingClientRect();
      const cur = root.querySelector(".frame-list .frame-current")!.getBoundingClientRect();
      return { inside: tl.left >= a.left - 1 && tl.right <= a.right + 1, curShown: cur.left >= list.left - 1 && cur.right <= list.right + 1 };
    });
    expect(fit).toEqual({ inside: true, curShown: true });
    expect(errors).toEqual([]);
  });

  test("leaving the clip by setTarget empties the strip and stops stepping and playback until the host returns", async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const w = window as unknown as W & { c: { setTarget(a: unknown): void } };
      w.c.setTarget({ layerId: w.L, frameId: w.F.a });
    });
    expect(await state(page)).toMatchObject({ frame: "a", clip: null });
    await expect(ed(page).locator(".frame-list .frame")).toHaveCount(0);
    await expect(ed(page).locator(".timeline .clip-name")).toHaveText("No clip");
    await expect(ed(page).locator(".timeline button[aria-label='Play']")).toBeDisabled();
    await ed(page).locator(".stage canvas").focus();
    await page.keyboard.press(".");
    expect(await state(page)).toMatchObject({ frame: "a", clip: null });
    await page.evaluate(() => (window as unknown as { c: { setActiveClip(k: string): void } }).c.setActiveClip("walk"));
    expect(await state(page)).toMatchObject({ frame: "b", occ: 0, clip: "walk" });
    await expect(ed(page).locator(".frame-list .frame")).toHaveCount(4);
  });

  test("the docked timeline is laid out again when the active clip gains positions or the host display hides Onion skin", async ({ page }) => {
    await open(page);
    // The docked timeline has a fixed width, so only a layout pass changes it. Compare each
    // change with a layout forced by a 1 px narrower host.
    const settled = () => ed(page).locator(".app").evaluate(async (app) => {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const root = app.getRootNode() as ShadowRoot;
      return { width: root.querySelector<HTMLElement>(".timeline")!.offsetWidth, tiles: root.querySelector(".frame-list")!.childElementCount };
    });
    let hostWidth = 0;
    const forced = async () => {
      await page.evaluate((px) => { document.querySelector<HTMLElement>("#box")!.style.width = `calc(100vw - ${px}px)`; }, ++hostWidth);
      return settled();
    };
    // The same clip, key and name, now with 14 positions (as when a host adds frames to a move).
    await page.evaluate(() => {
      const w = window as unknown as W & { c: { setClips(c: unknown): void; setActiveClip(k: string): void } };
      const o = Array.from({ length: 14 }, (_, i) => ({ frameId: [w.F.b, w.F.c, w.F.d][i % 3] }));
      w.c.setClips([{ key: "walk", name: "Walk · east", occurrences: o }]);
      w.c.setActiveClip("walk");
    });
    const grown = await settled();
    expect(grown.tiles).toBe(14);
    expect(grown.width).toBe((await forced()).width);
    // A host display hides the Onion skin action inside the timeline.
    const onion = ed(page).locator(".timeline button[aria-label='Onion skin']");
    await expect(onion).toBeVisible();
    await page.evaluate(() => (window as unknown as { c: { setDisplay(d: unknown): void } }).c.setDisplay({ render: () => ({ width: 8, height: 8, data: new Uint8ClampedArray(256) }) }));
    await expect(onion).toBeHidden();
    expect((await settled()).width).toBe((await forced()).width);
    await page.evaluate(() => (window as unknown as { c: { setDisplay(d: unknown): void } }).c.setDisplay(null));
    await expect(onion).toBeVisible();
    expect((await settled()).width).toBe((await forced()).width);
  });
});

/** The Joints button, wherever the rail puts it; its center must hit-test as itself. */
async function jointsReachable(page: Page) {
  const b = ed(page).locator(".rail button[data-host-tool]");
  await expect(b).toBeVisible();
  const hit = await b.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const at = (el.getRootNode() as ShadowRoot).elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return at === el || el.contains(at);
  });
  expect(hit, "Joints button is a real click target").toBe(true);
  return b;
}

test.describe("native host tools", () => {
  test("desktop: Joints sits in the rail after the built-in tools, with the editor's icon style; pressing it, J and B switch tools", async ({ page }) => {
    const { errors } = await open(page);
    const rail = ed(page).locator(".rail");
    const order = await rail.locator(":scope > button").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
    expect(order.at(-1)).toBe("Joints");
    expect(order.indexOf("Joints")).toBeGreaterThan(order.indexOf("Move"));
    const joints = await jointsReachable(page);
    // Built by the editor: an svg of path elements, stroked like the built-in icons.
    const svg = await joints.locator("svg").evaluate((s) => ({ paths: s.querySelectorAll("path").length, other: s.querySelectorAll(":not(path)").length, stroke: s.getAttribute("stroke-width"), cls: s.getAttribute("class") }));
    expect(svg).toEqual({ paths: 5, other: 0, stroke: "1.75", cls: "icon" });
    await joints.click();
    await expect(joints).toHaveAttribute("aria-pressed", "true");
    expect((await state(page)).hostTool).toBe("Joints");
    await expect(rail.locator("button[data-tool='pencil']")).toHaveAttribute("aria-pressed", "false");
    // The host interaction owns the canvas while it is active.
    const p = await page.evaluate(() => (window as unknown as { c: { documentToClient(p: { x: number; y: number }): { x: number; y: number } } }).c.documentToClient({ x: 4, y: 4 }));
    await page.mouse.click(p.x, p.y);
    expect(await page.evaluate(() => (window as unknown as { jointsBegan: number }).jointsBegan)).toBe(1);
    await ed(page).locator(".stage canvas").focus();
    await page.keyboard.press("b");
    await expect(joints).toHaveAttribute("aria-pressed", "false");
    await expect(rail.locator("button[data-tool='pencil']")).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("j");
    await expect(joints).toHaveAttribute("aria-pressed", "true");
    expect(errors).toEqual([]);
  });

  for (const [label, width, height] of [["phone portrait", 375, 812], ["small phone", 320, 568], ["phone landscape", 812, 375]] as const) {
    test(`mobile (${label}): Joints is in the dock; when the dock shows only the current tool, it is in the tools popover and then current`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const { errors } = await open(page);
      await page.waitForTimeout(300);
      const collapsed = await ed(page).locator(".app").evaluate((a) => a.classList.contains("tools-collapsed"));
      if (!collapsed) {
        const joints = await jointsReachable(page);
        await joints.click();
        await expect(joints).toHaveAttribute("aria-pressed", "true");
      } else {
        // The dock shows the current tool only: pressing it opens every tool, Joints included.
        await expect(ed(page).locator(".rail button[data-host-tool]")).toBeHidden();
        await ed(page).locator(".rail button[data-current]").click();
        const pop = ed(page).locator(".tools-pop");
        await expect(pop.getByRole("button", { name: "Joints" })).toBeVisible();
        await pop.getByRole("button", { name: "Joints" }).click();
        // Now the dock shows Joints as the current tool.
        const joints = await jointsReachable(page);
        await expect(joints).toHaveAttribute("data-current", "");
        await expect(joints).toHaveAttribute("aria-pressed", "true");
        await expect(ed(page).locator(".rail button[data-tool]:visible")).toHaveCount(0);
        // Pressing it again opens the full set, with Joints pressed.
        await joints.click();
        await expect(ed(page).locator(".tools-pop").getByRole("button", { name: "Joints" })).toHaveAttribute("aria-pressed", "true");
        await page.keyboard.press("Escape");
      }
      expect((await state(page)).hostTool).toBe("Joints");
      expect(errors).toEqual([]);
    });
  }

  test("a compact dock that shows only the current tool shows Joints there while it is active", async ({ page }) => {
    // A short, narrow embed collapses the dock (the PixelDoll landscape panel size).
    const { errors } = await open(page, "width:425px;height:142px");
    await page.waitForTimeout(300);
    await expect(ed(page).locator(".app")).toHaveClass(/tools-collapsed/);
    await page.evaluate(() => {
      const w = window as unknown as { c: { setInteraction(i: unknown): void } };
      w.c.setInteraction({ label: "Joints", begin: () => undefined });
    });
    // A different interaction object with the same label is not the listed tool: the editor's tool stays in the dock.
    await expect(ed(page).locator(".rail button[data-host-tool]")).toBeHidden();
    await page.keyboard.press("j"); // focus is on the page, not a field
    await ed(page).locator(".stage canvas").focus();
    await page.keyboard.press("j");
    const joints = await jointsReachable(page);
    await expect(joints).toHaveAttribute("aria-pressed", "true");
    expect(errors).toEqual([]);
  });
});
