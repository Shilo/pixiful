/**
 * Stores the autosave record from a worker (recovery.worker.ts), so its IndexedDB transaction, which
 * reads the whole stored record to detect other tabs' writes and clones the new one, runs off the
 * main thread. Measured at 4K: about 65 ms of the page's longest frame (13-load-paths.md, round 2).
 *
 * The stored record and the check are exactly those of the page path, so older app versions in
 * other tabs stay compatible. A cheaper check (a small metadata record next to the full one) was
 * rejected: an older version would update the full record without the metadata, and nothing short
 * of reading the full record shows that it did.
 *
 * Where the worker cannot start or stops, the same store runs here. A worker that stopped is started
 * again after a write here succeeds, a few times per page load.
 */
import { RecoveryConflict, recordInfo, storeAutosave, type Autosave, type KnownRecord, type MovedRecord, type RecordInfo } from "./autosave.js";
import type { StoreReply, StoreRequest } from "./recovery.worker.js";

type Moved = MovedRecord<RecordInfo>;
type Pending = { resolve: (moved: Moved) => void; reject: (e: unknown) => void; here: () => Promise<Moved> };

let worker: Worker | null | undefined;
const pending = new Map<number, Pending>();
/** Which request wrote a record (the worker keeps that record's text). */
const writtenBy = new WeakMap<object, number>();
let nextId = 1;
/** Far longer than a 4K write takes on a slow phone (a few seconds), so only a stuck worker reaches it. */
const REPLY_DEADLINE_MS = 30_000;

/**
 * A worker that stopped (an error or a missed deadline, say on a slow device under load) is started
 * again after the page has stored a record, up to this many times per page load. A worker that
 * could not be created at all (workers refused) is not tried again.
 */
const MAX_RESTARTS = 3;
let restarts = 0;
let stopped = false;

function stop(): void {
  if (!worker) return;
  worker.terminate();
  worker = null;
  stopped = true;
  // Requests the worker did not answer run here (a record it committed is recognized as stored).
  for (const p of pending.values()) p.here().then(p.resolve, p.reject);
  pending.clear();
}

function start(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL("./recovery.worker.ts", import.meta.url), { type: "module", name: "pixiful-recovery" });
  } catch {
    return (worker = null);
  }
  worker.onmessage = (e: MessageEvent<StoreReply>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if (e.data.ok) p.resolve(e.data.moved);
    else if (e.data.conflict) p.reject(new RecoveryConflict(e.data.message));
    // Any other failure (the worker's IndexedDB connection, a Blob it could not read) is tried once
    // on the page before recovery is reported unavailable. A record the worker did commit is found
    // there and treated as stored.
    else p.here().then(p.resolve, p.reject);
  };
  // Only this worker's own events stop it (never a later, restarted one).
  const own = worker;
  const stopOwn = () => worker === own && stop();
  worker.onerror = (e) => {
    e.preventDefault();
    stopOwn();
  };
  worker.onmessageerror = stopOwn;
  return worker;
}

/**
 * Stores `record` if the stored record is still `expected` (see storeAutosave); rejects with
 * RecoveryConflict when another tab changed it. Resolves once the transaction commits, with the record
 * it moved into "previous" (see storeAutosave), whose project is not passed back from the worker.
 */
export async function storeRecovery(record: Omit<Autosave, "project"> & { project: Blob }, expected: KnownRecord | null): Promise<Moved> {
  const here = async (): Promise<Moved> => {
    const moved = await storeAutosave({ ...record, project: await record.project.text() }, expected);
    return moved && recordInfo(moved);
  };
  const w = typeof Worker === "undefined" ? null : start();
  if (!w) {
    const moved = await here();
    if (stopped && restarts < MAX_RESTARTS) {
      restarts++;
      stopped = false;
      worker = undefined; // the next write starts a fresh worker
    }
    return moved;
  }
  const id = nextId++;
  // A worker that stays alive but never answers would hold every later autosave and the update
  // backup: after the deadline it is stopped and its requests run here.
  const deadline = setTimeout(() => pending.has(id) && stop(), REPLY_DEADLINE_MS);
  const moved = await new Promise<Moved>((resolve, reject) => {
    pending.set(id, { resolve, reject, here });
    const request: StoreRequest = { id, record, expected, expectedId: expected ? writtenBy.get(expected) ?? null : null };
    try {
      w.postMessage(request);
    } catch (e) {
      pending.delete(id);
      reject(e);
    }
  }).finally(() => clearTimeout(deadline));
  writtenBy.set(record, id);
  return moved;
}
