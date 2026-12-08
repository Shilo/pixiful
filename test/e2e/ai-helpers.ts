/**
 * Mocked AI providers for the end-to-end tests: every request to PixelLab,
 * OpenAI and Gemini is answered here (CORS preflights included), so no test
 * ever reaches the network or spends money.
 */
import { expect, type Page, type Route } from "@playwright/test";
import { deflateSync } from "node:zlib";
import { shadow } from "./helpers.js";

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** An RGBA PNG, base64, painted by `paint(x, y)`. */
export function pngBase64(w: number, h: number, paint: (x: number, y: number) => [number, number, number, number]): string {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    for (let x = 0; x < w; x++) raw.set(paint(x, y), y * (w * 4 + 1) + 1 + x * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0)),
  ]).toString("base64");
}

/** A red square in the middle of a transparent (or `bg`) canvas: pure palette colors. */
export function sprite(w: number, h: number, bg: [number, number, number, number] = [0, 0, 0, 0]): string {
  return pngBase64(w, h, (x, y) => (x >= w / 4 && x < (3 * w) / 4 && y >= h / 4 && y < (3 * h) / 4 ? [0xe0, 0x48, 0x48, 255] : bg));
}

export interface Seen {
  method: string;
  url: string;
  path: string;
  body: string;
  headers: Record<string, string>;
}

type Reply = { status?: number; json?: unknown; headers?: Record<string, string> } | "hang";
type Handler = (req: Seen) => Reply | Promise<Reply>;

export const PROVIDERS = /^https:\/\/(api\.pixellab\.ai|api\.openai\.com|generativelanguage\.googleapis\.com)\//;

/**
 * Answers provider requests with `handle` (by default a working PixelLab, OpenAI and Gemini).
 * Returns every non-preflight request seen, in order.
 */
export async function mockProviders(page: Page, handle: Handler = defaultReply): Promise<Seen[]> {
  const seen: Seen[] = [];
  const hanging: Route[] = [];
  await page.route(PROVIDERS, async (route) => {
    const req = route.request();
    const origin = (await req.headerValue("origin")) ?? "*";
    const cors = {
      "access-control-allow-origin": origin,
      "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
      "access-control-allow-headers": "authorization, content-type, x-goog-api-key",
      "access-control-max-age": "600",
    };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const url = new URL(req.url());
    const s: Seen = { method: req.method(), url: req.url(), path: url.host + url.pathname, body: req.postData() ?? "", headers: await req.allHeaders() };
    seen.push(s);
    // PixelLab's `/inpaint`, pixflux and bitforge are dropped routes: a request to one fails the run (and the test with it).
    if (/\/v[12]\/(inpaint|create-image-pixflux|create-image-bitforge|generate-image-pixflux|generate-image-bitforge)$/.test(url.pathname)) return route.fulfill({ status: 418, headers: cors, body: `Legacy PixelLab route requested: ${s.path}` });
    const r = await handle(s);
    if (r === "hang") {
      hanging.push(route);
      return;
    }
    await route.fulfill({
      status: r.status ?? 200,
      headers: { ...cors, "content-type": "application/json", ...r.headers },
      body: JSON.stringify(r.json ?? {}),
    });
  });
  return seen;
}

export function defaultReply(req: Seen): Reply {
  const p = req.path;
  if (p.endsWith("/balance")) return { json: { credits: { usd: 24.21 } } };
  if (p.startsWith("api.pixellab.ai")) {
    const body = req.body ? JSON.parse(req.body) as { image_size?: { width: number; height: number } } : {};
    const size = body.image_size ?? { width: 32, height: 32 };
    return { json: { images: [{ type: "base64", base64: sprite(size.width, size.height) }], usage: { usd: 0.006 } } };
  }
  if (p === "api.openai.com/v1/models") return { json: { data: [{ id: "gpt-image-1-mini" }] } };
  if (p === "api.openai.com/v1/images/generations") {
    const size = /"size":"(\d+)x(\d+)"/.exec(req.body);
    return { json: { data: [{ b64_json: sprite(Number(size?.[1] ?? 1024) / 8, Number(size?.[2] ?? 1024) / 8) }] } };
  }
  if (p.startsWith("generativelanguage.googleapis.com") && p.endsWith("/models")) return { json: { models: [{ name: "models/gemini-2.5-flash-image" }] } };
  if (p.includes(":generateContent")) {
    // A flat white background, as image models without transparency return: Pixiful keys it out.
    return { json: { candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: sprite(64, 64, [255, 255, 255, 255]) } }] }, finishReason: "STOP" }] } };
  }
  return { status: 404, json: { detail: "not mocked" } };
}

