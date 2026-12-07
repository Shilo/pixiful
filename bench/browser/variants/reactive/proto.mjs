// The in-house prototype from 02-ui-update-model.md (effects queue and flush in a microtask;
// flush() is called directly so the cost is measured synchronously).
import { defineReactiveVariant } from "./_shape.mjs";
import { signal, effect, flush } from "./_proto-reactive.mjs";

export const meta = { description: "In-house signals prototype: set + flush" };
export const { setup, run, sync } = defineReactiveVariant({
  build(deps, affected, sink) {
    const sigs = Array.from({ length: affected === "all" ? 1 : deps }, () => signal(0));
    for (let i = 0; i < deps; i++) {
      const s = sigs[affected === "all" ? 0 : i];
      effect(() => {
        const text = `v${s()}`;
        if (sink[i] !== text) sink[i] = text;
      });
    }
    return { write(v) { sigs[0].set(v); flush(); } };
  },
});
