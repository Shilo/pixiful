# ADR-0001: Strict TypeScript, zero runtime dependencies

Status: accepted, 2026-11-22

**Problem.** The engine and public API are expensive to change later and must be easy to embed anywhere.

**Alternatives.** (a) Strict TypeScript with declarations; (b) JavaScript with JSDoc + `checkJs`; (c) TypeScript plus helper libraries (state, colour, GIF, UI).

**Evidence.** The engine is typed-array arithmetic where types catch real bugs (`noUncheckedIndexedAccess` flagged every unchecked buffer read). A clean `tsc --noEmit` with `skipLibCheck: false` in the TypeScript example proves the emitted declarations are consumable. Everything we needed (GIF89a, LZW, median cut, Bresenham, Zingl ellipse, scanline fill, project codec) fit in ≈11 KB gzip of our own code.

**Trade-offs.** Writing our own GIF encoder costs tests (a reference decoder in `test/unit/gif-decoder.ts` round-trips every pixel, including dictionary resets and >256-colour quantisation) but removes supply-chain and licence surface for integrators.

**Decision.** (a) with no runtime dependencies. Dev tooling only: TypeScript 7, Vite 8, Vitest 5, Playwright.

**Revisit when** a feature needs a codec we cannot test exhaustively (e.g. APNG/WebP animation, `.aseprite` import) — prefer a small MIT dependency behind a lazy import.
