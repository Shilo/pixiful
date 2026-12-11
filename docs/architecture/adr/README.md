# Architecture decision records

| ADR | Decision |
|---|---|
| [0001](0001-typescript-zero-runtime-dependencies.md) | Strict TypeScript, zero runtime dependencies |
| [0002](0002-vanilla-custom-element-ui.md) | Vanilla custom element + Shadow DOM, no UI framework |
| [0003](0003-canvas2d-rendering.md) | Canvas 2D, JS compositor, integer device-pixel zoom |
| [0004](0004-workspace-layout.md) | Canvas-first workspace with contextual bars |
| [0005](0005-undo-tiled-patches.md) | Undo as tiled before/after patches with a byte budget |
| [0006](0006-lazy-loading-and-host-persistence.md) | Side-effect-free entry, explicit registration, host-owned persistence |
| [0007](0007-gif-on-main-thread.md) | GIF encoding on the main thread until measured otherwise |
| [0008](0008-studio-redesign.md) | "Studio" redesign: Apple-style canvas-first floating controls (supersedes ADR-0004's visual layout) |
| [0009](0009-render-backends.md) | Render backends: WebGL 2 by default, Canvas 2D fallback, WebGPU by name only (supersedes ADR-0003's display parts) |
| [0010](0010-standalone-drawing-recovery.md) | Independent standalone drafts and guarded drawing replacement |

Each record states problem, alternatives, evidence, trade-offs, decision and revisit conditions.
