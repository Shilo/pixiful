/**
 * The `persistrequest` event: tells a host to store unsaved work now, because the page is being
 * hidden, unloaded or frozen and may never run its debounced save (a phone switching apps, a closed
 * tab, a tab the browser freezes). The standalone app flushes its autosave on the same signals.
 */
import type { PersistReason } from "../types.js";

/**
 * Calls `request(reason)` when the page is hidden (`visibilitychange`), unloaded or put in the
 * back/forward cache (`pagehide`), or frozen (`freeze`) while `state()` reports unsaved work. Once
 * per departure: a later signal of the same departure asks again only if the work changed (`version`
 * differs); showing the page again starts a new departure. Returns a disposer.
 */
export function watchPageLeave(
  win: Window,
  state: () => { dirty: boolean; version: unknown },
  request: (reason: PersistReason) => void,
): () => void {
  const doc = win.document;
  const none = {};
  let sent: unknown = none;
  const leave = (reason: PersistReason) => {
    const s = state();
    if (!s.dirty || s.version === sent) return;
    sent = s.version;
    request(reason);
  };
  const back = () => (sent = none);
  const visibility = () => (doc.visibilityState === "hidden" ? leave("hidden") : back());
  const pagehide = () => leave("pagehide");
  const freeze = () => leave("freeze");
  doc.addEventListener("visibilitychange", visibility);
  doc.addEventListener("freeze", freeze);
  doc.addEventListener("resume", back);
  win.addEventListener("pagehide", pagehide);
  win.addEventListener("pageshow", back);
  return () => {
    doc.removeEventListener("visibilitychange", visibility);
    doc.removeEventListener("freeze", freeze);
    doc.removeEventListener("resume", back);
    win.removeEventListener("pagehide", pagehide);
    win.removeEventListener("pageshow", back);
  };
}
