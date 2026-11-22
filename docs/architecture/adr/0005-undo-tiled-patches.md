# ADR-0005: Undo history as tiled before/after patches with a byte budget

Status: accepted, 2026-11-22

**Problem.** Reliable undo for long sessions on large documents without unbounded memory.

**Alternatives.** Full document snapshots; per-cel snapshots; one dirty bounding rectangle per stroke; touched tiles; replaying commands from a base state.

**Evidence.** Node benchmark (engineering lead, `bench/history-bench.mjs`): 500 strokes × 4 layers retained 524 MB (256²) / 8.4 GB (1024²) as full snapshots vs 1.28 MB as dirty rectangles. The engineering lead showed that a single bounding rectangle still fails for sparse strokes (a 1024 px diagonal = 8 MB); 32×32 tiles reduce it to ≈260 KB (unit test). Browser: 500 strokes on 512²×4 retain 4.4 MB; undo of a long 1024² stroke 0.2 ms.

**Decision.** `CelEdit` snapshots the cel at stroke start (one 4 MB copy for 1024², ≈1 ms), tracks touched 32×32 tiles, stores only changed tiles, records nothing for no-ops. Structural commands keep references to removed cels. History is capped by bytes (default 128 MB) and by 2,000 entries; the oldest entries are evicted first.

**Revisit when** profiles show the stroke-start snapshot hurting latency on 2048²+ documents (switch to copy-on-first-touch per tile).
