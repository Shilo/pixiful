/**
 * Keep IndexedDB artwork writes off the main thread. A worker failure retries the same logical
 * write on the page, with the same authority and revision.
 */
import { RecoveryConflict, writeDraft, type Authority, type Draft, type DraftRecord } from "./recovery-store.js";
import type { RecoveryCommand, StoreReply, StoreRequest } from "./recovery.worker.js";

type Pending = { resolve: (draft?: Draft) => void; reject: (e: unknown) => void; here: () => Promise<Draft | undefined> };

let worker: Worker | null | undefined;
const pending = new Map<number, Pending>();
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
    if (e.data.ok) p.resolve(e.data.draft);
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

export async function storeRecovery(
  authority: Authority,
  record: DraftRecord,
  durability: IDBTransactionDurability = "default",
): Promise<Draft> {
  const written = await run({ authority, record, durability }, () => writeDraft(authority, record, durability));
  if (!written) throw new Error("Missing recovery write acknowledgement");
  return written;
}

export async function importLegacy(): Promise<void> {
  await run({ scan: true }, async () => {
    const { scanLegacy } = await import("./recovery-legacy.js");
    await scanLegacy();
    return undefined;
  });
}

async function run(command: RecoveryCommand, here: Pending["here"]): Promise<Draft | undefined> {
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
  return new Promise<Draft | undefined>((resolve, reject) => {
    pending.set(id, { resolve, reject, here });
    const request: StoreRequest = { id, ...command };
    try {
      w.postMessage(request);
    } catch {
      pending.delete(id);
      here().then(resolve, reject);
    }
  }).finally(() => clearTimeout(deadline));
}
