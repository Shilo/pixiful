/**
 * Local recovery for the standalone app (IndexedDB). One active record plus at
 * most one previous record; writes resolve only when the transaction commits.
 */
const DB = "pixel-editor";
const STORE = "autosave";
const KEY = "current";
const PREVIOUS = "previous";

export interface Autosave {
  /** Identifies the document session the record belongs to. */
  docId: string;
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

/** Runs a transaction and resolves on commit (not merely on request success). */
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      let result: T | undefined;
      const req = fn(t.objectStore(STORE));
      if (req) req.onsuccess = () => (result = req.result);
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error ?? new Error("Recovery write aborted"));
    });
  } finally {
    db.close();
  }
}

export const loadAutosave = async (): Promise<Autosave | null> => ((await tx<Autosave>("readonly", (s) => s.get(KEY))) as Autosave | undefined) ?? null;

/** Stores the current document; keeps the record it replaces (if from another document) as "previous". */
export async function storeAutosave(v: Autosave): Promise<void> {
  await tx("readwrite", (s) => {
    const get = s.get(KEY);
    get.onsuccess = () => {
      const prev = get.result as Autosave | undefined;
      if (prev && prev.docId !== v.docId) s.put(prev, PREVIOUS);
      s.put(v, KEY);
    };
  });
}

/** Clears the record only if it still belongs to `docId` (a newer document is never erased). */
export async function clearAutosave(docId: string): Promise<void> {
  await tx("readwrite", (s) => {
    const get = s.get(KEY);
    get.onsuccess = () => {
      if ((get.result as Autosave | undefined)?.docId === docId) s.delete(KEY);
    };
  });
}
