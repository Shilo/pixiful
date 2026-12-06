#!/usr/bin/env node
// Runs the render-backend benchmark matrix of docs/research/stack-refactor/05-render-benchmarks.md
// sequentially (never in parallel: runs would load each other).
//
//   node bench/browser/render-suite.mjs                 every group
//   node bench/browser/render-suite.mjs gpu aa          only these groups
//   node bench/browser/render-suite.mjs --list
//
// Groups: gpu (Edge + hardware GPU, 1x), aa (A/A checks), throttle4, throttle6,
// swiftshader, firefox, webkit. WebGPU needs Edge (msedge channel): Playwright's
// Chromium build cannot create a WebGPU device on Windows (no dxcompiler.dll).
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const here = import.meta.dirname;
const GPU = ["--gpu", "hardware", "--channel", "msedge"];
const SUBSET = ["--param", "doc=256,2048", "--param", "zoom=fit,8"];
const HD4K = ["--param", "doc=3840x2160"];
const aa = (scenario, variant, extra = []) => ({ scenario, args: [...GPU, "--variants", `${variant},${variant}`, ...extra], label: `aa-${variant.replace("render/", "")}` });

const groups = {
  gpu: [
    { scenario: "render-floor", args: GPU },
    { scenario: "render-present", args: GPU, label: "dpr1" },
    { scenario: "render-present", args: [...GPU, "--dpr", "2", ...SUBSET, "--rounds", "8"], label: "dpr2" },
    { scenario: "render-stroke", args: GPU },
    { scenario: "render-overlay", args: GPU },
    { scenario: "render-pan", args: GPU },
    { scenario: "render-reupload", args: GPU },
    { scenario: "render-onion", args: GPU },
    { scenario: "render-instances", args: GPU },
    { scenario: "render-init", args: GPU },
    { scenario: "render-hd-stroke", args: GPU },
    { scenario: "render-hd-reupload", args: GPU },
    { scenario: "render-hd-pan", args: GPU },
    { scenario: "render-hd-overlay", args: GPU },
    { scenario: "render-hd-init", args: GPU },
    { scenario: "render-hd-stroke", args: [...GPU, "--dpr", "2", ...HD4K, "--param", "layers=8"], label: "dpr2" },
  ],
  aa: [
    aa("render-present", "render/canvas2d-current", ["--param", "doc=256", "--param", "zoom=fit"]),
    aa("render-present", "render/webgl2", ["--param", "doc=2048", "--param", "zoom=8"]),
    aa("render-stroke", "render/canvas2d-current", ["--param", "doc=1024", "--param", "zoom=8"]),
    aa("render-overlay", "render/webgl2", ["--param", "doc=1024", "--param", "zoom=fit"]),
    aa("render-pan", "render/canvas2d-current", ["--param", "doc=2048", "--param", "zoom=fit"]),
    aa("render-init", "render/webgl2"),
    aa("render-hd-stroke", "render/webgl2", [...HD4K, "--param", "layers=8"]),
    aa("render-hd-reupload", "render/webgl2-layers", [...HD4K, "--param", "layers=8"]),
  ],
  extra: [
    { scenario: "render-present", args: GPU, label: "dpr1" },
    { scenario: "render-raf", args: GPU },
    { scenario: "render-hd-raf", args: GPU },
    aa("render-raf", "render/webgpu", ["--param", "workload=stroke", "--param", "doc=256"]),
    { scenario: "render-hd-raf", args: [...GPU, "--cpu-throttle", "4", "--param", "workload=stroke"], label: "cpu4x" },
    { scenario: "render-hd-raf", args: [...GPU, "--cpu-throttle", "6", "--param", "workload=stroke"], label: "cpu6x" },
    { scenario: "render-raf", args: [...GPU, "--cpu-throttle", "4"], label: "cpu4x" },
    { scenario: "render-raf", args: [...GPU, "--cpu-throttle", "6"], label: "cpu6x" },
    { scenario: "render-raf", args: ["--gpu", "swiftshader", "--param", "workload=present,stroke"], label: "swiftshader" },
    { scenario: "render-raf", args: ["--browser", "firefox", "--param", "workload=present,stroke"], label: "firefox" },
    { scenario: "render-raf", args: ["--browser", "webkit", "--param", "workload=present,stroke"], label: "webkit" },
  ],
  throttle4: throttled(4),
  throttle6: throttled(6),
  swiftshader: [
    { scenario: "render-floor", args: ["--gpu", "swiftshader"] },
    { scenario: "render-present", args: ["--gpu", "swiftshader", ...SUBSET] },
    { scenario: "render-stroke", args: ["--gpu", "swiftshader"] },
    { scenario: "render-overlay", args: ["--gpu", "swiftshader"] },
    { scenario: "render-init", args: ["--gpu", "swiftshader"] },
    { scenario: "render-hd-stroke", args: ["--gpu", "swiftshader", ...HD4K, "--param", "layers=1,8"] },
  ],
  firefox: other("firefox"),
  webkit: other("webkit"),
};

function throttled(n) {
  const t = [...GPU, "--cpu-throttle", String(n)];
  return [
    { scenario: "render-stroke", args: t },
    { scenario: "render-overlay", args: t },
    { scenario: "render-init", args: t },
    { scenario: "render-hd-stroke", args: [...t, ...HD4K, "--param", "layers=1,8"] },
    { scenario: "render-hd-reupload", args: [...t, ...HD4K, "--param", "layers=1,8", "--trials", "3", "--rounds", "5"] },
    { scenario: "render-hd-pan", args: [...t, "--param", "zoom=fit,4"] },
    { scenario: "render-hd-overlay", args: t },
    { scenario: "render-hd-init", args: [...t, "--rounds", "6"] },
  ].map((r) => ({ ...r, label: `cpu${n}x` }));
}

function other(browser) {
  const b = ["--browser", browser];
  return [
    { scenario: "render-floor", args: b },
    { scenario: "render-present", args: [...b, ...SUBSET, "--rounds", "6"] },
    { scenario: "render-stroke", args: b },
    { scenario: "render-overlay", args: b },
    { scenario: "render-init", args: b },
    { scenario: "render-reupload", args: b },
    { scenario: "render-hd-stroke", args: [...b, ...HD4K, "--param", "layers=8"] },
    { scenario: "render-hd-reupload", args: [...b, ...HD4K, "--param", "layers=8"] },
  ].map((r) => ({ ...r, label: browser }));
}

const argv = process.argv.slice(2);
if (argv.includes("--list")) {
  for (const [g, runs] of Object.entries(groups)) console.log(g, runs.map((r) => r.scenario + (r.label ? `(${r.label})` : "")).join(", "));
  process.exit(0);
}
// --from N skips the first N runs of the selection (resume after an interruption).
const fromAt = argv.indexOf("--from");
const from = fromAt >= 0 ? Number(argv.splice(fromAt, 2)[1]) : 0;
const selected = argv.length ? argv : Object.keys(groups);
let index = 0;
for (const g of selected) {
  for (const r of groups[g] ?? []) {
    if (index++ < from) continue;
    const label = [g, r.label].filter(Boolean).join("-");
    const args = [join(here, "run.mjs"), "--scenario", r.scenario, ...r.args, "--label", label];
    const t0 = Date.now();
    console.log(`\n### ${new Date().toISOString()} ${r.scenario} [${label}]`);
    const res = spawnSync(process.execPath, args, { stdio: ["ignore", "inherit", "inherit"] });
    console.log(`### done ${r.scenario} [${label}] exit ${res.status} in ${((Date.now() - t0) / 60000).toFixed(1)} min`);
  }
}
