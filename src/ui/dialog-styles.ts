/** Loaded with the dialogs and color popover. Shared dialog and palette rules stay in styles.ts. */
import { lazyStyles } from "./workspace-shared.js";

export const styleDialogs = lazyStyles(/* css */ `
@media (pointer: coarse) {
  .colors .target { width: 44px !important; height: 44px !important; }
  .colors .section-title button { height: 44px !important; min-width: 44px !important; }
  .hue, .alpha { height: 28px !important; border-radius: 14px !important; }
  .picker { padding-inline: 12px; }
  .hue::before, .alpha::before { content: ""; position: absolute; inset: -8px 0; }
  .knob { width: 24px !important; height: 24px !important; margin: -12px 0 0 -12px !important; }
  .anchor-grid { grid-template-columns: repeat(3, 44px) !important; }
  .anchor-grid button { width: 44px !important; height: 44px !important; }
}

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

@container pe (max-width: 640px) {
  /* The color popover becomes a bottom sheet. */
  .pop:has(.colors) { left: 12px !important; right: 12px !important; top: auto !important; bottom: var(--pixiful-edge-b) !important; width: auto !important; border-radius: 20px; max-height: 60%; overflow: auto; overscroll-behavior: contain; }
  .pop:has(.colors) .colors { width: 100%; }
  .pop:has(.colors) .sheet-done { display: inline-flex; }
  .pop:has(.colors) .targets { flex-wrap: wrap; gap: 6px; min-width: 0; }
  .pop:has(.colors) .targets .pin { display: none; }
  .pop:has(.colors) .colors, .pop:has(.colors) .colors-body { grid-template-columns: minmax(0, 1fr); min-width: 0; }
}
`);
