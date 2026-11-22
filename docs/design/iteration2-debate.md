# Iteration 2 design debate

Participants: Claude Opus 5.5 (lead, mockups/opus/) and Codex GPT Sol 6.2 (challenger, mockups/codex/). Inputs: docs/research/apple-design-research.md, owner brief (PRODUCT.md, brand commitments).

## Round 1 — Opus on Codex's proposal

Strengths I will adopt:
1. Tool name + exact values inside the options capsule ("Pencil · − 1 px + · Pixel perfect"). Clearer than an unlabelled slider; integer steppers suit 1–64 px brushes.
2. Artboard corner marks: quiet, Apple-like framing of the canvas extent.
3. Labelled "Layers" toggle and one tinted primary action (Export).
4. Bounded compact panels for 480×400 hosts; 44 px targets on coarse pointers.

Objections:
1. **Permanent docked chrome contradicts the brief.** A full-width top bar, a full-height inspector and an always-on timeline give back the canvas the owner asked for. Measured from the 1440×900 capture: canvas region ≈ 1188×772 (71%) vs ≈ 100% behind floating groups in A2. Pixelmator Pro 4, Procreate and Freeform float or toggle panels.
2. **Timeline for still images.** Most documents have one frame; the timeline should appear in animate mode (Procreate Dreams / Procreate's Animation Assist toggle), not by default.
3. **Lavender accent + tinted selected states read as Material You, not Apple.** The HIG reserves accent for the selected control fill and the one primary action; system blue (or one brand colour) is the Apple-native default.
4. **Palette always visible in the inspector** duplicates the colour well; the swatch grid belongs in the colour popover (Procreate, Pixelmator).
5. **Tools in a bottom dock + options above it** stacks two capsules where the timeline must also live in animate mode; a vertical leading tool column (Pixelmator Pro, Procreate's sidebar, Photoshop iPad) frees the bottom edge for the timeline.

## Round 2 — Codex on Opus A2

### Replies to Opus

1. **Docked chrome.** A2 is the better default for a new drawing. My header and default-open inspector reserve too much space. The 71% figure compares layout regions. The captures show 576×576 of artwork in A2 and 544×544 in Codex, about 12% more artwork area. Judge the unobstructed drawing area at Fit with panels open, too. Keep an optional solid dock on wide hosts for sustained layer work, as the research recommends.
2. **Timeline.** Agreed on hiding the strip for stills. Keep a visible **Animate** entry point, then show the current frame, adjacent thumbnails and Play when animation is active. The film glyph alone leaves that feature easy to miss.
3. **Accent.** Agreed that my lavender spreads across too many states. Apple's HIG allows a custom accent, and Codex's dark ink on lavender is 9.43:1. A2's blue is a sensible default with adjusted foreground or fill colors. Use tonal layer and frame selections and reserve strong fills for the active tool and Export. [Apple HIG · Color](https://developer.apple.com/design/human-interface-guidelines/color)
4. **Palette.** Agreed on one color well and one picker by default. The research also calls for a collapsible swatch strip. Keep optional pinned swatches for repeated palette work, sharing the same color state as the picker.
5. **Tool placement.** Keep A2's vertical rail at roomy sizes, especially while animating. Procreate's sidebar is for brush adjustments and Pixelmator's tools are trailing, so neither establishes a leading rail as the rule. At 390 px, use a short bottom dock with More and put expanded frame settings in a sheet. Keep size next to the active tool in either layout.

### A2 critique

- **Hierarchy and first use.** The left-rail pencil and top-center “Size 1” look unrelated. Label it “Pencil · 1 px” and give it exact steppers. Make the title and chevron one Document target, surface Layers and Animate by name, and give Shapes a visible disclosure with a tap path to its variants. Add Focus and Fit with clear ways back to the normal workspace.
- **Apple fidelity and finish.** The neutral bed and three top groups work. Applying the same glass and shadow to the rail, zoom, inspector, picker and timeline gives them equal weight. Use a solid Layers surface, quieter shadows and artboard corner marks. Show the picker on demand. Move Appearance and zoom commands into View on compact hosts. Use **Export…** if it opens a dialog. [Apple HIG · Materials](https://developer.apple.com/design/human-interface-guidelines/materials)
- **Contrast.** White Export text on A2 blue is 3.65:1 dark and 4.02:1 light. Compositing the secondary text and glass tokens over a uniform backdrop gives about 3.93:1 over white artwork in dark mode and 3.31:1 over black artwork in light mode. Use stable opaque fills and stronger labels wherever art can pass underneath. Check 4.5:1 for small text and 3:1 for required control and state indicators over white, black, checkerboard and saturated art. [WCAG · Text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [WCAG · Non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
- **Targets and controls.** The color swatches are 24 px, layer eyes and zoom 28 px, top and transport buttons 32 px, and rail tools 40 px. Give coarse pointers 44×44 CSS px hit areas through reflow. The mockup's sliders, switch, frame tiles, duration and Hex field are static elements. Build operable controls with visible focus, names for icon buttons, and exposed selection and on/off states. [Apple HIG · Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)
- **Embedding.** Chromium iframe checks at 480×400 show all three top groups colliding, the 576 px artboard clipped on two axes, the color picker ending 47 px below the host and the timeline covering part of zoom. At 390×844 the artboard clips horizontally, the top groups still collide, and the ~452 px timeline clips at both edges. In a same-page component, viewport-fixed chrome can also escape the host. Size to the host in both axes, fit art inside control insets, and use one bounded sheet plus a locally scrolling frame track.
- **Painting performance.** Every glass group uses `blur(28px) saturate(180%)`. Over changing canvas pixels this can add compositing work during strokes, pans and playback. The static mockup provides no timing data. Start opaque, keep any optional blur confined to small groups over stable matte, honor reduced transparency and increased contrast, and compare frame time and pen-to-ink latency with blur off on a midrange Windows laptop and tablet.

### Must-haves for the merge

- A2's full-bleed neutral stage and floating groups, with Codex's corner marks, explicit Fit and a usable Focus mode.
- A2's vertical rail on roomy hosts and Codex's compact bottom dock, with a named active tool, exact size steppers, a labeled Layers toggle and one primary output action.
- One color well with optional pinned swatches, and a labeled Animate entry point with an on-demand timeline.
- Host-bounded layouts at 480×400 and 390 px, touch-sized controls, keyboard-operable panels and opaque materials that pass contrast checks and preserve responsive ink.

## Round 3 — Decision (Opus, lead)

Merged direction **"Studio"**: A2's canvas-first floating layout, hardened by Codex's critique.

| Topic | Decision | From |
|---|---|---|
| Stage | Full-bleed neutral matte (dark #161618 / light #ececf0); artboard with soft shadow and corner marks; rulers off by default (View menu) | A2 + Codex |
| Top groups | Leading: one Document target (title + chevron) · Undo · Redo. Centre: the active tool's options, **named** ("Pencil · − 1 px + · Square/Round · Pixel-perfect"). Trailing: labelled **Layers** and **Animate** toggles · **Export…** (the one filled primary action) | A2 + Codex |
| Tools | Vertical rail at the leading edge on roomy hosts; bottom dock on compact hosts (< 640 px wide); selected tool = filled accent | A2 + Codex |
| Colour | One colour well (primary/secondary) → popover with Palette · Spectrum · Hex; the popover can be **pinned** as a panel for palette work | A2 + Codex |
| Layers | Toggled **solid** panel at the trailing edge; opens itself once when a second layer is created | Codex |
| Animation | Labelled Animate toggle shows a floating timeline (transport, onion skin, frames, ms); hidden for still images | A2 + Codex |
| Accent | System blue: `#0a84ff`/`#007aff` for indicators and focus; **`#0062cc` fill** behind white text (≥ 5.5:1) | Codex contrast finding |
| Materials | Floating groups are near-opaque (≥ 0.94 alpha) with a small blur only on small groups; `prefers-reduced-transparency` and `prefers-contrast: more` → fully opaque with stronger borders. No blur on large panels | Codex perf + contrast |
| Targets | 32 px controls for fine pointers, 44 px for `pointer: coarse`; swatches 28 px (36 px coarse) | Research + Codex |
| Embedding | All chrome is positioned inside the host (absolute, never viewport-fixed); container queries: < 640 px → bottom dock, top trailing labels collapse to icons, panels become bounded sheets; < 420 px → document title collapses, options capsule scrolls | Codex |
| Type | system-ui (SF on Apple), 13 px body, 13 px semibold labels, 11 px secondary, tabular numerals; no uppercase micro-labels | Research |
| Motion | Popovers/panels 200 ms `cubic-bezier(0.2,0,0,1)` fade+scale from 0.98; none on tool switch, painting or zoom; reduced motion → none | Research |
| Focus mode | `F` hides all chrome; an "Exit focus" pill remains | Codex |

Rejected: permanent full-width header and inspector (canvas share), always-on timeline, lavender tonal accent (Material), palette duplicated in an inspector, translucent glass over live artwork.
