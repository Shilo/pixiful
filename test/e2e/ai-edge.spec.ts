/**
 * Edge and torture cases for the Generate tool end to end: keyboard and focus
 * in each state, runs that outlive their document, tool switches, two editors,
 * host policy and hints, odd provider replies and broken storage. Host pages
 * use an in-page host-run provider; app tests mock every provider request.
 */
import { expect, test, type Page } from "@playwright/test";
import { deflateSync } from "node:zlib";
import { defaultReply, flat, generate, keyField, mockProviders, openGenerateRow, project, prompt, setUpKey, setupDialog, type Seen } from "./ai-helpers.js";
import { docToClient, drawLine, openApp, shadow } from "./helpers.js";

test.use({ serviceWorkers: "block" });
test.skip(({ browserName }) => browserName !== "chromium", "mocked AI flows run once");

const KEY = "pl-test-KEYMARKER-1234";

/** The in-page host-run provider: records runs, answers at once or waits for release(). */
const PROVIDER = `
window.runs = []; window.events = []; window.pending = []; window.aborts = 0; window.modes = {};
const reply = (req) => {
  const w = req.size.width, h = req.size.height, d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < d.length; i += 4) d.set([224, 72, 72, 255], i);
  d.fill(0, d.length - 4);
  return { images: [{ image: { width: w, height: h, data: d }, fit: "exact" }] };
};
window.model = { id: "m", label: "Demo model", kind: "pixel", edit: "mask", transparency: "native", palette: "enforce", maxCount: 1 };
window.makeProvider = (id = "demo") => ({ id, label: "Demo", origin: "this page", auth: "host", async connect() { return {
  models: () => [window.model],
  run(req, ctx) {
    window.runs.push({ id, prompt: req.prompt, size: req.size, source: !!req.source, mask: !!req.mask, options: req.options });
    if ((window.modes[id] ?? "now") === "now") return Promise.resolve(reply(req));
    return new Promise((res, rej) => {
      const entry = { id, go: () => res(reply(req)) };
      window.pending.push(entry);
      ctx.signal.addEventListener("abort", () => {
        window.aborts++;
        window.pending = window.pending.filter((p) => p !== entry);
        rej(new DOMException("aborted", "AbortError"));
      });
    });
  },
}; } });
window.release = (id) => { const i = window.pending.findIndex((p) => !id || p.id === id); if (i >= 0) window.pending.splice(i, 1)[0].go(); return i >= 0; };
`;

const DEFAULT_AI = `{ providers: [makeProvider()], notice: false, onActivity: (e) => window.events.push(e) }`;

