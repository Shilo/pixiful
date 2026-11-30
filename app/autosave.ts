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
  /** Edit sequence number the snapshot was taken at (monotonic within a session). */
  seq?: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    // Version 2: also repairs a database that exists without the store (for example one created by
    // another script opening "pixel-editor" with no version), which would otherwise fail every write.
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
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

/** The previous drawing's record, if any (the one replaced when another drawing was started or opened). */
export const loadPrevious = async (): Promise<Autosave | null> => ((await tx<Autosave>("readonly", (s) => s.get(PREVIOUS))) as Autosave | undefined) ?? null;

/**
 * Swaps the current and previous records in one transaction and resolves with
 * the record that is now current (the recovered drawing), or null when there
 * is no previous drawing. Recovering is therefore reversible: the drawing it
 * replaces becomes the previous one.
 */
export async function swapWithPrevious(): Promise<Autosave | null> {
  let recovered: Autosave | null = null;
  await tx("readwrite", (s) => {
    const cur = s.get(KEY);
    const prev = s.get(PREVIOUS);
    prev.onsuccess = () => {
      const p = prev.result as Autosave | undefined;
      if (!p) return;
      recovered = p;
      const c = cur.result as Autosave | undefined;
      s.put(p, KEY);
      if (c) s.put(c, PREVIOUS);
      else s.delete(PREVIOUS);
    };
  });
  return recovered;
}

/**
 * Clears the record only if it still belongs to `docId` and is no newer than the
 * saved snapshot (`seq`), so edits made while a save was in flight are never erased.
 */
export async function clearAutosave(docId: string, seq = Infinity): Promise<void> {
  await tx("readwrite", (s) => {
    const get = s.get(KEY);
    get.onsuccess = () => {
      const rec = get.result as Autosave | undefined;
      if (rec?.docId === docId && (rec.seq ?? 0) <= seq) s.delete(KEY);
    };
  });
}