/** Main ▾ › AI › one of its rows. */
export async function openAiMenu(page: Page, row: "Generate…" | "AI providers" | "Use AI"): Promise<void> {
  const ed = shadow(page);
  await ed.locator(".doc-btn").click();
  await ed.getByRole("menuitem", { name: "AI", exact: true }).click();
  await ed.getByRole(row === "Use AI" ? "menuitemcheckbox" : "menuitem", { name: row, exact: true }).click();
}

/** Main ▾ › AI › AI providers: the key dialog. */
export async function openGenerateRow(page: Page): Promise<void> {
  await openAiMenu(page, "AI providers");
}

/** The setup dialog: "Generate with AI" when it sets AI up, "AI providers" from the popover. */
export function setupDialog(page: Page) {
  return shadow(page).getByRole("dialog", { name: /^(Generate with AI|AI providers)$/ });
}

/** The key field (a text field drawn as dots, or a password field where the browser can't). */
export function keyField(page: Page) {
  return setupDialog(page).locator(".ai-key-field");
}

/** Setup: choose a provider, paste a key, check and save. The Generate tool is then selected. */
export async function setUpKey(page: Page, provider: "PixelLab" | "OpenAI" | "Gemini", key: string, remember = true): Promise<void> {
  const ed = shadow(page);
  const dialog = setupDialog(page);
  if (!(await dialog.isVisible())) await openGenerateRow(page);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("radio", { name: new RegExp(provider) }).check();
  await keyField(page).fill(key);
  const box = dialog.getByRole("checkbox", { name: "Remember on this device" });
  if ((await box.isChecked()) !== remember) await box.click();
  await dialog.getByRole("button", { name: "Check and save" }).click();
  await expect(dialog).toBeHidden();
  await expect(ed.locator('.rail [data-tool="generate"]')).toHaveAttribute("aria-pressed", "true");
}

export function prompt(page: Page) {
  // A combobox (examples and Recent open under it), named after what its words change (A4, A5).
  return shadow(page).locator(".ai-prompt");
}

/**
 * Types a prompt and presses Enter. A bar too wide for a tiny editor folds into ▾ (whether it does
 * depends on the platform's fonts: Linux's are wider), so the words go in there, as a person would type them.
 */
export async function generate(page: Page, words: string): Promise<void> {
  const ed = shadow(page);
  if (await ed.locator(".bar.ctx[data-launcher]").count() && !(await prompt(page).isVisible())) {
    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await expect(prompt(page)).toBeVisible();
  }
  await prompt(page).fill(words);
  await prompt(page).press("Enter");
}

/** The project file as JSON (public API). */
export async function project(page: Page): Promise<{ text: string; layers: number; frames: number }> {
  return page.evaluate(async () => {
    const el = document.querySelector("pixiful-editor") as unknown as { getProject(): Promise<Blob> };
    const text = await (await el.getProject()).text();
    const json = JSON.parse(text) as { layers?: unknown[]; frames?: unknown[] };
    return { text, layers: json.layers?.length ?? 0, frames: json.frames?.length ?? 0 };
  });
}

/** Every pixel of the flattened frame (public export API). */
export async function flat(page: Page): Promise<{ width: number; height: number; data: number[] }> {
  return page.evaluate(async () => {
    const el = document.querySelector("pixiful-editor") as unknown as { exportImage(): Promise<Blob> };
    const bmp = await createImageBitmap(await el.exportImage(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bmp, 0, 0);
    return { width: c.width, height: c.height, data: [...ctx.getImageData(0, 0, c.width, c.height).data] };
  });
}