/** A host page with one (or two) editors; `ai` is a JS expression evaluated in the page. */
async function hostPage(page: Page, name: string, o: { ai?: string; two?: boolean; after?: string; size?: number } = {}): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const size = o.size ?? 32;
  await page.route(`**/ai-edge/${name}/index.html`, (route) => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><meta charset=utf-8><style>body{margin:0;display:flex;flex-wrap:wrap} .box{width:${o.two ? 700 : 1000}px;height:640px}</style>
<div class=box id=a></div>${o.two ? "<div class=box id=b></div>" : ""}
<script type=module>
import { createPixelEditor } from "/lib/index.js";
${PROVIDER}
window.el = await createPixelEditor(document.querySelector("#a"), { width: ${size}, height: ${size}, ai: ${o.ai ?? DEFAULT_AI} });
${o.two ? `window.el2 = await createPixelEditor(document.querySelector("#b"), { width: ${size}, height: ${size}, ai: { providers: [makeProvider("second")], notice: false } });` : ""}
${o.after ?? ""}
window.ready = true;
</script>`,
  }));
  await page.goto(`ai-edge/${name}/index.html`);
  await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready);
  return errors;
}

const ed = (page: Page) => shadow(page).first();
const canvas = (page: Page) => ed(page).locator(".stage canvas");
const keepBtn = (page: Page) => ed(page).getByRole("button", { name: "Keep" });
const tool = (page: Page) => ed(page).locator('.rail [data-tool="generate"]');
const W = <T,>(page: Page, fn: string) => page.evaluate(fn) as Promise<T>;

async function openTool(page: Page): Promise<void> {
  await canvas(page).focus();
  await page.keyboard.press("p");
  await expect(tool(page)).toHaveAttribute("aria-pressed", "true");
  await expect(prompt(page).first()).toBeVisible();
}

async function opaqueCount(page: Page): Promise<number> {
  const px = await flat(page);
  let n = 0;
  for (let i = 3; i < px.data.length; i += 4) if (px.data[i]) n++;
  return n;
}

// ─────────────────────────────────────────────── keyboard and focus

test.describe("keyboard and focus", () => {
  test("P, B, E, Delete, Backspace and Ctrl+Z inside the prompt edit text, never the drawing or the tool", async ({ page }) => {
    await hostPage(page, "keys");
    await canvas(page).focus();
    await page.keyboard.press("b");
    await drawLine(page, [2, 2], [20, 2]);
    const before = await opaqueCount(page);
    expect(before).toBeGreaterThan(0);
    await openTool(page);
    const field = prompt(page);
    await field.click();
    await page.keyboard.type("bep");
    await expect(field).toHaveValue("bep");
    await expect(tool(page)).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Backspace");
    await expect(field).toHaveValue("be");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Delete");
    await expect(field).toHaveValue("");
    await page.keyboard.type("a cat");
    await page.keyboard.press("ControlOrMeta+z");
    // Ctrl+Z belongs to the field: the stroke is still there.
    expect(await opaqueCount(page)).toBe(before);
    expect((await project(page)).layers).toBe(1);
    await expect(tool(page)).toHaveAttribute("aria-pressed", "true");
    expect(await W<number>(page, "window.runs.length")).toBe(0);
  });

  test("Esc and Enter: idle, running, results", async ({ page }) => {
    await hostPage(page, "esc-enter");
    await openTool(page);
    const field = prompt(page);
    // Idle: Esc leaves the field, the tool stays.
    await field.fill("a gem");
    await field.press("Escape");
    await expect(field).not.toBeFocused();
    await expect(tool(page)).toHaveAttribute("aria-pressed", "true");
    // Running: Esc and Enter on the canvas neither stop nor start another run.
    await page.evaluate(() => ((window as unknown as { modes: Record<string, string> }).modes.demo = "hang"));
    await field.press("Enter");
    await expect(ed(page).getByRole("button", { name: "Stop" })).toBeVisible();
    await canvas(page).focus();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Delete");
    await page.waitForTimeout(200);
    expect(await W<number>(page, "window.aborts")).toBe(0);
    expect(await W<number>(page, "window.runs.length")).toBe(1);
    await expect(ed(page).getByRole("button", { name: "Stop" })).toBeVisible();
    await page.evaluate(() => (window as unknown as { release(): boolean }).release());
    await expect(keepBtn(page)).toBeVisible();
    // Results: Enter in the prompt with the same words keeps.
    await field.focus();
    await field.press("Enter");
    await expect(keepBtn(page)).toBeHidden();
    expect((await project(page)).layers).toBe(1); // A create on a blank drawing goes into its one layer (round 5).
    // Results: changed words + Enter make another run, added to the list.
    await page.evaluate(() => ((window as unknown as { modes: Record<string, string> }).modes.demo = "now"));
    await field.fill("a ring");
    await field.press("Enter");
    await expect(keepBtn(page)).toBeVisible();
    await field.fill("a crown");
    await field.press("Enter");
    await expect(ed(page).locator(".ai-count")).toHaveText("2 of 2");
    // Esc on the canvas discards; Delete on the canvas never deletes pixels while results wait.
    await canvas(page).focus();
    const layers = (await project(page)).layers;
    await page.keyboard.press("Delete");
    await page.keyboard.press("Escape");
    await expect(keepBtn(page)).toBeHidden();
    expect((await project(page)).layers).toBe(layers);
  });

  // Round 6 (D12): the model's name is a label; the tool's ▾ is the one door to its settings.
  test("Tab order: prompt → Generate; with results: Before → Try again → Discard → Keep", async ({ page }) => {
    await hostPage(page, "tab");
    await openTool(page);
    const field = prompt(page);
    await field.focus();
    await page.keyboard.press("Tab");
    await expect(ed(page).locator(".ai-go")).toBeFocused();
    await field.fill("a gem");
    await field.press("Enter");
    await expect(keepBtn(page)).toBeVisible();
    await field.focus();
    // Before (round 5) replaced the hint under the art: it is the first of the result controls.
    await page.keyboard.press("Tab");
    await expect(ed(page).getByRole("button", { name: "Before" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(ed(page).getByRole("button", { name: "Try again" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(ed(page).getByRole("button", { name: "Discard" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(keepBtn(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(keepBtn(page)).toBeHidden();
    expect((await project(page)).layers).toBe(1); // A create on a blank drawing goes into its one layer (round 5).
  });
});

// ─────────────────────────────────────────────── stale and lifecycle

test.describe("stale and lifecycle", () => {
  async function hangingRun(page: Page, name: string): Promise<string[]> {
    const errors = await hostPage(page, name, { after: `window.modes.demo = "hang";` });
    await openTool(page);
    await prompt(page).fill("a gem");
    await prompt(page).press("Enter");
    await expect(ed(page).getByRole("button", { name: "Stop" })).toBeVisible();
    return errors;
  }

  test("New document mid-run drops the result with the stale message", async ({ page }) => {
    const errors = await hangingRun(page, "new-doc");
    await page.evaluate(async () => (window as unknown as { el: { newDocument(w: number, h: number): Promise<void> } }).el.newDocument(32, 32));
    await page.evaluate(() => (window as unknown as { release(): boolean }).release());
    await expect(ed(page).locator(".toast").getByText("A different drawing is open, so the AI result was dropped.")).toBeVisible();
    await expect(keepBtn(page)).toHaveCount(0);
    expect((await project(page)).layers).toBe(1);
    expect(errors).toEqual([]);
  });

  test("a canvas resize mid-run drops the result", async ({ page }) => {
    await hangingRun(page, "resize");
    await page.evaluate(async () => {
      const ws = await (window as unknown as { el: { workspace(): Promise<{ editor: { doc: { resize(w: number, h: number): void } } }> } }).el.workspace();
      ws.editor.doc.resize(40, 40);
    });
    await page.evaluate(() => (window as unknown as { release(): boolean }).release());
    await expect(ed(page).locator(".toast").getByText("The canvas size changed since the AI started.")).toBeVisible();
    await expect(keepBtn(page)).toHaveCount(0);
  });

  test("removing the element mid-run aborts the provider's request", async ({ page }) => {
    const errors = await hangingRun(page, "remove");
    await page.evaluate(() => document.querySelector("pixiful-editor")!.remove());
    await expect.poll(() => W<number>(page, "window.aborts")).toBe(1);
    expect(errors).toEqual([]);
  });

  test("switching tools mid-run and back: the result waits, P shows it, Enter keeps; strokes made meanwhile stay", async ({ page }) => {
    await hangingRun(page, "switch");
    await canvas(page).focus();
    await page.keyboard.press("b");
    await expect(tool(page)).toHaveAttribute("aria-pressed", "false");
    await expect(tool(page)).toHaveAttribute("data-ai-state", "running");
    await drawLine(page, [1, 30], [30, 30]);
    await page.evaluate(() => (window as unknown as { release(): boolean }).release());
    await expect(tool(page)).toHaveAttribute("data-ai-state", "ready");
    await canvas(page).focus();
    await page.keyboard.press("p");
    await expect(keepBtn(page)).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(keepBtn(page)).toBeHidden();
    // Create scope: a new layer above; the stroke drawn during the run is still on layer 1.
    const p = JSON.parse((await project(page)).text) as { layers: { name: string }[] };
    expect(p.layers.length).toBe(2);
    const px = await flat(page);
    expect(px.data[(30 * 32 + 15) * 4 + 3]).toBe(255);
  });

  test("Stop then Generate again at once starts one new run and keeps its result", async ({ page }) => {
    await hangingRun(page, "stop-again");
    // Stop ignores presses for its first 600 ms, so a double click on Generate starts one run (round 6, A1).
    await page.waitForTimeout(600);
    await ed(page).getByRole("button", { name: "Stop" }).click();
    await prompt(page).press("Enter");
    await expect.poll(() => W<number>(page, "window.runs.length")).toBe(2);
    expect(await W<number>(page, "window.aborts")).toBe(1);
    await page.evaluate(() => (window as unknown as { release(): boolean }).release());
    await expect(keepBtn(page)).toBeVisible();
    // One result (the stopped run left none): no ‹ 1 of 1 ›.
    await expect(ed(page).locator(".ai-nav")).toHaveCount(0);
    await keepBtn(page).click();
    expect((await project(page)).layers).toBe(1); // A create on a blank drawing goes into its one layer (round 5).
  });

  test("two editors on one page run AI independently", async ({ page }) => {
    const errors = await hostPage(page, "two", { two: true, after: `window.modes.demo = "hang";` });
    const a = shadow(page).nth(0);
    const b = shadow(page).nth(1);
    await a.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await a.getByRole("combobox", { name: "What to draw" }).fill("first");
    await a.getByRole("combobox", { name: "What to draw" }).press("Enter");
    await expect(a.getByRole("button", { name: "Stop" })).toBeVisible();
    await b.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await expect(b.locator('[data-tool="generate"]')).toHaveAttribute("aria-pressed", "true");
    await b.getByRole("combobox", { name: "What to draw" }).fill("second");
    await b.getByRole("combobox", { name: "What to draw" }).press("Enter");
    await expect(b.getByRole("button", { name: "Keep" })).toBeVisible();
    await b.getByRole("button", { name: "Keep" }).click();
    // The first editor is still working, untouched by the second.
    await expect(a.getByRole("button", { name: "Stop" })).toBeVisible();
    await page.evaluate(() => (window as unknown as { release(id: string): boolean }).release("demo"));
    await expect(a.getByRole("button", { name: "Keep" })).toBeVisible();
    await a.getByRole("button", { name: "Keep" }).click();
    const layers = await page.evaluate(async () => {
      const w = window as unknown as { el: { getProject(): Promise<Blob> }; el2: { getProject(): Promise<Blob> } };
      const n = async (e: { getProject(): Promise<Blob> }) => (JSON.parse(await (await e.getProject()).text()) as { layers: unknown[] }).layers.length;
      return [await n(w.el), await n(w.el2)];
    });
    expect(layers).toEqual([1, 1]); // Each a create on a blank drawing, into its one layer (round 5).
    expect(await W<{ id: string }[]>(page, "window.runs")).toMatchObject([{ id: "demo" }, { id: "second" }]);
    expect(errors).toEqual([]);
  });
});

// ─────────────────────────────────────────────── host policy and hints

test.describe("host policy and hints", () => {
  test("fixed-structure host: Keep replaces in the one layer, never adds one", async ({ page }) => {
    await hostPage(page, "fixed", {
      after: `const c = await window.el.getController(); c.load({ width: 32, height: 32, layers: [{ key: "a" }], frames: [{ key: "1" }], policy: { preset: "fixed-structure" } });`,
    });
    await openTool(page);
    await generate(page, "a gem");
    await expect(keepBtn(page)).toBeVisible();
    await keepBtn(page).click();
    await expect(keepBtn(page)).toBeHidden();
    expect((await project(page)).layers).toBe(1);
    expect(await opaqueCount(page)).toBeGreaterThan(0);
    const types = await W<string[]>(page, "window.events.map((e) => e.type)");
    expect(types).toEqual(["start", "result", "commit"]);
    expect(await W<string>(page, "window.events.at(-1).mode")).toBe("replace");
  });

  test("activity payloads hold no pixels or functions", async ({ page }) => {
    await hostPage(page, "activity");
    await canvas(page).focus();
    await page.keyboard.press("b");
    await drawLine(page, [4, 4], [12, 12]);
    await openTool(page);
    const a = await docToClient(page, 2, 2);
    const b = await docToClient(page, 14, 14);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.up();
    await generate(page, "a hat");
    await keepBtn(page).click();
    const bad = await page.evaluate(() => {
      const walk = (v: unknown, path: string): string[] => {
        if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer || v instanceof Blob || typeof v === "function") return [path];
        if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => walk(x, `${path}.${k}`));
        return [];
      };
      return (window as unknown as { events: unknown[] }).events.flatMap((e, i) => walk(e, `#${i}`));
    });
    expect(bad).toEqual([]);
  });

  test("a providers thunk that later returns [] hides AI (types.ts: re-read when the menu renders)", async ({ page }) => {
    await hostPage(page, "thunk", { ai: `{ providers: () => (window.aiOn === false ? [] : [makeProvider()]), notice: false }` });
    await openTool(page);
    await page.evaluate(() => ((window as unknown as { aiOn: boolean }).aiOn = false));
    await canvas(page).focus();
    await page.keyboard.press("b");
    await ed(page).locator(".doc-btn").click();
    await ed(page).getByRole("menuitem", { name: "Edit", exact: true }).click();
    await expect(ed(page).getByRole("menuitem", { name: "Copy" })).toBeVisible();
    await expect.soft(ed(page).getByRole("menuitem", { name: /Generate/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(tool(page)).toBeHidden();
  });

  test("with providers() returning [], Generate sends nothing and says why", async ({ page }) => {
    await hostPage(page, "thunk-run", { ai: `{ providers: () => (window.aiOn === false ? [] : [makeProvider()]), notice: false }` });
    await openTool(page);
    await page.evaluate(() => ((window as unknown as { aiOn: boolean }).aiOn = false));
    await generate(page, "a gem");
    await expect(ed(page).locator(".ai-float-text")).toContainText("isn't available here right now");
    expect(await W<number>(page, "window.runs.length")).toBe(0);
  });

  test("ready hint forms: ready:true shows the tool before loading; ready:false hides it; storage is never read for it", async ({ page }) => {
    await hostPage(page, "hint-true", { ai: `{ ready: true, load: async () => { window.loaded = true; return { providers: [makeProvider()], notice: false }; } }` });
    await expect(tool(page)).toBeVisible();
    expect(await W<boolean>(page, "!!window.loaded")).toBe(false);
    await openTool(page);
    expect(await W<boolean>(page, "!!window.loaded")).toBe(true);

    await hostPage(page, "hint-false", { ai: `{ ready: false, load: async () => ({ providers: [makeProvider()], notice: false }) }` });
    await expect(tool(page)).toBeHidden();

    // public-api.md: the editor reads no storage for this; the host passes what it knows as `ready`.
    const keyProvider = `{ ...makeProvider("keyed"), auth: "key" }`;
    await hostPage(page, "hint-storage", { ai: `{ ready: true, providers: [${keyProvider}], storage: { getKey: () => null, setKey() {}, removeKey() {}, getPreference: async (n) => (n === "ready" ? "1" : null), setPreference() {} } }` });
    await expect(tool(page)).toBeVisible();
    await hostPage(page, "hint-storage-1", { ai: `{ providers: [${keyProvider}], storage: { getKey: () => null, setKey() {}, removeKey() {}, getPreference: () => "1", setPreference() {} } }` });
    await page.waitForTimeout(200);
    await expect(tool(page)).toBeHidden();
  });

  test("a host storage whose getPreference throws still lets Generate run or explain", async ({ page }) => {
    const errors = await hostPage(page, "throwing-prefs", {
      ai: `{ providers: [makeProvider()], storage: { getKey: () => null, setKey() {}, removeKey() {}, getPreference() { throw new Error("prefs down"); }, setPreference() { throw new Error("prefs down"); } } }`,
    });
    await openTool(page);
    await generate(page, "a gem");
    // An unreadable store says the notice again; it never stops the run.
    await expect(ed(page).locator(".ai-offer")).toHaveText("Generating with Demo.");
    await expect(keepBtn(page)).toBeVisible({ timeout: 3000 });
    expect(errors.filter((e) => /prefs down/.test(e))).toEqual([]);
  });

  test("a host's notice string rides on the first-run toast, once, and the run starts without a dialog", async ({ page }) => {
    await hostPage(page, "notice-string", { ai: `{ providers: [makeProvider()], notice: "The studio pays for these." }` });
    await openTool(page);
    await generate(page, "a gem");
    const toast = ed(page).locator(".ai-offer");
    await expect(toast).toHaveText("Generating with Demo. The studio pays for these.");
    await expect(toast.getByRole("link")).toHaveCount(0);
    await expect(ed(page).getByRole("dialog")).toHaveCount(0);
    await expect(keepBtn(page)).toBeVisible();
    expect(await W<number>(page, "window.runs.length")).toBe(1);
    await ed(page).getByRole("button", { name: "Discard" }).click();
    // The Undo offer reuses the toast; put it away so a second notice would show.
    await toast.evaluate((el) => { (el as HTMLElement).hidden = true; });
    await generate(page, "a ring");
    await expect(keepBtn(page)).toBeVisible();
    await expect(toast).toBeHidden();
  });
});

// ─────────────────────────────────────────────── odd provider replies (PixelLab mocked)

function png(w: number, h: number, rgbaV: [number, number, number, number]): string {
  // A uniform RGBA PNG; deflate keeps a huge one small.
  const crcT = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcT[(c ^ x) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, c]);
  };
  const row = Buffer.alloc(w * 4 + 1);
  for (let x = 0; x < w; x++) row.set(rgbaV, 1 + x * 4);
  // A clear last pixel, so the background is not keyed.
  const raw = Buffer.concat(Array.from({ length: h }, (_, y) => {
    if (y < h - 1) return row;
    const last = Buffer.from(row);
    last.fill(0, last.length - 4);
    return last;
  }));
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]).toString("base64");
}

