/**
 * Where the standalone app keeps AI keys and AI preferences
 * (docs/architecture/ai-providers.md §8.2, with Ruling 4: "Remember on this
 * device" is unchecked by default, as in PixelDoll and pixellab-gallery).
 *
 * - "device": localStorage, until the person removes the key.
 * - "session": sessionStorage, for this tab only (it survives the update reload).
 * Preferences are not secret and always go to localStorage. Nothing here
 * touches IndexedDB, so autosave and recovery never see AI data.
 */
import type { AiKeyPersistence, AiStorage } from "../src/ai/types.js";

const KEY = "pixiful:ai-key:";
const PREF = "pixiful:ai:";

/** The non-secret flag the app reads at start-up to show the Generate tool. */
export const AI_READY_FLAG = `${PREF}ready`;

function read(store: Storage, name: string): string | null {
  try {
    return store.getItem(name);
  } catch {
    return null;
  }
}

function write(store: Storage, name: string, value: string | null): boolean {
  try {
    if (value === null) store.removeItem(name);
    else store.setItem(name, value);
    return true;
  } catch {
    return false;
  }
}

/** Keys the browser refused to store (full, or blocked in private mode): they work until the page closes. */
const memory = new Map<string, string>();

/** `unsaved(id)`: the key is kept only in memory (the setup dialog says so). */
export const appAiStorage: AiStorage & { unsaved(id: string): boolean } = {
  persistence: ["session", "device"],
  getKey: (id) => memory.get(id) ?? read(sessionStorage, KEY + id) ?? read(localStorage, KEY + id),
  setKey(id: string, key: string, persistence: AiKeyPersistence) {
    // One copy only: the other store is cleared so Remove never leaves a stray key behind.
    const [keep, drop] = persistence === "device" ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
    write(drop, KEY + id, null);
    memory.delete(id);
    if (write(keep, KEY + id, key)) return;
    // Never lose a key that was just checked: keep it for this page. An older key the store
    // still holds goes, so a reload never brings back a key that was replaced.
    write(keep, KEY + id, null);
    memory.set(id, key);
    console.warn("Pixiful: this browser didn't let Pixiful save the AI key, so it works only until this page closes.");
  },
  unsaved: (id) => memory.has(id),
  removeKey(id) {
    memory.delete(id);
    write(sessionStorage, KEY + id, null);
    write(localStorage, KEY + id, null);
  },
  getPreference: (name) => read(localStorage, PREF + name),
  setPreference: (name, value) => void write(localStorage, PREF + name, value),
};
