/** Loaded with the host controller, before it can publish controls. */
import { lazyStyles } from "./workspace-shared.js";

export const styleHost = lazyStyles(/* css */ `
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

.app[data-host-session].zen-mode .bar.lead { background: var(--pixiful-surface); border-color: var(--pixiful-border); box-shadow: var(--pixiful-shadow); pointer-events: auto; }
.app[data-host-session].zen-mode .bar.lead .doc-btn::before { content: none; }

@container pe (max-width: 440px) {
  .host-controls .host-select { flex-direction: column; align-items: stretch; gap: 2px; min-width: calc(var(--pixiful-ctl) + 2ch); }
  .host-controls .host-select select { width: 100%; padding-inline-start: 6px; }
}
`);
