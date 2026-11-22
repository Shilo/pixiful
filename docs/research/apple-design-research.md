# Apple-led design research for iteration 2

Status: research input for the iteration-2 UI redesign. Accessed 2026-11-22 unless noted otherwise.
Scope: what Apple currently ships and recommends for powerful, simple creative and editor software on Mac and iPad, what the best canvas-first apps do, what Material 3 adds, and how to turn all of it into CSS we can implement in a Shadow-DOM web component.

How to read the numbers: each value is tagged.

- **[HIG]** Published by Apple in the Human Interface Guidelines or developer documentation.
- **[M3]** Published by Google in Material 3 design tokens.
- **[measured]** Measured by us (file sizes, licence files).
- **[approx]** Our CSS approximation of a native effect. Apple does not publish pixel recipes for Liquid Glass, toolbar heights or blur radii. These values are a starting point to tune by eye, not Apple specifications.

No Apple images, symbols or fonts are copied into this repository.

---

## 1. Where Apple's design system is right now (late 2026)

- **Liquid Glass is the current material system.** It was introduced at WWDC25 (June 2025) across iOS/iPadOS/macOS 26. The HIG Materials page (last changed 2025-09-09) defines two material families:
  - **Liquid Glass**, a functional layer for controls and navigation that floats above content.
  - **Standard materials** (ultra-thin, thin, regular, thick), used inside the content layer. [HIG]
- **The HIG rules that matter most for us:**
  - Don't use Liquid Glass in the content layer.
  - Use Liquid Glass effects sparingly.
  - Use the clear variant only over visually rich backgrounds. If the content underneath is bright, add a dark dimming layer at about 35% opacity.
  - Use the regular variant for anything text-heavy, such as sidebars, popovers and alerts. [HIG]
  - Sliders and toggles in the content layer may take on glass only while they are being dragged or pressed. [HIG]
- **macOS 27 "Golden Gate" (announced WWDC 2026, shipping this autumn) tones Liquid Glass down.** MacRumors reports these changes:
  - a system-wide transparency slider that runs from clearer to more opaque and tinted
  - stronger diffusion of complex content behind glass
  - darkened edges and brighter specular highlights for layer separation
  - uniform toolbars across apps
  - less dramatically rounded window corners, with one radius shared by all windows
  - sidebars that no longer float: they run edge to edge without the Tahoe shadow, and their icons are coloured again

  **Our takeaway: aim for Golden Gate, not peak Tahoe.** That means frosted and fairly opaque glass, a crisp edge, little distortion, moderate radii, and docked rather than floating sidebars on desktop.
- **Apple's own pixel editor has adopted it.** Pixelmator Pro 4.0, part of Apple Creator Studio (January 2026), describes its workspace as "fully optimised for Liquid Glass". The material "dynamically reflects the canvas when you pan or zoom" and "extends across tool options, navigation and menus". [Apple release notes]
- **Logic Pro's Creator Studio update is darker.** It moved to black and dark grey instead of lighter grey, which MacStories called "far more in line with modern professional apps". This supports a neutral, near-black dark theme rather than a tinted (indigo) one.

## 2. HIG guidance by component, translated for us

### 2.1 Toolbars [HIG Toolbars, updated 2025-12-16]
- Toolbars have three areas:
  - **Leading:** back / sidebar toggle, the title, and a **document menu** (Duplicate, Rename, Export...).
  - **Centre:** common controls, which are customisable and collapse into a system overflow menu as the window narrows.
  - **Trailing:** items that must always stay visible, inspector toggles, the More menu, and **one** primary action.
- Aim for **at most three groups**. Group by function and frequency.
- **Prefer symbols over text.** Use text only where a symbol is unclear, such as "Edit". Never put a text button directly next to a symbol button in the same group, because it reads as one control.
- **Symbols have no borders.** The group's container is the visual boundary, and the system supplies hover and selection states.
- **One prominent (tinted) primary action, on the trailing side.** Apply accent colour to the button background, not to the glyphs. "Refrain from adding color to the background of multiple controls." [HIG Color]
- **Reduce toolbar backgrounds and tinted controls.** Separate the bar from the content with a scroll-edge effect rather than a solid strip. If the content is colourful (it is: pixel art), keep toolbar labels monochrome.
- **Corner radii of custom items must be concentric with the bar.**
- **Consider temporarily hiding toolbars for a distraction-free mode,** and provide a reliable way to restore them.
- **Title:** under 15 characters. Never use the app name as the title.
- **macOS:** every toolbar item must also exist as a menu command. For us that means the document menu and the shortcuts sheet.

### 2.2 Sidebars, inspectors, panels, split views
- Sidebars are for navigation. Tool settings belong in an **inspector** (trailing) or a **panel**. HIG Panels: "Prefer simple adjustment controls in a panel". HUD-style panels must "use color sparingly" and stay "small".
- **Let people hide panes, give them several ways to reveal them, and prefer the thin divider style.** Set sensible minimum and maximum pane widths. [HIG Split views]
- **Golden Gate docks sidebars edge to edge.** On iPad, Apple still floats inset glass sidebars. For our web component: dock the panel on wide hosts and float it inset on touch/narrow hosts (see section 6).

### 2.3 Popovers [HIG Popovers]
- Show a small amount of information or functionality.
- One popover at a time; never stack a view over a popover.
- Close one popover and open another with a single click.
- Save automatically when a popover closes.
- Don't make it too big, and animate size changes smoothly.
- Don't use a popover on compact (phone-width) layouts. Use a sheet instead.

### 2.4 Segmented controls [HIG]
- Use for closely related choices that affect one object or state.
- About **5 to 7 segments at most** on wide layouts, and 5 on phone width.
- Use all icons or all text, never a mix. Keep segments the same size.
- Good fit for: shape kind (line / rect / ellipse), fill / outline, mirror axis, export format.

