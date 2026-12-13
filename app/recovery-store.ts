/** Standalone recovery. Metadata, ownership and artwork commit together in IndexedDB. */
export const RECOVERY_DATABASE = "pixiful-recovery";
const HEADS = "heads";
const PROJECTS = "projects";
const LEGACY = "legacy";

export class RecoveryConflict extends Error {}

export interface Draft {
  docId: string;
  writeId: string;
  seq: number;
  title: string;
  savedAt: number;
  needsFileSave: boolean;
  width?: number;
  height?: number;
  copyOnly?: boolean;
  source?: Revision;
  reservedUntil?: number;
  resumed?: boolean;
  legacy?: boolean;
  kind: "drawing" | "backup";
}

export type Revision = Pick<Draft, "docId" | "writeId">;
export type DraftRecord = Draft & { project: Blob | string };
export type Authority = { docId: string; owner: string };

interface Head {
  owner: string | null;
  cleanThrough: number;
  lockless?: boolean;
  draft?: Draft;
}

export function recoveryId(): string {
  return crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint32Array(4))]
    .map((value) => value.toString(16).padStart(8, "0")).join("");
}

export function newAuthority(): Authority {
  return { docId: recoveryId(), owner: recoveryId() };
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(RECOVERY_DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(HEADS).createIndex("savedAt", "draft.savedAt");
      request.result.createObjectStore(PROJECTS);
      request.result.createObjectStore(LEGACY);
    };
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Recovery database is blocked"));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
  });
}

/** All requests are started synchronously or from other requests in the same transaction. */
async function transaction<T>(
  stores: string[],
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction, result: (value: T) => void) => void,
  durability: IDBTransactionDurability = "default",
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode, { durability });
      let value: T;
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(tx.error ?? new Error("Recovery transaction aborted"));
      try {
        run(tx, (result) => { value = result; });
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  } finally {
    db.close();
  }
}

function read<T>(store: IDBObjectStore, key: string, next: (value: T | undefined) => void): void {
  const request = store.get(key);
  request.onsuccess = () => {
    try { next(request.result as T | undefined); }
    catch { store.transaction.abort(); }
  };
}

function split({ project, ...draft }: DraftRecord): { draft: Draft; project: DraftRecord["project"] } {
  return { draft, project };
}

function owned(head: Head | undefined, authority: Authority): Head | undefined {
  if (head?.owner === authority.owner) return head;
}

function put(tx: IDBTransaction, head: Head, record: DraftRecord): Draft {
  const { draft, project } = split(record);
  if (head.lockless) draft.copyOnly = true;
  tx.objectStore(HEADS).put({ ...head, draft }, draft.docId);
  tx.objectStore(PROJECTS).put(project, draft.docId);
  return draft;
}

/** Register once on the page, before any first write can be queued to a worker. */
export function registerAuthority(authority: Authority, lockless: boolean): Promise<void> {
  return transaction<void>([HEADS], "readwrite", (tx) => {
    tx.objectStore(HEADS).add({ owner: authority.owner, cleanThrough: -1, lockless } satisfies Head, authority.docId);
  });
}

/** Make an orderly departure claimable and fence any worker that has yet to enter its transaction. */
export function releaseAuthority(authority: Authority): Promise<void> {
  return transaction<void>([HEADS], "readwrite", (tx) => {
    const heads = tx.objectStore(HEADS);
    read<Head>(heads, authority.docId, (existing) => {
      const head = owned(existing, authority);
      if (!head) return;
      if (!head.draft) { heads.delete(authority.docId); return; }
      const { copyOnly: _, ...draft } = head.draft;
      heads.put({ owner: null, cleanThrough: head.cleanThrough, draft } satisfies Head, authority.docId);
    });
  });
}