test.describe("odd provider replies", () => {
  async function ready(page: Page, image: () => unknown): Promise<Seen[]> {
    const seen = await mockProviders(page, (req) => (req.path.endsWith("/create-image-pixflux") ? { json: { images: image(), usage: { usd: 0.006 } } } : defaultReply(req)));
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    return seen;
  }

  for (const [what, image] of [
    ["no images", () => []],
    ["a corrupt PNG", () => [{ type: "base64", base64: Buffer.from("\x89PNG\r\n\x1a\nnot really").toString("base64") }]],
    ["a non-image blob", () => [{ type: "base64", base64: Buffer.from("<html>error</html>").toString("base64") }]],
  ] as const) {
    test(`${what}: a plain message, nothing kept, the tool still works`, async ({ page }) => {
      await ready(page, image);
      await generate(page, "a gem");
      // The reply was broken, not the words: no tip to reword (round 5).
      await expect(shadow(page).locator(".ai-float-text")).toHaveText("PixelLab didn't return a usable image. Try again.");
      await expect(keepBtn(page)).toHaveCount(0);
      expect((await project(page)).layers).toBe(1);
      // The main button becomes Try again (round 5: in the bar, not the card); changing the words brings Generate back.
      await expect(shadow(page).locator(".ai-bar .ai-go.ai-again")).toHaveAccessibleName(/^Try again/);
      await expect(shadow(page).locator(".ai-float .ai-again")).toHaveCount(0);
      await prompt(page).fill("a red gem");
      await expect(shadow(page).locator(".ai-go")).toHaveAccessibleName(/^Generate/);
    });
  }

  test("a 4096² image for a 32×32 canvas is scaled with a warning and kept", async ({ page }) => {
    const big = png(4096, 4096, [224, 72, 72, 255]);
    await ready(page, () => [{ type: "base64", base64: big }]);
    await generate(page, "a gem");
    await expect(keepBtn(page)).toBeVisible({ timeout: 20_000 });
    await keepBtn(page).click();
    expect((await project(page)).layers).toBe(1); // A create on a blank drawing goes into its one layer (round 5).
  });

  test("removing the editor during a PixelLab job sends the DELETE", async ({ page }) => {
    const seen = await mockProviders(page, (req) => {
      if (req.path.endsWith("/generate-image-v2")) return { json: { background_job_id: "job-rm" } };
      if (req.path.endsWith("/background-jobs/job-rm") && req.method === "GET") return { json: { status: "processing" } };
      if (req.method === "DELETE") return { json: {} };
      return defaultReply(req);
    });
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    const e = shadow(page);
    await e.getByRole("button", { name: "Tool options" }).first().click();
    await e.getByRole("radio", { name: "Best", exact: true }).click();
    await page.keyboard.press("Escape");
    await generate(page, "a knight");
    await expect(e.getByRole("button", { name: "Stop" })).toBeVisible();
    await expect.poll(() => seen.some((s) => s.path.endsWith("/background-jobs/job-rm"))).toBe(true);
    await page.evaluate(() => document.querySelector("pixiful-editor")!.remove());
    await expect.poll(() => seen.some((s) => s.method === "DELETE" && s.path.endsWith("/background-jobs/job-rm"))).toBe(true);
  });
});

