import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gemini, openAi, pixelLab } from "../../src/ai/index.js";

const html = readFileSync(new URL("../../app/index.html", import.meta.url), "utf8");
const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? "";
const directive = (name: string) => csp.split(";").map((d) => d.trim().split(/\s+/)).find(([n]) => n === name)?.slice(1) ?? [];

describe("standalone app CSP", () => {
  it("allows the inline script by its hash, so editing it means updating the hash", () => {
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash("sha256").update(m[1]!).digest("base64")}'`);
    expect(scripts.length).toBeGreaterThan(0);
    expect(directive("script-src")).toEqual(["'self'", ...scripts]);
  });

  it("lets requests reach this origin and the built-in providers only", () => {
    const origins = [pixelLab(), openAi(), gemini()].map((d) => `https://${d.origin}`);
    expect(directive("connect-src")).toEqual(["'self'", ...origins]);
    expect(directive("default-src")).toEqual(["'self'"]);
    expect(directive("object-src")).toEqual(["'none'"]);
  });
});
