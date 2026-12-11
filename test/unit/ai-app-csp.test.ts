import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gemini, openAi, pixelLab } from "../../src/ai/index.js";

const html = readFileSync(new URL("../../app/index.html", import.meta.url), "utf8");
const built = new URL("../../dist-app/index.html", import.meta.url);
const policy = (page: string) => /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(page)?.[1] ?? "";
const csp = policy(html);
const directiveOf = (c: string, name: string) => c.split(";").map((d) => d.trim().split(/\s+/)).find(([n]) => n === name)?.slice(1) ?? [];
const directive = (name: string) => directiveOf(csp, name);
const hashes = (page: string) => [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash("sha256").update(m[1]!).digest("base64")}'`);

describe("standalone app CSP", () => {
  it("allows the inline script by its hash, so editing it means updating the hash", () => {
    const scripts = hashes(html);
    expect(scripts.length).toBeGreaterThan(0);
    expect(directive("script-src")).toEqual(["'self'", ...scripts]);
  });

  // The build may rewrite the page; the hash must still match what is served. Runs after npm run build:app.
  it.skipIf(!existsSync(built))("keeps the built page's inline script allowed by the built page's own policy", () => {
    const page = readFileSync(built, "utf8");
    const scripts = hashes(page);
    expect(scripts.length).toBeGreaterThan(0);
    expect(directiveOf(policy(page), "script-src")).toEqual(["'self'", ...scripts]);
    expect(policy(page)).toBe(csp);
  });

  it("limits connections to this origin, built-in AI providers, and Discord media", () => {
    const origins = [pixelLab(), openAi(), gemini()].map((d) => `https://${d.origin}`);
    expect(directive("connect-src")).toEqual(["'self'", ...origins, "https://cdn.discordapp.com", "https://media.discordapp.net"]);
    expect(directive("default-src")).toEqual(["'self'"]);
    expect(directive("object-src")).toEqual(["'none'"]);
  });
});
