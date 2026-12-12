// Diagnostic tour. Each workload uses a fresh production page and its own verification.
// Pass ?lib=...&app=...&chunk=... to pin the library, standalone and AI chunk independently.
const cases = {
  pencil: ["ui/hd-stroke", { size: 32, moves: 32, layers: 4, samples: 4 }],
  shared: ["ui/hd-stroke", { size: 4, moves: 24, shared: 1, metric: "down" }],
  eraser: ["ui/hd-stroke", { size: 8, moves: 24, tool: "eraser", mirror: 1 }],
  shape: ["ui/hd-stroke", { tool: "shape" }],
  picker: ["ui/picker-drag"],
  tools: ["ui/tool-switch", {}, 14],
  pan: ["ui/hd-pan"],
  zoom: ["ui/hd-zoom", {}, 8],
  move: ["ui/image-move", { pattern: "masked", trace: 1, landmark: 1, uploads: 1 }],
  host: ["ui/host-move"],
  paste: ["ui/host-paste"],
  chrome: ["ui/host-status", {}, 4],
  clip: ["ui/clip-step", { frames: 256 }, 5],
  frames: ["ui/frame-step", { frames: 96 }, 6],
  playback: ["ui/panel-playback"],
  layers: ["ui/layer-visibility", { layers: 32 }, 4],
  resize: ["ui/document-edit", { res: 1080 }],
  mount: ["ui/first-input", { size: 256, layers: 8 }, 2],
  cycle: ["ui/mount-unmount", {}, 20],
  png: ["load/open-image", { res: 512, format: "png" }],
  gif: ["load/open-image", { res: 256, format: "gif" }],
  clipboard: ["load/paste", { res: 512 }],
  save: ["load/project", { res: 512, layers: 4 }],
  reopen: ["load/project", { res: 512, layers: 4, op: "load" }],
  aseprite: ["load/aseprite", { res: 512, layers: 4, op: "save" }],
  cold: ["load/app-cold"],
  recovery: ["load/autosave", { res: 1080, layers: 4, edits: 6, trace: 1, probeWorkers: 1 }],
  attach: ["ui/ai-picture-fit"],
  wand: ["ui/selection-actions", { op: "solid" }],
  invert: ["ui/selection-actions", { op: "invert" }],
  rotate: ["ui/selection-actions", { op: "rotate" }],
};

export const workloads = Object.keys(cases);

export async function setup(params, ctx) {
  const [name, options, repetitions = 1] = cases[params.task];
  const url = new URL(name + ".mjs", import.meta.url);
  url.search = new URL(import.meta.url).search;
  ctx.workload = await import(url.href);
  ctx.repetitions = repetitions;
  ctx.params = { ...params, ...options };
  await ctx.workload.setup(ctx.params, ctx);
}

export function run(n, ctx) {
  if (document.hidden) throw new Error("Hidden editor");
  return ctx.workload.run(n * ctx.repetitions, ctx);
}

export const teardown = (ctx) => ctx.workload.teardown?.(ctx);
