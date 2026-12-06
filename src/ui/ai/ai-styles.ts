/**
 * Styles for the Generate tool, its bar, popover and dialogs. They load with
 * the AI chunk and are adopted as a second constructable sheet, so editors
 * that never use AI carry none of these bytes (and a strict CSP still works).
 */
const AI_STYLES = /* css */ `
/* ---------------------------------------------------------------- options bar */
/*
 * One width in every state (idle, an action, running, an error, results): what changes inside never
 * widens the bar, so it never moves to another row and the artwork never re-zooms. The field gives
 * up room first, then labels shorten (the bar is a container for that).
 */
.ai-bar {
  container: ai-bar / inline-size; display: inline-flex; align-items: center; gap: 6px; min-width: 0; flex: none;
  inline-size: min(560px, max(440px, 44cqw), calc(100cqw - 96px));
}
.ai-rest { display: contents; }
/* .ai-bar first: it must beat the shared input[type="text"] rule. */
.ai-bar .ai-prompt {
  flex: 1 1 0; inline-size: auto; min-inline-size: 10ch;
  font: inherit; color: var(--pixiful-label); letter-spacing: inherit;
  height: var(--pixiful-ctl); padding: 0 12px; border: 0; border-radius: 999px;
  background: var(--pixiful-fill-2); user-select: text; -webkit-user-select: text; text-overflow: ellipsis;
}
.ai-prompt::placeholder { color: var(--pixiful-label-2); }
.ai-prompt:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 0; }
.ai-bar .ai-prompt[readonly] { color: var(--pixiful-label-2); }
.ai-act {
  flex: 0 1 auto; min-width: 6ch; max-inline-size: 22ch; display: inline-flex; align-items: center; gap: 2px; height: var(--pixiful-ctl); padding-inline-start: 12px;
  border-radius: 999px; background: var(--pixiful-accent-tint); font-weight: 500; white-space: nowrap;
}
.ai-act > span, .ai-chip .dropdown-content, .ai-go .ai-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* While it runs the chip only names the action. */
.ai-bar[data-phase="running"] .ai-act { padding-inline-end: 12px; }
.ai-bar[data-phase="running"] .ai-act button { display: none; }
.ai-act button { width: var(--pixiful-ctl); min-width: 0; padding: 0; border-radius: 999px; }
.ai-act button svg { width: 14px; height: 14px; }
.ai-chip { flex: 0 1 auto; min-width: 0; color: var(--pixiful-label-2); font-weight: 500; }
/* A picked action names itself in its chip and on its button; the model is one press away in Tool options. */
.ai-bar:has(> .ai-act:not([hidden]), .ai-error) .ai-chip { display: none; }
.ai-chip[aria-expanded="true"] { background: var(--pixiful-fill); color: var(--pixiful-label); }
.ai-bar button.primary, .ai-bar button.secondary { flex: none; white-space: nowrap; }
/* Generate keeps its word; an action's longer name (also on its chip) may shorten. */
.ai-bar button.ai-go { flex: none; min-width: var(--pixiful-ctl); }
.ai-bar:has(> .ai-act:not([hidden])) button.ai-go { flex-shrink: 1; }
.ai-bar button.primary svg, .ai-bar .ai-again svg { width: 18px; height: 18px; }
.ai-bar .ai-go .icon { display: none; }
.ai-status {
  flex: 0 1 auto; display: inline-flex; align-items: center; gap: 8px; min-width: 0; max-width: 34ch;
  color: var(--pixiful-label-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums;
}
.ai-status > span { overflow: hidden; text-overflow: ellipsis; }
.ai-status > span[aria-hidden] { flex: none; display: inline-flex; overflow: visible; }
/* "Sending…", then "Drawing… 9 s", "… 10 s", "… 1:12": a steady width and figures, so nothing twitches every second. */
.ai-bar[data-phase="running"] .ai-status { flex: none; inline-size: 22ch; }
.ai-bar[data-phase="running"] .ai-stop { margin-inline-start: auto; }
/* The full message is in the toast; the bar keeps a short, steady line that gives up its room first. */
.ai-status.ai-error { flex-shrink: 20; min-inline-size: calc(16px + 7ch); color: var(--pixiful-danger); max-width: 28ch; }
.ai-status.ai-error svg { flex: none; width: 16px; height: 16px; }
.ai-spin {
  flex: none; box-sizing: border-box; width: 14px; height: 14px; border-radius: 50%;
  border: 1.75px solid var(--pixiful-fill); border-top-color: var(--pixiful-accent);
  animation: pe-ai-spin .9s linear infinite;
}
@keyframes pe-ai-spin { to { rotate: 1turn; } }
.ai-nav { display: inline-flex; align-items: center; flex: none; }
.ai-nav .ai-count { min-inline-size: 6ch; text-align: center; font-weight: 600; font-variant-numeric: tabular-nums; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: none; }
.ai-nav button { border-radius: 999px; }
.ai-nav button svg, .ai-prev svg, .ai-next svg { width: 16px; height: 16px; }
.ai-prev svg { rotate: 90deg; }
.ai-next svg { rotate: -90deg; }
.ai-bar :is(button, a).ai-plain { flex: none; padding: 0 10px; border-radius: 999px; }
.ai-bar a.ai-plain {
  display: inline-flex; align-items: center; height: var(--pixiful-ctl); color: var(--pixiful-label);
  text-decoration: none; white-space: nowrap; font-weight: 500;
}
@media (hover: hover) { .ai-bar a.ai-plain:hover { background: var(--pixiful-hover); } }
.ai-bar a.ai-plain:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 0; }
@media (pointer: coarse) { .ai-bar a.ai-plain { min-height: 44px; } }
.ai-own { flex: none; }
/* An expensive run's price on Generate: lighter than the verb, never dimmer (it sits on the accent). */
.ai-go .ai-price { font-weight: 400; }
/* Beside the round Generate of compact layouts only (on wide ones it is on the button). */
.ai-fee { display: none; flex: none; font-size: 11px; color: var(--pixiful-label-2); white-space: nowrap; font-variant-numeric: tabular-nums; }
/* A narrow bar: icons for Try again, the fix and Generate's price go first. */
@container ai-bar (max-width: 470px) {
  .ai-bar .ai-again .ai-label, .ai-go .ai-price { display: none; }
  .ai-bar .ai-again { width: var(--pixiful-ctl); padding: 0; }
}
.ai-bar .ai-again[disabled] { font-variant-numeric: tabular-nums; }
/* Model options that aren't the defaults ("Side · No outline ×"). */
.ai-style { max-inline-size: 24ch; font-weight: 400; }
.ai-style > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
/* The chip's tip names a few extras on a line of its own. */
.tip .tip-about { white-space: pre-line; }

/* ---------------------------------------------------------------- examples and recent prompts, under the empty field */
.ai-suggest {
  position: absolute; z-index: 20; box-sizing: border-box; display: grid; align-content: start; gap: 2px; padding: 6px; overscroll-behavior: contain;
  max-width: calc(100% - 16px); color: var(--pixiful-label); background: var(--pixiful-surface-solid);
  border: 0.5px solid var(--pixiful-border); border-radius: var(--pixiful-r-panel); box-shadow: var(--pixiful-shadow-pop);
}
.ai-suggest-head { font-size: 11px; line-height: 14px; color: var(--pixiful-label-2); padding: 2px 10px 4px; }
.ai-suggest [role="listbox"] { display: grid; gap: 2px; }
.ai-suggest [role="option"] {
  display: flex; align-items: center; min-height: 30px; padding: 0 10px; border-radius: 7px; cursor: pointer;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-inline-size: 44ch;
}
.ai-suggest [role="option"][aria-selected="true"] { background: var(--pixiful-accent-fill); color: var(--pixiful-on-accent); }
@media (hover: hover) { .ai-suggest [role="option"]:hover:not([aria-selected="true"]) { background: var(--pixiful-hover); } }
@media (pointer: coarse) { .ai-suggest [role="option"] { min-height: 44px; } }

/* ---------------------------------------------------------------- the result strip (two or more results) */
.ai-strip {
  position: absolute; z-index: 3; box-sizing: border-box; display: flex; gap: 4px; padding: 4px;
  max-width: min(calc(100% - 16px), 364px); overflow-x: auto; scrollbar-width: none; overscroll-behavior: contain;
  background: var(--pixiful-surface); -webkit-backdrop-filter: var(--pixiful-blur); backdrop-filter: var(--pixiful-blur);
  border: 0.5px solid var(--pixiful-border); border-radius: 12px; box-shadow: var(--pixiful-shadow);
}
.ai-thumb {
  flex: none; box-sizing: border-box; display: grid; width: 40px; height: 40px; padding: 3px; border-radius: 8px;
  background: var(--pixiful-fill-2); cursor: pointer; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
}
.ai-thumb canvas { width: 100%; height: 100%; object-fit: contain; image-rendering: pixelated; pointer-events: none; }
.ai-thumb[aria-selected="true"] { box-shadow: inset 0 0 0 2px var(--pixiful-accent); }
.ai-thumb:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 1px; }
@media (hover: hover) { .ai-thumb:hover { background: var(--pixiful-hover); } }
@media (pointer: coarse) { .ai-thumb { width: 44px; height: 44px; } .ai-strip { max-width: min(calc(100% - 16px), 396px); } }
.app.stroking .ai-strip { opacity: 0.5; pointer-events: none; }
/* More than eight: a grid of up to four rows that scrolls, so 64 candidates can be scanned. */
.ai-strip.ai-grid {
  display: grid; grid-template-columns: repeat(auto-fill, 40px); inline-size: min(calc(100% - 16px), 364px);
  max-block-size: 180px; overflow: hidden auto;
}
@media (pointer: coarse) { .ai-strip.ai-grid { grid-template-columns: repeat(auto-fill, 44px); max-block-size: 196px; } }
@media (prefers-reduced-motion: no-preference) {
  .ai-suggest, .ai-strip { animation: pe-fade var(--pixiful-dur) var(--pixiful-ease); }
}

/* ---------------------------------------------------------------- rail: running and ready */
.rail button[data-tool="generate"] { position: relative; }
.ai-badge { position: absolute; inset: 0; pointer-events: none; border-radius: 50%; }
.rail button[data-ai-state="running"] .ai-badge {
  inset: 3px; border: 2px solid transparent; border-top-color: var(--pixiful-accent); border-right-color: var(--pixiful-accent);
  animation: pe-ai-spin 1.1s linear infinite;
}
.rail button[aria-pressed="true"][data-ai-state="running"] .ai-badge { border-top-color: var(--pixiful-on-accent); border-right-color: var(--pixiful-on-accent); }
.rail button[data-ai-state="ready"] .ai-badge::after {
  content: ""; position: absolute; top: 4px; right: 4px; width: 8px; height: 8px; border-radius: 50%;
  background: var(--pixiful-label-2); box-shadow: 0 0 0 2px var(--pixiful-surface-solid);
}
@media (prefers-reduced-motion: no-preference) {
  .rail button.ai-reveal { animation: pe-in 200ms var(--pixiful-spring); }
}
@media (prefers-reduced-motion: reduce) {
  .ai-spin, .rail button[data-ai-state="running"] .ai-badge { animation: none; }
}

/* ---------------------------------------------------------------- canvas hint */
.ai-pill {
  position: absolute; left: var(--pixiful-art-x, 50%); top: calc(var(--pixiful-art-bottom, 50%) + 14px); translate: -50% 0;
  max-width: calc(100% - 24px); z-index: 1; pointer-events: none;
  font-size: 12px; color: var(--pixiful-label-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.stage[data-art-room="low"] .ai-pill {
  top: calc(var(--pixiful-art-bottom, 50%) - 34px); padding: 3px 10px; border-radius: 999px;
  background: var(--pixiful-surface-solid); box-shadow: var(--pixiful-shadow); z-index: 2;
}
.app.stroking .ai-pill, .app:has(.ai-suggest) .ai-pill { display: none; }
/* Results: press and hold the hint to see the picture before (touch has no \ key). */
.ai-pill[data-hold] { pointer-events: auto; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
/* A limit or a wording tip is a sentence: it may wrap. */
.ai-pill.ai-pill-note { white-space: normal; text-align: center; inline-size: max-content; max-width: min(48ch, calc(100% - 24px)); }
/* Generate has its own cue: the generic one never shows with it. */
.app.ai-on .start-hint { display: none; }
@media (prefers-reduced-motion: no-preference) {
  .ai-pill.ai-flash { animation: pe-ai-flash 700ms var(--pixiful-ease); }
}
@keyframes pe-ai-flash { 30% { color: var(--pixiful-label); scale: 1.06; } }

/* ---------------------------------------------------------------- popover */
.ai-pop { display: grid; gap: 2px; }
.ai-section { font-size: 12px; font-weight: 600; color: var(--pixiful-label-2); padding: 10px 10px 4px; }
.ai-group { font-size: 11px; color: var(--pixiful-label-3); padding: 6px 10px 2px; }
.ai-row {
  width: 100%; height: auto; min-height: calc(var(--pixiful-ctl) + 8px); padding: 6px 10px; gap: 10px;
  justify-content: space-between; text-align: start; border-radius: 10px;
}
.ai-row[aria-checked="true"] { background: var(--pixiful-accent-tint); }
.ai-row-text { display: grid; min-width: 0; }
.ai-row-label { font-weight: 500; }
.ai-row-about { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); white-space: normal; }
.ai-row-facts { font-size: 11px; line-height: 14px; color: var(--pixiful-label-2); white-space: normal; }
.ai-cost { white-space: nowrap; }
.ai-row .ai-check { flex: none; display: inline-flex; color: var(--pixiful-accent); }
.ai-row .ai-check svg { width: 16px; height: 16px; }
.ai-row[aria-checked="false"] .ai-check { visibility: hidden; }
/* Can't run on this canvas or box: dimmed, and the reason is its last line. */
.ai-row[aria-disabled="true"] { cursor: default; }
.ai-row[aria-disabled="true"] .ai-row-label { color: var(--pixiful-label-3); }
.ai-more { width: 100%; height: auto; min-height: calc(var(--pixiful-ctl) + 8px); padding: 6px 10px; gap: 10px; justify-content: space-between; text-align: start; border-radius: 10px; }
.ai-more .ai-row-about { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ai-more-chevron { flex: none; display: inline-flex; color: var(--pixiful-label-2); transition: rotate var(--pixiful-dur) var(--pixiful-ease); }
.ai-more-chevron svg { width: 16px; height: 16px; }
.ai-more[aria-expanded="true"] .ai-more-chevron { rotate: 180deg; }
.ai-opts { display: grid; gap: 2px; padding: 2px 0 4px 12px; }
.ai-opts .op-row input[type="number"] { width: 76px; }
.ai-opts .op-row input[type="text"] { width: 140px; }
.ai-opts .op-row select { inline-size: 132px; }
.ai-opts .ai-opt-hint { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); padding: 0 10px 4px; }
.ai-pop .ai-sep { border: 0; border-top: 0.5px solid var(--pixiful-separator); margin: 6px 8px; }
.ai-pop .op-row + .ai-note { padding-top: 0; }
.ai-pop .ai-note { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); padding: 2px 10px 6px; margin: 0; }
.ai-pop .op-act svg { width: 18px; height: 18px; color: var(--pixiful-label-2); }

/* ---------------------------------------------------------------- dialogs */
.ai-setup { display: grid; gap: 14px; }
.ai-setup p { margin: 0; }
.ai-intro { color: var(--pixiful-label-2); }
.ai-providers { display: grid; gap: 2px; margin: 0; padding: 0; border: 0; min-width: 0; }
.ai-provider {
  display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 6px 10px;
  border-radius: 10px; cursor: pointer;
}
.ai-provider:has(input:checked) { background: var(--pixiful-accent-tint); }
.ai-provider:has(input:focus-visible) { outline: 2px solid var(--pixiful-accent); outline-offset: -2px; }
.ai-provider input { flex: none; margin: 0; accent-color: var(--pixiful-accent); }
.ai-provider-text { display: grid; flex: 1 1 auto; min-width: 0; }
.ai-provider-name { font-weight: 600; }
.ai-provider-tag { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); }
.ai-provider-status { flex: none; font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); text-align: end; max-inline-size: 16ch; overflow-wrap: anywhere; }
.ai-provider-status[data-state="rejected"] { color: var(--pixiful-danger); }
.ai-key { display: grid; gap: 8px; }
.ai-key-label { font-weight: 600; }
.ai-key .ai-key-field {
  inline-size: 100%; font: inherit; color: var(--pixiful-label); height: var(--pixiful-ctl); padding: 0 12px;
  border: 0; border-radius: var(--pixiful-r-ctl); background: var(--pixiful-fill-2); user-select: text; -webkit-user-select: text;
}
.ai-key .ai-key-field:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 0; }
/* A text field drawn as dots: password managers then never offer to save the key. */
.ai-key .ai-key-field[type="text"] { -webkit-text-security: disc; }
.ai-saved { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--pixiful-label-2); font-variant-numeric: tabular-nums; }
.ai-setup button.ai-link, .ai-links a {
  height: auto; min-width: 0; padding: 0; border-radius: 4px; background: none; color: var(--pixiful-label); font: inherit;
  text-decoration: underline; text-decoration-color: var(--pixiful-label-3); text-underline-offset: 2px;
}
.ai-setup button.ai-link:hover, .ai-links a:hover { text-decoration-color: currentColor; background: none; }
.ai-setup button.ai-link.danger { color: var(--pixiful-danger); }
.ai-remember { display: flex; align-items: center; gap: 8px; cursor: pointer; }
.ai-remember input { margin: 0; accent-color: var(--pixiful-accent); }
.ai-risk, .ai-disclaimer, .ai-notice-lines p { font-size: 12px; line-height: 16px; color: var(--pixiful-label-2); }
.ai-risk { margin-top: -4px !important; padding-inline-start: 24px; }
.ai-links { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; }
.ai-links a svg { width: 12px; height: 12px; vertical-align: -1px; margin-inline-start: 2px; }
.ai-where { padding: 10px 12px; border-radius: 10px; background: var(--pixiful-fill-2); font-size: 12px; line-height: 17px; color: var(--pixiful-label-2); display: grid; gap: 4px; }
.ai-where b { color: var(--pixiful-label); font-weight: 600; }
.ai-where a, .ai-notice a { color: inherit; text-underline-offset: 2px; }
.ai-notice { display: grid; gap: 10px; }
.ai-notice p { margin: 0; }
.ai-kept { color: var(--pixiful-label-2); font-size: 12px; line-height: 16px; }
/* Turn off AI: quiet, at the far left, away from Done. */
.ai-dialog .actions button.danger { margin-inline-end: auto; background: transparent; padding: 0 4px; }
/* A short window: the actions scroll with the text instead of covering it. */
@container pe (max-height: 400px) { .ai-dialog .actions { position: static; } }
.ai-notice b { font-weight: 600; }
.ai-notice-lines { display: grid; gap: 6px; }
@media (pointer: coarse) {
  .ai-provider { min-height: 56px; }
  .ai-remember input { width: 22px; height: 22px; }
}

/* ---------------------------------------------------------------- compact: the prompt above the dock */
@container pe (max-width: 700px) {
  .ai-chip { display: none; }
}
@container pe (max-width: 640px) {
  .app:not(.ctx-top) .bar.ctx:has(.ai-bar) { width: calc(100% - 2 * var(--pixiful-gap)); padding: 0 4px 0 6px; }
  .app:not(.ctx-top) .ai-bar { flex: 1 1 auto; inline-size: auto; gap: 4px; }
  .app:not(.ctx-top) .ai-fee { display: inline; }
  .app:not(.ctx-top) .ai-prompt { inline-size: auto; flex: 1 1 0; }
  .app:not(.ctx-top) .ai-bar .ai-go, .app:not(.ctx-top) .ai-bar .ai-again { width: var(--pixiful-ctl); padding: 0; }
  .app:not(.ctx-top) .ai-bar .ai-go .icon { display: inline-flex; }
  .app:not(.ctx-top) .ai-bar :is(.ai-go, .ai-again) .ai-label { display: none; }
  .app:not(.ctx-top) .ai-bar .ai-plain { padding: 0 8px; }
  .app:not(.ctx-top) .ai-nav .ai-count { min-inline-size: 4ch; }
  /* An error beside the field shrinks first: the words being fixed stay readable. */
  .app:not(.ctx-top) .ai-status { flex: 0 1 auto; max-width: none; }
  .app:not(.ctx-top) .ai-bar:not([data-phase="nokey"]) .ai-prompt { min-inline-size: 10ch; }
  .app:not(.ctx-top) .ai-own, .app:not(.ctx-top) .ai-style, .app:not(.ctx-top) .ai-deselect { display: none; }
  /* "Hold \ to compare" is for wide layouts only. */
  .ai-pill .ai-wide { display: none !important; }
  .app:not(.ctx-top) .ai-act { max-inline-size: 12ch; overflow: hidden; }
}
/* The bar inside the ▾ popover, when the options bar has no room: the prompt takes its own row. */
.ai-pop > .ai-bar { display: flex; flex-wrap: wrap; inline-size: auto; margin-block-end: 8px; }
.app .ai-pop > .ai-bar[data-phase] .ai-prompt { flex: 1 1 100%; inline-size: auto; }
/* In the popover a problem has the room to say it all. */
.app .ai-pop > .ai-bar .ai-status { flex: 1 1 100%; max-width: none; white-space: normal; }
.app .ai-pop > .ai-bar .ai-status > span { overflow: visible; }
`;

let sheet: CSSStyleSheet | null = null;

/** Adopts the AI sheet into this editor's shadow root; returns the function that removes it. */
export function adoptAiStyles(root: ShadowRoot): () => void {
  let fallback: HTMLStyleElement | null = null;
  try {
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(AI_STYLES);
    }
    const own = sheet;
    if (!root.adoptedStyleSheets.includes(own)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, own];
    return () => { root.adoptedStyleSheets = root.adoptedStyleSheets.filter((s) => s !== own); };
  } catch {
    fallback = document.createElement("style");
    fallback.textContent = AI_STYLES;
    root.append(fallback);
    return () => fallback?.remove();
  }
}
