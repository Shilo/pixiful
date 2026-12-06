/**
 * Styles for the Generate tool, its bar and popover. They load with the AI
 * chunk and are adopted as a second constructable sheet, so editors that never
 * use AI carry none of these bytes (and a strict CSP still works). The examples
 * list, the result strip and the dialogs bring their own styles when they load.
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
  inline-size: min(640px, max(440px, 50cqw), calc(100cqw - 96px));
}
.ai-rest { display: contents; }
/* .ai-bar first: it must beat the shared input[type="text"] rule. */
.ai-bar .ai-prompt {
  flex: 1 1 0; inline-size: auto; min-inline-size: min(180px, 45cqw);
  font: inherit; color: var(--pixiful-label); letter-spacing: inherit;
  height: var(--pixiful-ctl); padding: 0 12px; border: 0; border-radius: 999px;
  background: var(--pixiful-fill-2); user-select: text; -webkit-user-select: text; text-overflow: ellipsis;
}
.ai-prompt::placeholder { color: var(--pixiful-label-2); }
.ai-prompt:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 0; }
.ai-bar .ai-prompt[readonly] { color: var(--pixiful-label-2); }
/* Results: ‹ 1 of 3 ›, Try again (with its price), Discard and Keep share the same bar; the words give way. */
.ai-bar[data-phase="results"] { gap: 4px; }
.ai-bar[data-phase="results"] .ai-prompt { min-inline-size: min(56px, 14cqw); }
.ai-act {
  flex: 0 4 auto; min-width: 6ch; display: inline-flex; align-items: center; gap: 2px; height: var(--pixiful-ctl); padding-inline-start: 12px;
  border-radius: 999px; background: var(--pixiful-accent-tint); font-weight: 500; white-space: nowrap;
}
.ai-act > span, .ai-chip .dropdown-content, .ai-go .ai-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* A long name shortens inside its chip; a short one is never cut by a rounding pixel. */
.ai-act > span { max-inline-size: 22ch; padding-inline-end: 1px; }
.ai-chip .dropdown-content { padding-inline-end: 1px; }
/* While it runs the chip only names the action. */
.ai-bar[data-phase="running"] .ai-act { padding-inline-end: 12px; }
.ai-bar[data-phase="running"] .ai-act button { display: none; }
.ai-act button { width: var(--pixiful-ctl); min-width: 0; padding: 0; border-radius: 999px; }
.ai-act button svg { width: 14px; height: 14px; }
.ai-chip { flex: 0 1 auto; min-width: 0; color: var(--pixiful-label-2); font-weight: 500; }
.ai-chip[aria-expanded="true"] { background: var(--pixiful-fill); color: var(--pixiful-label); }
.ai-bar button.primary, .ai-bar button.secondary { flex: none; white-space: nowrap; }
/* Generate keeps its word and price; with words, an action is named on its chip, which shortens first. */
.ai-bar button.ai-go { flex: none; min-width: var(--pixiful-ctl); }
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
:is(.ai-bar, .ai-float) :is(button, a).ai-plain { flex: none; padding: 0 10px; border-radius: 999px; }
:is(.ai-bar, .ai-float) a.ai-plain {
  display: inline-flex; align-items: center; height: var(--pixiful-ctl); color: var(--pixiful-label);
  text-decoration: none; white-space: nowrap; font-weight: 500;
}
@media (hover: hover) { :is(.ai-bar, .ai-float) a.ai-plain:hover { background: var(--pixiful-hover); } }
:is(.ai-bar, .ai-float) a.ai-plain:focus-visible { outline: 2px solid var(--pixiful-accent); outline-offset: 0; }
@media (pointer: coarse) { :is(.ai-bar, .ai-float) a.ai-plain { min-height: 44px; } }
/* A failure or limit in full, with its fixes, beside the bar (the bar keeps a short word). */
.ai-float {
  position: absolute; z-index: 20; box-sizing: border-box; display: grid; gap: 6px; padding: 8px 8px 8px 12px;
  inline-size: max-content; max-inline-size: min(440px, calc(100% - 16px)); color: var(--pixiful-label);
  background: var(--pixiful-surface-solid); border: 0.5px solid var(--pixiful-border); border-radius: var(--pixiful-r-panel); box-shadow: var(--pixiful-shadow-pop);
}
.ai-float-text { margin: 0; padding-block: 2px; overflow-wrap: anywhere; }
.ai-float-acts { display: flex; flex-wrap: wrap; gap: 4px; margin-inline-start: -10px; }
.ai-float .ai-again svg { width: 18px; height: 18px; }
.ai-float .ai-price, .ai-again .ai-price { font-weight: 400; color: var(--pixiful-label-2); }
.ai-float .ai-again[aria-disabled="true"], .ai-bar .ai-go[aria-disabled="true"] { opacity: 0.55; cursor: default; }
@media (prefers-reduced-motion: no-preference) { .ai-float { animation: pe-fade var(--pixiful-dur) var(--pixiful-ease); } }
/* The art layer a picture action will change. */
.ai-on-layer { color: var(--pixiful-label); }
/* Nothing to type (an action without words): the row's controls sit in the middle. */
.ai-bar:has(> .ai-prompt[hidden]) { justify-content: center; }
.ai-own { flex: none; }
/* An expensive run's price on Generate: lighter than the verb, never dimmer (it sits on the accent). */
.ai-go .ai-price { font-weight: 400; }
/* Beside the round Generate of compact layouts only (on wide ones it is on the button). */
.ai-fee { display: none; flex: none; font-size: 11px; color: var(--pixiful-label-2); white-space: nowrap; font-variant-numeric: tabular-nums; }
/* A narrow bar: prices go first; Try again keeps its word until the compact layout (A8). */
@container ai-bar (max-width: 470px) {
  .ai-go .ai-price, .ai-bar .ai-again .ai-price, .ai-bar[data-phase="running"] .ai-chip { display: none; }
}
/* An action chip beside the words: Generate's price (still in its name and tip) gives way before the names do (L10). */
@container ai-bar (max-width: 560px) {
  .ai-bar:has(> .ai-act:not([hidden])) .ai-go .ai-price { display: none; }
}
.ai-again[aria-disabled="true"] { font-variant-numeric: tabular-nums; }
/* Model options that aren't the defaults ("Side · No outline ×"). */
.ai-style { max-inline-size: 24ch; font-weight: 400; }
.ai-style > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
/* The chip's tip names a few extras on a line of its own. */
.tip .tip-about { white-space: pre-line; }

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
  .app:not(.ctx-top) .ai-bar:not([data-phase="nokey"], [data-phase="results"]) .ai-prompt { min-inline-size: min(140px, 45cqw); }
  /* Paging results or frames on a phone: ‹ › and Keep need the row; the words wait until they're done. */
  .app:not(.ctx-top) .ai-bar[data-phase="results"]:has(.ai-nav) .ai-prompt { display: none; }
  .app:not(.ctx-top) .ai-own, .app:not(.ctx-top) .ai-style, .app:not(.ctx-top) .ai-deselect { display: none; }
  /* "Hold \ to compare" is for wide layouts only. */
  .ai-pill .ai-wide { display: none !important; }
  .app:not(.ctx-top) .ai-act > span { max-inline-size: 12ch; }
}
/* The bar inside the ▾ popover, when the options bar has no room: the prompt takes its own row. */
.ai-pop > .ai-bar { display: flex; flex-wrap: wrap; inline-size: auto; margin-block-end: 8px; }
.app .ai-pop > .ai-bar[data-phase] .ai-prompt { flex: 1 1 100%; inline-size: auto; }
/* In the popover a problem has the room to say it all. */
.app .ai-pop > .ai-bar .ai-status { flex: 1 1 100%; max-width: none; white-space: normal; }
.app .ai-pop > .ai-bar .ai-status > span { overflow: visible; }
`;

const sheets = new Map<string, CSSStyleSheet>();

/**
 * Adopts AI styles into this editor's shadow root (the main sheet by default; a lazy part brings
 * its own, adopted when it first loads); returns the function that removes them.
 */
export function adoptAiStyles(root: ShadowRoot, css = AI_STYLES): () => void {
  try {
    let own = sheets.get(css);
    if (!own) {
      own = new CSSStyleSheet();
      own.replaceSync(css);
      sheets.set(css, own);
    }
    if (!root.adoptedStyleSheets.includes(own)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, own];
  } catch {
    const fallback = document.createElement("style");
    fallback.dataset.ai = "";
    fallback.textContent = css;
    root.append(fallback);
  }
  // Removes every AI sheet from this root, the lazy parts' included.
  return () => {
    root.adoptedStyleSheets = root.adoptedStyleSheets.filter((s) => ![...sheets.values()].includes(s));
    for (const el of root.querySelectorAll("style[data-ai]")) el.remove();
  };
}