// ─────────────────────────────────────────────── storage (standalone app)

test.describe("app storage", () => {
  test("corrupted preferences fall back; a saved device key works at once", async ({ page }) => {
    await mockProviders(page);
    await page.addInitScript((k) => {
      localStorage.setItem("pixiful:ai:ready", "1");
      localStorage.setItem("pixiful:ai-key:pixellab", k);
      localStorage.setItem("pixiful:ai:notice:pixellab", "1");
      localStorage.setItem("pixiful:ai:model", "nonsense/model/with/slashes");
      localStorage.setItem("pixiful:ai:palette", "{garbage");
    }, KEY);
    await openApp(page);
    await canvas(page).focus();
    await page.keyboard.press("p");
    await expect(prompt(page)).toBeVisible();
    await expect(shadow(page).locator(".ai-chip")).toHaveText("PixelLab · Fast", { useInnerText: true });
    await generate(page, "a gem");
    await keepBtn(page).click();
    expect((await project(page)).layers).toBe(1); // A create on a blank drawing goes into its one layer (round 5).
  });

  test("a browser that refuses to store keys still works for this page", async ({ page }) => {
    await mockProviders(page);
    await page.addInitScript(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k: string, v: string) {
        if (k.startsWith("pixiful:ai-key:")) throw new DOMException("full", "QuotaExceededError");
        return set.call(this, k, v);
      };
    });
    await openApp(page);
    // The dialog says the key is kept for this tab only; Done closes it.
    await openGenerateRow(page);
    const dialog = setupDialog(page);
    await keyField(page).fill(KEY);
    await dialog.getByRole("button", { name: "Check and save" }).click();
    await expect(dialog.getByText("Couldn't save on this device; kept for this tab.")).toBeVisible();
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog).toBeHidden();
    await generate(page, "a gem");
    await expect(keepBtn(page)).toBeVisible();
    const local = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
    expect(local).not.toContain("KEYMARKER");
  });

  test("Remove forgets the key everywhere and the bar asks for one", async ({ page }) => {
    await mockProviders(page);
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY, false);
    const e = shadow(page);
    await e.getByRole("button", { name: "Tool options" }).first().click();
    await e.getByRole("button", { name: "AI providers…" }).click();
    const dialog = e.getByRole("dialog", { name: "AI providers" });
    await dialog.getByRole("button", { name: "Remove" }).click();
    const stores = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
    expect(stores).not.toContain("KEYMARKER");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(e.getByText("Add a key to start.")).toBeVisible();
  });
});

