// L1 standalone app cold start (empty cache, reference network) to the first pencil input.
// Method and results: docs/research/stack-refactor/13-load-paths.md. Needs npm run build:app (the
// variant loads /dist-app/index.html unless its name carries ?app=<url>). Before/after:
//   --variants "load/app-cold?app=/bench/browser/builds/before-app/index.html,load/app-cold"
export default {
  description: "L1 standalone app cold start (empty cache, reference network) to first pencil input",
  variants: ["load/app-cold?app=/bench/browser/builds/before-app/index.html", "load/app-cold"],
  params: {},
  network: "reference",
  iterations: 1,
  trials: 3,
  warmup: 1,
  rounds: 10,
  viewport: "1280x800",
};
