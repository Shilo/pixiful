# Product

<!-- impeccable:product-schema 1 -->

> Every fact below is inferred from the written project handoff (2026-11-22). The owner instructed the team to work autonomously and not ask questions, so no interview round was held. Items marked _(inferred)_ are interpretations rather than quotes.

## Platform

web

## Stack

delegated: the handoff leaves stack selection to the team, requiring evidence-backed justification. Decision recorded in `docs/architecture/adr/`.

## Users

1. **Pixel artists and hobbyists** who open the standalone editor in a browser to make sprites, icons, tiles and short loops. Many are beginners who have never used a pixel editor; some are experienced Aseprite users who expect familiar shortcuts.
2. **Web developers** who install the package (from GitHub) so their own users can edit an image inside the developer's application (avatar editors, game-asset tools, CMS image fields, classroom tools) without a backend or account.

## Product Purpose

An exceptionally intuitive, lightweight, fast pixel-art editor that works on its own and embeds into virtually any web application. Success: a newcomer draws within seconds without instructions; a developer opens, edits and saves an image with a few lines of code; the artwork, not the software, holds attention.

## Positioning

Same editing engine everywhere: one framework-free package that is simultaneously a complete standalone editor and a lazy-loaded, host-persisted embeddable component. Simplicity-first with progressive discovery, instead of exposing every tool at once like desktop editors, and without a hosted service like most embeddable image SDKs.

## Operating Context

- Long, focused drawing sessions on desktop with mouse or pen; keyboard shortcuts in the Aseprite tradition matter to experienced users. Tablet/touch is secondary but should not break _(inferred)_.
- Embedded inside other people's pages, often in a modal or panel of arbitrary size, styled by a host the editor does not control.
- Documents are small (16×16 to 512×512 typical; up to ~2048² must stay usable) with a handful of layers and frames.
- Hosting: static GitHub Pages under a repository subpath. No server, no account.

## Capabilities and Constraints

- Essential tools: pencil, eraser, eyedropper, fill, line, rectangle, ellipse, selection, move. Layers, palette, undo/redo, PNG/JPEG/WebP import, PNG export, clipboard, native project file, basic animation (frames, playback, onion skin, GIF and spritesheet export), keyboard shortcuts.
- Deliberately excluded for now: filters, effects, vector editing, plugins, collaboration, accounts, cloud storage.
- MIT licensed; no incompatible third-party code. Git-local until publication is separately authorized.
- Product name: **Pixiful** (owner, 2026-12-03; working name until trademark clearance). The old codename "pixeldoll" must not appear in branding. See [naming](docs/project/naming.md).

## Brand Commitments

- **Tagline and description** (updated December 12, 2026). The README, GitHub About and `package.json` share this wording. **Full of pixels, not tools.** A high-performance, minimalistic pixel art editor for the browser. Draw and animate with just the controls you need. Embed it in any web app as a web component. The reasoning and the GitHub topics are in [naming](docs/project/naming.md) §6.
- The [First pixel mark and wordmark](docs/brand/README.md) pair an apricot pixel with a blue stepped P. Feature names follow [naming](docs/project/naming.md) §4; controls never carry the product name.
- **Owner-pinned direction (2026-11-22, iteration 2, the owner's words):** the iteration-1 "weaving draft" theme was rejected as "not professional, not modern, not minimalistic, not intuitive, not pretty". The UI must take heavy inspiration from mature theme systems and companies — Apple first (Mac and iPad pro/creative editors that are powerful yet intuitive and very pretty), iOS/Android/Google secondarily. "Minimalistic" means simplicity first and fewer controls with the focus on the canvas, while the controls themselves are extremely pretty, professional and modern — not boring or ugly. This supersedes the earlier "not to be imitated visually" note: Apple-grade platform conventions (system materials, typography, controls) are the target; Apple assets (SF Symbols, SF Pro files, trademarks) are still never shipped.
- **Owner direction for iteration 6 (2026-11-30, from the review handoff):** a simplicity-first, easy-to-use editor that feels casual, friendly and self-explanatory. Nothing on screen should need a manual, and nothing should feel like a pro tool's cockpit; an experienced artist should still find it quick. The two words that matter most are **minimal** (simplicity, not fewer features: show only the few controls needed right now and reveal the rest by context) and **immersive** (the artwork is the experience; the chrome recedes; motion, feedback, empty states, first run and theme make the app feel alive and inviting). The "Studio" look became open to challenge; the quality bar did not move: modern, pretty, professional craft. Removing a capability outright needs the owner's approval.
- Avoid generic SaaS/dashboard aesthetics: excessive cards, gradients, glassmorphism, fashionable shadows, bright accents without purpose.

## Evidence on Hand

None. No users, testimonials, benchmarks or artwork exist yet. Sample artwork shown in screenshots or demos is authored by the team and must be labelled as sample content.

## Product Principles

1. **The artwork is the interface.** Every visible control must justify the canvas space it takes.
2. **Progressive discovery.** Show the essential few; reveal the rest when context makes it relevant. A feature that clutters gets a quieter home; it is not deleted.
3. **Instant and exact.** Every pixel lands where the pointer is, immediately; nothing blurs, nothing lags.
4. **A guest in someone else's app.** Embedding is a first-class product, not a retrofit: small, isolated, host-owned data.
5. **Fewer, better.** Prefer omitting a feature to adding one that complicates the essential workflow.
6. **Plain words.** Every label, hint and message uses everyday language and explains itself. A technical term may follow a plain one; it never leads.

## Accessibility & Inclusion

Keyboard operable, visible focus, WCAG AA contrast for UI chrome, accessible names on icon controls, reduced-motion support, touch targets of at least 32px in the standalone UI _(inferred)_.
