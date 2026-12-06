#!/usr/bin/env node
// Memory per signal and per signal+effect binding for the reactive-core candidates (V8 in Node,
// heapUsed after forced GC; 20,000 objects, median of 5 runs). Run: node --expose-gc bench/browser/reactive-memory.mjs
// The memo-key row is today's per-region cost: a last-key string and a closure per region.
import * as proto from "./variants/reactive/_proto-reactive.mjs";
import * as preact from "../../node_modules/@preact/signals-core/dist/signals-core.mjs";

if (typeof gc !== "function") throw new Error("Run with node --expose-gc");
const N = 20_000;
const sink = new Array(N).fill("");
const impls = {
  "memo-key (closure + last key)": {
    signal: () => ({ v: 0 }),
    bind: (i) => {
      const st = { v: 0, last: "" };
      return { st, fn: () => { const k = JSON.stringify([st.v, i]); if (k !== st.last) { st.last = k; sink[i] = `v${st.v}`; } } };
    },
  },
  "in-house prototype": {
    signal: () => proto.signal(0),
    bind: (i) => { const s = proto.signal(0); proto.effect(() => { sink[i] = `v${s()}`; }); return s; },
  },
  "@preact/signals-core": {
    signal: () => preact.signal(0),
    bind: (i) => { const s = preact.signal(0); preact.effect(() => { sink[i] = `v${s.value}`; }); return s; },
  },
};
const measure = (make) => {
  const xs = [];
  for (let r = 0; r < 5; r++) {
    gc(); gc();
    const h0 = process.memoryUsage().heapUsed;
    const keep = Array.from({ length: N }, (_, i) => make(i));
    for (let i = 0; i < N; i++) if (keep[i] && keep[i].fn) keep[i].fn();
    gc(); gc();
    xs.push((process.memoryUsage().heapUsed - h0) / N);
    keep.length = 0;
  }
  return xs.sort((a, b) => a - b)[2];
};
console.log("| Implementation | Bytes per signal | Bytes per signal + effect (binding) |\n|---|---:|---:|");
for (const [name, impl] of Object.entries(impls)) console.log(`| ${name} | ${measure(impl.signal).toFixed(0)} | ${measure(impl.bind).toFixed(0)} |`);
console.log(`\nNode ${process.version}, N = ${N}; includes the holder array slot (8 bytes) and, for bindings, the output string.`);