// ─────────────────────────────────────────────── round 3: help around the prompt and the results

/** The stage canvas's pixel over document pixel (x, y), as drawn (the preview included). */
async function probe(page: Page, x: number, y: number): Promise<number[]> {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  return page.evaluate(([px, py]: [number, number]) => {
    const c = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    const [panX, panY, zoom] = c.dataset.view!.split(",").map(Number) as [number, number, number];
    return [...c.getContext("2d")!.getImageData(Math.floor(panX + (px + 0.5) * zoom), Math.floor(panY + (py + 0.5) * zoom), 1, 1).data];
  }, [x, y] as [number, number]);
}

async function dragDoc(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const a = await docToClient(page, ...from);
  const b = await docToClient(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}

test.describe("help around the prompt and the results", () => {
  test("a press in the empty field lists examples; Enter fills without sending; sent prompts come back as Recent and with ↑", async ({ page }) => {
    await hostPage(page, "examples");
    await openTool(page);
    const field = prompt(page);
    const examples = ed(page).getByRole("listbox", { name: "Try one" });
    await expect(examples).toHaveCount(0);
    await field.click();
    await expect(examples.getByRole("option")).toHaveText(["a red potion bottle", "a knight with a sword, side view", "a treasure chest, top-down"]);
    await expect(field).toHaveAttribute("aria-controls", "ai-suggest-list");
    await field.press("ArrowDown");
    await field.press("ArrowDown");
    await expect(field).toHaveAttribute("aria-activedescendant", "ai-suggest-1");
    await field.press("Enter");
    await expect(field).toHaveValue("a knight with a sword, side view");
    await expect(examples).toHaveCount(0);
    await expect(field).toBeFocused();
    expect(await W<number>(page, "window.runs.length")).toBe(0);
    await field.press("Enter");
    await keepBtn(page).click();
    // Keep hands focus to the drawing (so Ctrl+Z undoes it): no list opens over the canvas by itself.
    await expect(canvas(page)).toBeFocused();
    // Round 6 (A4): Keep leaves the words in the field so a follow-up can build on them; empty it to see the lists.
    await expect(field).toHaveValue("a knight with a sword, side view");
    await expect(ed(page).locator(".ai-suggest")).toHaveCount(0);
    await field.fill("");
    await canvas(page).focus();
    const recent = ed(page).getByRole("listbox", { name: "Recent" });
    // Recent keeps each prompt with what it changed (M11): on a blank drawing Keep drew into its one layer (round 5), so the field changes that layer and has none of its own yet; after Undo the canvas is a create again.
    await field.click();
    await expect(field).toHaveAttribute("aria-expanded", "true");
    await expect(field).toHaveAccessibleName("What to change in this layer");
    await expect(recent).toHaveCount(0);
    await expect(examples).toBeVisible();
    await canvas(page).focus();
    await page.keyboard.press("Control+z");
    // Round 6 (A4): undoing Keep brings the result back to choose again; Discard it to reach the empty canvas.
    await expect(keepBtn(page)).toBeVisible();
    await ed(page).getByRole("button", { name: "Discard" }).click();
    await expect(field).toHaveAttribute("aria-expanded", "false");
    await expect(field).toHaveAccessibleName("What to draw");
    await field.fill("");
    await expect(recent.getByRole("option")).toHaveText(["a knight with a sword, side view"]);
    // One Esc closes the list and leaves the field (round 6 QA, F6).
    await field.press("Escape");
    await expect(recent).toHaveCount(0);
    await expect(canvas(page)).toBeFocused();
    await field.focus();
    await field.press("ArrowUp");
    await expect(field).toHaveValue("a knight with a sword, side view");
    await field.press("ArrowDown");
    await expect(field).toHaveValue("");
    // ↓ in the empty field opens the list again; a press on a prompt fills the field.
    await field.press("ArrowDown");
    await recent.getByRole("option").first().click();
    await expect(field).toHaveValue("a knight with a sword, side view");
    await expect(field).toBeFocused();
    expect(await W<number>(page, "window.runs.length")).toBe(1);
  });

  test("two results show a Results row that pages; hold \\ or press and hold Before to see the picture before", async ({ page }) => {
    await hostPage(page, "strip");
    await openTool(page);
    await generate(page, "a gem");
    await expect(keepBtn(page)).toBeVisible();
    const strip = ed(page).getByRole("listbox", { name: "Results" });
    // Round 5: a Before button in the bar replaced the hint under the art (ruling 10); \ still works.
    const before = ed(page).getByRole("button", { name: "Before" });
    await expect(strip).toHaveCount(0);
    await expect(ed(page).locator(".ai-pill")).toHaveCount(0);
    await expect(before).toHaveAttribute("aria-pressed", "false");
    // The result (snapped to the palette) covers the empty canvas.
    const shown = await probe(page, 10, 10);
    expect(shown[3]).toBe(255);
    await canvas(page).focus();
    await page.keyboard.down("\\");
    await expect(before).toHaveAttribute("aria-pressed", "true");
    expect(await probe(page, 10, 10)).not.toEqual(shown);
    await page.keyboard.up("\\");
    await expect(before).toHaveAttribute("aria-pressed", "false");
    expect(await probe(page, 10, 10)).toEqual(shown);
    // Held with the pointer, it reads and looks pressed too (round 5 a11y).
    const fill = () => before.evaluate((el) => getComputedStyle(el).backgroundColor);
    await before.hover();
    const up = await fill();
    await page.mouse.down();
    await expect(before).toHaveAttribute("aria-pressed", "true");
    expect(await probe(page, 10, 10)).not.toEqual(shown);
    await page.mouse.move(0, 0);
    await expect(before).toHaveAttribute("aria-pressed", "false");
    await page.mouse.up();
    expect(await probe(page, 10, 10)).toEqual(shown);
    await before.hover();
    await page.mouse.down();
    // Under parallel load the read could land before the press was handled: wait for it, then for the fill.
    await expect(before).toHaveAttribute("aria-pressed", "true");
    await expect.poll(fill).not.toBe(up);
    await page.mouse.up();
    await ed(page).getByRole("button", { name: "Try again" }).click();
    await expect(strip.getByRole("option")).toHaveCount(2);
    await expect(strip.getByRole("option", { name: "Result 2" })).toHaveAttribute("aria-selected", "true");
    await strip.getByRole("option", { name: "Result 1" }).click();
    await expect(ed(page).locator(".ai-count")).toHaveText("1 of 2");
    await expect(strip.getByRole("option", { name: "Result 1" })).toHaveAttribute("aria-selected", "true");
    await strip.getByRole("option", { name: "Result 1" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(ed(page).locator(".ai-count")).toHaveText("2 of 2");
    await expect(strip.getByRole("option", { name: "Result 2" })).toBeFocused();
    // Press and hold Before (the touch idiom; a mouse works too).
    const b = (await before.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await expect(before).toHaveAttribute("aria-pressed", "true");
    await page.mouse.up();
    await expect(before).toHaveAttribute("aria-pressed", "false");
    await expect(ed(page).locator(".ai-count")).toHaveText("2 of 2");
    // Enter in the strip keeps the one shown.
    await strip.getByRole("option", { name: "Result 2" }).focus();
    await page.keyboard.press("Enter");
    await expect(keepBtn(page)).toBeHidden();
    await expect(strip).toHaveCount(0);
    expect((await project(page)).layers).toBe(1); // A create on a blank drawing goes into its one layer (round 5).
  });

  test("every price shows the same way, muted beside Generate and read with it; a host's cost label as it is", async ({ page }) => {
    // Round 5 (ruling 11): one format ("≈ 1¢", "≈ 8–15¢") for every price, beside the button, never on it.
    await hostPage(page, "cost-cheap", { ai: `(window.model.costHint = "≈ $0.01 per image", ${DEFAULT_AI})` });
    await openTool(page);
    await expect(ed(page).locator(".ai-go")).toHaveAccessibleName("Generate, ≈ 1¢");
    await expect(ed(page).locator(".ai-fee")).toHaveText("≈ 1¢", { useInnerText: true });
    await expect(ed(page).locator(".ai-go")).toHaveAttribute("data-tip", /≈\s1¢\sper\srun/);
    await hostPage(page, "cost-pro", { ai: `(window.model.costHint = "≈ $0.08–0.15 per run", ${DEFAULT_AI})` });
    await openTool(page);
    const go = ed(page).locator(".ai-go");
    await expect(go).toHaveAccessibleName("Generate, ≈ 8–15¢");
    // Its visible words only: the hidden widest words that hold its width are not shown (round 5).
    await expect(go).toHaveText("Generate", { useInnerText: true });
    await expect(ed(page).locator(".ai-fee")).toHaveText("≈ 8–15¢", { useInnerText: true });
    await hostPage(page, "cost-host", { ai: `{ providers: [Object.assign(makeProvider(), { costLabel: "Uses 1 credit" })], notice: false }` });
    await openTool(page);
    await expect(ed(page).locator(".ai-go")).toHaveAccessibleName("Generate, Uses 1 credit");
  });

  test("only extras with no words and no options run on one press, at their price; the rest show their options first (H5, L4)", async ({ page }) => {
    await hostPage(page, "extras", {
      ai: `(window.model.actions = [
        { id: "remove-background", label: "Remove background", description: "No background.", input: "image", prompt: "none", output: "image", costHint: "≈ $0.005" },
        { id: "reduce-colors", label: "Reduce colors", description: "Fewer colors.", input: "image", prompt: "none", output: "image", costHint: "≈ $0.005",
          options: [{ id: "from", label: "Colors to use", type: "choice", choices: [{ value: "count", label: "Pick" }, { value: "auto", label: "Auto" }], default: "count" },
            { id: "colors", label: "Number of colors", type: "number", min: 2, max: 64, step: 1, default: 16, when: { option: "from", values: ["count"] } }] },
        { id: "animate", label: "Make it move", description: "Adds frames.", input: "image", prompt: "required", output: "frames" },
        { id: "resize", label: "Redraw at a new size", description: "Redraws it.", input: "image", prompt: "required", output: "image" },
      ], { providers: [makeProvider()], notice: false, allow: { commit: ["new-layer"] } })`,
    });
    await canvas(page).focus();
    await page.keyboard.press("b");
    await drawLine(page, [4, 4], [12, 12]);
    await openTool(page);
    await ed(page).getByRole("button", { name: "Tool options" }).first().click();
    await ed(page).getByRole("button", { name: "More" }).click();
    await expect(ed(page).getByRole("radio", { name: "Make it move" })).toHaveCount(0);
    // A one-press row is a plain button with its price; one that shows options first ends in "…" (round 5, ruling 3).
    const now = ed(page).getByRole("button", { name: "Remove background" });
    await expect(now.locator(".ai-row-price")).toHaveText("≈ 1¢");
    await now.click();
    await expect(keepBtn(page)).toBeVisible();
    await expect(ed(page).locator(".options-pop")).toHaveCount(0);
    expect(await W<string[]>(page, "window.runs.map((r) => r.prompt)")).toEqual([""]);
    await ed(page).getByRole("button", { name: "Discard" }).click();
    // One with options is chosen first and shows them; nothing is sent until Generate (L4).
    await ed(page).getByRole("button", { name: "Tool options" }).first().click();
    const reduce = ed(page).getByRole("radio", { name: "Reduce colors" });
    await expect(reduce).toHaveAccessibleName("Reduce colors…");
    await reduce.click();
    await expect(reduce).toHaveAttribute("aria-checked", "true");
    const count = ed(page).getByRole("spinbutton", { name: "Number of colors" });
    await expect(count).toBeVisible();
    // An option that depends on another hides when it doesn't apply (L5).
    await ed(page).getByRole("radio", { name: "Auto" }).click();
    await expect(count).toHaveCount(0);
    expect(await W<number>(page, "window.runs.length")).toBe(1);
    await page.keyboard.press("Escape");
    await ed(page).locator(".ai-go").click();
    await expect(keepBtn(page)).toBeVisible();
    expect(await W<number>(page, "window.runs.length")).toBe(2);
    expect(await W<unknown>(page, "window.runs[1].options")).toEqual({ from: "auto", colors: 16 });
    await keepBtn(page).click();
    // Its options last for the session, across Keep (L4).
    await ed(page).getByRole("button", { name: "Tool options" }).first().click();
    await ed(page).getByRole("radio", { name: "Reduce colors" }).click();
    await expect(ed(page).getByRole("radio", { name: "Auto" })).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
    // A row that needs words is still chosen first, then described.
    await ed(page).getByRole("button", { name: "Tool options" }).first().click();
    await ed(page).getByRole("radio", { name: "Redraw at a new size" }).click();
    await page.keyboard.press("Escape");
    expect(await W<number>(page, "window.runs.length")).toBe(2);
  });

  test("an extra that can't run on this art stays readable (AA contrast) and says why in its tip", async ({ page }) => {
    await hostPage(page, "aa", {
      ai: `(window.model.actions = [
        { id: "remove-background", label: "Remove background", description: "No background.", input: "image", prompt: "none", output: "image", costHint: "≈ $0.005", limits: { maxWidth: 4, maxHeight: 4 } },
        { id: "clean-up", label: "Clean up", description: "Tidier.", input: "image", prompt: "none", output: "image", costHint: "≈ $0.005" },
      ], { providers: [makeProvider()], notice: false })`,
    });
    await canvas(page).focus();
    await page.keyboard.press("b");
    await drawLine(page, [4, 4], [12, 12]);
    await openTool(page);
    await ed(page).getByRole("button", { name: "Tool options" }).first().click();
    await ed(page).getByRole("button", { name: "More" }).click();
    const row = ed(page).getByRole("button", { name: "Remove background" });
    await expect(row).toHaveAttribute("aria-disabled", "true");
    await expect(row).toHaveAccessibleDescription(/up to 4 × 4 pixels/);
    await expect(row).toHaveAttribute("data-tip", /up to 4 × 4 pixels/);
    // Round 5 (ruling 14): its name and price stay at 4.5:1 or more against the popover.
    const ratios = await row.evaluate((el) => {
      const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
      };
      // The first opaque background behind the row, over white.
      let bg = [255, 255, 255];
      const layers: number[][] = [];
      for (let n: Element | null = el; n; n = n.parentElement ?? ((n.getRootNode() as ShadowRoot).host ?? null)) {
        const c = rgb(getComputedStyle(n).backgroundColor);
        if (c.length >= 3 && (c[3] ?? 1) > 0) layers.push(c);
        if ((c[3] ?? 1) === 1 && c.length >= 3) break;
      }
      for (const c of layers.reverse()) {
        const a = c[3] ?? 1;
        bg = bg.map((v, i) => v * (1 - a) + c[i]! * a);
      }
      return [...el.querySelectorAll(".ai-row-label, .ai-row-price")].map((t) => {
        const [r, g, b, a = 1] = rgb(getComputedStyle(t).color);
        const fg = [r!, g!, b!].map((v, i) => v * a + bg[i]! * (1 - a));
        const [l1, l2] = [lum(fg), lum(bg)].sort((x, y) => y - x) as [number, number];
        return (l1 + 0.05) / (l2 + 0.05);
      });
    });
    expect(ratios).toHaveLength(2);
    for (const r of ratios) expect(r).toBeGreaterThanOrEqual(4.5);
    // aria-disabled, not disabled: the press says why and runs nothing.
    await row.click({ force: true });
    expect(await W<number>(page, "window.runs.length")).toBe(0);
  });

  test("the box size shows in the placeholder, and a box over the model's limit is refused before sending", async ({ page }) => {
    // Two more models: one whose limit is smaller still (never offered), one that fits (offered, H2).
    await hostPage(page, "limits", { ai: `(window.model.editLimits = { maxWidth: 8, maxHeight: 8 },
      window.small = { ...window.model, id: "s", label: "Small model", editLimits: { maxWidth: 4, maxHeight: 4 } },
      window.big = { ...window.model, id: "b", label: "Big model", editLimits: { maxWidth: 64, maxHeight: 64 } },
      { providers: [Object.assign(makeProvider(), { async connect() { const c = await makeProvider().connect(); return { ...c, models: () => [window.model, window.small, window.big] }; } })], notice: false })` });
    await canvas(page).focus();
    await page.keyboard.press("b");
    await drawLine(page, [2, 2], [20, 20]);
    await openTool(page);
    await dragDoc(page, [2, 2], [13, 13]);
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe what goes in the box (12 × 12)");
    // The field shows a ⚠; the whole sentence and its fixes (buttons) sit in one card beside the bar; Generate says why it can't run (H2, H3, M10, round 5).
    await expect(ed(page).locator(".ai-warn")).toBeVisible();
    await expect(ed(page).locator(".ai-float-text")).toHaveText(/ can change up to 8 × 8 pixels at once\. Select a smaller area\.$/);
    await expect(ed(page).locator(".ai-go")).toHaveAttribute("aria-disabled", "true");
    await ed(page).locator(".ai-go").click({ force: true });
    expect(await W<number>(page, "window.runs.length")).toBe(0);
    await expect(ed(page).getByRole("button", { name: "Use Big model" })).toBeVisible();
    await expect(ed(page).getByRole("button", { name: "Use Small model" })).toHaveCount(0);
    const shrink = ed(page).getByRole("button", { name: "Shrink box" });
    await expect(shrink).toHaveClass(/secondary/);
    await expect(shrink).toHaveAttribute("data-tip", /To 8 × 8/);
    await shrink.click();
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe what goes in the box (8 × 8)");
    await expect(ed(page).locator(".ai-warn")).toBeHidden();
    await expect(ed(page).locator(".ai-float")).toBeHidden();
    await canvas(page).focus();
    await page.keyboard.press("Escape");
    await dragDoc(page, [2, 2], [5, 5]);
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe what goes in the box (4 × 4)");
    await expect(ed(page).locator(".ai-warn")).toBeHidden();
    await generate(page, "a hat");
    await expect(keepBtn(page)).toBeVisible();
  });

  test("a refusal adds one wording tip to its card; typing clears it", async ({ page }) => {
    await hostPage(page, "tip", {
      ai: `{ providers: [Object.assign(makeProvider(), { async connect() { return { models: () => [window.model],
        run: () => Promise.reject({ name: "AiError", code: "refused", message: "Demo declined this prompt." }) }; } })], notice: false }`,
    });
    await openTool(page);
    await generate(page, "x");
    // Round 5: one card says it all (no second line under the art).
    await expect(ed(page).locator(".ai-float-text")).toHaveText("Demo declined this prompt. Try naming the object and a color, for example “a blue shield”.");
    await expect(ed(page).locator(".ai-pill")).toHaveCount(0);
    await prompt(page).press("End");
    await page.keyboard.type("y");
    await expect(ed(page).locator(".ai-float")).toBeHidden();
  });

  test("a host provider's sign-in failure shows its own words and no Fix key", async ({ page }) => {
    await hostPage(page, "host-auth", {
      ai: `{ providers: [Object.assign(makeProvider(), { async connect() { return { models: () => [window.model],
        run: () => Promise.reject({ name: "AiError", code: "auth", message: "Your Demo session ended. Sign in again." }) }; } })], notice: false }`,
    });
    await openTool(page);
    await generate(page, "a hat");
    await expect(ed(page).locator(".ai-float-text")).toContainText("Your Demo session ended. Sign in again.");
    await expect(ed(page).getByRole("button", { name: "Fix key" })).toHaveCount(0);
  });
});

test.describe("what an action changes and when the bar catches up", () => {
  const CLEAN = `(window.model.actions = [
    { id: "clean-up", label: "Clean up", description: "Tidies it.", input: "image", prompt: "none", output: "image",
      options: [{ id: "strength", label: "Strength", type: "choice", choices: [{ value: "low", label: "Subtle" }, { value: "high", label: "Strong" }], default: "low" }] },
  ], ${DEFAULT_AI})`;

  test("an action over art from an empty layer changes that art's layer, says so, and undoes in one step (H1)", async ({ page }) => {
    await hostPage(page, "h1", { ai: CLEAN });
    await canvas(page).focus();
    await page.keyboard.press("b");
    await drawLine(page, [4, 4], [12, 4]);
    const before = await opaqueCount(page);
    const panel = ed(page).getByRole("complementary", { name: "Layers" });
    if (!(await panel.isVisible())) await ed(page).getByRole("button", { name: "Layers", exact: true }).click();
    await panel.getByRole("button", { name: "New layer", exact: true }).click();
    await openTool(page);
    await ed(page).getByRole("button", { name: "Tool options" }).first().click();
    const more = ed(page).getByRole("button", { name: "More" });
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
    await ed(page).getByRole("radio", { name: "Clean up" }).click();
    await page.keyboard.press("Escape");
    // The bar names the layer that will change before anything is sent.
    await expect(ed(page).locator(".ai-on-layer")).toHaveText("On: Layer 1");
    await ed(page).locator(".ai-go").click();
    await keepBtn(page).click();
    // The result replaced Layer 1 (no third layer) and Layer 1 is now the active one.
    expect((await project(page)).layers).toBe(2);
    expect(await opaqueCount(page)).toBeGreaterThan(before);
    await expect(panel.locator('[aria-current="true"]')).toContainText("Layer 1");
    // The activity log says it changed a layer, not that it drew something new.
    expect(await W<string[]>(page, "window.events.filter((e) => e.type === 'start').map((e) => e.scope)")).toEqual(["layer"]);
    await canvas(page).focus();
    await page.keyboard.press("Control+z");
    expect(await opaqueCount(page)).toBe(before);
    expect((await project(page)).layers).toBe(2);
  });

  test("a frame change clears a stale error, and Undo/Redo update the words the field asks for (H4)", async ({ page }) => {
    await hostPage(page, "h4", {
      ai: `{ providers: [Object.assign(makeProvider(), { async connect() { return { models: () => [window.model],
        run: () => Promise.reject({ name: "AiError", code: "unavailable", message: "Demo is down for a moment." }) }; } })], notice: false }`,
    });
    await openTool(page);
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe what to draw");
    await generate(page, "a hat");
    await expect(ed(page).locator(".ai-float-text")).toContainText("Demo is down for a moment.");
    await ed(page).getByRole("button", { name: "Animate", exact: true }).click();
    await ed(page).getByRole("button", { name: "New frame", exact: true }).click();
    // The same tick: no error left over from the other frame.
    await expect(ed(page).locator(".ai-float")).toBeHidden();
    await expect(ed(page).locator(".ai-status.ai-error")).toHaveCount(0);
    await canvas(page).focus();
    await page.keyboard.press("b");
    await drawLine(page, [4, 4], [12, 4]);
    await page.keyboard.press("p");
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe a change to this layer");
    await canvas(page).focus();
    await page.keyboard.press("Control+z");
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe what to draw");
    await page.keyboard.press("Control+Shift+z");
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe a change to this layer");
  });

  test("a new run clears the last run's toast, so its card never stacks with it", async ({ page }) => {
    await hostPage(page, "lane", {
      ai: `{ providers: [Object.assign(makeProvider(), { async connect() { const c = await makeProvider().connect(); return { ...c,
        run: (req, ctx) => window.failNow ? Promise.reject({ name: "AiError", code: "unavailable", message: "Demo is down for a moment." }) : c.run(req, ctx) }; } })], notice: false }`,
      after: "window.modes.demo = 'wait';",
    });
    await openTool(page);
    await generate(page, "a hat");
    // Stop ignores presses for its first 600 ms, so a double click on Generate starts one run (round 6, A1).
    await page.waitForTimeout(600);
    await ed(page).getByRole("button", { name: "Stop" }).click();
    const toast = ed(page).locator(".feedback .toast, .feedback > *").filter({ hasText: "Stopped" }).first();
    await expect(toast).toBeVisible();
    await page.evaluate(() => { (window as unknown as { failNow: boolean }).failNow = true; });
    await generate(page, "a hat");
    const float = ed(page).locator(".ai-float");
    await expect(float).toContainText("Demo is down for a moment.");
    // Round 5 (ruling 5): a message that no longer applies goes when the next run starts.
    await expect(toast).toBeHidden();
  });

  test("a result that finishes under another tool offers a way back (M13)", async ({ page }) => {
    await hostPage(page, "m13", { after: "window.modes.demo = 'wait';" });
    await openTool(page);
    await generate(page, "a hat");
    await expect(ed(page).getByRole("button", { name: "Stop" })).toBeVisible();
    await canvas(page).focus();
    await page.keyboard.press("b");
    expect(await W<boolean>(page, "window.release()")).toBe(true);
    const offer = ed(page).locator(".ai-offer");
    await expect(offer).toContainText("AI result ready");
    await offer.getByRole("button", { name: "Show" }).click();
    await expect(tool(page)).toHaveAttribute("aria-pressed", "true");
    await expect(keepBtn(page)).toBeVisible();
  });
});
