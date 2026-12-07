// The app's autosave writer (app/recovery-writer.ts) with a scripted recovery worker.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoreReply, StoreRequest } from "../../app/recovery.worker.js";

class RecoveryConflict extends Error {}
const storeAutosave = vi.fn(async (_record: unknown, _expected: unknown): Promise<unknown> => undefined);
vi.mock("../../app/autosave.js", async (actual) => ({ ...(await actual<object>()), RecoveryConflict, storeAutosave }));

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

  it("starts a fresh worker after the page stored a record, a few times per session", async () => {
    const { storeRecovery } = await freshWriter();
    for (let restart = 0; restart < 3; restart++) {
      answer = () => null;
      const pending = storeRecovery(record(restart * 2 + 1), null);
      made.at(-1)!.crash(); // its request runs on the page
      await pending;
      answer = (req) => ({ id: req.id, ok: true, chars: 0 });
      // The next write runs on the page; the one after it gets a new worker.
      await storeRecovery(record(restart * 2 + 2), null);
      expect(made.length).toBe(restart + 1);
      const calls = storeAutosave.mock.calls.length;
      await storeRecovery(record(restart * 2 + 2), null);
      expect(made.length).toBe(restart + 2);
      expect(storeAutosave.mock.calls.length).toBe(calls);
    }
    // After three restarts the page keeps storing for the rest of the session.
    answer = () => null;
    const pending = storeRecovery(record(9), null);
    made.at(-1)!.crash();
    await pending;
    await storeRecovery(record(10), null);
    await storeRecovery(record(11), null);
    expect(made.length).toBe(4);
  });

  it("restarts a worker that missed its deadline", async () => {
    vi.useFakeTimers();
    const { storeRecovery } = await freshWriter();
    answer = () => null;
    const pending = storeRecovery(record(1), null);
    await vi.advanceTimersByTimeAsync(30_000);
    await pending;
    expect(made[0]!.terminated).toBe(true);
    answer = (req) => ({ id: req.id, ok: true, chars: 0 });
    await storeRecovery(record(2), null);
    await storeRecovery(record(3), null);
    expect(made.length).toBe(2);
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

  it("reports the record a write moved into the previous record, without its project", async () => {
    const moved = { docId: "other", title: "Other drawing", savedAt: 5, seq: 9, needsFileSave: true };
    answer = (req) => ({ id: req.id, ok: true, chars: 0, moved });
    const { storeRecovery } = await freshWriter();
    await expect(storeRecovery(record(1), null)).resolves.toEqual(moved);
    // A write that moved nothing says so; one that cannot tell (already stored) says it does not know.
    answer = (req) => ({ id: req.id, ok: true, chars: 0, moved: null });
    await expect(storeRecovery(record(2), null)).resolves.toBeNull();
    answer = (req) => ({ id: req.id, ok: true, chars: 0 });
    await expect(storeRecovery(record(3), null)).resolves.toBeUndefined();
    // On the page, the moved record's project is dropped too.
    refuse = true;
    const page = await freshWriter();
    storeAutosave.mockResolvedValueOnce({ ...moved, project: "{}" });
    await expect(page.storeRecovery(record(4), null)).resolves.toEqual(moved);
  });
});
