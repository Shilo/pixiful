/** Key caps for the platform, shared by the editor and the standalone app (which must not load dom.ts and its icons). */
export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const mod = isMac ? "⌘" : "Ctrl+";
export const alt = isMac ? "⌥" : "Alt+";
export const shift = isMac ? "⇧" : "Shift+";
