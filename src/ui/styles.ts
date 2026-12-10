import { TOAST_STYLES } from "./toast.js";

/**
 * "Pixel paper" — the editor's design system (iteration 6, grown from the
 * iteration 2 "Studio").
 *
 * The artwork is a bright sheet of pixel paper on a full-bleed neutral matte.
 * A few quiet groups float above it: tools on the left, the palette at the
 * bottom, the active tool's one main option at the top. The chrome stays
 * neutral; the only color on screen is the user's palette and their drawing,
 * plus one blue that marks what is selected or the one action to take.
 *
 * Tokens are CSS custom properties prefixed `--pixiful-` so hosts can theme the
 * editor from outside its shadow root.
 */
export const STYLES = TOAST_STYLES + /* css */ `
:host {
  display: block;
  position: relative;
  min-width: 0;
  min-height: 0;
  height: 100%;
  contain: layout paint;
  color-scheme: dark;

  /* matte & surfaces (dark) */
  --pixiful-matte: #161618;
  --pixiful-surface: rgba(38, 38, 42, 0.94);
  --pixiful-surface-solid: #26262a;
  --pixiful-surface-2: #2f2f34;
  --pixiful-seg-on: #3a3a3f;
  --pixiful-border: rgba(255, 255, 255, 0.1);
  --pixiful-separator: rgba(255, 255, 255, 0.1);
  --pixiful-fill: rgba(118, 118, 128, 0.24);
  --pixiful-fill-2: rgba(118, 118, 128, 0.16);
  --pixiful-hover: rgba(255, 255, 255, 0.08);
  --pixiful-press: rgba(255, 255, 255, 0.14);
  /* labels */
  --pixiful-label: rgba(255, 255, 255, 0.92);
  --pixiful-label-2: rgba(235, 235, 245, 0.68);
  --pixiful-label-3: rgba(235, 235, 245, 0.46);
  /* accent: indicator vs. fill behind white text (AA) */
  --pixiful-accent: #0a84ff;
  --pixiful-accent-fill: #0062cc;
  --pixiful-accent-fill-hover: #0a6fe0;
  --pixiful-accent-tint: rgba(10, 132, 255, 0.22);
  --pixiful-on-accent: #ffffff;
  --pixiful-danger: #ff6961;
  --pixiful-success: #30d158;
  --pixiful-grid: rgba(255, 255, 255, 0.16);
  --pixiful-artboard-shadow-color: rgba(0, 0, 0, 0.55);
  /* canvas: what shows through transparent artwork (theme, or the fixed light/dark choices) */
  --pixiful-canvas-check-a: var(--pixiful-check-a, var(--pixiful-canvas-dark-a));
  --pixiful-canvas-check-b: var(--pixiful-check-b, var(--pixiful-canvas-dark-b));
  --pixiful-canvas-edge: rgba(255, 255, 255, 0.16);
  --pixiful-canvas-light-a: #ffffff;
  --pixiful-canvas-light-b: #f0f0f4;
  --pixiful-canvas-dark-a: #53535a;
  --pixiful-canvas-dark-b: #49494f;
  /* tooltips */
  --pixiful-tip: #3d3d43;
  --pixiful-on-tip: rgba(255, 255, 255, 0.94);
  /* hairline that keeps any swatch color visible on the surface */
  --pixiful-swatch-ring: inset 0 0 0 1px rgba(235, 235, 245, 0.42);
  /* depth */
  --pixiful-shadow: 0 8px 28px rgba(0, 0, 0, 0.38), 0 1px 3px rgba(0, 0, 0, 0.32);
  --pixiful-shadow-pop: 0 18px 50px rgba(0, 0, 0, 0.5), 0 2px 6px rgba(0, 0, 0, 0.35);
  --pixiful-blur: none; /* surfaces are near-opaque; blur over a live canvas would cost frames for no visible effect */
  /* geometry */
  --pixiful-gap: 12px;
  --pixiful-panel-gap: 8px;
  /* safe areas (notch, home indicator): opt-in via the safe-area attribute */
  --pixiful-safe-t: 0px; --pixiful-safe-r: 0px; --pixiful-safe-b: 0px; --pixiful-safe-l: 0px;
  --pixiful-edge-t: calc(var(--pixiful-gap) + var(--pixiful-safe-t));
  --pixiful-edge-r: calc(var(--pixiful-gap) + var(--pixiful-safe-r));
  --pixiful-edge-b: calc(var(--pixiful-gap) + var(--pixiful-safe-b));
  --pixiful-edge-l: calc(var(--pixiful-gap) + var(--pixiful-safe-l));
  --pixiful-ctl: 32px;
  --pixiful-tool: 40px;
  --pixiful-swatch: 28px;
  /* palette bar: a swatch's target width and the dot drawn inside it */
  --pixiful-quick: 30px;
  --pixiful-quick-dot: 22px;
  --pixiful-r-panel: 14px;
  --pixiful-r-ctl: 8px;
  /* type */
  --pixiful-font: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, "Segoe UI Variable Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --pixiful-ease: cubic-bezier(0.2, 0, 0, 1);
  /* settles with a small overshoot: sheets arriving, a picked swatch, the active tool */
  --pixiful-spring: cubic-bezier(0.3, 1.45, 0.5, 1);
  --pixiful-dur: 200ms;
  font: 400 13px/18px var(--pixiful-font);
  letter-spacing: -0.006em;
  -webkit-font-smoothing: antialiased;
  font-variant-numeric: tabular-nums;
}
:host([safe-area]) {
  --pixiful-safe-t: env(safe-area-inset-top, 0px); --pixiful-safe-r: env(safe-area-inset-right, 0px);
  --pixiful-safe-b: env(safe-area-inset-bottom, 0px); --pixiful-safe-l: env(safe-area-inset-left, 0px);
}
:host([theme="light"]) {
  color-scheme: light;
  --pixiful-matte: #ececf0;
  --pixiful-surface: rgba(255, 255, 255, 0.95);
  --pixiful-surface-solid: #ffffff;
  --pixiful-surface-2: #f2f2f6;
  --pixiful-seg-on: #ffffff;
  --pixiful-border: rgba(0, 0, 0, 0.09);
  --pixiful-separator: rgba(60, 60, 67, 0.16);
  --pixiful-fill: rgba(118, 118, 128, 0.16);
  --pixiful-fill-2: rgba(118, 118, 128, 0.1);
  --pixiful-hover: rgba(0, 0, 0, 0.05);
  --pixiful-press: rgba(0, 0, 0, 0.1);
  --pixiful-label: rgba(0, 0, 0, 0.88);
  --pixiful-label-2: rgba(60, 60, 67, 0.78);
  --pixiful-label-3: rgba(60, 60, 67, 0.56);
  --pixiful-accent: #007aff;
  --pixiful-accent-fill: #0062cc;
  --pixiful-accent-fill-hover: #0055b3;
  --pixiful-accent-tint: rgba(0, 122, 255, 0.14);
  --pixiful-danger: #d70015;
  --pixiful-success: #248a3d;
  --pixiful-grid: rgba(0, 0, 0, 0.07);
  --pixiful-artboard-shadow-color: rgba(30, 30, 70, 0.18);
  --pixiful-canvas-check-a: var(--pixiful-check-a, var(--pixiful-canvas-light-a));
  --pixiful-canvas-check-b: var(--pixiful-check-b, var(--pixiful-canvas-light-b));
  --pixiful-canvas-edge: rgba(30, 30, 70, 0.22);
  --pixiful-tip: #26262b;
  --pixiful-on-tip: #ffffff;
  --pixiful-swatch-ring: inset 0 0 0 1px rgba(60, 60, 67, 0.6);
  --pixiful-shadow: 0 8px 28px rgba(20, 20, 50, 0.12), 0 1px 3px rgba(0, 0, 0, 0.08);
  --pixiful-shadow-pop: 0 18px 50px rgba(20, 20, 50, 0.2), 0 2px 6px rgba(0, 0, 0, 0.1);
}
@media (prefers-color-scheme: light) {
  /* identical to theme="light" */
  :host([theme="auto"]) {
    color-scheme: light;
    --pixiful-matte: #ececf0;
    --pixiful-surface: rgba(255, 255, 255, 0.95);
    --pixiful-surface-solid: #ffffff;
    --pixiful-surface-2: #f2f2f6;
  --pixiful-seg-on: #ffffff;
    --pixiful-border: rgba(0, 0, 0, 0.09);
    --pixiful-separator: rgba(60, 60, 67, 0.16);
    --pixiful-fill: rgba(118, 118, 128, 0.16);
    --pixiful-fill-2: rgba(118, 118, 128, 0.1);
    --pixiful-hover: rgba(0, 0, 0, 0.05);
    --pixiful-press: rgba(0, 0, 0, 0.1);
    --pixiful-label: rgba(0, 0, 0, 0.88);
    --pixiful-label-2: rgba(60, 60, 67, 0.78);
    --pixiful-label-3: rgba(60, 60, 67, 0.56);
    --pixiful-accent: #007aff;
    --pixiful-accent-fill: #0062cc;
    --pixiful-accent-fill-hover: #0055b3;
    --pixiful-accent-tint: rgba(0, 122, 255, 0.14);
    --pixiful-danger: #d70015;
    --pixiful-success: #248a3d;
    --pixiful-grid: rgba(0, 0, 0, 0.07);
    --pixiful-artboard-shadow-color: rgba(30, 30, 70, 0.18);
    --pixiful-canvas-check-a: var(--pixiful-check-a, var(--pixiful-canvas-light-a));
    --pixiful-canvas-check-b: var(--pixiful-check-b, var(--pixiful-canvas-light-b));
    --pixiful-canvas-edge: rgba(30, 30, 70, 0.22);
    --pixiful-tip: #26262b;
    --pixiful-on-tip: #ffffff;
    --pixiful-swatch-ring: inset 0 0 0 1px rgba(60, 60, 67, 0.6);
    --pixiful-shadow: 0 8px 28px rgba(20, 20, 50, 0.12), 0 1px 3px rgba(0, 0, 0, 0.08);
    --pixiful-shadow-pop: 0 18px 50px rgba(20, 20, 50, 0.2), 0 2px 6px rgba(0, 0, 0, 0.1);
  }
}
/* Touch and pen: Apple's 44 pt minimum */
@media (pointer: coarse) {
  /* Touch rows keep Hide and Lock on screen and a larger thumbnail: the panel widens to keep the names' room. */
  :host { --pixiful-panel-w: 288px; --pixiful-ctl: 44px; --pixiful-tool: 44px; --pixiful-swatch: 44px; --pixiful-quick: 44px; --pixiful-quick-dot: 30px; font-size: 15px; }
  .colors .target { width: 44px !important; height: 44px !important; }
  .colors .section-title button { height: 44px !important; min-width: 44px !important; }
  .hue, .alpha { height: 28px !important; border-radius: 14px !important; }
  .picker { padding-inline: 12px; }
  .hue::before, .alpha::before { content: ""; position: absolute; inset: -8px 0; }
  .knob { width: 24px !important; height: 24px !important; margin: -12px 0 0 -12px !important; }
  input[type="range"] { height: 44px; }
  .timeline .ms input { height: 44px !important; }
  .frame .num { font-size: 11px; line-height: 14px; }
  .menu .kbd { display: none; }
  .anchor-grid { grid-template-columns: repeat(3, 44px) !important; }
  .anchor-grid button { width: 44px !important; height: 44px !important; }
  dialog .presets button, dialog .seg button { height: 44px !important; min-width: 44px !important; }
}
@media (prefers-reduced-motion: reduce) {
  :host { --pixiful-dur: 0ms; }
  .tip, .stage[data-art-room="low"] .start-hint { animation-duration: 1ms !important; }
}
/* Reduced transparency / increased contrast: fully opaque, stronger edges */
@media (prefers-reduced-transparency: reduce) { :host { --pixiful-surface: var(--pixiful-surface-solid); --pixiful-blur: none; } }
@media (prefers-contrast: more) {
  :host { --pixiful-surface: var(--pixiful-surface-solid); --pixiful-blur: none; --pixiful-border: var(--pixiful-label-3); --pixiful-label-2: var(--pixiful-label); }
}

*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
::selection { background: var(--pixiful-accent-tint); }
* { scrollbar-width: thin; scrollbar-color: var(--pixiful-fill) transparent; }

.app {
  --dropdown-size: 14px;
  --dropdown-inset: 6px;
  position: absolute; inset: 0;
  overflow: hidden;
  background: var(--pixiful-matte);
  color: var(--pixiful-label);
  container: pe / size;
  user-select: none; -webkit-user-select: none;
  /* iOS: no long-press callout; no double-tap zoom (or its tap delay) on controls */
  -webkit-touch-callout: none; touch-action: manipulation;
}

/* ---------------------------------------------------------------- controls */
button {
  font: inherit; color: inherit; letter-spacing: inherit;
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: var(--pixiful-ctl); min-width: var(--pixiful-ctl); padding: 0 10px;
  border: 0; border-radius: var(--pixiful-r-ctl);
  background: transparent; cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
button.icon { padding: 0; width: var(--pixiful-ctl); }
/* background-color only: swatches keep their color layer under hover and press */
@media (hover: hover) { button:hover:not(:disabled) { background-color: var(--pixiful-hover); } }
button:active:not(:disabled) { background-color: var(--pixiful-press); }
button:disabled { color: var(--pixiful-label-3); cursor: default; }
button[aria-pressed="true"]:not(:where(.layer button.icon)) { background-color: var(--pixiful-fill); }
button.primary { background: var(--pixiful-accent-fill); color: var(--pixiful-on-accent); font-weight: 600; padding: 0 14px; border-radius: 999px; }
button.icon.primary { padding: 0; }
/* A place in the menus, named in a message: one unbroken chip ("Main menu › AI › Use AI"). */
.menu-path { font-weight: 600; white-space: nowrap; padding: 1px 6px; border-radius: 6px; background: var(--pixiful-fill); }
/* A price inside a button's name: muted and regular weight, like every price (ruling 11); on a filled button
   it stays at 4.5:1 against the fill. */
.btn-price { font-weight: 400; color: var(--pixiful-label-2); font-variant-numeric: tabular-nums; white-space: nowrap; }
button.primary .btn-price { color: color-mix(in srgb, var(--pixiful-on-accent) 88%, transparent); }
button.primary:hover:not(:disabled) { background: var(--pixiful-accent-fill-hover); }
button.secondary { background: var(--pixiful-fill); font-weight: 600; padding: 0 14px; border-radius: 999px; }
button.danger { color: var(--pixiful-danger); }
:focus { outline: none; }
:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 1px; }
.icon svg, svg.icon { width: 20px; height: 20px; flex: none; }
button.dropdown-trigger { width: auto; justify-content: center; gap: 4px; padding-inline: var(--dropdown-inset); }
.dropdown-content { display: inline-flex; align-items: center; min-width: 0; }
.dropdown-chevron { display: inline-flex; flex: none; pointer-events: none; color: var(--pixiful-label-2); }
.dropdown-chevron svg.icon { width: var(--dropdown-size); height: var(--dropdown-size); }
.sep { width: 1px; height: 18px; background: var(--pixiful-separator); margin: 0 6px; flex: none; }
.muted { color: var(--pixiful-label-2); white-space: nowrap; }
.value { font-weight: 600; min-width: 2.2em; text-align: center; }

.seg { display: inline-flex; padding: 2px; gap: 2px; border-radius: 9px; background: var(--pixiful-fill-2); }
.seg button { height: calc(var(--pixiful-ctl) - 4px); min-width: calc(var(--pixiful-ctl) - 4px); padding: 0 8px; border-radius: 7px; color: var(--pixiful-label-2); }
.seg button[aria-checked="true"] { background: var(--pixiful-seg-on); color: var(--pixiful-label); box-shadow: 0 1px 3px rgba(0,0,0,.18), 0 0 0 0.5px var(--pixiful-separator); }

input[type="text"], input[type="number"], select {
  font: inherit; color: var(--pixiful-label);
  height: var(--pixiful-ctl); padding: 0 10px;
  border: 0; border-radius: var(--pixiful-r-ctl);
  background: var(--pixiful-fill-2);
  font-variant-numeric: tabular-nums;
}
input[type="text"], input[type="number"] { -webkit-user-select: text; user-select: text; }
/* iOS zooms the whole page into a focused field under 16px; the query matches only iOS Safari. */
@supports (-webkit-touch-callout: none) { input[type="text"], input[type="number"], select { font-size: max(16px, 1em); } }
input[type="number"] { width: 72px; }
input:focus-visible, select:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 0; }
select { appearance: none; -webkit-appearance: none; }
input[type="range"] { accent-color: var(--pixiful-accent); width: 120px; height: var(--pixiful-ctl); margin: 0; }

/* ---------------------------------------------------------------- stage */
.stage { position: absolute; inset: 0; z-index: 0; touch-action: none; background: var(--pixiful-matte); }
/* A fixed light or dark backdrop for transparent artwork; "theme" keeps the theme tokens.
   The grid follows the surface it sits on, not just the editor theme. */
.app[data-canvas-backdrop="light"] { --pixiful-canvas-check-a: var(--pixiful-canvas-light-a); --pixiful-canvas-check-b: var(--pixiful-canvas-light-b); --pixiful-grid: rgba(0, 0, 0, 0.09); }
.app[data-canvas-backdrop="dark"] { --pixiful-canvas-check-a: var(--pixiful-canvas-dark-a); --pixiful-canvas-check-b: var(--pixiful-canvas-dark-b); --pixiful-grid: rgba(255, 255, 255, 0.16); }
.app {
  --pixiful-checker-image: conic-gradient(var(--pixiful-canvas-check-b) 25%, transparent 0 50%, var(--pixiful-canvas-check-b) 0 75%, transparent 0);
}
.artwork-checker, .checks, .quick .swatch::before, .alpha {
  background-color: var(--pixiful-canvas-check-a);
}
.artwork-checker {
  background-image: var(--pixiful-checker-image);
  background-size: var(--pixiful-checker-size);
  image-rendering: pixelated;
}
.checks, .quick .swatch::before, .alpha {
  background-image: var(--pixiful-checker-overlay, linear-gradient(var(--c), var(--c))), var(--pixiful-checker-image);
  background-size: 100% 100%, 10px 10px;
}
.stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
/* The canvas fills the window, so a ring on it reads as a ring around the whole app: it never
   draws one, even for keyboard focus. Controls keep theirs. */
.stage canvas:focus { outline: none; }
.drop {
  position: absolute; inset: 16px; display: none; place-items: center;
  border: 2px dashed var(--pixiful-accent); border-radius: 18px;
  background: var(--pixiful-accent-tint); font-weight: 600; font-size: 15px;
}
.stage.dragging .drop { display: grid; }
.start-hint {
  position: absolute; left: var(--pixiful-art-x, 50%); top: calc(var(--pixiful-art-bottom, 50%) + 14px); translate: -50% 0;
  max-width: calc(100% - 24px);
  font-size: 12px; color: var(--pixiful-label-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; z-index: 1; text-align: center;
}
.app.stroking .start-hint { display: none; }
.start-hint .short, .stage[data-art-room="low"] .start-hint .long { display: none; }
.stage[data-art-room="low"] .start-hint .short { display: inline; }
/* Little room under the artboard: the cue sits on its lower edge on a plate (it goes at the first mark). */
.stage[data-art-room="low"] .start-hint {
  top: calc(var(--pixiful-art-bottom, 50%) - 34px); padding: 3px 10px; border-radius: 999px;
  background: var(--pixiful-surface-solid); box-shadow: var(--pixiful-shadow); z-index: 2;
  /* It sits on the paper here, so it says its piece and leaves. */
  animation: pe-hint-leave 600ms var(--pixiful-ease) 4s forwards;
}
@keyframes pe-hint-leave { to { opacity: 0; visibility: hidden; } }

/* ---------------------------------------------------------------- floating groups */
.float {
  position: absolute;
  z-index: 2;
  background: var(--pixiful-surface);
  -webkit-backdrop-filter: var(--pixiful-blur); backdrop-filter: var(--pixiful-blur);
  border: 0.5px solid var(--pixiful-border);
  box-shadow: var(--pixiful-shadow);
}
.bar {
  top: var(--pixiful-edge-t);
  display: flex; align-items: center; gap: 2px;
  height: calc(var(--pixiful-ctl) + 12px); padding: 0 6px;
  border-radius: 999px;
}
.bar.lead { left: var(--pixiful-edge-l); }
/* The top-right cluster: end bars (Close) against the edge, Quick actions left of them (layout sets the offset). */
:is(.bar.quick-actions, .bar.end-bar) { right: calc(var(--pixiful-edge-r) + var(--pixiful-end-offset, 0px)); }
/* Too narrow for one row: layout drops Quick actions below the end bars. */
.bar.quick-actions { top: calc(var(--pixiful-edge-t) + var(--pixiful-end-drop, 0px)); }
.bar.end-bar button.icon { padding: 0; flex: none; }
/* Close is neutral at rest and shows it ends the session where it is about to be pressed. */
@media (hover: hover) { .close-btn:hover:not(:disabled) { color: var(--pixiful-danger); } }
.close-btn:is(:focus-visible, :active) { color: var(--pixiful-danger); }
.bar.quick-actions button.icon { padding: 0; flex: none; }
.native-options { display: contents; }
.bar.ctx { top: var(--pixiful-host-ctx-top, var(--pixiful-edge-t)); left: var(--pixiful-host-ctx-x, 50%); transform: translateX(-50%); padding: 0 8px 0 6px; gap: 8px; width: max-content; max-width: calc(100% - 2 * var(--pixiful-gap)); overflow-x: auto; scrollbar-width: none; }
.bar.ctx:empty { display: none; }
.bar.ctx:has(.host-options-inline:not([hidden])) { width: max-content; }
.bar.ctx .hint { color: var(--pixiful-label-2); white-space: nowrap; padding-right: 8px; }
.doc-btn { position: relative; font-weight: 600; max-width: 26ch; border-radius: 999px; }
.doc-btn .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.doc-btn .dot { position: absolute; inset-block-start: 5px; inset-inline-end: 4px; width: 7px; height: 7px; border-radius: 50%; background: var(--pixiful-label-3); }
.recovery-badge { flex: none; width: 8px; height: 8px; border-radius: 50%; border: 2px solid currentColor; }
.doc-btn .recovery-badge { position: absolute; inset-block-start: 0; inset-inline-start: 4px; translate: 0 -2px; }
.menu .recovery-badge { margin-inline-start: auto; }
.file-menu-glyph { display: none; color: var(--pixiful-label-2); }
.file-menu-glyph svg.icon { width: 16px; height: 16px; }
.app:is(.file-compact, .zen-mode) .doc-btn { width: var(--pixiful-ctl); padding: 0; }
.app:is(.file-compact, .zen-mode) .doc-btn :is(.name, .dropdown-chevron) { display: none; }
.app:is(.file-compact, .zen-mode) .file-menu-glyph { display: inline-flex; }
.bar button:not(.primary):not(.doc-btn) { border-radius: 999px; }
.app:not(.has-history, [data-host-session]) .bar.lead .hist { display: none; }
/* Host controls and the canvas keep their positions when history first becomes available. */
.app[data-host-session]:not(.has-history) .bar.lead .hist { visibility: hidden; }
/* Reserve the history space for fit, but paint only the document pill until history exists. */
.app[data-host-session]:not(.has-history) .bar.lead {
  background: transparent; border-color: transparent; box-shadow: none;
  -webkit-backdrop-filter: none; backdrop-filter: none; pointer-events: none;
}
.app[data-host-session]:not(.has-history) .bar.lead .doc-btn { position: relative; pointer-events: auto; }
.app[data-host-session]:not(.has-history) .bar.lead .doc-btn::before {
  content: ""; position: absolute; inset: -6.5px; z-index: -1;
  background: var(--pixiful-surface); border: 0.5px solid var(--pixiful-border);
  -webkit-backdrop-filter: var(--pixiful-blur); backdrop-filter: var(--pixiful-blur);
  box-shadow: var(--pixiful-shadow); border-radius: inherit; pointer-events: none;
}
/* The Zen mode toggle beside it joins the painted pill. */
.app[data-host-session]:not(.has-history) .bar.lead .zen-btn { pointer-events: auto; }
.app[data-host-session]:not(.has-history, .zen-tight) .bar.lead .doc-btn::before { right: calc(-8.5px - var(--pixiful-ctl)); }

/* Host-supplied controls use the same floating capsule and native fields. */
.host-controls {
  left: calc(50% + (var(--pixiful-safe-l) - var(--pixiful-safe-r)) / 2);
  transform: translateX(-50%);
  max-width: calc(100% - var(--pixiful-edge-l) - var(--pixiful-edge-r));
  width: max-content; height: auto; min-height: calc(var(--pixiful-ctl) + 12px); padding-block: 5px;
  flex-wrap: wrap; justify-content: center; gap: 4px 6px; border-radius: 24px;
}
.host-controls > * { max-width: 100%; }
.host-select { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.host-select .select-box, .host-select select { min-width: calc(var(--pixiful-ctl) + 2ch); }
.host-select select { cursor: pointer; }
.host-select select:disabled { color: var(--pixiful-label-3); cursor: default; }
.host-controls .host-select { min-width: min(100%, 112px); }
.host-controls .host-select .select-box { max-width: min(21ch, 100%); }
.host-control-label { min-width: 0; color: var(--pixiful-label-2); font-weight: 600; }
.host-controls .host-control-label { padding-inline-start: 4px; overflow-wrap: anywhere; }
.host-controls .host-button, .host-options-full .host-button {
  min-height: var(--pixiful-ctl); height: auto; max-width: 100%; padding-block: 4px; text-align: start; overflow-wrap: anywhere;
}
.host-button > span:first-child { flex: none; }
.host-options-inline .host-button { white-space: nowrap; flex: none; }
.host-button svg { width: 16px; height: 16px; vertical-align: middle; }
.host-options-inline { display: inline-flex; align-items: center; gap: 4px; flex: none; }
.host-options-full { display: flex; flex-wrap: wrap; gap: 4px; }
.host-options-full .host-select { width: 100%; justify-content: space-between; min-height: calc(var(--pixiful-ctl) + 8px); padding: 2px 4px 2px 10px; }
.host-options-full .host-select .select-box { max-width: 65%; }
.host-option-details { overflow-wrap: anywhere; }
.host-option-details p { margin: 4px 10px 8px; color: var(--pixiful-label-2); }

/* tool rail */
.rail {
  left: var(--pixiful-edge-l); top: 50%; transform: translateY(-50%);
  display: flex; flex-direction: column; align-items: center; gap: 4px;
  /* As thick as every bar (border included): a column exactly as wide as a bar is tall. */
  width: calc(var(--pixiful-ctl) + 12px); padding: calc((var(--pixiful-ctl) + 12px - var(--pixiful-tool)) / 2) 0; border-radius: calc((var(--pixiful-ctl) + 12px) / 2);
  overflow-y: auto; scrollbar-width: none;
}
.rail button { width: var(--pixiful-tool); height: var(--pixiful-tool); min-width: 0; padding: 0; border-radius: 50%; flex: none; }
.rail button svg { width: 21px; height: 21px; }
.rail button[aria-pressed="true"] { background: var(--pixiful-accent-fill); color: var(--pixiful-on-accent); }
.rail .rule { width: 22px; height: 1px; background: var(--pixiful-separator); margin: 3px 0; flex: none; }
.app.rail-2col .rail { display: grid; grid-template-columns: repeat(var(--pixiful-rail-cols, 2), var(--pixiful-tool)); gap: 4px; width: auto; padding: calc((var(--pixiful-ctl) + 12px - var(--pixiful-tool)) / 2); border-radius: calc((var(--pixiful-ctl) + 12px) / 2); overflow: visible; max-height: none; }
.app.rail-2col .rail .rule { display: none; }
/* Color well: the color you draw with, large, with the second color tucked behind it. */
.well { position: relative; width: var(--pixiful-tool); height: var(--pixiful-tool); min-width: 0; padding: 0; border-radius: 50%; flex: none; }
.well .a, .well .b { position: absolute; border-radius: 50%; }
.well[aria-expanded="true"] { background: var(--pixiful-fill); }
.well .b { width: 44%; height: 44%; right: 9%; bottom: 9%; box-shadow: var(--pixiful-swatch-ring); }
.well .a { width: 62%; height: 62%; left: 9%; top: 9%; box-shadow: var(--pixiful-swatch-ring), 0 0 0 2px var(--pixiful-surface-solid); }

/* palette bar */
.palette {
  left: 50%; bottom: var(--pixiful-edge-b); translate: -50% 0;
  display: flex; align-items: center; gap: 2px;
  height: calc(var(--pixiful-ctl) + 12px); padding: 0 6px 0 2px; border-radius: 999px;
}
.quick {
  display: flex; align-items: center; flex: 0 1 auto; min-width: 0;
  max-width: calc(12 * var(--pixiful-quick));
  overflow-x: auto; overflow-y: hidden; scrollbar-width: none; overscroll-behavior-x: contain;
}
.quick::-webkit-scrollbar { display: none; }
/* More colors wait off the edge: the strip fades where it continues. */
.quick[data-more="r"] { mask-image: linear-gradient(to right, #000 calc(100% - 22px), transparent); }
.quick[data-more="l"] { mask-image: linear-gradient(to left, #000 calc(100% - 22px), transparent); }
.quick[data-more="lr"] { mask-image: linear-gradient(to right, transparent, #000 22px, #000 calc(100% - 22px), transparent); }
/* The button is the target; the dot inside it is the swatch. */
.quick .swatch { width: var(--pixiful-quick); height: calc(var(--pixiful-ctl) + 8px); border-radius: 999px; flex: none; background: none; box-shadow: none; }
.quick .swatch::before {
  content: ""; width: var(--pixiful-quick-dot); height: var(--pixiful-quick-dot); border-radius: 50%;
  box-shadow: var(--pixiful-swatch-ring);
}
@media (hover: hover) {
  .quick .swatch:hover:not(:disabled) { background: none; transform: none; }
  .quick .swatch:hover::before { scale: 1.14; }
}
.quick .swatch:active:not(:disabled) { background: none; }
.quick .swatch:focus-visible { outline-offset: -3px; }
.quick .swatch[aria-selected="true"] { box-shadow: none; }
.quick .swatch[aria-selected="true"]::before { box-shadow: var(--pixiful-swatch-ring), 0 0 0 2px var(--pixiful-surface-solid), 0 0 0 4px var(--pixiful-accent); }
.quick-options { display: none; }

/* zoom */
.zoombar { right: var(--pixiful-edge-r); bottom: var(--pixiful-edge-b); display: flex; align-items: center; width: max-content; height: calc(var(--pixiful-ctl) + 12px); padding: 0 6px; border-radius: 999px; }
.zoombar button { border-radius: 999px; }
.zoom-btn, .palette-zoom { font-weight: 600; font-size: 12px; }
.palette-zoom { flex: none; border-radius: 999px; color: var(--pixiful-label-2); }
.palette-zoom[aria-expanded="true"] { background: var(--pixiful-fill); color: var(--pixiful-label); }
.zoombar .zoom-value { min-inline-size: 5ch; text-align: center; font-variant-numeric: tabular-nums; }
.zoombar .coords { color: var(--pixiful-label-2); font-size: 12px; padding: 0 8px; min-width: 76px; text-align: center; }
.zoombar:not([data-density="full"]) .coords,
.zoombar:is([data-density="no-fit"], [data-density="compact"]) > .zoom-fit,
.zoombar[data-density="compact"] > button:not(.zoom-btn) { display: none; }
@container pe (max-width: 640px) {
  .zoombar[data-density="compact"] { padding-inline: 4px; }
  .zoombar[data-density="compact"] .zoom-btn { padding-inline: 2px; }
  .zoombar[data-density="compact"] .zoom-value { min-inline-size: 0; }
}

/* panels */
.panel {
  /* One thumbnail and two actions, plus row spacing and the scrollbar gutter. */
  --pixiful-layer-min-w: calc(3 * var(--pixiful-ctl) + 36px);
  --pixiful-layer-icon-size: 17px;
  --pixiful-panel-preferred-w: var(--pixiful-panel-initial-max-w, var(--pixiful-panel-w, 208px));
  --pixiful-panel-effective-w: var(--pixiful-panel-width, var(--pixiful-panel-fit-w, var(--pixiful-panel-preferred-w)));
  right: var(--pixiful-edge-r); top: calc(var(--pixiful-edge-t) + var(--pixiful-gap) + var(--pixiful-ctl) + 12px);
  width: var(--pixiful-panel-effective-w);
  /* A height the person dragged to; otherwise the content's. The layout's max-height still caps it. */
  height: var(--pixiful-panel-height, auto);
  min-width: var(--pixiful-panel-min-w, var(--pixiful-layer-min-w)); max-width: min(var(--pixiful-panel-max-w, 480px), 50cqw);
  max-height: calc(100% - (var(--pixiful-gap) * 4 + var(--pixiful-ctl) * 2 + 20px));
  display: flex; flex-direction: column; overflow: hidden;
  border-radius: var(--pixiful-r-panel);
  background: var(--pixiful-surface-solid);
  -webkit-backdrop-filter: none; backdrop-filter: none;
  animation: pe-fade var(--pixiful-dur) var(--pixiful-spring);
}
.panel[data-dock-edge="left"] { right: auto; left: var(--pixiful-edge-l); }
/* Resize edges: only those facing away from the dock show, on the workspace (data-resize-edges, panel-window.ts). */
.panel-resize, .panel-resize-corner { position: absolute; z-index: 1; display: none; touch-action: none; }
.panel-resize { place-items: center; outline-offset: -2px; --pixiful-edge-hit: 8px; }
.panel-resize:is([data-edge="left"], [data-edge="right"]) { inset-block: 12px; width: var(--pixiful-edge-hit); cursor: ew-resize; }
.panel-resize[data-edge="left"] { left: 0; }
.panel-resize[data-edge="right"] { right: 0; }
/* The bottom edge is thinner: the opacity slider sits just above it. */
.panel-resize:is([data-edge="top"], [data-edge="bottom"]) { inset-inline: 16px; height: 6px; cursor: ns-resize; }
.panel-resize[data-edge="top"] { top: 0; }
.panel-resize[data-edge="bottom"] { bottom: 0; }
.panel-resize::after { content: ""; width: 2px; height: 24px; border-radius: 999px; background: var(--pixiful-label-3); }
.panel-resize:is([data-edge="top"], [data-edge="bottom"])::after { width: 24px; height: 2px; }
.panel-resize:is(:hover, :focus-visible, .resizing)::after { background: var(--pixiful-accent); }
:where(.app > .panel[data-resize-edges~="left"]) > .panel-resize[data-edge="left"],
:where(.app > .panel[data-resize-edges~="right"]) > .panel-resize[data-edge="right"],
:where(.app > .panel[data-resize-edges~="top"]) > .panel-resize[data-edge="top"],
:where(.app > .panel[data-resize-edges~="bottom"]) > .panel-resize[data-edge="bottom"] { display: var(--pixiful-resize-display, grid); }
.panel-resize-corner { width: 14px; height: 14px; }
.panel-resize-corner[data-edge="top-left"] { top: 0; left: 0; cursor: nwse-resize; }
.panel-resize-corner[data-edge="top-right"] { top: 0; right: 0; cursor: nesw-resize; }
.panel-resize-corner[data-edge="bottom-left"] { bottom: 0; left: 0; cursor: nesw-resize; }
.panel-resize-corner[data-edge="bottom-right"] { bottom: 0; right: 0; cursor: nwse-resize; }
:where(.app > .panel[data-resize-edges~="left"][data-resize-edges~="bottom"]) > .panel-resize-corner[data-edge="bottom-left"],
:where(.app > .panel[data-resize-edges~="right"][data-resize-edges~="bottom"]) > .panel-resize-corner[data-edge="bottom-right"],
:where(.app > .panel[data-resize-edges~="left"][data-resize-edges~="top"]) > .panel-resize-corner[data-edge="top-left"],
:where(.app > .panel[data-resize-edges~="right"][data-resize-edges~="top"]) > .panel-resize-corner[data-edge="top-right"] { display: var(--pixiful-resize-display, block); }
/* While resizing, the grabbed cursor holds over the whole editor, and text is not selected. */
.panel[data-resizing] { user-select: none; }
@media (hover: hover) and (pointer: fine) {
  .panel:not(:hover) .panel-resize:not(:focus-visible, .resizing)::after { opacity: 0; }
}
@media (pointer: coarse) {
  .panel { --pixiful-layer-min-w: calc(3 * var(--pixiful-ctl) + 42px); }
  .panel-resize { --pixiful-edge-hit: 14px; }
  .panel-resize-corner { width: 22px; height: 22px; }
}
@keyframes pe-grow { from { opacity: 0; scale: 0.96; } to { opacity: 1; scale: 1; } }
/* The header is a bar: as tall as every bar, its buttons the same distance from the edge. */
.panel header { display: flex; align-items: center; gap: 2px; flex: none; height: calc(var(--pixiful-ctl) + 12px); padding: 0 6px 0 6px; }
.panel h2 { flex: 1; display: flex; min-width: 0; margin: 0; font-size: 13px; font-weight: 600; }
.panel header button { border-radius: 999px; }
/*
 * A panel's handle: its icon and name, the menu chevron, and the grip for moving it. It reads as
 * the panel's title; a hover shows it is a button, and the grab cursor that it moves.
 */
button.panel-handle {
  min-width: 0; gap: 6px; padding-inline: 8px 6px; border-radius: 999px;
  font: inherit; font-weight: 600; cursor: grab; touch-action: none;
}
.panel-handle .dropdown-content { gap: 6px; }
.panel-handle-icon { display: inline-flex; flex: none; color: var(--pixiful-label-2); }
.panel-handle-icon svg.icon { width: 17px; height: 17px; }
.panel-handle-label { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.panel-handle[aria-expanded="true"] { background: var(--pixiful-fill); }
.panel-handle[aria-expanded="true"] .panel-handle-icon { color: var(--pixiful-label); }
/* In a bar the icon stands alone. */
.timeline > .panel-handle { padding-inline: 6px 4px; }
.timeline > .panel-handle .panel-handle-label { display: none; }
/* In a launcher, the overflow dock or zen mode a panel stays where it is: no grab cursor. */
:is(.dock-overflow, .panel-chip-content) .panel-handle, .app.zen-mode .panel-handle { cursor: pointer; }
/*
 * Holding a panel lifts it (panel-hold.ts): let go for its menu, or move it to another edge. The lift
 * is a small rise; with reduced motion only the outline marks it.
 */
.app > .float[data-lifted] { scale: 1.03; box-shadow: 0 14px 36px rgb(0 0 0 / 0.22), 0 0 0 1.5px var(--pixiful-accent); transition: scale 120ms var(--pixiful-ease); }
@media (prefers-reduced-motion: reduce) { .app > .float[data-lifted] { scale: none; transition: none; } }

/*
 * A bar moved to a side edge is a column, and the tool rail moved to the top or bottom is a row
 * (layout.ts marks the shape). Each keeps the thickness every bar has.
 */
.app > .float[data-orient="vertical"] {
  flex-direction: column; flex-wrap: nowrap; height: auto; width: calc(var(--pixiful-ctl) + 12px);
  padding: 6px 0; gap: 2px; border-radius: calc((var(--pixiful-ctl) + 12px) / 2);
  overflow-x: hidden; overflow-y: auto; scrollbar-width: none;
  max-height: calc(100% - var(--pixiful-edge-t) - var(--pixiful-edge-b));
}
.app > .float[data-orient="vertical"] .sep { width: 18px; height: 1px; margin: 4px 0; }
.app > .float[data-orient="vertical"] button { flex: none; }
.app > .float[data-orient="vertical"] button.dropdown-trigger { flex-direction: column; gap: 0; padding: 6px 0; height: auto; min-height: var(--pixiful-ctl); width: var(--pixiful-ctl); }
.app > .float[data-orient="vertical"] .dropdown-trigger .dropdown-content { flex-direction: column; }
.app > .float[data-orient="vertical"] .dropdown-chevron { margin-top: -2px; }
/* A column has no room for words: Document shows its menu glyph, Zoom its value alone. */
.bar.lead[data-orient="vertical"] .doc-btn .name { display: none; }
.zoombar[data-orient="vertical"] .zoom-value { min-inline-size: 0; font-size: 11px; }
.zoombar[data-orient="vertical"] .coords { display: none; }
.app > .zoombar[data-orient="vertical"][data-docked] { width: calc(var(--pixiful-ctl) + 12px); }
/* Zen mode keeps only some of Document's and Quick actions' buttons: a moved row shrinks to them. */
.app.zen-mode > .bar:is(.lead, .quick-actions)[data-orient="horizontal"][data-docked] { width: max-content; }
/* Colors as a column: the strip runs down and scrolls. */
.palette[data-orient="vertical"] { padding: 2px 0 6px; }
.palette[data-orient="vertical"] .quick {
  flex-direction: column; max-width: none; max-height: calc(12 * var(--pixiful-quick));
  overflow-x: hidden; overflow-y: auto; overscroll-behavior-y: contain;
}
.palette[data-orient="vertical"] .quick .swatch { width: calc(var(--pixiful-ctl) + 8px); height: var(--pixiful-quick); }
.palette[data-orient="vertical"] .quick[data-more="r"] { mask-image: linear-gradient(to bottom, #000 calc(100% - 22px), transparent); }
.palette[data-orient="vertical"] .quick[data-more="l"] { mask-image: linear-gradient(to top, #000 calc(100% - 22px), transparent); }
.palette[data-orient="vertical"] .quick[data-more="lr"] { mask-image: linear-gradient(to bottom, transparent, #000 22px, #000 calc(100% - 22px), transparent); }
/* The tool rail as a row. */
.rail[data-orient="horizontal"] {
  flex-direction: row; width: auto; height: calc(var(--pixiful-ctl) + 12px);
  padding: 0 calc((var(--pixiful-ctl) + 12px - var(--pixiful-tool)) / 2);
  overflow-x: auto; overflow-y: hidden; max-width: calc(100% - var(--pixiful-edge-l) - var(--pixiful-edge-r));
}
.rail[data-orient="horizontal"] .rule { width: 1px; height: 22px; margin: 0 3px; }
/* Animate as a column: its frames run down and scroll; the duration and clip name need a row. */
.app > .timeline[data-orient="vertical"] {
  flex-direction: column; width: calc(var(--pixiful-ctl) + 12px); height: auto; max-width: none;
  max-height: calc(100% - var(--pixiful-edge-t) - var(--pixiful-edge-b)); padding: 6px 0; margin: 0;
  border-radius: calc((var(--pixiful-ctl) + 12px) / 2);
}
.timeline[data-orient="vertical"] .frame-list { flex-direction: column; overflow-x: hidden; overflow-y: auto; min-height: 0; flex: 0 1 auto; padding: 3px 0; align-self: center; }
.timeline[data-orient="vertical"] .sep { width: 18px; height: 1px; margin: 4px 0; }
.timeline[data-orient="vertical"] :is(.ms, .clip-name, .sep:has(+ .ms)) { display: none; }
.timeline[data-orient="vertical"] > .panel-handle { flex-direction: column; padding: 6px 0; height: auto; }
.timeline[data-orient="vertical"] > .panel-handle .dropdown-content { flex-direction: column; }
.panel footer { display: flex; align-items: center; gap: 2px; padding: 6px 8px 8px; border-top: 0.5px solid var(--pixiful-separator); }
.panel footer .grow { flex: 1; }
@keyframes pe-in { from { opacity: 0; scale: 0.96; } to { opacity: 1; scale: 1; } }
@keyframes pe-pop { 0% { scale: 1; } 40% { scale: 1.22; } 100% { scale: 1; } }

.layer-list { list-style: none; margin: 0; padding: 0 3px 6px 6px; overflow-y: auto; scrollbar-width: thin; scrollbar-gutter: stable; flex: 1 1 auto; min-height: 56px; }
.layer { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 2px; border-radius: 10px; }
.layer + .layer { margin-top: 2px; }
.layer:hover { background: var(--pixiful-hover); }
.layer.selected { background: var(--pixiful-accent-tint); }
.layer.selected .name { color: var(--pixiful-label); }
/* A row is a frame tile's thumbnail with 2px around it, so the two panels' previews match. */
.layer-select { justify-content: flex-start; gap: 8px; height: auto; min-height: calc(var(--pixiful-ctl) + 8px); padding: 0 2px; min-width: 0; text-align: left; border-radius: 10px; }
.layer-select:hover:not(:disabled), .layer-select:active:not(:disabled) { background: transparent; }
.thumb-box { display: flex; align-items: center; justify-content: center; flex: none; width: calc(var(--pixiful-ctl) + 4px); height: calc(var(--pixiful-ctl) + 4px); border-radius: 8px; }
.thumb, .frame canvas {
  display: block; width: var(--pixiful-thumb-width, 100%); height: var(--pixiful-thumb-height, 100%);
  border-radius: inherit;
}
.layer .text {
  display: flex; flex-direction: column; flex: 1 1 auto; align-self: stretch; justify-content: center;
  min-width: 0; touch-action: manipulation;
}
/* A long name fades out at its end, like the swatch strip, rather than cutting to an ellipsis. */
.layer .name { font-weight: 500; overflow: hidden; white-space: nowrap; mask-image: linear-gradient(to right, #000 calc(100% - 16px), transparent); }
.layer .name:has(input) { mask-image: none; }
/* With a mouse, captions show the state while the controls wait for hover or focus. */
@media (hover: hover) and (pointer: fine) {
  .layer:not(:hover, :focus-within) button.icon { display: none; }
}
.layer .sub { font-size: 11px; line-height: 14px; color: var(--pixiful-label-2); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.layer .name input { width: 100%; height: 24px; }
.layer button.icon { width: 32px; height: 32px; border-radius: 8px; color: var(--pixiful-label-2); }
.layer button.icon svg { width: var(--pixiful-layer-icon-size); height: var(--pixiful-layer-icon-size); }

@media (pointer: coarse) { .layer button.icon { width: 44px; height: 44px; } }
.layer.hidden-layer .thumb, .layer.hidden-layer .name { opacity: 0.5; }
.layer-props {
  flex: none; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; column-gap: 8px;
  padding: 7px 14px 4px; border-top: 0.5px solid var(--pixiful-separator);
}
/* Short hosts: opacity stays in reach through the layer row; the list keeps its room. (After the base rule: same specificity.) */
@container pe (max-height: 420px) { .layer-props { display: none; } }
.layer-props input[type="range"] { grid-column: 1 / -1; width: 100%; min-width: 0; }
.layer-props output { text-align: end; font-weight: 600; font-variant-numeric: tabular-nums; }

/* Measure the configured initial cap separately from the current host and drag limits. */
:is(.app, .dock-overflow, .panel-chip-content) > aside.panel[data-measuring-layers] {
  width: var(--pixiful-panel-preferred-w); min-width: 0; max-width: none;
}
/* Include available row actions and leave the name's 16px fade clear of the text. */
.panel[data-measuring-layers] .layer-list { overflow-x: hidden; }
.panel[data-measuring-layers] .layer {
  width: max-content; grid-template-columns: max-content; grid-auto-flow: column;
}
.panel[data-measuring-layers] .layer .name { padding-inline-end: 16px; }
.panel[data-measuring-layers] .layer button.icon { display: inline-flex; }
.panel[data-measuring-layers] .layer .sub { display: none; }

/* timeline */
.timeline {
  left: var(--pixiful-edge-l); right: var(--pixiful-edge-r); bottom: var(--pixiful-edge-b);
  width: fit-content; max-width: min(760px, calc(100% - var(--pixiful-edge-l) - var(--pixiful-edge-r)));
  margin-inline: auto;
  display: flex; align-items: center; gap: 4px;
  /* The palette bar's height: the two share the bottom row. */
  height: calc(var(--pixiful-ctl) + 12px); padding: 0 6px; border-radius: 999px;
  animation: pe-fade var(--pixiful-dur) var(--pixiful-ease);
}
.timeline button.icon { border-radius: 999px; }
.timeline > button, .timeline > label { flex: none; }
/* The list fills the capsule's height, so a tile's focus and playing outlines have room inside its scroller. */
.frame-list { display: flex; align-items: center; align-self: stretch; gap: 4px; overflow-x: auto; min-width: 0; padding: 0 3px; scrollbar-width: none; }
/* A frame tile is its thumbnail, edge to edge, with the number on a badge in the bottom corner. */
.frame { position: relative; flex: none; width: calc(var(--pixiful-ctl) + 4px); height: calc(var(--pixiful-ctl) + 4px); min-width: 0; padding: 0; border-radius: 8px; }
.frame::after { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none; }
@media (hover: hover) { .frame:hover:not(.frame-current)::after { box-shadow: inset 0 0 0 1.5px var(--pixiful-label-3); } }
.frame .num {
  position: absolute; left: 2px; bottom: 2px; z-index: 1; max-width: calc(100% - 4px); padding: 0 3px; border-radius: 4px;
  font-size: 10px; font-weight: 600; line-height: 13px; font-variant-numeric: tabular-nums; white-space: nowrap; pointer-events: none;
  background: rgb(23 23 25 / 0.86); color: #fff;
}
/* The current frame: a blue ring, and its badge in the same blue tucked into the ring's corner, so the two read as one. */
.frame.frame-current::after { box-shadow: inset 0 0 0 2px var(--pixiful-accent); }
.frame .num > span { display: block; overflow: hidden; text-overflow: ellipsis; }
.frame.frame-current .num { left: 0; bottom: 0; max-width: 100%; padding: 0 3px 2px 5px; border-radius: 0 4px 0 8px; background: var(--pixiful-accent); color: var(--pixiful-on-accent); }
/* The frame on screen during playback; the edit frame keeps its own highlight. */
.frame.frame-playing { outline: 2px solid var(--pixiful-accent); outline-offset: 1px; }
/* Host clips: the clip's name before its positions; a position repeating an earlier frame is marked in its number. */
.timeline .clip-name { flex: none; max-width: 10em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; font-weight: 600; color: var(--pixiful-label-2); padding: 0 4px; }
.timeline-context:not([hidden]) { display: flex; gap: 4px; flex: none; max-width: 100%; }
.timeline-context .host-select { flex: 0 1 auto; min-width: 0; }
.timeline-context .host-control-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.timeline-context .select-box { min-width: 0; max-width: 100%; }
.timeline-context .select-box select {
  height: 28px;
  padding-block: 0; padding-inline-start: 9px; line-height: 1.25;
  max-width: 100%; text-overflow: ellipsis;
}
@media (pointer: coarse) {
  .timeline-context .select-box select { height: var(--pixiful-ctl); }
}
.timeline-context option { background: var(--pixiful-surface-solid); color: var(--pixiful-label); }
@supports (appearance: base-select) {
  .timeline-context select, .timeline-context select::picker(select) { appearance: base-select; }
  .timeline-context select { align-items: center; }
  .timeline-context select::picker-icon { display: none; }
  .timeline-context select::picker(select) {
    border: 1px solid var(--pixiful-border); border-radius: var(--pixiful-r-panel);
    background: var(--pixiful-surface-solid); color: var(--pixiful-label); box-shadow: var(--pixiful-shadow-pop);
    margin-block: 4px; padding: 4px;
  }
  .timeline-context option { padding: 8px 12px; border-radius: var(--pixiful-r-control); }
  .timeline-context option:is(:hover, :focus-visible) { background: var(--pixiful-fill); }
}
.timeline.context-only { padding: 0 8px; }
.timeline.context-only > :not(.timeline-context) { display: none; }
.app.tl-compact .timeline:has(.timeline-context:not([hidden])) { flex-wrap: wrap; height: auto; padding-block: 4px; }
.app.tl-compact .timeline-context { flex-basis: 100%; justify-content: center; order: -1; }
.timeline .clip-name[hidden] { display: none; }
.frame.frame-repeat .num { font-style: italic; }
.timeline .ms { display: flex; align-items: center; gap: 6px; color: var(--pixiful-label-2); white-space: nowrap; }
.timeline .ms input { width: 64px; height: 28px; }


/* One feedback slot over the matte, below controls, sheets and menus. */
.feedback {
  position: absolute; top: 0;
  left: calc(var(--pixiful-safe-l, 0px) + var(--pixiful-toast-gap));
  right: calc(var(--pixiful-safe-r, 0px) + var(--pixiful-toast-gap));
  display: grid; justify-items: center; pointer-events: none; z-index: 1;
}
.feedback:has(.notice:not([hidden])) .host-status { display: none; }
.feedback:has(.notice:not([hidden]), .host-status:not([hidden])) .recovery-notice { display: none; }
.exit-zen { left: 50%; top: var(--pixiful-edge-t); transform: translateX(-50%); border-radius: 999px; padding: 0 16px; font-weight: 600; }

/* recede while drawing */
.float { transition: opacity 160ms var(--pixiful-ease); }
.app.stroking .float { opacity: 0.5; transition: opacity 240ms var(--pixiful-ease) 350ms; pointer-events: none; }
@media (prefers-reduced-motion: reduce) { .float, .app.stroking .float { transition: none; } }
.app:not([data-chrome="minimal"]) > .exit-zen { display: none; }

/* ---------------------------------------------------------------- zen mode (docs/design/zen-mode.md)
   Hidden groups keep their docked places (layout measures them) and fade out;
   a peek marks the groups of one edge [data-zen-shown] and they fade back in
   over the artwork. The side bars keep their zen controls until they peek. */
.app.zen-mode > .float:not(.host-controls, .end-bar, .timeline.context-only, .exit-zen) {
  transition: opacity 180ms var(--pixiful-ease), visibility 0s linear 0s;
}
.app.zen-mode > .float:not(.lead, .quick-actions, .host-controls, .end-bar, .timeline.context-only, .exit-zen, [data-zen-shown]) {
  visibility: hidden; opacity: 0; pointer-events: none;
  transition: opacity 240ms var(--pixiful-ease), visibility 0s linear 240ms;
}
.app.zen-mode > .bar.lead:not([data-zen-shown], [data-zen-measure]) .hist,
.app.zen-mode > .bar.quick-actions:not([data-zen-shown], [data-zen-measure]) > :not(.save-btn) { display: none !important; }
.app.zen-mode > .bar.quick-actions:not([data-zen-shown]):not(:has(> .save-btn:not([hidden]))) { visibility: hidden; opacity: 0; pointer-events: none; }
.app.zen-mode > [data-zen-shown] { z-index: 3; }
/* Minimal chrome keeps Exit zen mode at the top centre, where Tool options dock: in zen mode
   a top-docked options bar peeks one row lower so it never covers Exit. (A bottom-docked one
   is anchored by bottom, where the margin does nothing.) */
.app[data-chrome="minimal"].zen-mode > .bar.ctx { margin-top: calc(var(--pixiful-ctl) + var(--pixiful-gap)); }
.app.zen-mode[data-zen-idle] > :is(.bar.lead, .bar.quick-actions, .bar.end-bar, .exit-zen):not([data-zen-shown], :hover, :focus-within) {
  opacity: 0.35; transition: opacity 600ms var(--pixiful-ease);
}
.app.stroking.zen-mode > [data-zen-shown] { opacity: 0; pointer-events: none; }
/* Touch handles: a tap or a short drag inward brings that edge's controls in (swipes from the
   screen edge itself belong to the system). 96 × 48 hit area, 36 × 5 pill with a halo for contrast. */
.zen-handle {
  display: none; position: absolute; z-index: 3; padding: 0; border: 0; background: none; cursor: pointer;
  touch-action: none; -webkit-tap-highlight-color: transparent;
}
.zen-handle::before {
  content: ""; position: absolute; inset: 0; margin: auto; border-radius: 999px;
  background: var(--pixiful-label); opacity: 0.55; box-shadow: 0 0 0 1.5px var(--pixiful-surface-solid);
}
.zen-handle:is(:hover, :focus-visible)::before { opacity: 0.8; }
.zen-handle[data-edge="top"], .zen-handle[data-edge="bottom"] { width: 96px; height: 48px; left: calc(var(--pixiful-zen-at) - 48px); }
.zen-handle[data-edge="left"], .zen-handle[data-edge="right"] { width: 48px; height: 96px; top: calc(var(--pixiful-zen-at) - 48px); }
.zen-handle[data-edge="top"] { top: var(--pixiful-zen-inset, var(--pixiful-safe-t)); }
.zen-handle[data-edge="bottom"] { bottom: var(--pixiful-zen-inset, var(--pixiful-safe-b)); }
/* Side handles start inside the edge, clear of most of Android's back-swipe zone. */
.zen-handle[data-edge="left"] { left: var(--pixiful-zen-inset, calc(var(--pixiful-safe-l) + 8px)); }
.zen-handle[data-edge="right"] { right: var(--pixiful-zen-inset, calc(var(--pixiful-safe-r) + 8px)); }
.zen-handle:is([data-edge="top"], [data-edge="bottom"])::before { width: 36px; height: 5px; }
.zen-handle:is([data-edge="left"], [data-edge="right"])::before { width: 5px; height: 36px; }
/* A press racing a pointer reveal reaches the artwork, not a control that just appeared
   (the controls that never left stay live). */
.app.zen-mode > [data-zen-shown][data-zen-fresh]:not(.lead, .quick-actions),
.app.zen-mode > .lead[data-zen-shown][data-zen-fresh] .hist,
.app.zen-mode > .quick-actions[data-zen-shown][data-zen-fresh] > :not(.save-btn) { pointer-events: none; }
@keyframes pixiful-zen-intro { 0%, 100% { opacity: 0.55; } 25%, 75% { opacity: 1; } 50% { opacity: 0.55; } }
.app[data-zen-intro] > .zen-handle::before { animation: pixiful-zen-intro 1.2s var(--pixiful-ease); }
@media (prefers-reduced-motion: reduce) {
  .app.zen-mode > .float { transition: none !important; }
  .app[data-zen-intro] > .zen-handle::before { animation: none; opacity: 1; }
}
/* Without touch the handles are for the keyboard only: in the Tab order, seen when focused. */
.app.zen-mode > .zen-handle:not([hidden]) { display: block; opacity: 0; pointer-events: none; }
.app.zen-mode > .zen-handle:not([hidden]):focus-visible { opacity: 1; }
@media (any-pointer: coarse) {
  .app.zen-mode > .zen-handle:not([hidden]) { opacity: 1; pointer-events: auto; }
}
/* Handles step aside during a stroke, like the rest of the chrome. */
.app.zen-mode.stroking > .zen-handle:not([hidden]) { opacity: 0; pointer-events: none; }
.app[data-host-session].zen-mode .bar.lead { background: var(--pixiful-surface); border-color: var(--pixiful-border); box-shadow: var(--pixiful-shadow); pointer-events: auto; }
.app[data-host-session].zen-mode .bar.lead .doc-btn::before { content: none; }

/* ---------------------------------------------------------------- popovers, menus, dialogs */
.pop, .menu {
  position: absolute; z-index: 20; min-width: 0; padding: 6px;
  max-height: calc(100% - 16px); max-width: calc(100% - 16px); overflow-y: auto; overscroll-behavior: contain;
  background: var(--pixiful-surface-solid); color: var(--pixiful-label);
  border: 0.5px solid var(--pixiful-border); border-radius: var(--pixiful-r-panel);
  box-shadow: var(--pixiful-shadow-pop);
  animation: pe-in var(--pixiful-dur) var(--pixiful-spring);
}
/* A popover taller than its host scrolls; soft edges show where it continues (they sit under the first and last rows at rest). */
.pop, .menu {
  background:
    linear-gradient(var(--pixiful-surface-solid) 40%, transparent) top / 100% 28px no-repeat local,
    linear-gradient(transparent, var(--pixiful-surface-solid) 60%) bottom / 100% 28px no-repeat local,
    linear-gradient(rgba(0, 0, 0, 0.3), transparent) top / 100% 12px no-repeat scroll,
    linear-gradient(transparent, rgba(0, 0, 0, 0.3)) bottom / 100% 12px no-repeat scroll,
    var(--pixiful-surface-solid);
}
.pop.menu-host {
  display: grid; grid-template-rows: minmax(0, auto);
  padding: 0; border: 0; background: none; box-shadow: none; overflow: visible;
  animation-name: pe-fade; pointer-events: none;
}
.menu-stack { position: relative; display: grid; grid-template-rows: minmax(0, auto); min-height: 0; }
.menu {
  min-width: min(234px, calc(100cqw - 16px)); max-width: calc(100cqw - 16px);
  max-height: none; animation: none; pointer-events: auto;
}
.menu:not(.menu-child) { position: static; max-height: var(--pixiful-menu-max-height, calc(100cqh - 16px)); }
.menu-child { width: max-content; }
.menu[inert] { visibility: hidden; }
.menu-note {
  box-sizing: border-box; max-inline-size: 34ch; padding: 5px 10px;
  color: var(--pixiful-label-2); font-size: 12px; line-height: 1.35; overflow-wrap: anywhere;
}
.menu :is(button, a) { display: flex; align-items: center; justify-content: flex-start; width: 100%; height: 30px; padding: 0 10px; gap: 10px; border-radius: 7px; color: inherit; text-decoration: none; }
.menu svg { width: 18px; height: 18px; color: var(--pixiful-label-2); }
.menu [aria-disabled="true"] { color: var(--pixiful-label-3); cursor: default; }
.menu :is(button, a):is(:hover:not([aria-disabled="true"]), :focus-visible, [aria-expanded="true"]) { background: var(--pixiful-accent-fill); color: var(--pixiful-on-accent); outline: none; }
.menu :is(button, a):is(:hover:not([aria-disabled="true"]), :focus-visible, [aria-expanded="true"]) :is(svg, .kbd, .menu-value) { color: inherit; }
.menu-icon { flex: none; display: flex; width: 18px; }
.menu-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.menu .kbd { flex: none; min-inline-size: 18px; margin-inline-start: auto; text-align: center; color: var(--pixiful-label-2); font-size: 12px; }
.menu-value { flex: none; margin-inline-start: auto; color: var(--pixiful-label-2); font-variant-numeric: tabular-nums; }
.submenu-chevron, .menu-check, .menu-external, .menu-action-icon { flex: none; display: flex; margin-inline-start: auto; }
.menu-external svg, .menu-action-icon svg { width: 14px; height: 14px; }
.submenu-chevron { transform: rotate(-90deg); }
.menu-value + .submenu-chevron { margin-inline-start: 0; }
.menu-back .menu-icon { transform: rotate(90deg); }
.menu .panel-back { display: none; }
.menu-replaces-panel .menu .panel-back { display: flex; }
.pop[inert] { visibility: hidden; }
.menu [aria-checked="false"] .menu-check { visibility: hidden; }
.menu hr { border: 0; border-top: 0.5px solid var(--pixiful-separator); margin: 5px 8px; }
@media (pointer: coarse) { .menu :is(button, a) { height: 44px; } }

.scrim { position: absolute; inset: 0; z-index: 30; display: grid; grid-template-rows: minmax(0, 1fr); place-items: center; padding: 12px; background: rgba(0, 0, 0, 0.32); animation: pe-fade var(--pixiful-dur) var(--pixiful-ease); }
@keyframes pe-fade { from { opacity: 0; } to { opacity: 1; } }
.scrim > dialog { position: relative; margin: 0; inset: auto; min-width: 0; inline-size: min(100%, 420px); max-block-size: 100%; }
dialog {
  color: var(--pixiful-label); background: var(--pixiful-surface-solid);
  border: 0.5px solid var(--pixiful-border); border-radius: 16px; box-shadow: var(--pixiful-shadow-pop);
  padding: 0; min-width: 320px; max-width: min(460px, calc(100% - 24px)); max-height: calc(100% - 24px); overflow: auto;
}
dialog[open] { animation: pe-in var(--pixiful-dur) var(--pixiful-ease); }
dialog::backdrop { background: rgba(0, 0, 0, 0.32); }
dialog form { display: flex; flex-direction: column; }
dialog h2 { font-size: 15px; line-height: 20px; margin: 0; padding: 20px 20px 4px; font-weight: 600; }
dialog .body { padding: 10px 20px 16px; display: grid; gap: 12px; }
dialog .row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
dialog .row > * { min-width: 0; }
dialog .row input[type="range"] { flex: 1 1 120px; }
dialog .row input[type="text"] { flex: 1 1 140px; }
dialog .row > span:first-child { min-width: 64px; color: var(--pixiful-label-2); }
dialog .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; padding: 12px 20px 20px; position: sticky; bottom: 0; background: var(--pixiful-surface-solid); }
dialog .actions button { border-radius: 999px; padding: 0 16px; white-space: nowrap; }
dialog .actions button:not(.primary) { background: var(--pixiful-fill); font-weight: 500; }
.recovery-body { display: grid; gap: 10px; min-width: 0; }
.recovery-preview { display: grid; place-items: center; }
.recovery-artwork {
  container-type: size;
  display: grid; place-items: center; inline-size: 36px; block-size: 36px; background: var(--pixiful-matte);
  flex: none; overflow: hidden; border-radius: var(--pixiful-r-ctl); border: 1px solid var(--pixiful-border);
}
.recovery-preview .recovery-artwork { inline-size: 100%; block-size: 144px; }
.recovery-artwork img {
  display: block; inline-size: min(100cqw, calc(100cqh * var(--pixiful-recovery-image-ratio)));
  block-size: auto; aspect-ratio: var(--pixiful-recovery-image-ratio);
}
.recovery-preview-unavailable { padding: 4px 8px; border-radius: var(--pixiful-r-ctl); background: var(--pixiful-surface-solid); color: var(--pixiful-label-2); }
@container (max-height: 460px) {
  .recovery-preview .recovery-artwork { block-size: 92px; }
  .recovery-multiple .recovery-preview { display: none; }
}
.recovery-description, .recovery-reason, .recovery-confirmation p { margin: 0; color: var(--pixiful-label-2); }
.recovery-description:empty, .recovery-reason:empty, .recovery-entry-details:empty { display: none; }
.recovery-list { min-width: 0; margin: 0; padding: 0; border: 0; display: grid; }
.recovery-entry {
  display: flex; align-items: center; gap: 10px; min-height: 44px;
  padding: 6px 8px; border-radius: var(--pixiful-r-ctl); cursor: pointer;
}
.recovery-entry:has(input:checked) { background: var(--pixiful-accent-tint); }
.recovery-entry:has(input:focus-visible) { outline: 2px solid var(--pixiful-accent); outline-offset: -2px; }
.recovery-entry input { flex: none; margin: 0; accent-color: var(--pixiful-accent); }
.recovery-entry-copy { min-width: 0; display: grid; overflow-wrap: anywhere; }
.recovery-entry-title { font-weight: 600; }
.recovery-entry-details { font-size: 12px; color: var(--pixiful-label-2); }
.recovery-confirmation { display: grid; gap: 4px; overflow-wrap: anywhere; }
.recovery-dialog .actions button.danger {
  margin-inline-end: auto; color: var(--pixiful-danger); background: transparent;
  box-shadow: inset 0 0 0 1px var(--pixiful-border);
}
dialog .actions button[aria-disabled="true"] { opacity: .55; cursor: default; }
@container (max-width: 360px) {
  .recovery-dialog .actions button.danger { flex: 1 0 100%; margin: 0; }
}
.recovery-dialog .actions button.danger:last-child { flex: 0 0 auto; margin: 0; }
dialog .presets { display: flex; flex-wrap: wrap; gap: 6px; }
dialog .presets button { background: var(--pixiful-fill-2); height: 32px; padding: 0 12px; border-radius: 999px; font-variant-numeric: tabular-nums; }
dialog .presets button[aria-pressed="true"] { background: var(--pixiful-accent-tint); color: var(--pixiful-accent); font-weight: 600; }
.anchor-grid { display: grid; grid-template-columns: repeat(3, 26px); gap: 4px; }
.anchor-grid button { width: 26px; height: 26px; min-width: 0; padding: 0; background: var(--pixiful-fill-2); border-radius: 6px; }
.anchor-grid button[aria-checked="true"] { background: var(--pixiful-accent-fill); }
.error-text { color: var(--pixiful-danger); }
.error-text:empty { display: none; }
.select-box { position: relative; display: inline-flex; flex: 0 1 auto; min-width: 0; max-width: 100%; }
.select-box select { padding-inline-end: calc(var(--dropdown-size) + var(--dropdown-inset) + 4px); min-width: 0; max-width: 100%; text-overflow: ellipsis; }
.select-box .dropdown-chevron { position: absolute; inset-inline-end: var(--dropdown-inset); inset-block-start: 50%; translate: 0 -50%; }

/* color popover */
.colors { width: min(296px, 100%); padding: 6px; display: grid; gap: 12px; }
.colors-zoom { justify-self: end; border-radius: 999px; }
.app:not([data-zoom-in-colors]) .colors-zoom { display: none; }
.colors-body { display: grid; gap: 12px; }
.palette-row { display: grid; }
.sheet-done { display: none; font-weight: 600; color: var(--pixiful-accent); padding: 0 12px; border-radius: 999px; }
.section-title .title-actions { display: inline-flex; gap: 2px; }
@container pe (max-height: 520px) {
  .sv { height: 96px; }
}
@container pe (max-height: 520px) or (max-width: 640px) {
  .palette-row .swatches { max-height: 112px; overflow-y: auto; }
}
.colors .targets { display: flex; align-items: center; gap: 10px; }
.colors .target { width: 30px; height: 30px; min-width: 0; padding: 0; border-radius: 50%; box-shadow: var(--pixiful-swatch-ring); }
.colors .target[aria-checked="true"] { box-shadow: var(--pixiful-swatch-ring), 0 0 0 2px var(--pixiful-surface-solid), 0 0 0 4px var(--pixiful-accent); }
.colors .targets .grow { flex: 1; }
.colors .targets .which { font-weight: 600; }
.colors .targets button.icon { border-radius: 999px; }
.swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--pixiful-swatch), 1fr)); gap: 8px; justify-items: center; }
.layer .sub:empty { display: none; }
.swatch { width: var(--pixiful-swatch); height: var(--pixiful-swatch); min-width: 0; padding: 0; border-radius: 50%; box-shadow: var(--pixiful-swatch-ring); }
@media (hover: hover) { .swatch:hover:not(:disabled) { transform: scale(1.06); } }
.swatch:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 4px; }
.swatch[aria-selected="true"] { box-shadow: var(--pixiful-swatch-ring), 0 0 0 2px var(--pixiful-surface-solid), 0 0 0 4px var(--pixiful-accent); }
.swatch.add { background: var(--pixiful-fill-2); color: var(--pixiful-label-2); box-shadow: none; }
.swatch.add svg { width: 16px; height: 16px; }
.picker { display: grid; gap: 10px; padding-inline: 8px; }
.sv { position: relative; height: 132px; border-radius: 10px; cursor: crosshair; touch-action: none;
  background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(var(--h) 100% 50%)); }
.hue, .alpha { position: relative; height: 16px; border-radius: 8px; cursor: ew-resize; touch-action: none; }
.hue { background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); }
.alpha { --pixiful-checker-overlay: linear-gradient(to right, transparent, var(--opaque)); }
.knob { position: absolute; width: 16px; height: 16px; margin: -8px 0 0 -8px; border-radius: 50%; border: 3px solid #fff; box-shadow: 0 0 0 0.5px rgba(0,0,0,.4), 0 1px 4px rgba(0,0,0,.4); pointer-events: none; }
.hue .knob, .alpha .knob { top: 50%; }
.picker .row { display: flex; gap: 8px; align-items: center; }
.picker .row input { flex: 1; min-width: 0; }
.picker .preview-chip { width: 32px; height: 32px; border-radius: 8px; flex: none; box-shadow: var(--pixiful-swatch-ring); }
.colors .section-title { font-size: 12px; font-weight: 600; color: var(--pixiful-label-2); display: flex; align-items: center; justify-content: space-between; }
.colors .section-title button { height: 24px; min-width: 24px; padding: 0 6px; color: var(--pixiful-label-2); border-radius: 999px; }

/* shortcuts sheet */
.sheet { columns: 2 230px; column-gap: 28px; padding: 0 0 8px; }
.sheet section { break-inside: avoid; padding-bottom: 14px; }
.scrim > dialog.wide { inline-size: min(100%, 640px); max-width: min(640px, calc(100% - 24px)); }
dialog.wide .actions { position: sticky; bottom: 0; background: var(--pixiful-surface-solid); border-top: 0.5px solid var(--pixiful-separator); }
.sheet div { display: flex; justify-content: space-between; gap: 12px; padding: 5px 0; break-inside: avoid; border-bottom: 0.5px solid var(--pixiful-separator); }
.sheet kbd { font: inherit; color: var(--pixiful-label-2); }
.sheet h3 { font-size: 12px; font-weight: 600; margin: 0 0 4px; color: var(--pixiful-label-2); }

.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* ---------------------------------------------------------------- tooltips */
.tip {
  position: absolute; z-index: 40; pointer-events: none;
  display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 8px;
  max-width: 232px; padding: 6px 10px; border-radius: 10px;
  background: var(--pixiful-tip); color: var(--pixiful-on-tip);
  font-size: 12px; line-height: 16px; box-shadow: var(--pixiful-shadow);
  animation: pe-fade 120ms var(--pixiful-ease);
}
.tip-name { font-weight: 600; }
.tip kbd { font: inherit; opacity: 0.7; }
.tip-about { flex-basis: 100%; opacity: 0.8; text-wrap: pretty; }

/* ---------------------------------------------------------------- options popover */
.options-pop { display: grid; gap: 2px; padding: 2px; width: 280px; max-width: 100%; }
.options-pop .tool-name { font-weight: 600; padding: 8px 10px 4px; }
.options-pop .hint { padding: 4px 10px 8px; color: var(--pixiful-label-2); }
.op-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: calc(var(--pixiful-ctl) + 8px); padding: 2px 4px 2px 10px; }
.op-label { font-weight: 500; }
.op-ctl { display: inline-flex; align-items: center; gap: 2px; }
.op-ctl button.icon { border-radius: 999px; }
.op-switch { width: 100%; height: auto; min-height: calc(var(--pixiful-ctl) + 16px); justify-content: space-between; gap: 12px; padding: 6px 8px 6px 10px; border-radius: 10px; text-align: left; }
.op-text { display: grid; min-width: 0; }
.op-about { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); white-space: normal; }
.sw { position: relative; flex: none; width: 38px; height: 22px; border-radius: 11px; background: var(--pixiful-fill); transition: background-color var(--pixiful-dur) var(--pixiful-ease); }
.sw::after { content: ""; position: absolute; left: 2px; top: 2px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3); transition: translate var(--pixiful-dur) var(--pixiful-spring); }
.op-switch[aria-checked="true"] .sw { background: var(--pixiful-success); }
.op-switch[aria-checked="true"] .sw::after { translate: 16px 0; }
.op-acts { display: grid; gap: 2px; padding-top: 2px; border-top: 0.5px solid var(--pixiful-separator); margin-top: 2px; }
.op-act { justify-content: flex-start; width: 100%; gap: 10px; padding: 0 10px; border-radius: 10px; }
.op-act svg { width: 18px; height: 18px; color: var(--pixiful-label-2); }
.options-pop .native-options > .primary { margin: 6px 4px 4px; }
.bar.ctx .acts { display: inline-flex; align-items: center; gap: 2px; }
.tool-options-trigger { flex: none; }
.tool-options-trigger .tool-glyph { display: inline-flex; }
.tool-options-trigger[aria-expanded="true"] { background: var(--pixiful-fill); }

/* ---------------------------------------------------------------- export preview */
.export-stage { display: grid; place-items: center; min-height: 120px; padding: 16px; border-radius: 12px; background: var(--pixiful-fill-2); }
.export-preview {
  max-width: 100%; border-radius: 3px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.22);
}
.host-image-export { display: grid; gap: 10px; }
.host-image-export p { margin: 0; overflow-wrap: anywhere; }
.host-image-export img { width: var(--host-image-preview-width); height: auto; }
.host-image-export .host-image-name { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; }
.host-image-export .host-image-name > span:first-child { min-width: 0; }
@container (max-height: 460px) {
  .host-image-export .export-stage { min-height: 96px; padding: 12px; }
  .host-image-export img {
    width: min(var(--host-image-preview-width), calc(112px * var(--host-image-preview-ratio)));
  }
}

/* ---------------------------------------------------------------- motion */
/* Controls answer a press; sheets settle; a picked color pops. Nothing on the canvas animates. */
@media (prefers-reduced-motion: no-preference) {
  .icon, .rail button, .seg button, .well, .frame, .toggle, .doc-btn { transition: scale 140ms var(--pixiful-ease), background-color 140ms var(--pixiful-ease); }
  /* The press scales the paint, so a counter-scaled layer keeps the original hit area for mouse and touch. */
  :is(button.icon, .rail button, .seg button, .well, .frame, .toggle, .doc-btn) { position: relative; }
  .icon:active:not(:disabled), .rail button:active, .seg button:active, .well:active, .frame:active, .toggle:active, .doc-btn:active { scale: 0.92; }
  :is(button.icon, .rail button, .seg button, .well, .toggle, .doc-btn):active::after,
  .frame:active::before {
    content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: auto;
    /* 1 / 0.92: undo the press scale so the layer covers the control's resting bounds. */
    scale: 1.0869565217391304;
  }
  .rail button[aria-pressed="true"] svg { animation: pe-pop 300ms var(--pixiful-ease); }
  .quick .swatch::before { transition: scale 140ms var(--pixiful-ease); }
  .quick .swatch.picked::before { animation: pe-pop 300ms var(--pixiful-ease); }
  .well.changed .a { animation: pe-pop 300ms var(--pixiful-ease); }
  /* Undo and Redo arrive with the first edit. */
  .app.has-history .bar.lead button.hist { animation: pe-in 260ms var(--pixiful-spring); }
  /* First run: the cue under the paper breathes twice, then rests. It is visible from the first frame. */
  .start-hint { animation: pe-breathe 2.6s ease-in-out 900ms 2; }
  .stage[data-art-room="low"] .start-hint { animation: pe-hint-leave 600ms var(--pixiful-ease) 4s forwards; }
}
@keyframes pe-breathe { 50% { opacity: 0.4; } }

/* ---------------------------------------------------------------- forced colors */
@media (forced-colors: active) {
  button.primary { forced-color-adjust: none; background: Highlight; color: HighlightText; }
  input, select { border: 1px solid ButtonText; }
  /* Color controls must show real colors; states use system colors. */
  .artwork-checker, .checks, .quick .swatch::before, .sv, .hue, .alpha, .stage canvas { forced-color-adjust: none; }
  .rail button[aria-pressed="true"], .seg button[aria-checked="true"], .layer.selected, .frame.frame-current,
  .swatch[aria-selected="true"], .colors .target[aria-checked="true"], button[aria-pressed="true"] { outline: 3px solid Highlight; outline-offset: 1px; }
  .sw { forced-color-adjust: none; }
  .op-switch[aria-checked="true"] .sw { background: Highlight; }
  .tip { border: 1px solid CanvasText; }
  .float, .pop, .menu, dialog { border: 1px solid CanvasText; }
}

/* ---------------------------------------------------------------- measured layout */
/* Tool options drop to a second row when they would touch the side groups. */
.app.ctx-below .bar.ctx { top: var(--pixiful-host-ctx-top, calc(var(--pixiful-edge-t) + var(--pixiful-gap) + var(--pixiful-ctl) + 12px)); }
.app.ctx-below .panel { top: calc(var(--pixiful-edge-t) + var(--pixiful-gap) * 2 + (var(--pixiful-ctl) + 12px) * 2); max-height: calc(100% - (var(--pixiful-gap) * 5 + var(--pixiful-ctl) * 3 + 32px)); }
/* Side groups shed secondary buttons (also in the Document menu) when they would collide. */
.app.tight .bar.quick-actions :is(.opt, [data-panel-shortcut="timeline"]), .app.tight .bar.lead .opt { display: none; }
.app.tl-compact .timeline .wide-only { display: none; }
/* At least one whole tile (and its focus room): a single frame leaves no gap before New frame. */
.timeline .frame-list { flex: 1 1 auto; min-width: calc(var(--pixiful-ctl) + 10px); }
.app.tighter .bar.lead .opt2, .app.tighter .bar.lead .sep { display: none; }
/* Smallest touch embeds: Layers steps back into the Document menu (Show layers). */
.app.tiniest .bar.quick-actions .panel-shortcut { display: none; }
/* Beside Save, Export steps back into the Main menu first, then zen mode into the Panels menu (and F). */
.app.export-tight .bar.quick-actions .export-btn.opt { display: none; }
.app.fit-tight .bar.quick-actions .toolbar-fit { display: none; }
.app.zen-tight:not(.zen-mode) .bar.lead .zen-btn { display: none; }
.save-btn { position: relative; }
.save-btn[aria-disabled="true"] { cursor: default; }
.save-glyph { display: contents; }
.save-btn:has(.save-indicator:not([hidden])) .save-glyph > svg { visibility: hidden; }
.save-indicator:not([hidden]) {
  position: absolute; inset: 0; margin: auto; pointer-events: none;
  display: grid; place-items: center; inline-size: 16px; block-size: 16px;
}
.save-indicator .icon { width: 16px; height: 16px; }
.save-indicator[data-state="saving"]::before {
  content: ""; width: 12px; height: 12px; border: 1.5px solid currentColor; border-inline-end-color: transparent;
  border-radius: 50%; animation: pe-save-spin .7s linear infinite;
}
@keyframes pe-save-spin { to { transform: rotate(1turn); } }
@media (prefers-reduced-motion: reduce) { .save-indicator[data-state="saving"]::before { animation: none; } }
.app.tightest .bar.quick-actions .sep { display: none; }
/* Wide but short hosts: the options collapse into one Options button at the top center. */
.options-more { display: none; border-radius: 999px; left: var(--pixiful-host-ctx-x, 50%); transform: translateX(-50%); top: var(--pixiful-host-ctx-top, var(--pixiful-edge-t)); }
.app.ctx-collapsed .options-more { display: inline-flex; }
.app.ctx-collapsed:not(.ctx-live) .bar.ctx { display: none; }
/* Tight compact hosts: the dock shows the current tool (pressing it opens all tools) and shares its row with the colors. */
.app.tools-collapsed .rail > button[data-tool]:not([data-current]), .app.tools-collapsed .rail > button[data-host-tool]:not([data-current]), .app.tools-collapsed .rail .rule { display: none; }
.app.short .quick { display: none; }
.app.short .palette { right: auto; width: max-content; }
.app.tools-collapsed .rail {
  right: auto; margin: 0; transform: none; flex-wrap: nowrap; width: auto;
}
.app.tools-collapsed.rail-2col .rail { grid-template-columns: auto; }
.panel-chip {
  width: max-content; height: calc(var(--pixiful-ctl) + 12px);
  padding-inline: 10px; border-radius: 999px; visibility: hidden; pointer-events: none;
}
.panel-chip > span { display: inline-flex; }
.panel-chip[data-docked] { visibility: visible; pointer-events: auto; }
@container pe (max-width: 300px) and (max-height: 200px) {
  .panel-chip .panel-chip-label { display: none; }
  .app.short .quick-options .dropdown-chevron, .zoombar[data-density="compact"] .dropdown-chevron { display: none; }
}
.app > .float[data-launcher],
.app.ctx-live > .float.bar.ctx[data-launcher] { display: none; }
.app > .float[data-docked] {
  inset: auto; left: var(--pixiful-dock-x); top: var(--pixiful-dock-y);
  margin: 0; transform: none; translate: none;
  width: var(--pixiful-dock-width);
}
.app > .zoombar[data-docked] { width: max-content; }
.app > .panel[data-docked] {
  left: auto; right: var(--pixiful-dock-r, var(--pixiful-edge-r));
  width: var(--pixiful-panel-effective-w);
}
.app > .panel[data-docked][data-dock-edge="left"] { left: var(--pixiful-dock-x); right: auto; }
/* Docked at the bottom, a window keeps its bottom edge still and grows up. */
.app > .panel[data-docked][data-dock-edge="bottom"] { top: auto; bottom: var(--pixiful-dock-b); }
.app > .panel[data-docked] .layer-list { min-height: 0; }
.app > .panel:not([data-docked]) { max-height: none; }
.dock-overflow {
  inset: auto var(--pixiful-edge-r) var(--pixiful-edge-b) var(--pixiful-edge-l);
  display: flex; flex-wrap: wrap; align-content: flex-start; align-items: flex-start; gap: 8px;
  max-height: min(60%, calc(100% - var(--pixiful-edge-t) - var(--pixiful-edge-b)));
  overflow: auto; overscroll-behavior: contain; padding: 6px; border-radius: 16px;
}
.dock-overflow > .float {
  position: static; translate: none; transform: none; margin: 0;
  max-width: 100%; flex: none;
}
.dock-overflow > .palette { width: max-content; }
.dock-overflow > .panel { width: min(100%, var(--pixiful-panel-effective-w)); height: auto; max-height: none; min-width: 0; }
.dock-overflow :is(.panel-resize, .panel-resize-corner) { display: none; }
.panel-chip-content > .float {
  position: relative; inset: auto; translate: none; transform: none;
  max-height: none; max-width: min(100%, calc(100cqw - 32px)); margin: 0;
}
/* An inline-size container has no intrinsic content width in a shrink-to-fit popover. */
.panel-chip-content > .panel { width: var(--pixiful-panel-effective-w); height: auto; min-width: 0; }
/* Subtract the popover's padding and border so Layers owns the scroll. */
.panel-chip-content > #layers-panel { max-height: calc(var(--pixiful-panel-pop-max-height) - 14px); }
.panel-chip-content .layer-list { min-height: 0; }
.panel-chip-content > .timeline { height: auto; min-height: calc(var(--pixiful-ctl) + 12px); }
.panel-chip-content :is(.panel-resize, .panel-resize-corner) { display: none; }
.tools-pop { display: grid; grid-template-columns: repeat(4, var(--pixiful-tool)); gap: 4px; padding: 6px; }
.tools-pop button { width: var(--pixiful-tool); height: var(--pixiful-tool); border-radius: 50%; }
.tools-pop button[aria-pressed="true"] { background: var(--pixiful-accent-fill); color: var(--pixiful-on-accent); }
.options-more.tool-options-trigger { height: calc(var(--pixiful-ctl) + 12px); }
.options-more[aria-expanded="true"] { background: var(--pixiful-fill); }

/* ---------------------------------------------------------------- chrome modes */
.app[data-chrome="minimal"] .bar:not(.ctx),
.app[data-chrome="minimal"] .host-status,
.app[data-chrome="none"] .host-status,
.app.zen-mode .host-status { display: none; }
.app[data-chrome="none"] .float { display: none; }

/* Measure hosted options at their natural width even when positioned off center. */
@container pe (width > 640px) {
  .app:has(.host-controls:not([hidden])) .bar.ctx { width: max-content; }
}
/* ---------------------------------------------------------------- compact hosts (embeds, phones) */
@container pe (max-width: 1000px) {
  .bar.ctx .hint { display: none; }
}
button.toggle { gap: 6px; padding: 0 10px; color: var(--pixiful-label-2); font-weight: 500; border-radius: 999px; white-space: nowrap; flex: none; }
button.toggle[aria-pressed="true"] { background: var(--pixiful-fill); color: var(--pixiful-label); }
button.toggle[aria-pressed="true"] svg { color: var(--pixiful-accent); }
button.toggle svg { width: 18px; height: 18px; }
/* Toggle labels collapse to icons only when the options would not otherwise fit (measured). */
.app.ctx-icons .bar.ctx button.toggle .label-text { display: none; }
.app.ctx-icons .bar.ctx button.toggle { padding: 0; width: var(--pixiful-ctl); }
@container pe (max-width: 640px) {
  /* A bottom stack: tools in a dock, colors in a row above it, selection actions above that. */
  .rail { top: auto; bottom: var(--pixiful-edge-b); left: 50%; transform: translateX(-50%); flex-direction: row; max-width: calc(100% - 2 * var(--pixiful-gap)); max-height: none; overflow-x: auto; overflow-y: hidden; border-radius: 999px; }
  .rail { gap: 0; width: max-content; min-height: calc(var(--pixiful-ctl) + 12px); padding: 0 calc((var(--pixiful-ctl) + 12px - var(--pixiful-tool)) / 2); }
  /* With a mouse, a dock a little too wide narrows its buttons rather than cutting off the last; touch keeps 44 px (below). */
  .rail > button { flex: 0 1 auto; min-width: 34px; }
  .rail .rule { display: none; }
  .palette {
    left: var(--pixiful-edge-l); right: var(--pixiful-edge-r); translate: none; max-width: none;
    bottom: var(--pixiful-edge-b);
    height: calc(var(--pixiful-ctl) + 12px); padding: 0 4px;
  }
  .quick { flex: 1 1 0; max-width: none; }
  /* Tool options that fit the top row (.ctx-top) stay there; otherwise they open from Options. */
  .app:not(.ctx-top) .quick-options { display: inline-flex; flex: none; border-radius: 999px; color: var(--pixiful-label-2); }
  .quick-options[aria-expanded="true"] { background: var(--pixiful-fill); color: var(--pixiful-label); }
  /* Tool options open from the Options button; the bar itself shows only while a selection is active. */
  .app:not(.ctx-top) .bar.ctx { display: none; top: auto; bottom: var(--pixiful-edge-b); padding: 0 6px; gap: 2px; }
  .app.ctx-live:not(.ctx-top) .bar.ctx { display: flex; }
  .app:not(.ctx-top) .bar.ctx :is(.tool-options-trigger, .seg, .value, .native-options > button.icon, .native-options > button.toggle, .native-options > .sep, .host-options-inline) { display: none; }
  .app.ctx-tight .bar.ctx .acts .xf { display: none; }
  /* The color popover becomes a bottom sheet. */
  .pop:has(.colors) { left: 12px !important; right: 12px !important; top: auto !important; bottom: var(--pixiful-edge-b) !important; width: auto !important; border-radius: 20px; max-height: 60%; overflow: auto; overscroll-behavior: contain; }
  .pop:has(.colors) .colors { width: 100%; }
  .pop:has(.colors) .sheet-done { display: inline-flex; }
  .pop:has(.colors) .targets { flex-wrap: wrap; gap: 6px; min-width: 0; }
  .pop:has(.colors) .targets .pin { display: none; }
  .pop:has(.colors) .colors, .pop:has(.colors) .colors-body { grid-template-columns: minmax(0, 1fr); min-width: 0; }
  .pop:has(.options-pop) { max-width: calc(100% - 16px); }
  .app:has(.timeline-context:not([hidden])) .layer-list { min-height: 0; }
  .panel {
    --pixiful-sheet-w: calc(100cqw - var(--pixiful-edge-l) - var(--pixiful-edge-r));
    z-index: 4;
    min-width: min(var(--pixiful-panel-min-w, var(--pixiful-layer-min-w)), var(--pixiful-sheet-w)); max-width: var(--pixiful-sheet-w);
    max-height: calc(100% - (var(--pixiful-gap) * 5 + var(--pixiful-ctl) * 2 + var(--pixiful-tool) + 30px));
  }
  /* Narrow hosts: the panel is a sheet that resizes only by touch. */
  .panel { --pixiful-resize-display: none; }
  @media (pointer: coarse) { .panel { --pixiful-resize-display: grid; } }
  .timeline {
    /* Never wider than the host: a long filmstrip scrolls inside it. */
    left: var(--pixiful-gap); right: var(--pixiful-gap); transform: none; max-width: calc(100% - 2 * var(--pixiful-gap)); z-index: 4;
    bottom: var(--pixiful-edge-b);
    height: auto; min-height: calc(var(--pixiful-ctl) + 12px); padding: 0 6px; border-radius: calc((var(--pixiful-ctl) + 12px) / 2);
  }
  .timeline .frame-list { flex: 1 1 auto; }
}
.app:has(.host-controls:not([hidden])) > .panel:not([data-docked]) {
  top: max(calc(var(--pixiful-edge-t) + var(--pixiful-gap) + var(--pixiful-ctl) + 12px), var(--pixiful-protected-bottom, 0px));
  max-height: calc(100% - var(--pixiful-protected-bottom, 0px) - var(--pixiful-edge-b));
}
@container pe (max-width: 360px) {
  .rail:not([data-orient]) { flex-wrap: wrap; justify-content: center; align-content: center; overflow: visible; padding: 1px calc((var(--pixiful-ctl) + 12px - var(--pixiful-tool)) / 2); left: var(--pixiful-safe-l); right: var(--pixiful-safe-r); transform: none; margin-inline: auto; width: fit-content; max-width: calc(100% - 4px - var(--pixiful-safe-l) - var(--pixiful-safe-r)); border-radius: 24px; }
}
/* Touch phones: the dock drops its own padding and border so its 44 px tools fill it edge to edge
   (the end buttons carry the rounded ends) and keeps narrower side gutters than the other bars:
   eight tools fit 360 px. A dock that still overflows collapses to the current tool (layout.ts)
   rather than shrinking a target below 44 px. The hairline is drawn as an outline, outside layout. */
@container pe (max-width: 640px) {
  @media (pointer: coarse) {
    .app:not(.tools-collapsed) > .rail:not([data-orient]) {
      --pixiful-rail-gutter: 4px;
      flex-wrap: nowrap; overflow-x: auto; overflow-y: hidden; padding-block: 0; padding-inline: 0;
      border-width: 0; border-radius: 999px; outline: 0.5px solid var(--pixiful-border); outline-offset: -0.5px;
      max-width: calc(100% - 2 * var(--pixiful-rail-gutter) - var(--pixiful-safe-l) - var(--pixiful-safe-r));
    }
    .app:not(.tools-collapsed) > .rail:not([data-orient]) > button { flex: none; min-width: 44px; }
  }
}
@container pe (max-width: 440px) {
  .host-controls .host-select { flex-direction: column; align-items: stretch; gap: 2px; min-width: calc(var(--pixiful-ctl) + 2ch); }
  .host-controls .host-select select { width: 100%; padding-inline-start: 6px; }
  .bar.lead .sep { display: none; }
}

.app[data-chrome="full"].tools-off .rail,
.app[data-chrome="full"].colors-off :is(.well, .palette),
.app[data-chrome="full"].zoom-off :is(.zoombar, .palette-zoom),
.app[data-chrome="full"].options-off :is(.tool-options-trigger, .host-options-inline, .native-options > :not(.acts, .primary)),
.app[data-chrome="full"].options-off .options-more,
.app[data-chrome="full"].options-off:not(.ctx-live) .bar.ctx { display: none; }
/* The top-right capsule owns this menu, so the Main menu is the only way to hide it. */
.app[data-chrome="full"].quick-actions-off .bar.quick-actions { display: none; }
@container pe (max-width: 640px) {
  .app[data-chrome="full"].colors-off:not(.ctx-top, .options-off) .options-more { display: inline-flex; }
}
.app > .float.bar.ctx[data-docked] {
  inset: auto; left: var(--pixiful-dock-x); top: var(--pixiful-dock-y);
}
`;
