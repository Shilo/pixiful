// L7 standalone app autosave (IndexedDB) of a 3840x2160 project: click -> committed record, and the
// longest frame gap (input blocked) meanwhile. Needs npm run build:app.
// Method and results: docs/research/stack-refactor/13-load-paths.md.
export default {
  description: "L7 app autosave of a 4K project: latency and longest blocked frame",
  variants: ["load/autosave?app=/bench/browser/builds/before-app/index.html", "load/autosave"],
  params: { res: [2160], layers: [1], metric: ["latency", "gap"] },
  unthrottledSetup: true,
  iterations: 1,
  trials: 3,
  warmup: 1,
  rounds: 5,
  viewport: "1440x900",
};
