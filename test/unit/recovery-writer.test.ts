// The app's autosave writer (app/recovery-writer.ts) with a scripted recovery worker.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoreReply, StoreRequest } from "../../app/recovery.worker.js";

class RecoveryConflict extends Error {}
const storeAutosave = vi.fn(async (_record: unknown, _expected: unknown) => {});
vi.mock("../../app/autosave.js", () => ({ RecoveryConflict, storeAutosave }));

/** How each new worker answers a request; null: it never answers. */
let answer: (req: StoreRequest) => StoreReply | null = (req) => ({ id: req.id, ok: true, chars: 0 });
let refuse = false;
const made: FakeWorker[] = [];

class FakeWorker {
  onmessage: ((e: MessageEvent<StoreReply>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminated = false;
  constructor() {
    if (refuse) throw new Error("Workers are refused here");
    made.push(this);
  }
  postMessage(req: StoreRequest): void {
    const r = answer(req);
    if (r) queueMicrotask(() => !this.terminated && this.onmessage?.({ data: r } as MessageEvent<StoreReply>));
  }
  crash(): void {
    this.onerror?.({ preventDefault() {} } as ErrorEvent);
  }
  terminate(): void {
    this.terminated = true;
  }
}

const record = (seq: number) => ({ docId: "d", title: "t", project: new Blob(["{}"]), savedAt: 0, seq, needsFileSave: true });

async function freshWriter() {
  vi.resetModules();
  return import("../../app/recovery-writer.js");
}

beforeEach(() => {
  answer = (req) => ({ id: req.id, ok: true, chars: 0 });
  refuse = false;
  made.length = 0;
  storeAutosave.mockClear();
  (globalThis as unknown as { Worker: unknown }).Worker = FakeWorker;
});
afterEach(() => {
  delete (globalThis as unknown as { Worker?: unknown }).Worker;
  vi.useRealTimers();
});

describe("recovery writer", () => {
  it("stores through the worker", async () => {
    const { storeRecovery } = await freshWriter();
    await storeRecovery(record(1), null);
    expect(made.length).toBe(1);
    expect(storeAutosave).not.toHaveBeenCalled();
  });

  it("stores on the page once when the worker's write fails for a reason other than a conflict", async () => {
    const { storeRecovery } = await freshWriter();
    answer = (req) => ({ id: req.id, ok: false, conflict: false, message: "The operation failed for reasons unrelated to the database itself" });
    await storeRecovery(record(1), null);
    expect(storeAutosave).toHaveBeenCalledTimes(1);
    // A conflict is not retried: the page would find the same record changed.
    answer = (req) => ({ id: req.id, ok: false, conflict: true, message: "changed" });
    await expect(storeRecovery(record(2), null)).rejects.toBeInstanceOf(RecoveryConflict);
    expect(storeAutosave).toHaveBeenCalledTimes(1);
    // When the page fails too, that failure is the result.
    answer = (req) => ({ id: req.id, ok: false, conflict: false, message: "worker" });
    storeAutosave.mockRejectedValueOnce(new Error("page"));
    await expect(storeRecovery(record(3), null)).rejects.toThrow("page");
  });

  it("does not retry a worker that could not start", async () => {
    refuse = true;
    const { storeRecovery } = await freshWriter();
    await storeRecovery(record(1), null);
    await storeRecovery(record(2), null);
    refuse = false;
    await storeRecovery(record(3), null);
    expect(made.length).toBe(0);
    expect(storeAutosave).toHaveBeenCalledTimes(3);
  });
});
