/** One-slot IndexedDB autosave so a refresh or crash never loses work. */
const DB = "pixel-editor";
const STORE = "autosave";
const KEY = "current";

export interface Autosave {
  title: string;
  project: string;
  savedAt: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).finally(() => db.close()) as Promise<T>;
}

export const loadAutosave = () => tx<Autosave | undefined>("readonly", (s) => s.get(KEY)).then((v) => v ?? null);
export const storeAutosave = (v: Autosave) => tx("readwrite", (s) => s.put(v, KEY));
export const clearAutosave = () => tx("readwrite", (s) => s.delete(KEY));
