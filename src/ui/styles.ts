/**
 * "Studio" — the editor's design system (iteration 2).
 *
 * Canvas first: the artwork sits on a full-bleed neutral matte and every
 * control floats above it in a few near-opaque groups, after the conventions
 * of Apple's pro editors on Mac and iPad (one tool column, the active tool's
 * options in the centre, toggled panels, one primary action).
 *
 * Tokens are CSS custom properties prefixed `--pe-` so hosts can theme the
 * editor from outside its shadow root.
 */
export const STYLES = /* css */ `
:host {
  display: block;
  position: relative;
  min-width: 0;
  min-height: 0;
  height: 100%;
  contain: layout paint;
  color-scheme: dark;

  /* matte & surfaces (dark) */
  --pe-matte: #161618;
  --pe-surface: rgba(38, 38, 42, 0.94);
  --pe-surface-solid: #26262a;
  --pe-surface-2: #2f2f34;
  --pe-seg-on: #3a3a3f;
  --pe-border: rgba(255, 255, 255, 0.1);
  --pe-separator: rgba(255, 255, 255, 0.1);
  --pe-fill: rgba(118, 118, 128, 0.24);
  --pe-fill-2: rgba(118, 118, 128, 0.16);
  --pe-hover: rgba(255, 255, 255, 0.08);
  --pe-press: rgba(255, 255, 255, 0.14);
  /* labels */
  --pe-label: rgba(255, 255, 255, 0.92);
  --pe-label-2: rgba(235, 235, 245, 0.68);
  --pe-label-3: rgba(235, 235, 245, 0.46);
  /* accent: indicator vs. fill behind white text (AA) */
  --pe-accent: #0a84ff;
  --pe-accent-fill: #0062cc;
  --pe-accent-fill-hover: #0a6fe0;
  --pe-accent-tint: rgba(10, 132, 255, 0.22);
  --pe-on-accent: #ffffff;
  --pe-danger: #ff6961;
  --pe-success: #30d158;
  /* canvas */
  --pe-check-a: #5e5e63;
  --pe-grid: rgba(0, 0, 0, 0.18);
  --pe-check-b: #56565b;
  --pe-mark: rgba(255, 255, 255, 0.36);
  --pe-artboard-shadow-color: rgba(0, 0, 0, 0.5);
  /* hairline that keeps any swatch colour visible on the surface */
  --pe-swatch-ring: inset 0 0 0 1px rgba(235, 235, 245, 0.42);
  /* depth */
  --pe-shadow: 0 8px 28px rgba(0, 0, 0, 0.38), 0 1px 3px rgba(0, 0, 0, 0.32);
  --pe-shadow-pop: 0 18px 50px rgba(0, 0, 0, 0.5), 0 2px 6px rgba(0, 0, 0, 0.35);
  --pe-blur: none; /* surfaces are near-opaque; blur over a live canvas would cost frames for no visible effect */
  /* geometry */
  --pe-gap: 12px;
  /* safe areas (notch, home indicator): opt-in via the safe-area attribute */
  --pe-safe-t: 0px; --pe-safe-r: 0px; --pe-safe-b: 0px; --pe-safe-l: 0px;
  --pe-edge-t: calc(var(--pe-gap) + var(--pe-safe-t));
  --pe-edge-r: calc(var(--pe-gap) + var(--pe-safe-r));
  --pe-edge-b: calc(var(--pe-gap) + var(--pe-safe-b));
  --pe-edge-l: calc(var(--pe-gap) + var(--pe-safe-l));
  --pe-ctl: 32px;
  --pe-tool: 40px;
  --pe-swatch: 28px;
  --pe-r-panel: 14px;
  --pe-r-ctl: 8px;
  /* type */
  --pe-font: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, "Segoe UI Variable Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  --pe-ease: cubic-bezier(0.2, 0, 0, 1);
  --pe-dur: 200ms;
  font: 400 13px/18px var(--pe-font);
  letter-spacing: -0.006em;
  -webkit-font-smoothing: antialiased;
  font-variant-numeric: tabular-nums;
}
:host([safe-area]) {
  --pe-safe-t: env(safe-area-inset-top, 0px); --pe-safe-r: env(safe-area-inset-right, 0px);
  --pe-safe-b: env(safe-area-inset-bottom, 0px); --pe-safe-l: env(safe-area-inset-left, 0px);
}
:host([theme="light"]) {
  color-scheme: light;
  --pe-matte: #ececf0;
  --pe-surface: rgba(255, 255, 255, 0.95);
  --pe-surface-solid: #ffffff;
  --pe-surface-2: #f2f2f6;
  --pe-seg-on: #ffffff;
  --pe-border: rgba(0, 0, 0, 0.09);
  --pe-separator: rgba(60, 60, 67, 0.16);
  --pe-fill: rgba(118, 118, 128, 0.16);
  --pe-fill-2: rgba(118, 118, 128, 0.1);
  --pe-hover: rgba(0, 0, 0, 0.05);
  --pe-press: rgba(0, 0, 0, 0.1);
  --pe-label: rgba(0, 0, 0, 0.88);
  --pe-label-2: rgba(60, 60, 67, 0.78);
  --pe-label-3: rgba(60, 60, 67, 0.56);
  --pe-accent: #007aff;
  --pe-accent-fill: #0062cc;
  --pe-accent-fill-hover: #0055b3;
  --pe-accent-tint: rgba(0, 122, 255, 0.14);
  --pe-danger: #d70015;
  --pe-success: #248a3d;
  --pe-check-a: #ffffff;
  --pe-check-b: #e9e9ee;
  --pe-grid: rgba(0, 0, 0, 0.07);
  --pe-mark: rgba(0, 0, 0, 0.32);
  --pe-artboard-shadow-color: rgba(30, 30, 70, 0.16);
  --pe-swatch-ring: inset 0 0 0 1px rgba(60, 60, 67, 0.6);
  --pe-shadow: 0 8px 28px rgba(20, 20, 50, 0.12), 0 1px 3px rgba(0, 0, 0, 0.08);
  --pe-shadow-pop: 0 18px 50px rgba(20, 20, 50, 0.2), 0 2px 6px rgba(0, 0, 0, 0.1);
}
@media (prefers-color-scheme: light) {
  /* identical to theme="light" */
  :host([theme="auto"]) {
    color-scheme: light;
    --pe-matte: #ececf0;
    --pe-surface: rgba(255, 255, 255, 0.95);
    --pe-surface-solid: #ffffff;
    --pe-surface-2: #f2f2f6;
  --pe-seg-on: #ffffff;
    --pe-border: rgba(0, 0, 0, 0.09);
    --pe-separator: rgba(60, 60, 67, 0.16);
    --pe-fill: rgba(118, 118, 128, 0.16);
    --pe-fill-2: rgba(118, 118, 128, 0.1);
    --pe-hover: rgba(0, 0, 0, 0.05);
    --pe-press: rgba(0, 0, 0, 0.1);
    --pe-label: rgba(0, 0, 0, 0.88);
    --pe-label-2: rgba(60, 60, 67, 0.78);
    --pe-label-3: rgba(60, 60, 67, 0.56);
    --pe-accent: #007aff;
    --pe-accent-fill: #0062cc;
    --pe-accent-fill-hover: #0055b3;
    --pe-accent-tint: rgba(0, 122, 255, 0.14);
    --pe-danger: #d70015;
    --pe-success: #248a3d;
    --pe-check-a: #ffffff;
    --pe-check-b: #e9e9ee;
    --pe-grid: rgba(0, 0, 0, 0.07);
    --pe-mark: rgba(0, 0, 0, 0.32);
    --pe-artboard-shadow-color: rgba(30, 30, 70, 0.16);
    --pe-swatch-ring: inset 0 0 0 1px rgba(60, 60, 67, 0.6);
    --pe-shadow: 0 8px 28px rgba(20, 20, 50, 0.12), 0 1px 3px rgba(0, 0, 0, 0.08);
    --pe-shadow-pop: 0 18px 50px rgba(20, 20, 50, 0.2), 0 2px 6px rgba(0, 0, 0, 0.1);
  }
}
/* Touch and pen: Apple's 44 pt minimum */
@media (pointer: coarse) {
  :host { --pe-ctl: 44px; --pe-tool: 44px; --pe-swatch: 44px; font-size: 15px; }
  .colors .target { width: 44px !important; height: 44px !important; }
  .colors .section-title button { height: 44px !important; min-width: 44px !important; }
  .hue, .alpha { height: 28px !important; border-radius: 14px !important; }
  .picker { padding-inline: 12px; }
  .hue::before, .alpha::before { content: ""; position: absolute; inset: -8px 0; }
  .knob { width: 24px !important; height: 24px !important; margin: -12px 0 0 -12px !important; }
  input[type="range"] { height: 44px; }
  .timeline .ms input { height: 44px !important; }
  .menu .kbd { display: none; }
  .anchor-grid { grid-template-columns: repeat(3, 44px) !important; }
  .anchor-grid button { width: 44px !important; height: 44px !important; }
  dialog .presets button, dialog .seg button { height: 44px !important; min-width: 44px !important; }
}
@media (prefers-reduced-motion: reduce) { :host { --pe-dur: 0ms; } }
/* Reduced transparency / increased contrast: fully opaque, stronger edges */
@media (prefers-reduced-transparency: reduce) { :host { --pe-surface: var(--pe-surface-solid); --pe-blur: none; } }
@media (prefers-contrast: more) {
  :host { --pe-surface: var(--pe-surface-solid); --pe-blur: none; --pe-border: var(--pe-label-3); --pe-label-2: var(--pe-label); }
}

*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
::selection { background: var(--pe-accent-tint); }
* { scrollbar-width: thin; scrollbar-color: var(--pe-fill) transparent; }

.app {
  position: absolute; inset: 0;
  overflow: hidden;
  background: var(--pe-matte);
  color: var(--pe-label);
  container: pe / size;
  user-select: none; -webkit-user-select: none;
}

/* ---------------------------------------------------------------- controls */
button {
  font: inherit; color: inherit; letter-spacing: inherit;
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: var(--pe-ctl); min-width: var(--pe-ctl); padding: 0 10px;
  border: 0; border-radius: var(--pe-r-ctl);
  background: transparent; cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
button.icon { padding: 0; width: var(--pe-ctl); }
/* background-color only: swatches keep their colour layer under hover and press */
@media (hover: hover) { button:hover:not(:disabled) { background-color: var(--pe-hover); } }
button:active:not(:disabled) { background-color: var(--pe-press); }
button:disabled { color: var(--pe-label-3); cursor: default; }
button[aria-pressed="true"] { background-color: var(--pe-fill); }
button.labelled { font-weight: 600; padding: 0 12px 0 10px; }
button.primary { background: var(--pe-accent-fill); color: var(--pe-on-accent); font-weight: 600; padding: 0 14px; border-radius: 999px; }
button.primary:hover:not(:disabled) { background: var(--pe-accent-fill-hover); }
button.secondary { background: var(--pe-fill); font-weight: 600; padding: 0 14px; border-radius: 999px; }
button.danger { color: var(--pe-danger); }
:focus { outline: none; }
:focus-visible { outline: 2px solid var(--pe-accent); outline-offset: 1px; }
.icon svg, svg.icon { width: 20px; height: 20px; flex: none; }
.sep { width: 1px; height: 18px; background: var(--pe-separator); margin: 0 6px; flex: none; }
.muted { color: var(--pe-label-2); white-space: nowrap; }
.value { font-weight: 600; min-width: 2.2em; text-align: center; }

.seg { display: inline-flex; padding: 2px; gap: 2px; border-radius: 9px; background: var(--pe-fill-2); }
.seg button { height: calc(var(--pe-ctl) - 4px); min-width: calc(var(--pe-ctl) - 4px); padding: 0 8px; border-radius: 7px; color: var(--pe-label-2); }
.seg button[aria-checked="true"] { background: var(--pe-seg-on); color: var(--pe-label); box-shadow: 0 1px 3px rgba(0,0,0,.18), 0 0 0 0.5px var(--pe-separator); }

/* Switch: the button is a full-size target; the iOS-style track is drawn inside it. */
.switch { position: relative; width: max(var(--pe-ctl), 46px); height: var(--pe-ctl); min-width: 0; padding: 0; border-radius: 999px; flex: none; }
.switch:hover:not(:disabled), .switch:active:not(:disabled) { background: transparent; }
.switch::before { content: ""; position: absolute; left: 50%; top: 50%; width: 38px; height: 22px; margin: -11px 0 0 -19px; border-radius: 11px; background: var(--pe-fill); transition: background-color var(--pe-dur) var(--pe-ease); }
.switch::after { content: ""; position: absolute; left: 50%; top: 50%; width: 18px; height: 18px; margin: -9px 0 0 -17px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.3); transition: transform var(--pe-dur) var(--pe-ease); }
.switch[aria-checked="true"]::before { background: var(--pe-success); }
.switch[aria-checked="true"]::after { transform: translateX(16px); }
@media (pointer: coarse) {
  .switch { width: 54px; }
  .switch::before { width: 50px; height: 30px; margin: -15px 0 0 -25px; border-radius: 15px; }
  .switch::after { width: 26px; height: 26px; margin: -13px 0 0 -23px; }
  .switch[aria-checked="true"]::after { transform: translateX(20px); }
}

input[type="text"], input[type="number"], select {
  font: inherit; color: var(--pe-label);
  height: var(--pe-ctl); padding: 0 10px;
  border: 0; border-radius: var(--pe-r-ctl);
  background: var(--pe-fill-2);
  font-variant-numeric: tabular-nums;
}
input[type="number"] { width: 72px; }
input:focus-visible, select:focus-visible { outline: 2px solid var(--pe-accent); outline-offset: 0; }
select { appearance: none; -webkit-appearance: none; padding-right: 28px; }
input[type="range"] { accent-color: var(--pe-accent); width: 120px; height: var(--pe-ctl); margin: 0; }

/* ---------------------------------------------------------------- stage */
.stage { position: absolute; inset: 0; z-index: 0; touch-action: none; background: var(--pe-matte); }
.stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.stage canvas:focus-visible { outline: none; box-shadow: inset 0 0 0 2px var(--pe-accent); }
.drop {
  position: absolute; inset: 16px; display: none; place-items: center;
  border: 2px dashed var(--pe-accent); border-radius: 18px;
  background: var(--pe-accent-tint); font-weight: 600; font-size: 15px;
}
.stage.dragging .drop { display: grid; }
.start-hint {
  position: absolute; left: var(--pe-art-x, 50%); top: calc(var(--pe-art-bottom, 50%) + 14px); transform: translateX(-50%);
  font-size: 12px; color: var(--pe-label-2); white-space: nowrap; pointer-events: none; z-index: 1; text-align: center;
}
.app.stroking .start-hint { display: none; }
/* Little room under the artboard: the cue sits on its lower edge on a plate (it goes at the first mark). */
.stage[data-art-room="low"] .start-hint {
  top: calc(var(--pe-art-bottom, 50%) - 34px); padding: 3px 10px; border-radius: 999px;
  background: var(--pe-surface-solid); box-shadow: var(--pe-shadow); z-index: 2;
}

/* ---------------------------------------------------------------- floating groups */
.float {
  position: absolute;
  z-index: 2;
  background: var(--pe-surface);
  -webkit-backdrop-filter: var(--pe-blur); backdrop-filter: var(--pe-blur);
  border: 0.5px solid var(--pe-border);
  box-shadow: var(--pe-shadow);
}
.bar {
  top: var(--pe-edge-t);
  display: flex; align-items: center; gap: 2px;
  height: calc(var(--pe-ctl) + 12px); padding: 0 6px;
  border-radius: 999px;
}
.bar.lead { left: var(--pe-edge-l); }
.bar.trail { right: var(--pe-edge-r); }
.bar.ctx { left: 50%; transform: translateX(-50%); padding: 0 8px 0 16px; gap: 8px; max-width: calc(100% - 2 * var(--pe-gap)); overflow-x: auto; scrollbar-width: none; }
.bar.ctx:empty { display: none; }
.bar.ctx .tool-name { font-weight: 600; white-space: nowrap; }
.bar.ctx .hint { color: var(--pe-label-2); white-space: nowrap; padding-right: 8px; }
.doc-btn { font-weight: 600; gap: 4px; padding: 0 6px 0 12px; max-width: 26ch; border-radius: 999px; }
.doc-btn .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.doc-btn .dot[hidden] { display: block !important; visibility: hidden; }
.doc-btn .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--pe-label-3); flex: none; margin-left: 4px; }
.doc-btn svg { width: 16px; height: 16px; color: var(--pe-label-2); }
.doc-btn .doc-glyph { display: none; }
.doc-btn .doc-glyph svg { width: 18px; height: 18px; color: var(--pe-label); }
.bar button:not(.primary):not(.doc-btn) { border-radius: 999px; }

/* tool rail */
.rail {
  left: var(--pe-edge-l); top: var(--pe-rail-top, 50%); transform: var(--pe-rail-shift, translateY(-50%));
  display: flex; flex-direction: column; align-items: center; gap: 4px;
  padding: 6px; border-radius: calc(var(--pe-tool) / 2 + 6px);
  max-height: calc(100% - 2 * (var(--pe-ctl) + 12px) - 4 * var(--pe-gap));
  overflow-y: auto; scrollbar-width: none;
}
.rail button { width: var(--pe-tool); height: var(--pe-tool); min-width: 0; padding: 0; border-radius: 50%; flex: none; }
.rail button svg { width: 21px; height: 21px; }
.rail button[aria-pressed="true"] { background: var(--pe-accent-fill); color: var(--pe-on-accent); }
.rail .rule { width: 22px; height: 1px; background: var(--pe-separator); margin: 3px 0; flex: none; }
.app.rail-2col .rail { display: grid; grid-template-columns: repeat(var(--pe-rail-cols, 2), var(--pe-tool)); gap: 4px; border-radius: 22px; overflow: visible; max-height: none; }
.app.rail-2col .rail .rule { display: none; }
.well { position: relative; width: var(--pe-tool); height: calc(var(--pe-tool) + 4px); padding: 0; border-radius: 12px; flex: none; }
/* Colour well: two overlapping rounded swatches (primary in front), each with a ring that reads in both themes. */
.well .a, .well .b { position: absolute; border-radius: 50%; }
.well { background: var(--pe-fill-2); }
.well .b { outline: 0.5px solid var(--pe-separator); }
.well[aria-expanded="true"] { background: var(--pe-fill); }
.well .b { width: 20px; height: 20px; right: 6px; bottom: 7px; box-shadow: var(--pe-swatch-ring), 0 0 0 1px var(--pe-separator); }
.well .a { width: 20px; height: 20px; left: 6px; top: 7px; box-shadow: var(--pe-swatch-ring), 0 0 0 2px var(--pe-surface-solid), 0 0 0 3px var(--pe-separator); }
.checks { background-image: linear-gradient(var(--c), var(--c)), conic-gradient(#c8c8cc 25%, #fff 0 50%, #c8c8cc 0 75%, #fff 0); background-size: 100% 100%, 10px 10px; }

/* zoom */
.zoombar { right: var(--pe-edge-r); bottom: var(--pe-edge-b); display: flex; align-items: center; height: calc(var(--pe-ctl) + 12px); padding: 0 6px; border-radius: 999px; }
.zoombar button { border-radius: 999px; }
.zoombar .zoom-btn { min-width: 64px; font-weight: 600; font-size: 12px; }
.zoombar .coords { color: var(--pe-label-2); font-size: 12px; padding: 0 8px; min-width: 76px; text-align: center; }

/* panels */
.panel {
  right: var(--pe-edge-r); top: calc(var(--pe-edge-t) + var(--pe-gap) + var(--pe-ctl) + 12px);
  width: 272px; max-height: calc(100% - (var(--pe-gap) * 4 + var(--pe-ctl) * 2 + 20px));
  display: flex; flex-direction: column; overflow: hidden;
  border-radius: var(--pe-r-panel);
  background: var(--pe-surface-solid);
  -webkit-backdrop-filter: none; backdrop-filter: none;
  animation: pe-grow var(--pe-dur) var(--pe-ease);
}
@keyframes pe-grow { from { transform: scale(0.98); } to { transform: none; } }
.panel header { display: flex; align-items: center; gap: 2px; padding: 8px 8px 4px 14px; }
.panel h2 { flex: 1; margin: 0; font-size: 13px; font-weight: 600; }
.panel header button { border-radius: 999px; }
.panel footer { display: flex; align-items: center; gap: 2px; padding: 6px 8px 8px; border-top: 0.5px solid var(--pe-separator); }
.panel footer .grow { flex: 1; }
@keyframes pe-in { from { opacity: 0; transform: scale(0.98); } to { opacity: 1; transform: none; } }

.layer-list { list-style: none; margin: 0; padding: 2px 6px 6px; overflow-y: auto; flex: 1 1 auto; min-height: 56px; }
.layer { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 2px; border-radius: 10px; padding-right: 4px; }
.layer + .layer { margin-top: 2px; }
.layer:hover { background: var(--pe-hover); }
.layer.selected { background: var(--pe-accent-tint); }
.layer.selected .name { color: var(--pe-label); }
.layer-select { justify-content: flex-start; gap: 10px; height: 52px; padding: 0 6px; min-width: 0; text-align: left; border-radius: 10px; }
.layer-select:hover:not(:disabled), .layer-select:active:not(:disabled) { background: transparent; }
.thumb, .frame canvas, .timeline .preview { background-color: var(--pe-check-a); background-image: conic-gradient(var(--pe-check-b) 25%, transparent 0 50%, var(--pe-check-b) 0 75%, transparent 0); background-size: 8px 8px; }
.layer .thumb { flex: none; width: 38px; height: 38px; border-radius: 7px; image-rendering: pixelated; object-fit: contain; box-shadow: inset 0 0 0 0.5px var(--pe-border); }
.layer .text { display: flex; flex-direction: column; min-width: 0; }
.layer .name { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.layer .sub { font-size: 11px; line-height: 14px; color: var(--pe-label-2); }
.layer .name input { width: 100%; height: 24px; }
.layer button.icon { width: 32px; height: 32px; border-radius: 8px; color: var(--pe-label-2); }
.layer button.icon svg { width: 17px; height: 17px; }
.layer button.icon[aria-pressed] { background: transparent; }
.layer button.icon[aria-pressed="true"] { color: inherit; }

@media (pointer: coarse) { .layer button.icon { width: 44px; height: 44px; } }
.layer.hidden-layer .thumb, .layer.hidden-layer .name { opacity: 0.5; }
.layer-props { flex: none; display: flex; align-items: center; gap: 10px; padding: 8px 14px; border-top: 0.5px solid var(--pe-separator); }
/* Short hosts: opacity stays in reach through the layer row; the list keeps its room. (After the base rule: same specificity.) */
@container pe (max-height: 420px) { .layer-props { display: none; } }
.layer-props input[type="range"] { flex: 1; width: auto; }
.layer-props output { width: 4ch; text-align: end; font-weight: 600; font-variant-numeric: tabular-nums; }

/* timeline */
.timeline {
  left: var(--pe-tl-left, var(--pe-edge-l)); right: var(--pe-tl-right, var(--pe-edge-r)); bottom: var(--pe-edge-b);
  width: fit-content; max-width: min(760px, calc(100% - var(--pe-tl-left, var(--pe-edge-l)) - var(--pe-tl-right, var(--pe-edge-r))));
  margin-inline: auto;
  display: flex; align-items: center; gap: 4px;
  height: 76px; padding: 0 10px; border-radius: 20px;
  animation: pe-grow var(--pe-dur) var(--pe-ease);
}
.app.animating .zoombar { display: none; }
.timeline button.icon { border-radius: 999px; }
.timeline > button, .timeline > label { flex: none; }
.timeline .preview { width: 52px; height: 52px; border-radius: 10px; image-rendering: pixelated; flex: none; }
.frame-list { display: flex; align-items: center; gap: 4px; overflow-x: auto; min-width: 0; padding: 4px 2px; scrollbar-width: none; }
.frame { flex: none; width: 50px; height: 60px; padding: 4px; display: grid; grid-template-rows: 1fr 14px; gap: 2px; justify-items: center; border-radius: 10px; }
.frame canvas { width: 38px; height: 38px; border-radius: 5px; image-rendering: pixelated; object-fit: contain; }
.frame .num { font-size: 11px; line-height: 14px; color: var(--pe-label-2); }
.frame.frame-current { background: var(--pe-accent-tint); box-shadow: inset 0 0 0 1.5px var(--pe-accent); }
.frame.frame-current .num { color: var(--pe-label); font-weight: 600; }
/* The frame on screen during playback; the edit frame keeps its own highlight. */
.frame.frame-playing { outline: 2px solid var(--pe-accent); outline-offset: 1px; }
.timeline .ms { display: flex; align-items: center; gap: 6px; color: var(--pe-label-2); white-space: nowrap; }
.timeline .ms input { width: 64px; height: 28px; }


/* notices */
.notice {
  position: absolute; left: 50%; top: calc(var(--pe-gap) * 2 + var(--pe-ctl) + 14px); transform: translateX(-50%);
  max-width: min(520px, calc(100% - 32px));
  padding: 8px 16px; border-radius: 999px;
  background: var(--pe-surface-solid); box-shadow: var(--pe-shadow); border: 0.5px solid var(--pe-border);
  font-weight: 500; pointer-events: none; z-index: 5;
  animation: pe-in var(--pe-dur) var(--pe-ease);
}
.notice[data-tone="error"] { color: var(--pe-danger); }
.exit-focus { left: 50%; top: var(--pe-edge-t); transform: translateX(-50%); border-radius: 999px; padding: 0 16px; font-weight: 600; }

/* recede while drawing */
.float { transition: opacity 160ms var(--pe-ease); }
.app.stroking .float { opacity: 0.5; transition: opacity 240ms var(--pe-ease) 350ms; pointer-events: none; }
@media (prefers-reduced-motion: reduce) { .float, .app.stroking .float { transition: none; } }
.app.focus-mode .float:not(.exit-focus) { display: none; }

/* ---------------------------------------------------------------- popovers, menus, dialogs */
.pop {
  position: absolute; z-index: 20; min-width: 0; padding: 6px;
  max-height: calc(100% - 16px); max-width: calc(100% - 16px); overflow-y: auto; overscroll-behavior: contain;
  background: var(--pe-surface-solid); color: var(--pe-label);
  border: 0.5px solid var(--pe-border); border-radius: var(--pe-r-panel);
  box-shadow: var(--pe-shadow-pop);
  animation: pe-in var(--pe-dur) var(--pe-ease);
}
.menu { display: flex; flex-direction: column; min-width: 220px; }
.menu button { justify-content: flex-start; width: 100%; height: 30px; padding: 0 10px; gap: 10px; border-radius: 7px; }
.menu button svg { width: 18px; height: 18px; color: var(--pe-label-2); }
.menu button:disabled svg { color: var(--pe-label-3); }
.menu button:hover:not(:disabled), .menu button:focus-visible { background: var(--pe-accent-fill); color: var(--pe-on-accent); outline: none; }
.menu button:hover:not(:disabled) svg, .menu button:hover:not(:disabled) .kbd, .menu button:focus-visible svg, .menu button:focus-visible .kbd { color: inherit; }
.menu .kbd { margin-left: auto; padding-left: 20px; color: var(--pe-label-2); font-size: 12px; }
.menu hr { border: 0; border-top: 0.5px solid var(--pe-separator); margin: 5px 8px; }
@media (pointer: coarse) { .menu button { height: 44px; } }

.scrim { position: absolute; inset: 0; z-index: 30; display: grid; grid-template-rows: minmax(0, 1fr); place-items: center; padding: 12px; background: rgba(0, 0, 0, 0.32); animation: pe-fade var(--pe-dur) var(--pe-ease); }
@keyframes pe-fade { from { opacity: 0; } to { opacity: 1; } }
.scrim > dialog { position: relative; margin: 0; inset: auto; min-width: 0; inline-size: min(100%, 420px); max-block-size: 100%; }
dialog {
  color: var(--pe-label); background: var(--pe-surface-solid);
  border: 0.5px solid var(--pe-border); border-radius: 16px; box-shadow: var(--pe-shadow-pop);
  padding: 0; min-width: 320px; max-width: min(460px, calc(100% - 24px)); max-height: calc(100% - 24px); overflow: auto;
}
dialog[open] { animation: pe-in var(--pe-dur) var(--pe-ease); }
dialog::backdrop { background: rgba(0, 0, 0, 0.32); }
dialog form { display: flex; flex-direction: column; }
dialog h2 { font-size: 15px; line-height: 20px; margin: 0; padding: 20px 20px 4px; font-weight: 600; }
dialog .body { padding: 10px 20px 16px; display: grid; gap: 12px; }
dialog .row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
dialog .row > * { min-width: 0; }
dialog .row input[type="range"] { flex: 1 1 120px; }
dialog .row input[type="text"] { flex: 1 1 140px; }
dialog .row > span:first-child { min-width: 80px; color: var(--pe-label-2); }
dialog .actions { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 20px 20px; position: sticky; bottom: 0; background: var(--pe-surface-solid); }
dialog .actions button { border-radius: 999px; padding: 0 16px; }
dialog .actions button:not(.primary) { background: var(--pe-fill); font-weight: 500; }
dialog .presets { display: flex; flex-wrap: wrap; gap: 6px; }
dialog .presets button { background: var(--pe-fill-2); height: 32px; padding: 0 12px; border-radius: 999px; font-variant-numeric: tabular-nums; }
dialog .presets button[aria-pressed="true"] { background: var(--pe-accent-tint); color: var(--pe-accent); font-weight: 600; }
.anchor-grid { display: grid; grid-template-columns: repeat(3, 26px); gap: 4px; }
.anchor-grid button { width: 26px; height: 26px; min-width: 0; padding: 0; background: var(--pe-fill-2); border-radius: 6px; }
.anchor-grid button[aria-checked="true"] { background: var(--pe-accent-fill); }
.error-text { color: var(--pe-danger); }
.error-text:empty { display: none; }
.select-box { position: relative; display: inline-flex; }
.select-box select { padding-right: 30px; }
.select-box .chev { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); pointer-events: none; color: var(--pe-label-2); display: inline-flex; }
.select-box .chev svg { width: 16px; height: 16px; }

/* colour popover */
.colors { width: min(296px, 100%); padding: 6px; display: grid; gap: 12px; }
.colors-body { display: grid; gap: 12px; }
.palette-row { display: grid; }
.sheet-done { display: none; font-weight: 600; color: var(--pe-accent); padding: 0 12px; border-radius: 999px; }
.section-title .title-actions { display: inline-flex; gap: 2px; }
@container pe (max-height: 520px) {
  .sv { height: 96px; }
  .palette-row .swatches { max-height: 112px; overflow-y: auto; }
}
.colors .targets { display: flex; align-items: center; gap: 10px; }
.colors .target { width: 30px; height: 30px; min-width: 0; padding: 0; border-radius: 50%; box-shadow: var(--pe-swatch-ring); }
.colors .target[aria-checked="true"] { box-shadow: var(--pe-swatch-ring), 0 0 0 2px var(--pe-surface-solid), 0 0 0 4px var(--pe-accent); }
.colors .targets .grow { flex: 1; }
.colors .targets .which { font-weight: 600; }
.colors .targets button.icon { border-radius: 999px; }
.swatches { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--pe-swatch), 1fr)); gap: 8px; justify-items: center; }
.layer .sub:empty { display: none; }
.swatch { width: var(--pe-swatch); height: var(--pe-swatch); min-width: 0; padding: 0; border-radius: 50%; box-shadow: var(--pe-swatch-ring); }
@media (hover: hover) { .swatch:hover:not(:disabled) { transform: scale(1.06); } }
.swatch:focus-visible { outline: 2px solid var(--pe-accent); outline-offset: 4px; }
.swatch[aria-selected="true"] { box-shadow: var(--pe-swatch-ring), 0 0 0 2px var(--pe-surface-solid), 0 0 0 4px var(--pe-accent); }
.swatch.add { background: var(--pe-fill-2); color: var(--pe-label-2); box-shadow: none; }
.swatch.add svg { width: 16px; height: 16px; }
.picker { display: grid; gap: 10px; padding-inline: 8px; }
.sv { position: relative; height: 132px; border-radius: 10px; cursor: crosshair; touch-action: none;
  background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(var(--h) 100% 50%)); }
.hue, .alpha { position: relative; height: 16px; border-radius: 8px; cursor: ew-resize; touch-action: none; }
.hue { background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); }
.alpha { background-image: linear-gradient(to right, transparent, var(--opaque)), conic-gradient(#ccc 25%, #fff 0 50%, #ccc 0 75%, #fff 0); background-size: 100% 100%, 10px 10px; }
.knob { position: absolute; width: 16px; height: 16px; margin: -8px 0 0 -8px; border-radius: 50%; border: 3px solid #fff; box-shadow: 0 0 0 0.5px rgba(0,0,0,.4), 0 1px 4px rgba(0,0,0,.4); pointer-events: none; }
.hue .knob, .alpha .knob { top: 50%; }
.picker .row { display: flex; gap: 8px; align-items: center; }
.picker .row input { flex: 1; min-width: 0; }
.picker .preview-chip { width: 32px; height: 32px; border-radius: 8px; flex: none; box-shadow: var(--pe-swatch-ring); }
.colors .section-title { font-size: 12px; font-weight: 600; color: var(--pe-label-2); display: flex; align-items: center; justify-content: space-between; }
.colors .section-title button { height: 24px; min-width: 24px; padding: 0 6px; color: var(--pe-label-2); border-radius: 999px; }

/* shortcuts sheet */
.sheet { columns: 2 230px; column-gap: 28px; padding: 0 0 8px; }
.sheet section { break-inside: avoid; padding-bottom: 14px; }
.scrim > dialog.wide { inline-size: min(100%, 640px); max-width: min(640px, calc(100% - 24px)); }
dialog.wide .actions { position: sticky; bottom: 0; background: var(--pe-surface-solid); border-top: 0.5px solid var(--pe-separator); }
.sheet div { display: flex; justify-content: space-between; gap: 12px; padding: 5px 0; break-inside: avoid; border-bottom: 0.5px solid var(--pe-separator); }
.sheet kbd { font: inherit; color: var(--pe-label-2); }
.sheet h3 { font-size: 12px; font-weight: 600; margin: 0 0 4px; color: var(--pe-label-2); }

.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* ---------------------------------------------------------------- forced colours */
@media (forced-colors: active) {
  button.primary { forced-color-adjust: none; background: Highlight; color: HighlightText; }
  input, select { border: 1px solid ButtonText; }
  /* Colour controls must show real colours; states use system colours. */
  .swatch, .well .a, .well .b, .colors .target, .sv, .hue, .alpha, .preview-chip, .thumb, .frame canvas, .stage canvas { forced-color-adjust: none; }
  .rail button[aria-pressed="true"], .seg button[aria-checked="true"], .layer.selected, .frame.frame-current,
  .swatch[aria-selected="true"], .colors .target[aria-checked="true"], button[aria-pressed="true"] { outline: 3px solid Highlight; outline-offset: 1px; }
  .float, .pop, dialog { border: 1px solid CanvasText; }
}

/* ---------------------------------------------------------------- measured layout */
/* Tool options drop to a second row when they would touch the side groups. */
.app.ctx-below .bar.ctx { top: calc(var(--pe-edge-t) + var(--pe-gap) + var(--pe-ctl) + 12px); }
.app.ctx-below .panel { top: calc(var(--pe-edge-t) + var(--pe-gap) * 2 + (var(--pe-ctl) + 12px) * 2); max-height: calc(100% - (var(--pe-gap) * 5 + var(--pe-ctl) * 3 + 32px)); }
/* Side groups shed secondary buttons (also in the Document menu) when they would collide. */
.app.tight .bar.trail .opt, .app.tight .bar.lead .opt { display: none; }
.app.tl-compact .timeline .wide-only { display: none; }
.timeline .frame-list { flex: 1 1 auto; min-width: 56px; }
.app.tighter .bar.lead .opt2, .app.tighter .bar.lead .sep { display: none; }
.app.tighter .bar.trail .primary { padding: 0 12px; }
.tightest-only { display: none; }
/* Smallest touch embeds: Layers steps back into the Document menu (Show layers). */
.app.tiniest .bar.trail .layers-btn { display: none; }
.app.tightest .bar.trail .export-btn .label-text { display: none; }
.app.tightest .bar.trail .export-btn .tightest-only { display: inline-flex; }
.app.tightest .bar.trail .export-btn { padding: 0; width: var(--pe-ctl); }
.app.tightest .bar.trail .sep { display: none; }
.options-more { display: inline-flex; border-radius: 999px; font-weight: 600; padding: 0 14px 0 10px; left: 50%; transform: translateX(-50%); top: var(--pe-edge-t); }
/* Compact: the Options button sits where the options bar would, just above the dock. */
@container pe (max-width: 640px) { .options-more { top: auto; bottom: calc(var(--pe-edge-b) + var(--pe-gap) + var(--pe-rail-h, calc(var(--pe-tool) + 8px))); } }
.app.ctx-collapsed .bar.ctx { display: none; }
.app.sheet-covers .bar.ctx, .app.sheet-covers .options-more { display: none !important; }
/* Narrowest hosts: the dock shows the current tool (pressing it opens all tools); Options shares its row. */
.app.tools-collapsed .rail > button[data-tool]:not([aria-pressed="true"]), .app.tools-collapsed .rail .rule { display: none; }
.app.tools-collapsed .rail { left: var(--pe-edge-l) !important; right: auto !important; margin: 0 !important; transform: none !important; flex-wrap: nowrap !important; width: auto !important; }
.app.tools-collapsed .options-more { bottom: var(--pe-edge-b) !important; }
.tools-pop { display: grid; grid-template-columns: repeat(4, var(--pe-tool)); gap: 4px; padding: 6px; }
.tools-pop button { width: var(--pe-tool); height: var(--pe-tool); border-radius: 50%; }
.tools-pop button[aria-pressed="true"] { background: var(--pe-accent-fill); color: var(--pe-on-accent); }
.options-more { height: calc(var(--pe-ctl) + 12px); padding: 0 18px 0 14px; }
.options-more[aria-expanded="true"] { background: var(--pe-fill); }
.options-pop { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 6px; max-width: 300px; }
.options-pop .tool-name { font-weight: 600; width: 100%; padding: 2px 4px 4px; }
.options-pop .sep { display: none; }

/* ---------------------------------------------------------------- chrome modes */
.app[data-chrome="minimal"] .bar:not(.ctx) { display: none; }
.app[data-chrome="none"] .float { display: none; }

/* ---------------------------------------------------------------- compact hosts (embeds, phones) */
@container pe (max-width: 1000px) {
  .bar.trail button.labelled .label-text { display: none; }
  .bar.trail button.labelled { padding: 0; width: var(--pe-ctl); }
  .bar.ctx .hint { display: none; }
}
.bar.trail .well { width: var(--pe-ctl); height: var(--pe-ctl); }
.bar.trail .well .a { width: 17px; height: 17px; left: calc(50% - 14px); top: calc(50% - 13px); }
.bar.trail .well .b { width: 17px; height: 17px; right: calc(50% - 14px); bottom: calc(50% - 13px); }
button.toggle { gap: 6px; padding: 0 10px; color: var(--pe-label-2); font-weight: 500; border-radius: 999px; white-space: nowrap; flex: none; }
button.toggle[aria-pressed="true"] { background: var(--pe-fill); color: var(--pe-label); }
button.toggle[aria-pressed="true"] svg { color: var(--pe-accent); }
button.toggle svg { width: 18px; height: 18px; }
/* Toggle labels collapse to icons only when the options would not otherwise fit (measured). */
.app.ctx-icons .bar.ctx button.toggle .label-text { display: none; }
.app.ctx-icons .bar.ctx button.toggle { padding: 0; width: var(--pe-ctl); }
.bar.ctx .pop-label { display: none; }
.options-pop button.icon:has(.pop-label) { width: auto; padding: 0 12px 0 8px; gap: 6px; border-radius: 999px; }
@container pe (max-width: 640px) {
  /* Tools move to a bottom dock; the options bar sits just above it. */
  .rail { top: auto; bottom: var(--pe-edge-b); left: 50%; transform: translateX(-50%); flex-direction: row; max-width: calc(100% - 2 * var(--pe-gap)); max-height: none; overflow-x: auto; overflow-y: hidden; border-radius: 999px; }
  .rail { gap: 0; padding: 4px; }
  .rail .rule { display: none; }
  .bar.ctx { top: auto; bottom: calc(var(--pe-edge-b) + var(--pe-gap) + var(--pe-rail-h, calc(var(--pe-tool) + 8px))); padding: 0 6px; }
  .bar.ctx .tool-name, .bar.ctx .tool-name + .sep { display: none; }
  .bar.ctx { gap: 2px; }
  .bar.ctx .sep { margin: 0 4px; }
  .bar.ctx button.toggle .label-text { display: none; }
  .bar.ctx button.toggle { padding: 0; width: var(--pe-ctl); }
  .bar.trail .export-btn .label-text { display: none; }
  .bar.trail .export-btn .tightest-only { display: inline-flex; }
  .bar.trail .export-btn { padding: 0; width: var(--pe-ctl); }
  /* The colour popover becomes a bottom sheet. */
  .pop:has(.colors) { left: 12px !important; right: 12px !important; top: auto !important; bottom: var(--pe-edge-b) !important; width: auto !important; border-radius: 20px; max-height: 60%; overflow: auto; overscroll-behavior: contain; }
  .pop:has(.colors) .colors { width: 100%; }
  .pop:has(.colors) .sheet-done { display: inline-flex; }
  .pop:has(.colors) .targets { flex-wrap: wrap; gap: 6px; min-width: 0; }
  .pop:has(.colors) .targets .pin { display: none; }
  .pop:has(.colors) .colors, .pop:has(.colors) .colors-body { grid-template-columns: minmax(0, 1fr); min-width: 0; }
  .zoombar { top: calc(var(--pe-edge-t) + var(--pe-gap) + var(--pe-ctl) + 12px); bottom: auto; }
  .zoombar .coords { display: none; }
  .panel { left: var(--pe-gap); right: var(--pe-gap); width: auto; z-index: 4; max-height: calc(100% - (var(--pe-gap) * 5 + var(--pe-ctl) * 2 + var(--pe-tool) + 30px)); }
  .timeline {
    left: var(--pe-gap); right: var(--pe-gap); transform: none; max-width: none; z-index: 4;
    bottom: calc(var(--pe-edge-b) + var(--pe-gap) * 2 + var(--pe-rail-h, calc(var(--pe-tool) + 8px)) + var(--pe-ctx-h, calc(var(--pe-ctl) + 12px)));
    height: auto; padding: 4px 6px;
  }
  .timeline .wide-only { display: none; }
  .timeline .compact-only { display: inline-flex; }
  .timeline .frame-list { flex: 1 1 auto; }
}
/* Tiny boxes (small embeds): zoom steps back; pinch/wheel still zoom and Fit lives in the Document menu. */
@container pe (max-width: 640px) and (max-height: 520px) {
  .zoombar { display: none; }
}
/* Short hosts: the zoom capsule steps back (pinch, wheel and Document > Fit remain). */
@container pe (max-height: 360px) { .zoombar { display: none; } }
@media (pointer: coarse) { @container pe (max-height: 500px) { .zoombar { display: none; } } }
/* Phones: pinch zooms and Fit lives in the Document menu, so the zoom capsule steps back. */
@media (pointer: coarse) { @container pe (max-width: 640px) { .zoombar { display: none; } } }
@container pe (max-width: 360px) {
  .rail { flex-wrap: wrap; justify-content: center; overflow: visible; padding: 2px; left: var(--pe-safe-l); right: var(--pe-safe-r); transform: none; margin-inline: auto; width: fit-content; max-width: calc(100% - 4px - var(--pe-safe-l) - var(--pe-safe-r)); border-radius: 24px; }
}
@container pe (max-width: 440px) {
  .doc-btn .name { display: none !important; }
  /* The unsaved dot becomes a badge on the document glyph. */
  .doc-btn { position: relative; }
  .doc-btn .dot { position: absolute; top: 9px; left: 24px; width: 7px; height: 7px; margin: 0; background: var(--pe-accent); box-shadow: 0 0 0 2px var(--pe-surface-solid); }
  .doc-btn .doc-glyph { display: inline-flex; }
  .doc-btn { padding: 0 6px 0 10px; }
  .bar.lead .sep { display: none; }
}
`;
