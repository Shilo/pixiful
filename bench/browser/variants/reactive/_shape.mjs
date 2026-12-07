// Reactive-core microbenchmark (docs/research/stack-refactor/06-ui-benchmarks.md, section "Reactive core").
// One iteration = one state write plus the flush of everything that depends on it.
// Params:
//   deps      number of dependents (bindings): 1, 10, 100
//   affected  "all": every dependent reads the written value (worst case for signals)
//             "one": each dependent reads its own value and only one changes (the common UI case)
// Each dependent derives a string from its input and writes it to a plain object slot only when it
// changed, like a binding that writes textContent. No DOM, so only the update machinery is timed.
// An adapter supplies: build(deps, affected, sink) -> { write(v) } where write applies the new value
// and returns once every dependent has run.

export function defineReactiveVariant(adapter) {
  return {
    setup(params, ctx) {
      const deps = Number(params.deps ?? 10);
      const affected = params.affected ?? "all";
      ctx.state.sink = new Array(deps).fill("");
      ctx.state.h = adapter.build(deps, affected, ctx.state.sink);
      ctx.state.v = 0;
      ctx.state.deps = deps;
      ctx.state.affected = affected;
    },
    run(n, ctx) {
      const s = ctx.state;
      for (let i = 0; i < n; i++) s.h.write(++s.v);
    },
    sync(ctx) {
      // Keep the work observable and check that the update ran.
      const s = ctx.state;
      const want = s.affected === "all" ? `v${s.v}` : `v${s.v}`;
      if (s.sink[0] !== want) throw new Error(`stale binding: ${s.sink[0]} != ${want}`);
    },
  };
}