/** A monotonic sequence orders all physical writes from one owner. An exact ID identifies retries. */
export async function writeDraft(
  authority: Authority,
  record: DraftRecord,
  durability: IDBTransactionDurability = "default",
): Promise<Draft> {
  if (record.docId !== authority.docId || record.kind !== "drawing") throw new RecoveryConflict();
  // WebKit can refuse to persist artwork Blobs. The worker converts them before opening the transaction.
  const project = typeof record.project === "string" ? record.project : await record.project.text();
  const committed = await transaction<Draft | undefined>([HEADS, PROJECTS], "readwrite", (tx, result) => {
    read<Head>(tx.objectStore(HEADS), record.docId, (existing) => {
      const head = owned(existing, authority);
      if (!head || head.cleanThrough >= record.seq) return result(undefined);
      if (head.draft?.writeId === record.writeId && head.draft.seq === record.seq) return result(head.draft);
      if (head.draft && head.draft.seq >= record.seq) return result(undefined);
      result(put(tx, head, { ...record, project }));
    });
  }, durability);
  if (!committed) throw new RecoveryConflict();
  return committed;
}

/** Advance the clean watermark even if a first worker write has yet to reach IndexedDB. */
export async function clearThrough(authority: Authority, seq: number): Promise<void> {
  const cleared = await transaction<boolean>([HEADS, PROJECTS], "readwrite", (tx, result) => {
    const heads = tx.objectStore(HEADS);
    read<Head>(heads, authority.docId, (existing) => {
      const head = owned(existing, authority);
      if (!head) return result(false);
      if (seq > head.cleanThrough) {
        head.cleanThrough = seq;
        if (head.draft && head.draft.seq <= seq) {
          delete head.draft;
          tx.objectStore(PROJECTS).delete(authority.docId);
        }
        heads.put(head, authority.docId);
      }
      result(true);
    });
  });
  if (!cleared) throw new RecoveryConflict();
}

export function listDrafts(): Promise<Draft[]> {
  return transaction<Draft[]>([HEADS], "readonly", (tx, result) => {
    const request = tx.objectStore(HEADS).index("savedAt").getAll();
    request.onsuccess = () => result((request.result as Head[]).reverse().map(({ draft }) => draft!));
  });
}

/** Retrieve only the bytes of the requested revision in the same transaction as its metadata. */
export function readDraft(revision: Revision): Promise<DraftRecord | undefined> {
  return transaction<DraftRecord | undefined>([HEADS, PROJECTS], "readonly", (tx, result) => {
    read<Head>(tx.objectStore(HEADS), revision.docId, (head) => {
      const draft = head?.draft;
      if (!draft || draft.writeId !== revision.writeId) return result(undefined);
      read<DraftRecord["project"]>(tx.objectStore(PROJECTS), revision.docId, (project) =>
        result(project === undefined ? undefined : { ...draft, project }));
    });
  });
}

export function hasDraft(revision: Revision): Promise<boolean> {
  return transaction<boolean>([HEADS], "readonly", (tx, result) => {
    read<Head>(tx.objectStore(HEADS), revision.docId, (head) => result(head?.draft?.writeId === revision.writeId));
  });
}

/** The caller holds the drawing's Web Lock. Rotate persisted authority in the same CAS. */
export function claimDraft(revision: Revision): Promise<{ authority: Authority; draft: Draft } | undefined> {
  const owner = recoveryId();
  return transaction<{ authority: Authority; draft: Draft } | undefined>([HEADS], "readwrite", (tx, result) => {
    const heads = tx.objectStore(HEADS);
    read<Head>(heads, revision.docId, (head) => {
      if (!head?.draft || head.lockless || head.draft.kind !== "drawing" || head.draft.writeId !== revision.writeId) return result(undefined);
      heads.put({ ...head, owner }, revision.docId);
      result({ authority: { docId: revision.docId, owner }, draft: head.draft });
    });
  });
}

/** The caller holds the revision's lock. Retire its old authority, including a first-write retry. */
export function discardDraft(revision: Revision): Promise<boolean> {
  return removeDraft(revision, false);
}

/** The update holder may retire its own exact backup before its reservation expires. */
export function retireBackup(revision: Revision): Promise<boolean> {
  return removeDraft(revision, true);
}

