# ADR-0007: Encode GIFs on the main thread (for now)

Status: accepted, 2026-11-22 — overrules the engineering lead's recommendation

**Problem.** GIF export must not freeze the UI.

**Alternatives.** (a) Lazy worker from day one (engineering lead's recommendation, citing gifenc's reports of seconds for 150 frames at 1024²); (b) main-thread encoder, measured.

**Evidence.** Our encoder, Playwright 2026-11-22: 64×64×24 frames 6–7 ms; 256×256×60 frames 70 ms (Chromium) / 89 ms (Firefox) / 107 ms (WebKit). Workers in a library need asset-URL handling that breaks in some host bundlers and CSP setups.

**Decision.** (b). Typical pixel-art exports finish in one or a few frames; exports are user-initiated, so a sub-200 ms pause is acceptable.

**Revisit when** a supported workload exceeds 200 ms (e.g. 512²×100 frames): move `documentToGif` into a module worker created from `new URL(..., import.meta.url)`, with the main-thread path as fallback.
