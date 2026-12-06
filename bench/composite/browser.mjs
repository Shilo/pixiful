#!/usr/bin/env node
// Compositor benchmark in headless Chromium (Playwright), optionally with CDP
// CPU throttling to approximate a mid-range phone (--cpu-throttle 4).
// Takes the same options as node.mjs.
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { bundle, options, table } from "./build.mjs";

const { opts, out, throttle } = options(process.argv.slice(2));
const script = await readFile(await bundle("iife"), "utf8");
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on("console", (m) => console.error(m.text()));
  if (throttle > 1) await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: throttle });
  await page.goto("about:blank");
  await page.addScriptTag({ content: script });
  const rows = await page.evaluate((o) => {
    const log = (r) => console.log(`${r.size} x${r.layers} ${r.content} ${r.kind} ${r.impl}: ${r.median.toFixed(2)} ms (p95 ${r.p95.toFixed(2)}, n ${r.n})`);
    return globalThis.CompositeBench.run({ ...o, log });
  }, opts);
  console.log(`Chromium ${browser.version()}, CPU throttle ${throttle}x`);
  console.log(table(rows));
  if (out) await writeFile(out, JSON.stringify({ env: { browser: `chromium ${browser.version()}`, throttle }, rows }, null, 2));
} finally {
  await browser.close();
}
