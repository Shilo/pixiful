/**
 * Where the standalone app keeps AI keys and AI preferences
 * (docs/architecture/ai-providers.md §8.2, with Ruling 4: "Remember on this
 * device" is the default).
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

function write(store: Storage, name: string, value: string | null): void {
  try {
    if (value === null) store.removeItem(name);
    else store.setItem(name, value);
  } catch {
    // Storage full or blocked (private mode): the key still works until the page closes.
  }
}

export const appAiStorage: AiStorage = {
  persistence: ["device", "session"],
  getKey: (id) => read(sessionStorage, KEY + id) ?? read(localStorage, KEY + id),
  setKey(id: string, key: string, persistence: AiKeyPersistence) {
    // One copy only: the other store is cleared so Remove never leaves a stray key behind.
    const [keep, drop] = persistence === "device" ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
    write(drop, KEY + id, null);
    write(keep, KEY + id, key);
  },
  removeKey(id) {
    write(sessionStorage, KEY + id, null);
    write(localStorage, KEY + id, null);
  },
  getPreference: (name) => read(localStorage, PREF + name),
  setPreference: (name, value) => write(localStorage, PREF + name, value),
};
