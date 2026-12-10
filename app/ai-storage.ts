/**
 * Where the standalone app keeps AI keys and AI preferences
 * (docs/architecture/ai-providers.md §8.2, with Ruling 4: "Remember on this
 * device" is unchecked by default, as in PixelDoll and pixellab-gallery).
 *
 * - "device": localStorage, until the person removes the key.
 * - "session": sessionStorage, for this tab only (it survives the update reload).
 * Preferences are not secret and go to localStorage, except recent prompts: they are
 * the person's own words, so they are kept no more durably than the keys (AiStorage
 * in src/ai/types.ts): on this device only while a key is remembered here, else
 * for this tab like a session key. Nothing here
 * touches IndexedDB, so autosave and recovery never see AI data.
 */
import type { AiKeyPersistence, AiStorage } from "../src/ai/types.js";

const KEY = "pixiful:ai-key:";
const PREF = "pixiful:ai:";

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

const PROMPTS = PREF + "prompts";

/** A key is remembered on this device (an empty one counts as none). */
function remembered(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const name = localStorage.key(i);
      if (name?.startsWith(KEY) && localStorage.getItem(name)) return true;
    }
  } catch {
    // Unreadable storage remembers nothing.
  }
  return false;
}

/** Writes recent prompts (null: forgets them) to the store that matches the keys, and clears the other copy. */
function setPrompts(value: string | null): void {
  const [keep, drop] = remembered() ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
  write(drop, PROMPTS, null);
  write(keep, PROMPTS, value);
}

/** Moves recent prompts to where they belong now, after a key was remembered, forgotten or only kept for the tab. */
function placePrompts(): void {
  const value = read(sessionStorage, PROMPTS) ?? read(localStorage, PROMPTS);
  if (value !== null) setPrompts(value);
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
    if (write(keep, KEY + id, key)) return placePrompts();
    // Never lose a key that was just checked: keep it for this page. An older key the store
    // still holds goes, so a reload never brings back a key that was replaced.
    write(keep, KEY + id, null);
    memory.set(id, key);
    placePrompts();
    console.warn("Pixiful: this browser didn't let Pixiful save the AI key, so it works only until this page closes.");
  },
  unsaved: (id) => memory.has(id),
  removeKey(id) {
    memory.delete(id);
    write(sessionStorage, KEY + id, null);
    write(localStorage, KEY + id, null);
    placePrompts();
  },
  getPreference(name) {
    if (PREF + name !== PROMPTS) return read(localStorage, PREF + name);
    // A copy an older build left on the device without a remembered key moves to the tab first.
    placePrompts();
    return read(sessionStorage, PROMPTS) ?? read(localStorage, PROMPTS);
  },
  setPreference: (name, value) => void (PREF + name === PROMPTS ? setPrompts(value) : write(localStorage, PREF + name, value)),
};
