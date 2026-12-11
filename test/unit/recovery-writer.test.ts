// The app's autosave writer (app/recovery-writer.ts) with a scripted recovery worker.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoreReply, StoreRequest } from "../../app/recovery.worker.js";
import type { Authority, DraftRecord } from "../../app/recovery-store.js";

class RecoveryConflict extends Error {}
const writeDraft = vi.fn(async (_authority: Authority, record: DraftRecord) => metadata(record));
vi.mock("../../app/recovery-store.js", async (actual) => ({ ...(await actual<object>()), RecoveryConflict, writeDraft }));

/** How each new worker answers a request; null: it never answers. */
let answer: (req: StoreRequest) => StoreReply | null = (req) => answerWritten(req);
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

const record = (seq: number) => ({ docId: "d", title: "t", project: new Blob(["{}"]), savedAt: 0, seq, needsFileSave: true, writeId: String(seq), kind: "drawing" } satisfies DraftRecord);
const authority: Authority = { docId: "d", owner: "owner" };
const metadata = ({ project: _, ...draft }: DraftRecord) => draft;
const answerWritten = (req: StoreRequest): StoreReply => ({ id: req.id, ok: true, draft: "record" in req ? metadata(req.record) : undefined });

async function freshWriter() {
  vi.resetModules();
  return import("../../app/recovery-writer.js");
}

beforeEach(() => {
  answer = (req) => answerWritten(req);
  refuse = false;
  made.length = 0;
  writeDraft.mockClear();
  (globalThis as unknown as { Worker: unknown }).Worker = FakeWorker;
});
afterEach(() => {
  delete (globalThis as unknown as { Worker?: unknown }).Worker;
  vi.useRealTimers();
});

describe("recovery writer", () => {
  it("stores through the worker", async () => {
    const { storeRecovery } = await freshWriter();
    await storeRecovery(authority, record(1));
    expect(made.length).toBe(1);
    expect(writeDraft).not.toHaveBeenCalled();
  });

  it("stores on the page once when the worker's write fails for a reason other than a conflict", async () => {
    const { storeRecovery } = await freshWriter();
    answer = (req) => ({ id: req.id, ok: false, conflict: false, message: "The operation failed for reasons unrelated to the database itself" });
    await storeRecovery(authority, record(1));
    expect(writeDraft).toHaveBeenCalledTimes(1);
    // A conflict is not retried: the page would find the same record changed.
    answer = (req) => ({ id: req.id, ok: false, conflict: true, message: "changed" });
    await expect(storeRecovery(authority, record(2))).rejects.toBeInstanceOf(RecoveryConflict);
    expect(writeDraft).toHaveBeenCalledTimes(1);
    // When the page fails too, that failure is the result.
    answer = (req) => ({ id: req.id, ok: false, conflict: false, message: "worker" });
    writeDraft.mockRejectedValueOnce(new Error("page"));
    await expect(storeRecovery(authority, record(3))).rejects.toThrow("page");
  });

  it("starts a fresh worker after the page stored a record, a few times per session", async () => {
    const { storeRecovery } = await freshWriter();
    for (let restart = 0; restart < 3; restart++) {
      answer = () => null;
      const pending = storeRecovery(authority, record(restart * 2 + 1));
      made.at(-1)!.crash(); // its request runs on the page
      await pending;
      answer = (req) => answerWritten(req);
      // The next write runs on the page; the one after it gets a new worker.
      await storeRecovery(authority, record(restart * 2 + 2));
      expect(made.length).toBe(restart + 1);
      const calls = writeDraft.mock.calls.length;
      await storeRecovery(authority, record(restart * 2 + 2));
      expect(made.length).toBe(restart + 2);
      expect(writeDraft.mock.calls.length).toBe(calls);
    }
    // After three restarts the page keeps storing for the rest of the session.
    answer = () => null;
    const pending = storeRecovery(authority, record(9));
    made.at(-1)!.crash();
    await pending;
    await storeRecovery(authority, record(10));
    await storeRecovery(authority, record(11));
    expect(made.length).toBe(4);
  });

  it("restarts a worker that missed its deadline", async () => {
    vi.useFakeTimers();
    const { storeRecovery } = await freshWriter();
    answer = () => null;
    const pending = storeRecovery(authority, record(1));
    await vi.advanceTimersByTimeAsync(30_000);
    await pending;
    expect(made[0]!.terminated).toBe(true);
    answer = (req) => answerWritten(req);
    await storeRecovery(authority, record(2));
    await storeRecovery(authority, record(3));
    expect(made.length).toBe(2);
  });

  it("does not retry a worker that could not start", async () => {
    refuse = true;
    const { storeRecovery } = await freshWriter();
    await storeRecovery(authority, record(1));
    await storeRecovery(authority, record(2));
    refuse = false;
    await storeRecovery(authority, record(3));
    expect(made.length).toBe(0);
    expect(writeDraft).toHaveBeenCalledTimes(3);
  });

  it("preserves the logical revision on worker failure and page retry", async () => {
    const { storeRecovery } = await freshWriter();
    answer = () => null;
    const original = record(1);
    const pending = storeRecovery(authority, original, "strict");
    made.at(-1)!.crash();
    await expect(pending).resolves.toEqual(metadata(original));
    expect(writeDraft).toHaveBeenCalledWith(authority, original, "strict");
  });
});