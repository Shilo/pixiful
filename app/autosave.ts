/**
 * Local recovery for the standalone app (IndexedDB). One active record plus at
 * most one previous record; writes resolve only when the transaction commits.
 *
 * Every app version reads and writes these records the same way: the record format and the
 * conflict check are unchanged when the autosave runs in a worker (recovery-writer.ts), so tabs of
 * older and newer builds stay safe with each other during an update. Runs in the page and in that
 * worker.
 */
const DB = "pixel-editor";
const STORE = "autosave";
const KEY = "current";
const PREVIOUS = "previous";

export class RecoveryConflict extends Error {}

export interface Autosave {
  /** Identifies the document session the record belongs to. */
  docId: string;
  title: string;
  project: string;
  savedAt: number;
  /** Edit sequence number the snapshot was taken at (monotonic within a session). */
  seq: number;
  /** False when the snapshot was made solely to reopen a saved drawing after an update. */
  needsFileSave?: boolean;
}

/**
 * A record as this tab knows it: the project as text, or as the Blob the text was read from when the
 * record was written off the main thread (the page then never holds that text).
 */
export type KnownRecord = Omit<Autosave, "project"> & { project: string | Blob };

/** The record with its project as text (reads a Blob; costs about 20 ms on the main thread at 4K). */
export async function withText<T extends KnownRecord | null>(record: T): Promise<T extends null ? null : Autosave> {
  if (!record || typeof record.project === "string") return record as never;
  return { ...record, project: await record.project.text() } as never;
}

function recoveryRecord(value: unknown): Autosave | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Partial<Autosave>;
  if (typeof record.docId !== "string" || !record.docId ||
      typeof record.title !== "string" || typeof record.project !== "string" ||
      typeof record.savedAt !== "number" || !Number.isFinite(new Date(record.savedAt).getTime()) ||
      typeof record.seq !== "number" || !Number.isSafeInteger(record.seq) || record.seq < 0 ||
      (record.needsFileSave !== undefined && typeof record.needsFileSave !== "boolean")) return null;
  return record as Autosave;
}

function sameRecord(record: Autosave, expected: Autosave | null): boolean {
  return !!expected && record.docId === expected.docId && record.seq === expected.seq &&
    record.savedAt === expected.savedAt && record.project === expected.project && record.title === expected.title &&
    record.needsFileSave === expected.needsFileSave;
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
      t.onabort = () => reject(t.error ?? new Error("Recovery write aborted"));
    });
  } finally {
    db.close();
  }
}

export const loadAutosave = async (): Promise<Autosave | null> => recoveryRecord(await tx("readonly", (s) => s.get(KEY)));

/**
 * A record as the Document menu knows it: everything but the project, which is read only to preview
 * or recover it.
 */
export type RecordInfo = Omit<Autosave, "project">;

/** The record without its project: what a write reports, so nobody reads "previous" back to list it. */
export const recordInfo = ({ project: _, ...info }: Autosave): RecordInfo => info;

/**
 * What a store did to "previous": the record it moved there, null when it left "previous" alone, or
 * undefined when that is not known (the record was already stored by an earlier attempt).
 */
export type MovedRecord<T = Autosave> = T | null | undefined;

/**
 * Stores the current document; keeps the record it replaces (if from another document) as "previous".
 * Resolves with that record, so the caller knows "previous" without reading it back.
 */
export async function storeAutosave(v: Autosave, known: KnownRecord | null): Promise<MovedRecord> {
  const expected = await withText(known);
  let stored = false;
  let moved: MovedRecord = null;
  await tx("readwrite", (s) => {
    const get = s.get(KEY);
    get.onsuccess = () => {
      const prev = recoveryRecord(get.result);
      // Already stored (a worker committed it and then stopped before it could answer).
      if (prev && sameRecord(prev, v)) {
        stored = true;
        moved = undefined;
        return;
      }
      if (prev?.docId === v.docId && !sameRecord(prev, expected)) return;
      if (prev && prev.docId !== v.docId) {
        s.put(prev, PREVIOUS);
        moved = prev;
      }
      s.put(v, KEY);
      stored = true;
    };
  });
  if (!stored) throw new RecoveryConflict("Another tab changed this recovery copy.");
  return moved;
}

/** The previous drawing's record, if any (the one replaced when another drawing was started or opened). */
export const loadPrevious = async (): Promise<Autosave | null> => recoveryRecord(await tx("readonly", (s) => s.get(PREVIOUS)));

/** Check for a previous copy without loading its project or starting the recovery worker. */
export const hasPrevious = async (): Promise<boolean> => !!(await tx("readonly", (s) => s.count(PREVIOUS)));

/** A clean new canvas still replaces the previous session's recovery copy. */
export async function moveToPrevious(docId: string, seq: number): Promise<RecordInfo | null> {
  let moved: RecordInfo | null = null;
  await tx("readwrite", (s) => {
    const get = s.get(KEY);
    get.onsuccess = () => {
      const record = recoveryRecord(get.result);
      if (record?.docId !== docId || record.seq > seq) return;
      s.put(record, PREVIOUS);
      s.delete(KEY);
      moved = recordInfo(record);
    };
  });
  return moved;
}

/** Save the drawing currently on the canvas and recover the exact selected record in one transaction. */
export async function swapWithPrevious(
  expected: Autosave, current: Autosave, knownCurrent: KnownRecord | null, stillCurrent: () => boolean,
): Promise<Autosave | "peer-change" | null> {
  const expectedCurrent = await withText(knownCurrent);
  let recovered: Autosave | "peer-change" | null = null;
  await tx("readwrite", (s) => {
    const prev = s.get(PREVIOUS);
    prev.onsuccess = () => {
      const record = recoveryRecord(prev.result);
      if (!record || !sameRecord(record, expected) || !stillCurrent()) return;
      const active = s.get(KEY);
      active.onsuccess = () => {
        const stored = recoveryRecord(active.result);
        // Another tab can have committed a separate drawing or newer edits.
        if (!stillCurrent()) return;
        if (stored && !sameRecord(stored, expectedCurrent)) {
          recovered = "peer-change";
          return;
        }
        recovered = record;
        s.put(record, KEY);
        s.put(current, PREVIOUS);
      };
    };
  });
  return recovered;
}

/**
 * Clears the record only if it still belongs to `docId` and is no newer than the
 * saved snapshot (`seq`), so edits made while a save was in flight are never erased.
 */
export async function clearAutosave(docId: string, seq: number, known: KnownRecord | null): Promise<void> {
  const expected = await withText(known);
  await tx("readwrite", (s) => {
    const get = s.get(KEY);
    get.onsuccess = () => {
      const rec = recoveryRecord(get.result);
      if (rec?.docId === docId && rec.seq <= seq && sameRecord(rec, expected)) s.delete(KEY);
    };
  });
}