### 2.5 Sliders [HIG]
- Consider pairing a slider with a numeric field.
- Give live feedback.
- Use tick marks when exact values matter.
- Procreate refinement worth copying: drag sideways off the slider for finer control.

### 2.6 Colour wells [HIG]
- "Consider the system-provided color picker for a familiar experience." On the web, a colour well should look like the macOS well (a rounded swatch) and open **our** popover picker. The native `<input type=color>` differs by platform and is not good enough for pixel-art palettes.

### 2.7 Buttons and hit targets [HIG Buttons, Accessibility]
- **Hit region:** at least 44x44 pt on touch.
- **Accessibility table:**

  | Platform | Default control size | Minimum control size |
  |---|---|---|
  | macOS | 28x28 pt | 20x20 pt |
  | iOS/iPadOS | 44x44 pt | 28x28 pt |

- **Every custom button needs a press state.**
- **macOS control sizes (WWDC25 "Get to know the new design system"):**
  - Mini, small and medium stay rounded rectangles, which suit dense inspectors.
  - **Large becomes a capsule.**
  - A new extra-large size uses glass for emphasis.
  - On desktop, capsules are "best used for standout actions".
- **Use style, not size, to pick out the preferred option.** Show at most one or two prominent buttons per view.
- **Append an ellipsis when a button opens another view.** For example "Export..." opens a dialog. (We use the Unicode ellipsis "…" in labels.)

### 2.8 Concentricity and radii [WWDC25 "Get to know the new design system"]
- **Three shape types:**
  - **fixed:** a constant radius
  - **capsule:** radius = half the height
  - **concentric:** radius = parent radius − padding
- Use concentric shapes with a **fallback radius** so standalone elements still look right.
- Avoid corners that look "pinched" (inner radius too big) or "flared" (inner radius too small).
- **iPad and Mac:** align concentric shapes to the window edge.

### 2.9 Typography [HIG Typography, updated 2025-12-16]
- **Default and minimum sizes:** macOS **13 pt / 10 pt**, iOS/iPadOS 17 pt / 11 pt.
- **Avoid light weights.** Use Regular, Medium, Semibold or Bold, and never Ultralight, Thin or Light at small sizes.
- **macOS built-in text styles (size / leading, weight):**

  | Style | Size | Leading | Weight |
  |---|---|---|---|
  | Large Title | 26 | 32 | Regular |
  | Title 1 | 22 | 26 | Regular |
  | Title 2 | 17 | 22 | Regular |
  | Title 3 | 15 | 20 | Regular |
  | Headline | 13 | 16 | **Bold** |
  | Body | 13 | 16 | Regular |
  | Callout | 12 | 15 | Regular |
  | Subheadline | 11 | 14 | Regular |
  | Footnote | 10 | 13 | Regular |
  | Caption 1 / 2 | 10 | 13 | Regular / Medium |

- **iPadOS Large (default) Dynamic Type:** Body 17/22, Headline 17/22 semibold, Subhead 15/20, Footnote 13/18, Caption 1 12/16, Caption 2 11/13.
- **macOS tracking (letter-spacing):** 10 pt +0.12, 11 pt +0.06, 12 pt 0, 13 pt −0.08, 15 pt −0.23, 17 pt −0.43 (points). Small text is opened up and larger text tightened. Apple never uses tiny uppercase letter-spaced labels as section headers in editors.
- **WWDC25:** typography is "bolder and left-aligned" at key moments.

### 2.10 Colour [HIG Color]
- **Liquid Glass colour:** apply colour sparingly. Reserve it for status and primary actions, and put it on the background of the prominent control, never on several controls.
- **App accent colour** customises buttons, selection highlighting and sidebar icons. On macOS the user's system accent can override it.
- **System colours (refreshed for Liquid Glass, sRGB):**
  - Blue: light 0,136,255 / dark 0,145,255 / increased contrast light 30,110,244 / dark 92,184,255
  - Red: 255,56,60 / 255,66,69
  - Yellow: 255,204,0 / 255,214,0
  - Green: 52,199,89 / 48,209,88
- **iOS grays (light / dark):**
  - Gray6: 242,242,247 / 28,28,30
  - Gray5: 229,229,234 / 44,44,46
  - Gray4: 209,209,214 / 58,58,60
  - Gray3: 199,199,204 / 72,72,74
  - Gray2: 174,174,178 / 99,99,102
  - Gray: 142,142,147 in both
- **Label hierarchy:** primary, secondary, tertiary, quaternary label. Separators come in two kinds: translucent and opaque.
- **Contrast minimums [HIG Accessibility]:** 4.5:1 for text up to 17 pt, and 3:1 for 18 pt+ or bold text.

### 2.11 Dark Mode [HIG]
- **Avoid an app-specific appearance setting; follow the system.** An embeddable component should follow `prefers-color-scheme` and let the host override it (we already do this).
- "In rare cases, consider using only a dark appearance" for immersive media apps. We may want **dark as the default** with light fully supported, as Procreate does: dark by default, with a Light Interface preference.
- **macOS:** "Include some transparency in custom component backgrounds when appropriate."

### 2.12 Pointer on iPad [HIG Pointing devices]
- **Three content effects:**
  - **Highlight:** a glass shape appears behind the hovered control in a group. This is the default for bar buttons and segmented controls.
  - **Lift:** scale up, add a shadow and a specular highlight. Use it for standalone glass controls.
  - **Hover:** a custom tint, scale or shadow.
- **Create contiguous hit regions for bar buttons.** Gaps make the highlight flicker as the pointer crosses them.
- **Avoid gratuitous pointer effects.** Let the pointer reveal auto-hidden controls.
- **Web translation:** a bar group uses a shared highlight pill that slides between buttons (no gaps between hit areas). A standalone floating button lifts on hover (`scale(1.04)` plus a stronger shadow). Gate all hover effects behind `@media (hover: hover)`.

