// @preact/signals-core (devDependency, bench reference only): effects run synchronously after a write.
import { defineReactiveVariant } from "./_shape.mjs";
import { signal, effect } from "/node_modules/@preact/signals-core/dist/signals-core.mjs";

export const meta = { description: "@preact/signals-core: value write (sync effects)" };
export const { setup, run, sync } = defineReactiveVariant({
  build(deps, affected, sink) {
    const sigs = Array.from({ length: affected === "all" ? 1 : deps }, () => signal(0));
    for (let i = 0; i < deps; i++) {
      const s = sigs[affected === "all" ? 0 : i];
      effect(() => {
        const text = `v${s.value}`;
        if (sink[i] !== text) sink[i] = text;
      });
    }
    return { write(v) { sigs[0].value = v; } };
  },
});
