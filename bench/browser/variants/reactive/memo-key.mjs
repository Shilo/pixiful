// Today's model, hand-written: every state event runs one render() over all regions; each region
// builds a memo key (JSON.stringify of its inputs, like lastOptionsKey) and rewrites only on a change.
import { defineReactiveVariant } from "./_shape.mjs";

export const meta = { description: "Event + full render with per-region JSON memo keys" };
export const { setup, run, sync } = defineReactiveVariant({
  build(deps, affected, sink) {
    const state = { values: new Array(affected === "all" ? 1 : deps).fill(0) };
    const last = new Array(deps).fill("");
    const listeners = [];
    const on = (fn) => listeners.push(fn);
    const emit = () => { for (const fn of listeners) fn(); };
    on(() => {
      for (let i = 0; i < deps; i++) {
        const input = state.values[affected === "all" ? 0 : i];
        const key = JSON.stringify([input, i]);
        if (key === last[i]) continue;
        last[i] = key;
        const text = `v${input}`;
        if (sink[i] !== text) sink[i] = text;
      }
    });
    emit();
    return { write(v) { state.values[0] = v; emit(); } };
  },
});