/** Let a future page clean up a successfully restored clean backup after its copy window. */
export function acknowledgeCleanBackup(revision: Revision): Promise<void> {
  return transaction<void>([HEADS], "readwrite", (tx) => {
    const heads = tx.objectStore(HEADS);
    read<Head>(heads, revision.docId, (head) => {
      const draft = head?.draft;
      if (draft?.writeId === revision.writeId && draft.kind === "backup" && !draft.needsFileSave && draft.reservedUntil) {
        heads.put({ ...head, draft: { ...draft, resumed: true } }, revision.docId);
      }
    });
  });
}

/**
 * An expired update backup is redundant once nothing but this record would be lost: its clean restore was
 * acknowledged, or the ordinary draft still holds the exact revision it copied. Checked in one transaction.
 */
export function retireRedundantBackup(revision: Revision): Promise<boolean> {
  return transaction<boolean>([HEADS, PROJECTS], "readwrite", (tx, result) => {
    const heads = tx.objectStore(HEADS);
    read<Head>(heads, revision.docId, (head) => {
      const draft = head?.draft;
      if (!draft || draft.kind !== "backup" || draft.legacy || draft.writeId !== revision.writeId
        || (draft.reservedUntil ?? Infinity) > Date.now()) return result(false);
      const retire = () => {
        heads.delete(revision.docId);
        tx.objectStore(PROJECTS).delete(revision.docId);
        result(true);
      };
      if (!draft.needsFileSave) return draft.resumed ? retire() : result(false);
      const source = draft.source;
      if (!source) return result(false);
      read<Head>(heads, source.docId, (origin) => {
        if (origin?.draft?.writeId !== source.writeId) return result(false);
        read<DraftRecord["project"]>(tx.objectStore(PROJECTS), source.docId, (project) => {
          if (project === undefined) result(false);
          else retire();
        });
      });
    });
  }, "strict");
}

function removeDraft(revision: Revision, backupHolder: boolean): Promise<boolean> {
  return transaction<boolean>([HEADS, PROJECTS], "readwrite", (tx, result) => {
    const heads = tx.objectStore(HEADS);
    read<Head>(heads, revision.docId, (head) => {
      if (!head?.draft || head.lockless || head.draft.writeId !== revision.writeId) return result(false);
      if (backupHolder ? head.draft.kind !== "backup" : (head.draft.reservedUntil ?? 0) > Date.now()) return result(false);
      // A write requires an existing registered authority. An absent head can never be recreated by a retry.
      heads.delete(revision.docId);
      tx.objectStore(PROJECTS).delete(revision.docId);
      result(true);
    });
  }, "strict");
}

/** An update attempt owns a distinct immutable record, even when its drawing is clean. */
export async function writeBackup(record: DraftRecord): Promise<Draft> {
  if (record.kind !== "backup") throw new RecoveryConflict();
  const project = typeof record.project === "string" ? record.project : await record.project.text();
  return transaction<Draft>([HEADS, PROJECTS], "readwrite", (tx, result) => {
    const { draft } = split(record);
    tx.objectStore(HEADS).add({ owner: null, cleanThrough: -1, draft } satisfies Head, draft.docId);
    tx.objectStore(PROJECTS).add(project, draft.docId);
    result(draft);
  }, "strict");
}

/** Register the legacy fingerprint atomically with the imported bytes. */
export function importLegacyDraft(fingerprint: string, record: DraftRecord): Promise<boolean> {
  return transaction<boolean>([HEADS, PROJECTS, LEGACY], "readwrite", (tx, result) => {
    const legacy = tx.objectStore(LEGACY);
    read<string>(legacy, fingerprint, (existing) => {
      if (existing !== undefined) return result(false);
      const { draft, project } = split(record);
      legacy.add(draft.docId, fingerprint);
      tx.objectStore(HEADS).add({ owner: null, cleanThrough: -1, draft } satisfies Head, draft.docId);
      tx.objectStore(PROJECTS).add(project, draft.docId);
      result(true);
    });
  });
}
