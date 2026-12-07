/**
 * A small pool of compression workers for large project and Aseprite cels, loaded on first use (a
 * lazy chunk). Several cels deflate or inflate at once on other cores instead of one after another
 * on the UI thread. When workers cannot start (for example a Content Security Policy without
 * `worker-src blob:`), `run` rejects with PoolUnavailable and the caller uses the main thread.
 * One worker starts first; the others start only once it has answered, so a policy that refuses
 * workers costs one violation (and one report), not one per core.
 */
import CodecWorker from "./codec.worker.ts?worker&inline";
import type { CodecJob, CodecReply } from "./codec.worker.js";
import { StreamLimitError } from "./codec.js";

export class PoolUnavailable extends Error {}

type Job = {
  op: CodecJob["op"];
  /** Called when a worker is free, so copies are made only as fast as workers take them. */
  bytes: () => Uint8Array<ArrayBuffer>;
  expected?: number;
  resolve: (b: Uint8Array) => void;
  reject: (e: unknown) => void;
};

type Slot = { worker: Worker; job: (Job & { id: number }) | null };

/** Workers are released after this long without work. */
const IDLE_MS = 5_000;

let size = 0;
let broken = false;
/** A worker has answered here: workers run, so the pool may grow past one. */
let proven = false;
const slots: Slot[] = [];
const queue: Job[] = [];
let nextId = 1;
let idleTimer: ReturnType<typeof setTimeout> | undefined;

function poolSize(): number {
  const cores = typeof navigator !== "undefined" && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 2;
  return Math.max(1, Math.min(4, cores - 1));
}

function fail(slot: Slot, err: unknown): void {
  slot.worker.terminate();
  const at = slots.indexOf(slot);
  if (at < 0) return; // already removed
  slots.splice(at, 1);
  // A worker that never answered means workers do not run here: everything queued falls back.
  broken = true;
  const pending = [slot.job, ...queue.splice(0)].filter((j): j is Job & { id: number } => !!j);
  for (const j of pending) j.reject(new PoolUnavailable(err instanceof Error ? err.message : "Compression worker unavailable"));
}

function spawn(): Slot | null {
  let worker: Worker;
  try {
    worker = new CodecWorker();
  } catch {
    broken = true;
    return null;
  }
  const slot: Slot = { worker, job: null };
  worker.onmessage = (e: MessageEvent<CodecReply | null>) => {
    proven = true;
    const reply = e.data;
    if (reply && "ready" in reply) return pump();
    const job = slot.job;
    slot.job = null;
    if (job) {
      // A reply that is not this job's answer (it never should be) still settles the job: on the main thread.
      if (!reply || reply.id !== job.id) job.reject(new PoolUnavailable("Unexpected reply from a compression worker"));
      else if (reply.ok) job.resolve(reply.bytes);
      else job.reject(reply.limit ? new StreamLimitError(reply.message) : new Error(reply.message));
    }
    pump();
  };
  // A reply that cannot be deserialized: that job runs on the main thread; the worker stays.
  worker.onmessageerror = () => {
    const job = slot.job;
    slot.job = null;
    job?.reject(new PoolUnavailable("A compression worker's reply could not be read"));
    pump();
  };
  worker.onerror = (e) => {
    e.preventDefault?.();
    fail(slot, e);
  };
  slots.push(slot);
  return slot;
}

function pump(): void {
  clearTimeout(idleTimer);
  while (queue.length) {
    let slot = slots.find((s) => !s.job);
    if (!slot && slots.length < (proven ? size : 1)) slot = spawn() ?? undefined;
    if (!slot) {
      if (broken && !slots.length) for (const j of queue.splice(0)) j.reject(new PoolUnavailable("Compression worker unavailable"));
      return;
    }
    const job = queue.shift()!;
    const id = nextId++;
    slot.job = { ...job, id };
    let bytes: Uint8Array<ArrayBuffer>;
    try {
      bytes = job.bytes();
    } catch (e) {
      slot.job = null;
      job.reject(e);
      continue;
    }
    const msg: CodecJob = { id, op: job.op, bytes, ...(job.expected !== undefined ? { expected: job.expected } : {}) };
    slot.worker.postMessage(msg, [bytes.buffer]);
  }
  if (slots.every((s) => !s.job)) {
    idleTimer = setTimeout(() => {
      for (const s of slots.splice(0)) s.worker.terminate();
    }, IDLE_MS);
  }
}

/**
 * Deflates or inflates in a worker. `bytes` is called when a worker takes the job and must return a
 * buffer the pool may transfer (detach). Rejects with PoolUnavailable when workers do not run.
 */
export function run(op: CodecJob["op"], bytes: () => Uint8Array<ArrayBuffer>, expected?: number): Promise<Uint8Array> {
  if (broken) return Promise.reject(new PoolUnavailable("Compression worker unavailable"));
  size ||= poolSize();
  return new Promise((resolve, reject) => {
    queue.push({ op, bytes, expected, resolve, reject });
    pump();
  });
}
