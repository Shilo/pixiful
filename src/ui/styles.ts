/**
 * Shadow-DOM stylesheet. Tokens are CSS custom properties prefixed `--pe-`
 * so hosts can override them from outside the shadow root.
 *
 * World: a weaving draft. Indigo-dyed shell, a neutral grey loom bed under
 * the artwork (so colour judgement stays honest), weld yellow reserved for
 * "where you are now", madder red reserved for destructive and error states.
 */
export const STYLES = /* css */ `
:host {
  display: block;
  position: relative;
  contain: content;
  min-width: 320px;
  min-height: 320px;
  height: 100%;
  color-scheme: dark;
  /* indigo shell */
  --pe-shell: oklch(0.205 0.048 276);
  --pe-shell-2: oklch(0.235 0.052 276);
  --pe-raised: oklch(0.275 0.055 276);
  --pe-hover: oklch(0.31 0.06 276);
  --pe-press: oklch(0.36 0.065 276);
  --pe-rule: oklch(0.335 0.045 276);
  --pe-rule-strong: oklch(0.44 0.05 276);
  --pe-ink: oklch(0.94 0.012 276);
  --pe-ink-2: oklch(0.78 0.03 276);
  --pe-ink-3: oklch(0.68 0.035 276);
  /* loom bed: neutral, so colours read true */
  --pe-bed: oklch(0.40 0.004 276);
  --pe-check-a: oklch(0.80 0 0);
  --pe-check-b: oklch(0.70 0 0);
  /* one colour, one meaning */
  --pe-current: oklch(0.865 0.155 92);
  --pe-current-ink: oklch(0.24 0.05 276);
  --pe-danger: oklch(0.62 0.17 27);
  --pe-danger-ink: oklch(0.98 0.01 27);
  --pe-focus: oklch(0.865 0.155 92);
  --pe-shadow: 0 6px 18px oklch(0.1 0.04 276 / 0.45), 0 1px 3px oklch(0.1 0.04 276 / 0.35);
  /* type */
  --pe-font: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
  --pe-size: 12px;
  --pe-radius: 2px;
  --pe-step: 110ms;
  font: 400 var(--pe-size)/16px var(--pe-font);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.005em;
  -webkit-font-smoothing: antialiased;
}
:host([theme="light"]) { color-scheme: light; }
:host([theme="light"]) {
  --pe-shell: oklch(0.935 0.026 276);
  --pe-shell-2: oklch(0.905 0.034 276);
  --pe-raised: oklch(0.975 0.012 276);
  --pe-hover: oklch(0.87 0.045 276);
  --pe-press: oklch(0.82 0.06 276);
  --pe-rule: oklch(0.83 0.04 276);
  --pe-rule-strong: oklch(0.68 0.06 276);
  --pe-ink: oklch(0.24 0.07 276);
  --pe-ink-2: oklch(0.38 0.07 276);
  --pe-ink-3: oklch(0.48 0.06 276);
  --pe-bed: oklch(0.66 0.004 276);
  --pe-check-a: oklch(0.90 0 0);
  --pe-check-b: oklch(0.81 0 0);
  --pe-current: oklch(0.82 0.16 88);
  --pe-current-ink: oklch(0.22 0.05 276);
  --pe-focus: oklch(0.42 0.16 276);
  --pe-shadow: 0 6px 18px oklch(0.3 0.04 276 / 0.18), 0 1px 3px oklch(0.3 0.04 276 / 0.14);
}
@media (prefers-color-scheme: light) {
  :host([theme="auto"]) {
    color-scheme: light;
    --pe-shell: oklch(0.935 0.026 276);
    --pe-shell-2: oklch(0.905 0.034 276);
    --pe-raised: oklch(0.975 0.012 276);
    --pe-hover: oklch(0.87 0.045 276);
    --pe-press: oklch(0.82 0.06 276);
    --pe-rule: oklch(0.83 0.04 276);
    --pe-rule-strong: oklch(0.68 0.06 276);
    --pe-ink: oklch(0.24 0.07 276);
    --pe-ink-2: oklch(0.38 0.07 276);
    --pe-ink-3: oklch(0.48 0.06 276);
    --pe-bed: oklch(0.66 0.004 276);
    --pe-check-a: oklch(0.90 0 0);
    --pe-check-b: oklch(0.81 0 0);
    --pe-current: oklch(0.82 0.16 88);
    --pe-focus: oklch(0.42 0.16 276);
  }
}
@media (prefers-reduced-motion: reduce) { :host { --pe-step: 0ms; } }

*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
::selection { background: var(--pe-press); color: var(--pe-ink); }
* { scrollbar-color: var(--pe-rule-strong) transparent; scrollbar-width: thin; }

.app {
  position: absolute; inset: 0;
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) auto;
  grid-template-rows: 40px minmax(0, 1fr) auto auto;
  grid-template-areas:
    "top top top"
    "rail stage drawer"
    "rail frames drawer"
    "key key key";
  background: var(--pe-shell);
  color: var(--pe-ink);
  overflow: hidden;
  container: pe / size;
  user-select: none;
  -webkit-user-select: none;
}
.app[data-chrome="minimal"] { grid-template-rows: 0 minmax(0, 1fr) auto auto; }
.app[data-chrome="minimal"] .top { visibility: hidden; }
.app[data-chrome="none"] { grid-template-columns: 0 minmax(0, 1fr) 0; grid-template-rows: 0 minmax(0, 1fr) 0 0; }
.app[data-chrome="none"] :is(.top, .rail, .drawer, .key, .frames) { display: none; }
.app.focus-mode { grid-template-columns: 0 minmax(0,1fr) 0; grid-template-rows: 0 minmax(0,1fr) 0 0; }
.app.focus-mode :is(.top, .rail, .drawer, .key, .frames) { visibility: hidden; }

/* -------------------------------------------------- shared controls */
button, .btn {
  font: inherit; color: inherit;
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 28px; min-width: 28px; padding: 0 8px;
  background: transparent; border: 0; border-radius: var(--pe-radius);
  cursor: pointer;
}
button.icon-btn { padding: 0; width: 28px; }
button:hover:not(:disabled) { background: var(--pe-hover); }
button:active:not(:disabled) { background: var(--pe-press); }
button:disabled { color: var(--pe-ink-3); opacity: 0.55; cursor: default; }
/* Toggles (panel open, pixel-perfect, filled) press into the indigo. */
button[aria-pressed="true"] { background: var(--pe-press); color: var(--pe-ink); box-shadow: inset 0 0 0 1px var(--pe-rule-strong); }
/* Weld yellow is reserved for "where you are now": the active tool and the chosen mode. */
.rail button[aria-pressed="true"], button[role="radio"][aria-checked="true"] {
  background: var(--pe-current); color: var(--pe-current-ink); box-shadow: none;
}
button.primary { background: var(--pe-ink); color: var(--pe-shell); font-weight: 600; padding: 0 12px; }
button.primary:hover:not(:disabled) { background: var(--pe-ink-2); }
button.danger { color: var(--pe-danger); }
button.danger:hover:not(:disabled) { background: var(--pe-danger); color: var(--pe-danger-ink); }
:focus { outline: none; }
:focus-visible { outline: 2px solid var(--pe-focus); outline-offset: -2px; }
.icon { width: 16px; height: 16px; fill: currentColor; flex: none; }
.label { font-variant-caps: all-small-caps; letter-spacing: 0.06em; color: var(--pe-ink-2); font-weight: 600; }
.cell { display: inline-block; min-width: 4.5ch; text-align: right; font-variant-numeric: tabular-nums; }
.sep { width: 1px; align-self: stretch; margin: 8px 4px; background: var(--pe-rule); flex: none; }
input[type="text"], input[type="number"], select {
  font: inherit; color: var(--pe-ink);
  height: 26px; padding: 0 6px;
  background: var(--pe-shell); border: 1px solid var(--pe-rule-strong); border-radius: var(--pe-radius);
  font-variant-numeric: tabular-nums;
}
input[type="number"] { width: 64px; }
input:focus-visible, select:focus-visible { outline: 2px solid var(--pe-focus); outline-offset: 0; border-color: transparent; }
input[type="range"] { accent-color: var(--pe-ink-2); width: 96px; height: 20px; }
input[type="checkbox"] { accent-color: var(--pe-ink-2); margin: 0; }
select {
  appearance: none; -webkit-appearance: none;
  padding-right: 24px;
  background-image: linear-gradient(45deg, transparent 50%, var(--pe-ink-2) 50%), linear-gradient(135deg, var(--pe-ink-2) 50%, transparent 50%);
  background-position: calc(100% - 13px) 55%, calc(100% - 9px) 55%;
  background-size: 4px 4px;
  background-repeat: no-repeat;
}

/* -------------------------------------------------- top bar */
.top {
  grid-area: top;
  display: flex; align-items: center; gap: 2px;
  padding: 0 6px;
  border-bottom: 1px solid var(--pe-rule);
  background: var(--pe-shell);
  min-width: 0;
}
.doc-btn { font-weight: 600; max-width: 22ch; padding: 0 6px 0 8px; }
.doc-btn .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.doc-btn .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--pe-ink-2); flex: none; }
.options {
  flex: 1 1 auto; min-width: 0;
  display: flex; align-items: center; justify-content: center; gap: 4px;
  overflow: hidden;
}
.options .group { display: flex; align-items: center; gap: 2px; }
.options .label { margin: 0 4px 0 8px; }
.options .hint { color: var(--pe-ink-3); margin-left: 8px; white-space: nowrap; }
.top .end { display: flex; align-items: center; gap: 2px; }
.zoom-btn { min-width: 64px; }

/* -------------------------------------------------- tool rail */
.rail {
  grid-area: rail;
  display: flex; flex-direction: column; align-items: center; gap: 2px;
  padding: 6px 0;
  border-right: 1px solid var(--pe-rule);
  background: var(--pe-shell);
  overflow-y: auto; overflow-x: hidden;
  scrollbar-width: none;
}
.rail button { width: 32px; height: 32px; }
.rail .sep { width: 20px; height: 1px; margin: 4px 0; align-self: center; }

/* -------------------------------------------------- stage */
.stage {
  grid-area: stage;
  position: relative;
  min-width: 0; min-height: 0;
  background: var(--pe-bed);
  overflow: hidden;
  touch-action: none;
}
.stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
/* The canvas keeps keyboard focus almost always; a full yellow ring would
   misuse the "current" colour. A quiet inset rule marks keyboard focus. */
.stage canvas:focus-visible { outline: none; box-shadow: inset 0 0 0 1px var(--pe-rule-strong); }
.stage .drop {
  position: absolute; inset: 12px; display: none; place-items: center;
  border: 2px dashed var(--pe-ink-2); border-radius: var(--pe-radius);
  background: oklch(0.2 0.05 276 / 0.6); color: var(--pe-ink); font-weight: 600;
}
.stage.dragging .drop { display: grid; }
.notice {
  position: absolute; left: 50%; bottom: 14px; transform: translateX(-50%);
  max-width: min(520px, calc(100% - 32px));
  padding: 6px 12px; border-radius: var(--pe-radius);
  background: var(--pe-raised); color: var(--pe-ink); box-shadow: var(--pe-shadow);
  border: 1px solid var(--pe-rule);
  pointer-events: none;
}
.notice[data-tone="error"] { background: var(--pe-danger); color: var(--pe-danger-ink); border-color: transparent; }
.app.stroking :is(.top, .rail, .key, .drawer, .frames) { opacity: 0.72; transition: opacity var(--pe-step) steps(2, end); }

/* -------------------------------------------------- colour key (bottom) */
.key {
  grid-area: key;
  display: flex; align-items: center; gap: 8px;
  height: 40px; padding: 0 8px 0 6px;
  border-top: 1px solid var(--pe-rule);
  background: var(--pe-shell);
  min-width: 0;
}
.pair { position: relative; width: 40px; height: 32px; flex: none; }
.pair button { position: absolute; width: 22px; height: 22px; min-width: 0; padding: 0; border-radius: var(--pe-radius); }
.pair .fg { left: 0; top: 0; z-index: 1; }
.pair .bg { right: 0; bottom: 0; }
.swatch {
  box-shadow: inset 0 0 0 1px oklch(0 0 0 / 0.35), 0 0 0 1px var(--pe-rule-strong);
  background-image: linear-gradient(var(--c), var(--c)), conic-gradient(var(--pe-check-a) 25%, var(--pe-check-b) 0 50%, var(--pe-check-a) 0 75%, var(--pe-check-b) 0);
  background-size: 100% 100%, 8px 8px;
}
.pair .fg.swatch { box-shadow: inset 0 0 0 1px oklch(0 0 0 / 0.35), 0 0 0 2px var(--pe-shell), 0 0 0 3px var(--pe-ink-2); }
.palette {
  flex: 1 1 auto; min-width: 0;
  /* fade the scrolled-off edge instead of cutting a chip in half */
  mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent);
  padding-right: 24px !important;
  display: flex; align-items: center; gap: 2px;
  overflow-x: auto; overflow-y: hidden; scrollbar-width: thin;
  padding: 4px 2px;
}
.chip {
  width: 20px; height: 20px; min-width: 20px; padding: 0; flex: none;
  border-radius: 1px;
}
.chip:hover { transform: translateY(-1px); }
.chip.is-fg { outline: 2px solid var(--pe-current); outline-offset: 1px; }
.status { display: flex; align-items: center; gap: 10px; color: var(--pe-ink-2); white-space: nowrap; }
.status .cell { color: var(--pe-ink); }

/* -------------------------------------------------- layers drawer */
.drawer {
  grid-area: drawer;
  width: 224px;
  display: flex; flex-direction: column;
  border-left: 1px solid var(--pe-rule);
  background: var(--pe-shell);
  min-height: 0;
}
.drawer header { display: flex; align-items: center; gap: 2px; height: 36px; padding: 0 4px 0 12px; border-bottom: 1px solid var(--pe-rule); }
.drawer header .label { flex: 1; }
.layer-list { list-style: none; margin: 0; padding: 4px 0; overflow-y: auto; flex: 1 1 auto; }
.layer {
  display: grid; grid-template-columns: 28px minmax(0, 1fr) 28px; align-items: center; gap: 2px;
  height: 44px; padding: 0 4px;
  cursor: pointer;
}
.layer:hover { background: var(--pe-shell-2); }
.layer-select { justify-content: flex-start; gap: 8px; height: 40px; padding: 0 4px; min-width: 0; text-align: left; }
.layer-select:hover:not(:disabled) { background: transparent; }
.layer.selected { background: var(--pe-raised); }
.layer.selected .name { font-weight: 600; }
.layer.selected .thumb { outline: 1px solid var(--pe-current); outline-offset: 1px; }
.narrow-only { display: none; }
.layer .thumb { flex: none; width: 36px; height: 36px; image-rendering: pixelated; background: var(--pe-bed); border: 1px solid var(--pe-rule); }
.layer .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.layer .name input { width: 100%; }
.layer.hidden-layer .name, .layer.hidden-layer .thumb { opacity: 0.45; }
.layer-props { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-top: 1px solid var(--pe-rule); }
.layer-props input[type="range"] { flex: 1; }
.drawer footer { display: flex; align-items: center; gap: 2px; padding: 4px; border-top: 1px solid var(--pe-rule); }
.drawer footer .grow { flex: 1; }

/* -------------------------------------------------- frames */
.frames {
  grid-area: frames;
  display: flex; align-items: center; gap: 6px;
  height: 76px; padding: 0 8px;
  border-top: 1px solid var(--pe-rule);
  background: var(--pe-shell);
  min-width: 0;
}
.frames .controls { display: flex; align-items: center; gap: 2px; flex: none; }
.frame-list { display: flex; align-items: center; gap: 4px; overflow-x: auto; flex: 1 1 auto; min-width: 0; padding: 6px 2px; }
.frame {
  position: relative; flex: none;
  width: 52px; height: 56px; padding: 0;
  display: grid; grid-template-rows: 1fr 16px;
  border: 1px solid var(--pe-rule); background: var(--pe-shell-2);
}
.frame canvas { width: 100%; height: 100%; image-rendering: pixelated; background: var(--pe-bed); }
.frame .num { font-size: var(--pe-size); line-height: 16px; color: var(--pe-ink-2); }
.frame.frame-current { border-color: var(--pe-current); box-shadow: inset 0 -2px 0 var(--pe-current); }
.frame.frame-current .num { color: var(--pe-ink); font-weight: 600; }
.preview { width: 56px; height: 56px; image-rendering: pixelated; background: var(--pe-bed); border: 1px solid var(--pe-rule); flex: none; }

/* -------------------------------------------------- popovers, menus, dialogs */
.pop {
  position: fixed; z-index: 10;
  min-width: 180px; padding: 4px;
  background: var(--pe-raised); color: var(--pe-ink);
  border: 1px solid var(--pe-rule-strong); border-radius: var(--pe-radius);
  box-shadow: var(--pe-shadow);
  animation: pe-hinge var(--pe-step) steps(2, end);
}
@keyframes pe-hinge { from { clip-path: inset(0 0 50% 0); } to { clip-path: inset(0); } }
.menu { display: flex; flex-direction: column; }
.menu button { justify-content: flex-start; width: 100%; height: 28px; padding: 0 8px; gap: 10px; }
.menu button .kbd { margin-left: auto; padding-left: 16px; color: var(--pe-ink-3); }
.menu hr { border: 0; border-top: 1px solid var(--pe-rule); margin: 4px 0; }
dialog {
  color: var(--pe-ink); background: var(--pe-raised);
  border: 1px solid var(--pe-rule-strong); border-radius: var(--pe-radius);
  box-shadow: var(--pe-shadow);
  padding: 0; min-width: 300px; max-width: min(480px, calc(100% - 24px));
  max-height: calc(100% - 24px); overflow: auto;
}
dialog::backdrop { background: oklch(0.15 0.04 276 / 0.45); }
dialog form { display: flex; flex-direction: column; }
dialog h2 { font-size: var(--pe-size); line-height: 20px; margin: 0; padding: 14px 16px 6px; font-weight: 700; }
dialog .body { padding: 6px 16px 14px; display: grid; gap: 10px; }
dialog .row { display: flex; align-items: center; gap: 8px; }
dialog .row > span:first-child { min-width: 72px; color: var(--pe-ink-2); }
dialog .actions { display: flex; justify-content: flex-end; gap: 6px; padding: 10px 12px; border-top: 1px solid var(--pe-rule); }
dialog .presets { display: flex; flex-wrap: wrap; gap: 4px; }
dialog .presets button { border: 1px solid var(--pe-rule-strong); height: 24px; }
.anchor-grid { display: grid; grid-template-columns: repeat(3, 22px); gap: 2px; }
.anchor-grid button { width: 22px; height: 22px; min-width: 0; padding: 0; border: 1px solid var(--pe-rule-strong); }
.error-text { color: var(--pe-danger); min-height: 16px; }

/* colour picker */
.picker { width: 232px; padding: 10px; display: grid; gap: 8px; }
.sv { position: relative; height: 140px; border-radius: 1px; cursor: crosshair; touch-action: none;
  background: linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(var(--h) 100% 50%)); }
.hue { position: relative; height: 14px; cursor: ew-resize; touch-action: none;
  background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); }
.alpha { position: relative; height: 14px; cursor: ew-resize; touch-action: none;
  background-image: linear-gradient(to right, transparent, var(--opaque)), conic-gradient(var(--pe-check-a) 25%, var(--pe-check-b) 0 50%, var(--pe-check-a) 0 75%, var(--pe-check-b) 0);
  background-size: 100% 100%, 8px 8px; }
.knob { position: absolute; width: 10px; height: 10px; margin: -5px 0 0 -5px; border: 2px solid #fff; box-shadow: 0 0 0 1px #000; pointer-events: none; }
.hue .knob, .alpha .knob { top: 50%; height: 18px; width: 6px; margin: -9px 0 0 -3px; }
.picker .row { display: flex; gap: 6px; align-items: center; }
.picker input[type="text"] { width: 100%; }

/* shortcuts sheet */
.sheet { columns: 2 220px; column-gap: 24px; padding: 4px 16px 14px; }
.sheet div { display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; break-inside: avoid; border-bottom: 1px solid var(--pe-rule); }
.sheet kbd, .kbd { font: inherit; color: var(--pe-ink-2); }
.sheet h3 { font-size: inherit; margin: 10px 0 4px; font-variant-caps: all-small-caps; letter-spacing: 0.06em; color: var(--pe-ink-2); }

.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* -------------------------------------------------- responsive */
@container pe (max-width: 480px) {
  .doc-btn .name, .doc-btn .dot { display: none; }
  .doc-btn .narrow-only { display: inline-flex; }
  .doc-btn { padding: 0 4px; }
}
@container pe (max-width: 760px) {
  .options .hint, .options .label, .hide-narrow { display: none; }
  .doc-btn { max-width: 14ch; }
  .zoom-btn { min-width: 0; padding: 0 4px; }
  .options {
    justify-content: flex-start; overflow-x: auto; scrollbar-width: none;
    /* fade both edges so a phone user can see there is more to scroll to */
    mask-image: linear-gradient(to right, transparent, #000 12px, #000 calc(100% - 20px), transparent);
    padding: 0 20px 0 8px;
  }
  .key { gap: 4px; }
  .drawer { position: absolute; right: 0; top: 40px; bottom: 40px; z-index: 5; box-shadow: var(--pe-shadow); }
  .status .hide-narrow { display: none; }
}
`;