### 2.13 Keyboard [HIG Keyboards]
- **Respect standard shortcuts and don't repurpose them:**
  - ⌘Z / ⇧⌘Z: undo / redo
  - ⌘A / ⇧⌘A: select all / deselect
  - ⌘C / ⌘V: copy / paste
  - ⌘S: save
  - ⌘, : settings
  - ⌘? : help
  - Esc / ⌘. : cancel
  - ⌘− / ⌘= : decrease / increase
  - ⇧Tab / Control-Tab: focus navigation
- **Define custom shortcuts only for frequent commands.** Use modifiers the way people expect.
- **List modifiers in Apple's order:** Control ⌃, Option ⌥, Shift ⇧, Command ⌘.
- **Single-letter tool keys** (B, E, G, I, M, V...) are an established convention in creative apps, not in the HIG. Keep them, and display ⌘ on Apple platforms and Ctrl elsewhere.

### 2.14 Motion [HIG Motion; SwiftUI docs]
- **Purposeful, brief and precise.** "Generally avoid adding motion to UI interactions that occur frequently", which for us means tool switching and painting. Motion must be optional, cancellable, and respect Reduce Motion.
- **SwiftUI's built-in springs:** `.smooth` (no bounce), `.snappy` (small bounce) and `.bouncy` (more bounce) all default to a **perceptual duration of 0.5 s** with tunable extra bounce. [Apple developer docs]
- **The UI equivalent:** popovers and panels settle in about 250 to 350 ms with no or minimal overshoot. Hover and press feedback takes about 100 to 150 ms.

### 2.15 Full screen / focus [HIG Going full screen]
- "Prioritize content by temporarily hiding toolbars and navigation controls". Keep access to essential features, and let people choose when to exit.

---

## 3. How the reference apps keep power minimal

