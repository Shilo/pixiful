import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AiError, errorText, http, isAiError, poll, redact, retryAfter, statusCode } from "../../src/ai/ai-http.js";
import { pixelPrompt } from "../../src/ai/ai-shared.js";
import * as entry from "../../src/ai/index.js";
import * as httpEntry from "../../src/ai/http.js";
import { fitMask, fitSource } from "../../src/ai/ai-image.js";
import { baseUrl } from "../../src/ai/ai-error.js";
import { KEY, fakeFetch, json, queue, settle } from "./fixtures/ai/harness.js";

const o = (f: typeof fetch) => ({ fetch: f, key: KEY });

describe("http()", () => {
  it("sends JSON with safe defaults and parses the body", async () => {
    const f = fakeFetch(queue(json(200, { ok: 1 })));
    const r = await http(o(f), "https://x.test/a", { json: { a: 1 }, headers: { authorization: `Bearer ${KEY}` } });
    expect(r).toEqual({ status: 200, body: { ok: 1 } });
    expect(f.calls[0]).toMatchObject({ method: "POST", body: { a: 1 }, headers: { "content-type": "application/json" } });
    expect(f.calls[0]!.init).toMatchObject({ mode: "cors", credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer" });
  });

  it("sends FormData without a content type", async () => {
    const f = fakeFetch(queue(json(200, {})));
    const form = new FormData();
    form.append("a", "1");
    await http(o(f), "https://x.test/a", { form });
    expect(f.calls[0]!.body).toBe(form);
    expect(f.calls[0]!.headers["content-type"]).toBeUndefined();
  });

  it("maps statuses, reads retry-after and redacts detail", async () => {
    const f = fakeFetch(queue(json(429, { error: { message: `slow down ${KEY}` } }, { "retry-after": "3" })));
    const e = (await http(o(f), "https://x.test").catch((x) => x)) as AiError;
    expect(isAiError(e)).toBe(true);
    expect(e).toMatchObject({ code: "rate-limit", status: 429, retryAfterMs: 3000, detail: "slow down ••••" });
    // No message: the runtime shows its standard text; the provider's words stay in detail.
    expect(e.message).toBe("");
    expect(Object.keys(e)).not.toContain("request");
    expect(JSON.stringify(e)).not.toContain(KEY);
  });

  it("lets the provider override the table", async () => {
    const f = fakeFetch(queue(json(400, { error: { code: "moderation_blocked" } })));
    const e = (await http({ ...o(f), mapError: (_b, { status: s }) => (s === 400 ? new AiError("refused", "no") : undefined) }, "https://x.test").catch((x) => x)) as AiError;
    expect(e.code).toBe("refused");
  });

  it("turns fetch rejections into network or cancelled", async () => {
    const net = await http(o(fakeFetch(queue(new TypeError("Failed to fetch")))), "https://x.test").catch((x) => x);
    expect(net).toMatchObject({ code: "network", name: "AiError" });
    const ac = new AbortController();
    ac.abort();
    const ab = await http(o(fakeFetch(queue(json(200, {})))), "https://x.test", { signal: ac.signal }).catch((x) => x);
    expect(ab).toMatchObject({ code: "cancelled" });
  });

  it("downloads a blob with the same defaults, error mapping and redaction (as: \"blob\")", async () => {
    const png = new Response(new Uint8Array([137, 80, 78, 71]), { status: 200, headers: { "content-type": "image/png" } });
    const f = fakeFetch(queue(png, json(404, { error: { message: `gone ${KEY}` } }), new Response("", { status: 200 })));
    const r = await http(o(f), "https://cdn.x.test/a.png", { as: "blob" });
    expect(r.status).toBe(200);
    expect(r.body).toBeInstanceOf(Blob);
    expect(r.body.type).toBe("image/png");
    expect([...new Uint8Array(await r.body.arrayBuffer())]).toEqual([137, 80, 78, 71]);
    expect(f.calls[0]!.init).toMatchObject({ method: "GET", credentials: "omit", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer" });
    const e = await http(o(f), "https://cdn.x.test/b.png", { as: "blob" }).catch((x) => x);
    expect(e).toMatchObject({ code: "invalid", status: 404, detail: "gone ••••" });
    // An empty download is not an image.
    await expect(http(o(f), "https://cdn.x.test/c.png", { as: "blob" })).rejects.toMatchObject({ code: "bad-response" });
  });

  it("sends same-origin credentials only when asked", async () => {
    const f = fakeFetch(queue(json(200, {}), json(200, {})));
    await http(o(f), "/api/ai", { credentials: "same-origin" });
    await http(o(f), "/api/ai", {});
    expect(f.calls.map((c) => c.init.credentials)).toEqual(["same-origin", "omit"]);
  });

  it("status table", () => {
    expect([401, 402, 403, 400, 404, 413, 422, 429, 529, 500, 503].map(statusCode)).toEqual([
      "auth",
      "quota",
      "forbidden",
      "invalid",
      "invalid",
      "too-large",
      "invalid",
      "rate-limit",
      "rate-limit",
      "unavailable",
      "unavailable",
    ]);
  });

  it("retry-after as seconds or a date", () => {
    expect(retryAfter("2")).toBe(2000);
    expect(retryAfter("Wed, 01 Jan 2031 00:00:10 GMT", Date.UTC(2031, 0, 1))).toBe(10000);
    expect(retryAfter("soon")).toBeUndefined();
    expect(retryAfter(null)).toBeUndefined();
  });

  it("error text from FastAPI, OpenAI and Google shapes", () => {
    expect(errorText({ detail: "x" })).toBe("x");
    expect(errorText({ detail: [{ loc: ["body", "w"], msg: "bad" }] })).toBe("body.w: bad");
    expect(errorText({ error: { message: "m", code: "c" } })).toBe("m");
    expect(errorText({ error: { code: 400, message: "API key not valid", status: "INVALID_ARGUMENT" } })).toBe("API key not valid");
  });
});

describe("poll()", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("retries network and 5xx reads, then settles", async () => {
    const read = vi
      .fn()
      .mockRejectedValueOnce(new AiError("network", "x"))
      .mockRejectedValueOnce(new AiError("unavailable", "x"))
      .mockResolvedValueOnce({ s: "processing" })
      .mockResolvedValueOnce({ s: "done" });
    const tick = vi.fn();
    const job = await settle(poll({ signal: new AbortController().signal, read, settled: (j: { s: string }) => j.s === "done", tick, cancel: async () => {} }));
    expect(job).toEqual({ s: "done" });
    expect(read).toHaveBeenCalledTimes(4);
    expect(tick).toHaveBeenCalledTimes(2);
  });

  it("does not retry other errors", async () => {
    const read = vi.fn().mockRejectedValue(new AiError("auth", "x"));
    const e = (await settle(poll({ signal: new AbortController().signal, read, settled: () => true, cancel: async () => {} })).catch((x) => x)) as AiError;
    expect(e.code).toBe("auth");
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("cancels on abort", async () => {
    const ac = new AbortController();
    const cancel = vi.fn(async () => {});
    const p = poll({ signal: ac.signal, read: async () => ({}), settled: () => false, cancel });
    p.catch(() => {});
    await vi.advanceTimersByTimeAsync(5000);
    ac.abort();
    const e = (await settle(p).catch((x) => x)) as AiError;
    expect(e.code).toBe("cancelled");
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});

describe("redaction and prompt wrapping", () => {
  it("redacts the key and secret shapes", () => {
    expect(redact(`k=${KEY} Bearer abc AIza${"x".repeat(35)}`, KEY)).not.toMatch(/TESTKEY|Bearer abc|AIza/);
  });

  it("redacts fal, Replicate, Hugging Face and xAI key shapes", () => {
    const text = "Authorization: Key 1a2b3c4d-5e6f-7a8b:9c0d1e2f3a4b5c6d r8_abcdefghijklmnopqrstuvwx hf_abcdefghijklmnopqrstuvwx xai-abcdefghijklmnopqrstuvwx";
    expect(redact(text)).toBe("Authorization: •••• •••• •••• ••••");
    // Ordinary words stay.
    expect(redact("Your key expired. Key not found.")).toBe("Your key expired. Key not found.");
  });

  it("wraps prompts for general image models", () => {
    const r = { model: "m", prompt: "a cat", size: { width: 32, height: 24 }, background: "transparent" as const, count: 1, palette: { colors: ["#000000", "#ffffff"], strict: false } };
    expect(pixelPrompt(r, true)).toBe(
      "a cat\n\nPixel art, 32×24 pixels, hard edges, no anti-aliasing, flat colors, only these colors: #000000, #ffffff, plain single-color background.",
    );
    expect(pixelPrompt({ ...r, palette: undefined, background: "opaque" }, true)).toBe("a cat\n\nPixel art, 32×24 pixels, hard edges, no anti-aliasing, flat colors.");
  });
});

describe("pixiful/ai entry", () => {
  it("defines the three providers without network", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    const defs = [entry.pixelLab(), entry.openAi(), entry.gemini()];
    expect(defs.map((d) => [d.id, d.origin, d.auth])).toEqual([
      ["pixellab", "api.pixellab.ai", "key"],
      ["openai", "api.openai.com", "key"],
      ["gemini", "generativelanguage.googleapis.com", "key"],
    ]);
    for (const d of defs) {
      expect(d.id).toMatch(/^[a-z0-9-]{1,32}$/);
      expect(d.key?.getUrl).toMatch(/^https:\/\//);
      expect(d.tagline).toBeTruthy();
      expect(d.notice?.length).toBe(d.id === "pixellab" ? 1 : 2);
      const p = await d.connect(KEY);
      expect(typeof p.run).toBe("function");
    }
    expect(defs[0]!.notice![0]).toMatch(/may also appear in your PixelLab gallery/);
    expect(defs[1]!.notice![0]).toMatch(/under 18/);
    expect(defs[2]!.notice![0]).toMatch(/18 and over.*paid key/);
    expect(defs[2]!.notice![1]).toMatch(/SynthID/);
    expect(entry.openAi().key?.format?.test("sk-proj-abcdefghijklmnopqrstuvwxyz")).toBe(true);
    expect(entry.openAi({ baseURL: "https://llm.example.com/v1", id: "acme", label: "Acme" })).toMatchObject({ id: "acme", label: "Acme", origin: "llm.example.com" });
    expect(entry.pixelLab().auth).toBe("key");
    expect(f).not.toHaveBeenCalled();
    f.mockRestore();
    expect(entry.isAiError(new entry.AiError("auth", "x"))).toBe(true);
  });
});

describe("no console in src/ai", () => {
  it("finds no console. call", () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const n of readdirSync(d)) {
        const p = join(d, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.ts$/.test(n)) files.push(p);
      }
    };
    walk(join(__dirname, "../../src/ai"));
    expect(files.length).toBeGreaterThan(3);
    expect(files.filter((p) => /\bconsole\./.test(readFileSync(p, "utf8")))).toEqual([]);
  });
});

describe("pixiful/ai/http entry", () => {
  it("exports exactly the third-party transport helpers", () => {
    expect(Object.keys(httpEntry).sort()).toEqual(["AiError", "fail", "http", "isAiError", "poll", "redact", "sleep"]);
    expect(httpEntry.fail("refused", "Too spicy.", { detail: "raw" })).toMatchObject({ name: "AiError", code: "refused", message: "Too spicy.", detail: "raw" });
    expect(httpEntry.fail("quota").message).toBe("");
  });

  it("factories refuse a clear-text base URL away from this device", () => {
    expect(() => entry.openAi({ baseURL: "http://llm.example.com/v1" })).toThrow(/https/);
    expect(() => entry.pixelLab({ baseURL: "http://proxy.example.com" })).toThrow(/https/);
    expect(entry.openAi({ baseURL: "http://127.0.0.1:8080/v1" }).origin).toBe("127.0.0.1:8080");
  });

  it("adapter entries export only their provider", async () => {
    expect(Object.keys(await import("../../src/ai/providers/openai.js"))).toEqual(["createOpenAiProvider"]);
    expect(Object.keys(await import("../../src/ai/providers/gemini.js"))).toEqual(["createGeminiProvider"]);
    expect(Object.keys(await import("../../src/ai/providers/pixellab.js"))).toEqual(["createPixelLabProvider"]);
  });
});

describe("fitSource", () => {
  it("keeps small sources and gives an integer upscale within 1024", () => {
    const r = { width: 24, height: 16, data: new Uint8ClampedArray(24 * 16 * 4) };
    expect(fitSource(r)).toEqual({ raster: r, scale: 42, k: 1 });
  });

  it("box-downscales a 2048² source to 1024² with each box's most common color", () => {
    const px = new Uint32Array(2048 * 2048).fill(0xff0000ff);
    // One stray pixel in the first 2×2 box loses to its three neighbors; a box of two colors, 2 vs 2, keeps the first seen.
    px[1] = 0xff00ff00;
    px[2] = 0xffff0000;
    px[3] = 0xffff0000;
    const out = fitSource({ width: 2048, height: 2048, data: new Uint8ClampedArray(px.buffer) });
    expect(out).toMatchObject({ scale: 1, k: 2, raster: { width: 1024, height: 1024 } });
    const o = new Uint32Array(out.raster.data.buffer);
    expect(o[0]).toBe(0xff0000ff);
    expect(o[1]).toBe(0xffff0000);
    const m = fitMask({ width: 2048, height: 2048, data: new Uint8Array(2048 * 2048).fill(0, 0).map((_, i) => (i === 2049 ? 1 : 0)) }, 2);
    expect([m.width, m.height, m.data[0], m.data[1]]).toEqual([1024, 1024, 1, 0]);
  });
});

describe("round-3 transport fixes", () => {
  it("calls the given fetch unbound, so { fetch: window.fetch } works", async () => {
    // Like a browser's fetch: "Illegal invocation" unless called on the global object (or unbound).
    const strict = function (this: unknown) {
      if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
      return Promise.resolve(json(200, { ok: 1 }));
    } as unknown as typeof fetch;
    await expect(http({ fetch: strict }, "https://x.test/a")).resolves.toEqual({ status: 200, body: { ok: 1 } });
  });

  it("baseUrl refuses a query, fragment or credentials and normalizes the path", () => {
    expect(baseUrl("https://h.example/v1/")).toBe("https://h.example/v1");
    expect(baseUrl("https://h.example/v1//")).toBe("https://h.example/v1");
    expect(baseUrl("https://h.example")).toBe("https://h.example");
    expect(baseUrl("HTTPS://H.example:443/v1")).toBe("https://h.example/v1");
    expect(baseUrl("http://localhost:8080/v1")).toBe("http://localhost:8080/v1");
    for (const bad of ["https://h.example/v1?x=", "https://h.example/v1?x=1", "http://localhost/v1#", "http://localhost/v1#a", "https://user:pw@h.example/v1", "https://user@h.example/v1"]) {
      expect(() => baseUrl(bad), bad).toThrow(TypeError);
    }
  });

  it("fitSource reads a raster whose bytes start at an odd offset", () => {
    const buf = new ArrayBuffer(1025 * 4 + 1);
    const data = new Uint8ClampedArray(buf, 1, 1025 * 4);
    new Uint32Array(1025).fill(0xff0000ff).forEach((c, i) => data.set([c & 255, (c >> 8) & 255, (c >> 16) & 255, c >>> 24], i * 4));
    const out = fitSource({ width: 1025, height: 1, data });
    expect(out).toMatchObject({ k: 2, raster: { width: 513, height: 1 } });
    expect(new Uint32Array(out.raster.data.buffer)[0]).toBe(0xff0000ff);
  });
});
