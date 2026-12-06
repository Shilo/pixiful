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
    window.runs.push({ id, prompt: req.prompt, size: req.size, source: !!req.source, mask: !!req.mask });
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
    expect((await project(page)).layers).toBe(2);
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

  test("Tab order: prompt → model → Generate; with results: Try again → Discard → Keep", async ({ page }) => {
    await hostPage(page, "tab");
    await openTool(page);
    const field = prompt(page);
    await field.focus();
    await page.keyboard.press("Tab");
    await expect(ed(page).locator(".ai-chip")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(ed(page).locator(".ai-go")).toBeFocused();
    await field.fill("a gem");
    await field.press("Enter");
    await expect(keepBtn(page)).toBeVisible();
    await field.focus();
    await page.keyboard.press("Tab");
    await expect(ed(page).getByRole("button", { name: "Try again" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(ed(page).getByRole("button", { name: "Discard" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(keepBtn(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(keepBtn(page)).toBeHidden();
    expect((await project(page)).layers).toBe(2);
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
    await expect(ed(page).locator(".toast").getByText("Pixiful discarded the AI result because a different drawing is open.")).toBeVisible();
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
    await expect(ed(page).locator(".toast").getByText("The canvas size changed while the AI was working.")).toBeVisible();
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
    await ed(page).getByRole("button", { name: "Stop" }).click();
    await prompt(page).press("Enter");
    await expect.poll(() => W<number>(page, "window.runs.length")).toBe(2);
    expect(await W<number>(page, "window.aborts")).toBe(1);
    await page.evaluate(() => (window as unknown as { release(): boolean }).release());
    await expect(keepBtn(page)).toBeVisible();
    // One result (the stopped run left none): no ‹ 1 of 1 ›.
    await expect(ed(page).locator(".ai-nav")).toHaveCount(0);
    await keepBtn(page).click();
    expect((await project(page)).layers).toBe(2);
  });

  test("two editors on one page run AI independently", async ({ page }) => {
    const errors = await hostPage(page, "two", { two: true, after: `window.modes.demo = "hang";` });
    const a = shadow(page).nth(0);
    const b = shadow(page).nth(1);
    await a.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await a.getByRole("textbox", { name: "What to draw" }).fill("first");
    await a.getByRole("textbox", { name: "What to draw" }).press("Enter");
    await expect(a.getByRole("button", { name: "Stop" })).toBeVisible();
    await b.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await expect(b.locator('[data-tool="generate"]')).toHaveAttribute("aria-pressed", "true");
    await b.getByRole("textbox", { name: "What to draw" }).fill("second");
    await b.getByRole("textbox", { name: "What to draw" }).press("Enter");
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
    expect(layers).toEqual([2, 2]);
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
    await expect(ed(page).locator(".ai-status.ai-error")).toContainText("isn't available here right now");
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
    const notice = ed(page).getByRole("dialog", { name: /^Send to/ });
    const outcome = ed(page).locator(".ai-keep, .ai-status.ai-error").or(notice);
    await expect(outcome.first()).toBeVisible({ timeout: 3000 });
    expect(errors.filter((e) => /prefs down/.test(e))).toEqual([]);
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
      await expect(shadow(page).locator(".ai-status.ai-error")).toContainText("PixelLab didn't return an image.");
      await expect(keepBtn(page)).toHaveCount(0);
      expect((await project(page)).layers).toBe(1);
      await expect(shadow(page).locator(".ai-go")).toBeVisible();
    });
  }

  test("a 4096² image for a 32×32 canvas is scaled with a warning and kept", async ({ page }) => {
    const big = png(4096, 4096, [224, 72, 72, 255]);
    await ready(page, () => [{ type: "base64", base64: big }]);
    await generate(page, "a gem");
    await expect(keepBtn(page)).toBeVisible({ timeout: 20_000 });
    await keepBtn(page).click();
    expect((await project(page)).layers).toBe(2);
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
    await e.getByRole("button", { name: "Other models" }).click();
    await e.getByRole("radio", { name: "Pixel art Pro", exact: true }).click();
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
    await expect(shadow(page).locator(".ai-chip")).toHaveText("Pixel art");
    await generate(page, "a gem");
    await keepBtn(page).click();
    expect((await project(page)).layers).toBe(2);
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
    await generate(page, "a gem", "send");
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
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
    await expect(e.getByText("Add a key to start.")).toBeVisible();
  });
});