| App | Layout | Tool options | Panels | Chrome while drawing | Notes |
|---|---|---|---|---|---|
| **Pixelmator Pro (Mac + iPad, Apple)** | Top toolbar (Layers toggle, add layer, export; customisable). **Layers sidebar** at leading edge (the toolbar's left button toggles it). **Tools sidebar on the trailing edge**, grouped by function (editing, composition, design, painting). | Selecting a tool opens a **tool pane on the right** whose title and controls match the tool. | Sidebars toggle. In v4 they are Liquid Glass reflecting the canvas. Tool groups show a small corner badge; touch-and-hold reveals the alternates. | Moderate: toolbar plus tools; layers can be hidden. Rulers, grids and guides are optional overlays, not permanent. | Liquid Glass across tool options, navigation and menus. Toolset customisable. |
| **Procreate (iPad)** | **Top-left bar:** Gallery, Actions, Adjustments, Selection, Transform (editing). **Top-right bar:** Paint, Smudge, Erase, Layers, Colour (painting). **Left sidebar:** brush size slider, Modify (eyedropper) button, opacity slider, undo/redo. | Size and opacity always live on the sidebar. Everything else is in popovers from the top bars. | Every panel is a popover anchored to its icon; one at a time. | Very little: two thin icon rows plus a slim sidebar. A **four-finger tap enters full screen** and slides all UI away. | Sidebar can be dragged vertically and mirrored for left-handers. Two-finger hold for rapid undo. Apple Pencil hover pinch changes size, slide changes opacity. Colour is a single swatch at top right. |
| **Procreate Dreams** | Stage (playback viewport) at the top, **Timeline in the bottom half**, Theater (file browser) separate. Draw mode puts the canvas first. | Same popover model as Procreate. | Timeline modes Compose / Perform / Keyframe. | Timeline is present in movie view and gone in draw mode. | Shows that animation tools appear **only when you animate**. |
| **Final Cut Pro for iPad** | Viewer at the top, browser at the top right, Magnetic Timeline at the bottom. **Inspector opened from a button in the lower-left corner.** | Inspector holds the clip's format, transform, audio and effects. | Jog wheel is a collapsible on-screen dial that can be moved to either edge. | Viewer-dominant. | Precision control as a compact, movable widget rather than a permanent panel. |
| **Logic Pro (Creator Studio)** | Unified browser moved to the left; Liquid Glass makeover. | n/a | n/a | n/a | **Black and dark-grey palette** replaced lighter grey. |
| **Keynote / Pages (Mac)** | Toolbar on top. A **single trailing inspector sidebar** with Format / Animate / Document, chosen from the toolbar. | Tabs at the top of the inspector, then Style buttons. | One inspector, its contents change with the selection. | Inspector hideable. | Model for a **context-driven inspector** instead of many panels. |
| **Photos edit (Mac)** | Edit mode swaps the toolbar for Adjust / Filters / Crop. | Adjustments are a trailing list of collapsible slider groups. | Mode-based. | Photo-dominant. | Shows that a **mode switch replaces chrome** instead of stacking it. |
| **Preview Markup (Mac)** | A secondary Markup toolbar toggled by ⇧⌘A. | Shape style, border colour and fill colour are popover buttons in the markup bar. | None. | One thin bar. | A minimal toolset is enough for most annotation. |
| **Freeform (iPad)** | HIG toolbar anatomy diagram: leading (back, title, document menu), centre (insert tools), trailing (share, more). | Selecting an object shows a **contextual floating format bar** near it. | Popovers. | Canvas-first; infinite board. | Apple's reference for "toolbar anatomy on iPad". |
| **Affinity (Canva), iPad, Nov 2026** | Unified app with **Studios** (Sketch, Vector, Pixel, Layout) you can switch inside one document. Touch-first redesign "from scratch". | Press describes tools placed within reach of the hand and clutter stripped back (we could not verify exact panel placement; canva.com returned 403). | Studio switching shows only the relevant tools. | n/a | Mode/studio switching is another way to hide power until it is needed. |

**What these apps share:**
1. The canvas fills the window, and controls float or dock at the edges.
2. Tools sit in one compact column or row, and their options appear only for the active tool.
3. Layers and other heavy panels are **toggled**, closed by default on small screens.
4. Colour is **one swatch** that opens a rich popover.
5. Size and opacity (the two most-used parameters) are always one gesture away.
6. Animation UI appears only in animation mode.
7. A full-screen or hide-UI gesture exists.
8. Everything is monochrome except the artwork and one accent.

---

## 4. Material 3 (secondary reference): borrow and skip

Token values from Google's `material-components/material-web` repository, `tokens/versions/latest/sass` [M3].

**Borrow:**
- **State layers.** An overlay of the content colour at fixed opacity:
  - hover **8%**
  - focus **10%**
  - pressed **10%**
  - dragged **16%**
  - disabled content **38%**

  Implement with `::before { background: currentColor; opacity: var(--state) }`. This gives consistent hover and press states on any surface and in either theme, and is close to how Apple's monochrome glass buttons behave.
- **Tonal surface ladder instead of shadows for in-panel hierarchy.** Use a surface → container-low → container → container-high scale for nesting (panel, row, selected row). Keep shadows only for things that float.
- **Motion tokens for CSS:**
  - standard easing `cubic-bezier(0.2, 0, 0, 1)`
  - emphasized-decelerate `cubic-bezier(0.05, 0.7, 0.1, 1)`
  - emphasized-accelerate `cubic-bezier(0.3, 0, 0.8, 0.15)`
  - durations: short 50 to 200 ms, medium 250 to 400 ms
  - spatial springs: damping 0.9, stiffness 1400 (fast) / 700 (default) / 300 (slow)
  - effects springs: damping 1.0, stiffness 3800 / 1600 / 800
- **Shape scale as a sanity check:** 4 / 8 / 12 / 16 / 20 / 28 / 32 / 48 px, plus full.

**Skip:**
- Dynamic-colour tinting of the whole UI from a seed colour. It fights with the artwork, and pixel artists need neutral chrome.
- Expressive shape morphing and the 35 decorative shapes.
- Large 56 px FABs.
- Bouncy expressive springs on frequent actions.
- Oversized pill everything.
- Ripple effects.

---

## 5. Icons and fonts: licensing and payload

### 5.1 Do not use SF Symbols
- The HIG says to understand SF Symbols' terms and conditions, including the "prohibition against using symbols — or images that are confusingly similar — in app icons, logos, or any other trademarked use". Apple's forum consensus is that the symbols are provided under the Xcode/Apple SDK agreements for apps on Apple platforms. We found no official grant for web or cross-platform use.
- **SF Symbols cannot be redistributed in an MIT web library.** Also avoid drawing near-copies of them.

### 5.2 Permissive icon sets (licence files verified 2026-11-22 via the GitHub API and the raw LICENSE files)

| Set | Licence | MIT-compatible redistribution | Style fit to Apple "regular" weight |
|---|---|---|---|
| **Lucide** | **ISC**; Feather-derived icons also MIT (both texts in LICENSE) | Yes; keep the notice | 24 grid, 2 px stroke by default (set 1.5 to 1.75), round caps. Closest overall to SF line geometry. ~450 B per SVG [measured] |
| **Phosphor** (`phosphor-icons/core`) | MIT | Yes | Six weights (thin to fill, plus duotone); "regular" ≈ 1.5 px at 24. Good for filled selected states. |
| **Tabler** | MIT | Yes | 24 grid, 2 px stroke default, adjustable. Very large set. |
| **Iconoir** | MIT | Yes | 1.5 px stroke default; slightly geometric. |
| **Heroicons** | MIT | Yes | Small set; outline 1.5 px. |
| **Fluent UI System Icons** | MIT | Yes | Regular and filled pairs, similar in spirit to SF regular and fill. |
| Material Symbols | Apache-2.0 | Yes, but Apache adds NOTICE duties | Visually Google; skip for an Apple-led look. |
| ~~Remix Icon~~ | **Custom "Remix Icon License v1.0" (Jan 2026)**, no longer a standard OSI licence | Avoid | n/a |

**Recommendation:**
- Ship **inline, tree-shaken SVGs** for about 25 to 30 glyphs (a few KB in total). Don't depend on a runtime icon package.
- Start from **Lucide** geometry (ISC notice in `THIRD_PARTY` / licence report), draw on a 24 grid, and render at 18 to 20 px with **stroke-width 1.6** (scales to ≈1.3 px at 18 px). That matches SF "regular" next to 13 px text.
- Draw a **filled variant for the selected tool** (Apple uses `.fill` symbols for selected states). Phosphor's fill weight or our own fills both work.
- Hand-author pixel-art-specific glyphs (pixel pencil, dither, mirror, onion skin) on the same grid and stroke.
- Never mix sets within one bar.

### 5.3 Font
- **SF Pro cannot be bundled.** Apple's font licence restricts use to Apple platforms. Using `system-ui` / `-apple-system` resolves to SF on Apple devices at no cost, so Apple users get the real thing.
- **Recommended stack:** `font-family: system-ui, -apple-system, "Segoe UI Variable Text", "Segoe UI", Roboto, "Noto Sans", "Helvetica Neue", Arial, sans-serif;`
- **For numbers** (zoom %, coordinates, frame ms, hex): `font-variant-numeric: tabular-nums;`. Use `ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, monospace` only for hex input.
- **Inter (OFL-1.1) is optional.** Inter v4.1 is current. Measured sizes:
  - Latin-only variable woff2 (all weights): **48.4 KB** [measured, `@fontsource-variable/inter` 5.2.5]
  - one static Latin weight: **24.4 KB** [measured]
- **Recommendation: don't bundle a font in the component.** 48 KB would be a large share of an embeddable editor's payload. System UI fonts on every major OS (SF, Segoe UI Variable, Roboto) are already high quality. Expose `--pe-font` so a host or the standalone app can opt into Inter. The standalone app may self-host Inter for identical rendering on Linux; if so, ship the OFL text.

---

## 6. Concrete specification (implementable)

### 6.1 Spacing and sizing
- **Base unit:** 4 px. **Rhythm:** 4, 8, 12, 16, 20, 24, 32.
- **Edge inset for floating chrome:** 12 px, or 8 px on hosts under 600 px wide. Gap between floating groups: 8 px.
- **Control sizes, switched by input type and never by device sniffing:**
  - `@media (pointer: fine)`: buttons **32 px** (macOS default is 28; we add room for 20 px glyphs), dense inspector rows **28 px**, minimum 24 px.
  - `@media (pointer: coarse)`: buttons **44 px**, glyphs 22 px, minimum spacing so hit areas are contiguous.
- **Bar group height** = control size + 2 × 4 px padding: **40 px** fine, **52 px** coarse. Our current 40 px bars with 28 px buttons are already close; the problem is styling, not size.
- **Panel (inspector) width:** 260 px default, min 220, max 360. Rows 32 px with 12 px horizontal padding.
- **Popover:** padding 12 px, width as needed (colour picker about 248 px), and never taller than 70% of the host.

### 6.2 Radii (concentric)
| Element | Radius | Rule |
|---|---|---|
| Floating bar group (pill) | `height / 2` → 20 px fine / 26 px coarse | capsule |
| Buttons inside a pill | `20 − 4 = 16` px → effectively a capsule or circle | concentric |
| Floating panel / popover | **16 px** (Golden Gate is less round; 14 to 18 px is the band) | fixed |
| Rows / inputs inside a panel (8 px padding) | **8 px** | concentric (16 − 8) |
| Swatches in a palette grid | 4 px (pixel-art swatches read better nearly square) | fixed |
| Embedded host frame (if the editor has a visible outer edge) | 12 px | fallback |

### 6.3 Materials (CSS approximation of regular Liquid Glass, Golden Gate opacity) [approx]
```css
:host {
  /* dark (default) */
  --pe-glass-bg: rgb(40 40 44 / 0.72);
  --pe-glass-blur: blur(20px) saturate(160%);
  --pe-glass-edge: inset 0 0 0 0.5px rgb(255 255 255 / 0.14), inset 0 1px 0 rgb(255 255 255 / 0.08);
  --pe-glass-shadow: 0 8px 24px rgb(0 0 0 / 0.32), 0 1px 3px rgb(0 0 0 / 0.30);
}
:host([data-theme="light"]) {
  --pe-glass-bg: rgb(252 252 253 / 0.74);
  --pe-glass-edge: inset 0 0 0 0.5px rgb(0 0 0 / 0.10), inset 0 1px 0 rgb(255 255 255 / 0.70);
  --pe-glass-shadow: 0 8px 24px rgb(0 0 0 / 0.10), 0 1px 3px rgb(0 0 0 / 0.10);
}
.glass {
  background: var(--pe-glass-bg);
  -webkit-backdrop-filter: var(--pe-glass-blur);
  backdrop-filter: var(--pe-glass-blur);
  box-shadow: var(--pe-glass-edge), var(--pe-glass-shadow);
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .glass { background: var(--pe-surface-2); }      /* opaque fallback */
}
@media (prefers-reduced-transparency: reduce) {
  .glass { background: var(--pe-surface-2); backdrop-filter: none; }
}
@media (prefers-contrast: more) {
  .glass { background: var(--pe-surface-2); box-shadow: inset 0 0 0 1px var(--pe-label-2); }
}
```

Implementation notes:
- **Use the 0.5 px inner hairline**, which renders as 1 device pixel on 2× screens. Add `@media (max-resolution: 1dppx)` to switch it to 1 px.
- **Don't fake refraction or lensing.** SVG displacement filters are expensive, Chromium-only for backdrops, and Golden Gate itself reduced distortion. Frosting, the edge and a specular top highlight are enough.
- **Performance:** backdrop blur over a canvas that redraws every pointer move costs GPU time on each frame. Keep glass areas small (bars, popovers). The inspector panel should be **solid** (`--pe-surface-1`), as Golden Gate's docked sidebars are. Profile on a mid-range Windows laptop; if frame time suffers, drop blur during active strokes (`.painting .glass { backdrop-filter: none }`).
- **Dimming for modal sheets** (export dialog): `rgb(0 0 0 / 0.35)` scrim, following the HIG's 35% clear-glass dimming guidance. Don't blur the canvas behind it; the artwork should stay visible while choosing an export scale.

### 6.4 Colour tokens (neutral, Apple-grey based)
| Token | Dark | Light | Use |
|---|---|---|---|
| `--pe-bed` (around the artwork) | `#1c1c1e` | `#e5e5ea` | Neutral, so colour judgement stays honest. Make it user-switchable (dark / mid `#8e8e93` / light), as Pixelmator and Aseprite do. |
| `--pe-surface-1` (docked panel) | `#1c1c1e` → `#232326` | `#f5f5f7` | Solid inspector |
| `--pe-surface-2` (raised row, opaque fallback) | `#2c2c2e` | `#ffffff` | |
| `--pe-surface-3` (selected row) | `#3a3a3c` | `#e5e5ea` | Tonal, no shadow |
| `--pe-label` | `rgb(255 255 255 / 0.92)` | `rgb(0 0 0 / 0.88)` | Primary text and glyphs |
| `--pe-label-2` | `rgb(235 235 245 / 0.60)` | `rgb(60 60 67 / 0.60)` | Secondary (iOS secondaryLabel values) |
| `--pe-label-3` | `rgb(235 235 245 / 0.30)` | `rgb(60 60 67 / 0.30)` | Disabled / placeholder |
| `--pe-separator` | `rgb(84 84 88 / 0.60)` | `rgb(60 60 67 / 0.29)` | Hairlines |
| `--pe-accent` | `#0a84ff` / `rgb(0 145 255)` | `#007aff` / `rgb(0 136 255)` | Selected tool fill, primary button, focus ring, selection marquee |
| `--pe-accent-ink` | `#fff` | `#fff` | Text on accent |
| `--pe-danger` | `rgb(255 66 69)` | `rgb(255 56 60)` | Destructive only |

**Accent policy.** Use **one** accent, and only for:
- the selected tool (filled accent background with a white glyph, as Apple's selected segmented and toolbar states do)
- the single primary button
- focus rings
- the selection marquee

The current weld-yellow fails the one-accent test in practice: it marks selection, the current frame and the ruler cursor at once, and it clashes with pixel-art palettes. A system-like blue is the safe Apple-native choice. A distinctive brand accent (for example a saturated violet) is acceptable if it meets 4.5:1 on white text and stays the only accent.

**State layers (M3):** hover 8%, pressed 12%, both using `--pe-label` as the overlay colour. Selected-but-not-tool states (layer row, frame) use `--pe-surface-3` plus a 2 px accent inner edge on the active frame only.

**Focus ring:** `outline: 2px solid var(--pe-accent); outline-offset: 2px;` on `:focus-visible` only, following the shape (`border-radius` inherits).

### 6.5 Type scale (CSS px = pt on web)
| Role | Size / line | Weight | Tracking |
|---|---|---|---|
| Panel title ("Layers") | 13 / 16 | 600 | −0.08 px |
| Body, row labels, menus, buttons | 13 / 16 | 400 (500 for button labels) | −0.08 px |
| Secondary (values, units, hints in rows) | 12 / 15 | 400, `--pe-label-2` | 0 |
| Small meta (frame number, coordinates) | 11 / 14 | 500, tabular-nums | +0.06 px |
| Tooltip | 12 / 15 | 400 | 0 |
| Dialog title | 15 / 20 | 600 | −0.23 px |
| Minimum anywhere | **11 px** (the HIG allows 10 on macOS, but coarse-pointer hosts need 11) | | |

- **Drop the 9 to 10 px uppercase letter-spaced labels** ("SIZE", "SHAPE", "LAYERS", "OPACITY", "MS"). Use sentence-case 13 px semibold titles, or no label at all where an icon or placeholder is clear.
- On coarse pointers, raise body to 15 px and secondary to 13 px (closer to iPadOS Subhead and Footnote).

### 6.6 Motion
| Interaction | Duration | Curve |
|---|---|---|
| Hover / press state layer | 100 ms in, 150 ms out | `cubic-bezier(0.2, 0, 0, 1)` |
| Shared highlight pill sliding between bar buttons | 180 ms | spring-ish: `linear(0, 0.35 12%, 0.75 28%, 0.95 45%, 1.01 60%, 1)` |
| Popover / menu open | 220 ms (opacity 0→1, scale 0.96→1, from the anchor via `transform-origin`) | `cubic-bezier(0.05, 0.7, 0.1, 1)` |
| Popover close | 140 ms | `cubic-bezier(0.3, 0, 0.8, 0.15)` |
| Panel show / hide (inspector, timeline) | 280 ms | `cubic-bezier(0.2, 0, 0, 1)` |
| Focus-mode chrome hide / show | 240 ms fade + 8 px slide | standard |
| Tool switch, painting, zoom steps | **no animation** | (HIG: avoid motion on frequent interactions) |

Under `@media (prefers-reduced-motion: reduce)`, use opacity fades of ≤100 ms only: no scale, no slide.

### 6.7 Shadows
- **Floating:** the `--pe-glass-shadow` values above.
- **Docked panel:** no shadow; separate it with a single `--pe-separator` hairline (Golden Gate removed sidebar shadows).
- **Canvas:** a subtle `0 0 0 0.5px rgb(0 0 0 / 0.25), 0 2px 12px rgb(0 0 0 / 0.25)` around the artwork so it sits on the bed like a document.

---

## 7. Patterns to adopt for a pixel editor (ranked)

1. **Canvas full-bleed, chrome floats.** The bed fills the whole host and controls sit in small glass groups inset 12 px from the edges, as in Procreate, Pixelmator 4 and the iPad HIG anatomy. Remove the permanent full-width top and bottom bars.
2. **One compact vertical tool palette** (leading edge, glass pill, 6 to 8 tools). The selected tool gets a filled accent background and a filled glyph. Grouped alternates (rect / ellipse / line) appear on press-and-hold or right-click with a small corner badge, as in Pixelmator tool groups.
3. **Contextual tool options as a slim glass capsule**, centred at the top or attached beside the palette, with only the active tool's 2 to 4 options. Use segmented controls for kinds and a slider + field for size. It disappears for tools that have no options.
4. **Always-reachable size and colour.** One colour well (primary over secondary, rounded square swatches) in the palette, opening a single popover that holds the palette grid, HSV picker and hex field. Brush size sits in the options capsule, and `[` / `]` change it.
5. **Palette as a first-class but collapsible strip.** Pixel art needs swatches visible. Show them as a compact glass strip of 20 px rounded-4 swatches with 4 px gaps, which the user can dock at the bottom or collapse into the colour popover.
6. **Three-group top bar following the HIG:**
   - **leading:** document menu (title + chevron with New, Open, Duplicate, Rename, Export..., Shortcuts), undo/redo
   - **centre:** empty or the tool-options capsule
   - **trailing:** zoom menu (percentage), layers toggle, **one prominent primary action** (Export... or Save, not both styled)
7. **One inspector, toggled, context-driven** (Keynote-style). Layers with opacity and blend at the bottom of the panel. Solid surface, docked at ≥ 900 px host width, floating inset glass sheet below that. Closed by default for new single-layer documents.
8. **Animation UI only in animation mode** (Procreate Dreams). The Animate toggle reveals a bottom timeline (frames, onion skin, fps); otherwise it doesn't exist.
9. **Focus mode.** Hide all chrome with one shortcut (for example `F` or ⌘/Ctrl-.) plus a toolbar item. Reveal it on pointer approach to an edge or with Esc, and show a small "Show controls" pill for touch. Equivalent to Procreate's four-finger tap.
10. **Rulers, grid and pixel grid as optional overlays** (Pixelmator). Default the pixel grid on at ≥ 800% zoom and rulers off. Draw the grid as a hairline using `--pe-label` at 8 to 12% opacity.
11. **Tooltips with shortcut hints** (`Pencil   B`) after a 500 ms hover delay, replacing inline hint text in the toolbar. Keep a full shortcuts sheet in the document menu.
12. **Shared highlight pill and contiguous hit areas in every bar** (iPad pointer highlight), plus a lift effect on standalone floating buttons, only under `(hover: hover)`.
13. **Input-adaptive density.** 32 px controls with fine pointers and 44 px with coarse pointers, via media queries. Same layout and functionality at every size (HIG: change the amount visible, not the functionality).
14. **Monochrome chrome and a single accent.** The artwork supplies all the colour, and red appears only for destructive actions.
15. **Sheets for modal tasks** (export, new document). Use a centred 16 px-radius surface with a 35% scrim, a left-aligned bold title, one prominent default button bound to Return and a cancel button bound to Esc. Add a live preview of the export result.

## 8. Anti-patterns to avoid

- **Permanent full-width bars on all four sides.** They frame the canvas like a 2000s IDE.
- **Tiny uppercase letter-spaced section labels** (9 to 10 px). Apple editors don't use them, and they read as "dashboard", not "creative tool".
- **Several accent uses of one bright colour** (yellow selection, yellow frame, yellow ruler marker, yellow focus). Also avoid accent colour on glyphs instead of backgrounds.
- **Text buttons next to icon buttons in one group** ("Export" + "Save" + icons). Avoid two prominent buttons in a bar too.
- **Instructional text in the toolbar** ("Right-click paints the second colour · Alt picks"). The HIG says not to show instructional text with the pointer; put it in a tooltip or help instead.
- **Borders around every icon, 2 px radii, and boxy inputs with heavy outlines** inside bars.
- **Tinted (indigo or navy) neutrals around artwork.** They bias colour perception; Apple's pro apps use neutral greys and black.
- **Glass everywhere.** Don't use glass on the content layer, on list rows or on the inspector body. Don't stack glass on glass or use clear glass over a busy checkerboard.
- **Refraction and displacement gimmicks, big bouncy springs, ripples, animated tool switches.**
- **Popovers on phone-width hosts** (use sheets), and two popovers at once.
- **Hiding functionality at small sizes** instead of moving it into menus.
- **SF Symbols, SF Pro files, Apple screenshots or near-identical symbol redraws in the repo.**
- **Hover-only affordances with no touch path.** Every hidden control needs a tap or context-menu route (HIG Pointing devices).
- **Light font weights, or text under 11 px.**

## 9. Critique of the current UI (docs/testing/screenshots, src/ui/styles.ts)

Checked against the principles above:

1. **Chrome-heavy frame.** There is a top bar, a left rail, two rulers, a bottom palette/status bar and, when open, a right panel and a timeline bar. That is six bands of chrome around a canvas that occupies about 55% of a 1440x900 viewport (`02-artwork.png`). Procreate and Pixelmator show two or three small clusters.
2. **Indigo-tinted shell** (`--pe-shell: oklch(0.205 0.048 276)`) against a separate mid-grey bed. The two-tone frame looks dated and fights the artwork. Apple's direction (Golden Gate, Logic's black and dark-grey) is neutral near-black.
3. **Yellow as the accent everywhere:** selected tool, current frame, ruler cursor marker, palette selection, the Download button outline (`05-export-dialog.png`). This breaks "one colour, one meaning" in practice and reads as a warning colour.
4. **Typography.** 12 px base and **uppercase micro-labels** ("SIZE", "SHAPE", "LAYERS", "OPACITY", "MS") at about 9 px, below Apple's 10 pt macOS minimum. Mixed weights with no hierarchy, and bold "Untitled" next to regular-weight hint text.
5. **Inline instructional text in the toolbar** ("Right-click paints the second colour · Alt picks", "Shift: square · Alt: from centre") looks unfinished. It belongs in tooltips and help.
6. **2 px radii, square boxes and outlined inputs** (size field, ms field, hex field) look like default form controls, not crafted controls. Nothing is concentric and nothing is capsule-shaped.
7. **Two adjacent text buttons with different styles**, "Export" (icon + text) and "Save" (filled white/navy), read as competing primaries. The HIG says to use one prominent trailing action.
8. **The colour picker** (`04-...`) is a generic saturation square with rainbow sliders in a box anchored to the corner, with no palette context and an "Add" text button. It is functional but not "pretty". The primary/secondary swatch pair is small and visually detached from the tools.
9. **Rulers on by default**, with bright yellow cursor tags. Useful, but they are canvas furniture that should be an optional overlay.
10. **The layers panel is a full-height opaque column** with only two layers in it; most of the panel is empty space. A "Merge down" text action with a red trash icon sits at the bottom, a long way from the rows it acts on.
11. **Mobile (`10-mobile-390.png`).** The desktop layout is squeezed: a full rail, a 24 px palette strip, an unlabeled 800% field and a top bar of tiny 16 px glyphs. Touch targets are mostly under 44 px, and the canvas sits in a sea of grey with no adaptive layout.
12. **The light theme** (`08-light-theme.png`) is a lavender-tinted inversion, not a designed light appearance. The Save button turns navy, and the bed is a flat mid-grey.

What is already right and should stay: the neutral checkerboard, the honest grey bed concept, keyboard-first operation with roving tabindex, dark/light/system theme support, tokenised CSS custom properties (so the redesign can be mostly a token and structure swap), and the 28 to 40 px control rhythm.

---

## Sources (all accessed 2026-11-22)

**Apple (official):**
- HIG Materials: https://developer.apple.com/design/human-interface-guidelines/materials
- HIG Toolbars: https://developer.apple.com/design/human-interface-guidelines/toolbars
- HIG Layout: https://developer.apple.com/design/human-interface-guidelines/layout
- HIG Typography: https://developer.apple.com/design/human-interface-guidelines/typography
- HIG Color: https://developer.apple.com/design/human-interface-guidelines/color
- HIG Dark Mode: https://developer.apple.com/design/human-interface-guidelines/dark-mode
- HIG Buttons: https://developer.apple.com/design/human-interface-guidelines/buttons
- HIG Accessibility: https://developer.apple.com/design/human-interface-guidelines/accessibility
- HIG Sidebars: https://developer.apple.com/design/human-interface-guidelines/sidebars
- HIG Split views: https://developer.apple.com/design/human-interface-guidelines/split-views
- HIG Panels: https://developer.apple.com/design/human-interface-guidelines/panels
- HIG Popovers: https://developer.apple.com/design/human-interface-guidelines/popovers
- HIG Segmented controls: https://developer.apple.com/design/human-interface-guidelines/segmented-controls
- HIG Sliders: https://developer.apple.com/design/human-interface-guidelines/sliders
- HIG Color wells: https://developer.apple.com/design/human-interface-guidelines/color-wells
- HIG Pointing devices: https://developer.apple.com/design/human-interface-guidelines/pointing-devices
- HIG Keyboards: https://developer.apple.com/design/human-interface-guidelines/keyboards
- HIG Motion: https://developer.apple.com/design/human-interface-guidelines/motion
- HIG Going full screen: https://developer.apple.com/design/human-interface-guidelines/going-full-screen
- HIG SF Symbols: https://developer.apple.com/design/human-interface-guidelines/sf-symbols
- WWDC25 "Get to know the new design system" (356): https://developer.apple.com/videos/play/wwdc2025/356/
- WWDC25 "Build an AppKit app with the new design" (310): https://developer.apple.com/videos/play/wwdc2025/310/
- Adopting Liquid Glass: https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass
- SwiftUI `Spring.smooth(duration:extraBounce:)` (default 0.5 s): https://developer.apple.com/documentation/swiftui/spring/smooth(duration:extrabounce:)
- Pixelmator Pro for iPad interface: https://support.apple.com/guide/pixelmator-pro-ipad/pix96e754af4/ipados
- Pixelmator Pro for Mac interface / toolbar: https://support.apple.com/guide/pixelmator-pro/pix96e754af4/mac, https://support.apple.com/guide/pixelmator-pro/pixbb01478cd/mac
- Pixelmator Pro release notes (4.0 Liquid Glass): https://support.apple.com/en-nz/126257
- Final Cut Pro for iPad Edit screen: https://support.apple.com/guide/final-cut-pro-ipad/dev3de99654f/ipados
- Final Cut Pro for iPad jog wheel: https://support.apple.com/guide/final-cut-pro-ipad/dev06c7d60ae/ipados
- Keynote sidebar / inspectors: https://support.apple.com/guide/keynote/tane0a9ddb35/mac
- Photos editing basics (Mac): https://support.apple.com/guide/photos/pht304c2ace6
- Preview, annotate an image: https://support.apple.com/guide/preview/prvw1501/mac
- Apple Creator Studio newsroom (2026-09-29): https://www.apple.com/newsroom/2026/09/new-updates-coming-to-apple-creator-studio/

**Other:**
- Procreate Handbook, Interface: https://help.procreate.com/procreate/handbook/interface-gestures/interface
- Procreate Handbook, Gestures: https://help.procreate.com/procreate/handbook/interface-gestures/gestures
- Procreate Dreams Handbook, Interface / Timeline: https://help.procreate.com/dreams/handbook/interface-and-gestures/interface, https://help.procreate.com/dreams/handbook/interface-and-gestures/timeline
- Affinity for iPad coverage (Nov 2026): https://petapixel.com/2026/11/02/all-new-free-affinity-app-brings-photo-editing-sketching-and-vectors-to-ipad/, https://www.creativeboom.com/tools/behold-affinity-for-ipad-the-app-that-wants-to-retire-your-four-other-apps/
- MacRumors, macOS Golden Gate Liquid Glass changes (2026-06-09): https://www.macrumors.com/2026/06/09/macos-golden-gate-liquid-glass/
- MacStories, Creator Studio update: https://www.macstories.net/reviews/a-closer-look-at-apples-upcoming-creator-studio-update/
- 9to5Mac, Pixelmator Pro Liquid Glass for subscribers (2026-04-11): https://9to5mac.com/2026/04/11/pixelmator-pro-liquid-glass-exclusive-to-creator-studio-subscribers/
- Apple Developer Forums, SF Symbol licence (community, not authoritative): https://developer.apple.com/forums/thread/757407
- Material 3 tokens (state, shape, motion): https://github.com/material-components/material-web/tree/main/tokens/versions/latest/sass
- Licences:
  - Lucide (ISC): https://github.com/lucide-icons/lucide/blob/main/LICENSE
  - Phosphor (MIT): https://github.com/phosphor-icons/core
  - Tabler (MIT): https://github.com/tabler/tabler-icons
  - Iconoir (MIT): https://github.com/iconoir-icons/iconoir
  - Heroicons (MIT): https://github.com/tailwindlabs/heroicons
  - Fluent UI System Icons (MIT): https://github.com/microsoft/fluentui-system-icons
  - Remix Icon (custom licence v1.0): https://github.com/Remix-Design/RemixIcon/blob/master/License
  - Inter (OFL-1.1, v4.1): https://github.com/rsms/inter
- Inter woff2 sizes measured from https://cdn.jsdelivr.net/npm/@fontsource-variable/inter@5.2.5/files/inter-latin-wght-normal.woff2 and https://cdn.jsdelivr.net/npm/@fontsource/inter@5.2.5/files/inter-latin-500-normal.woff2
