// The compression worker pool (src/core/codec-pool.ts) with a scripted worker and a fake clock.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CodecJob, CodecReply } from "../../src/core/codec.worker.js";

/** How the next workers behave: "answer" replies to each job, "silent" stays alive and never replies. */
let mode: "answer" | "silent" = "answer";
const made: FakeWorker[] = [];

class FakeWorker {
  onmessage: ((e: MessageEvent<CodecReply>) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  terminated = false;
  jobs: CodecJob[] = [];
  reply: (job: CodecJob) => CodecReply | null = (job) => (mode === "answer" ? { id: job.id, ok: true, bytes: new Uint8Array(job.bytes) } : null);
  constructor() {
    made.push(this);
    queueMicrotask(() => this.send({ ready: true }));
  }
  send(msg: CodecReply): void {
    if (!this.terminated) this.onmessage?.({ data: msg } as MessageEvent<CodecReply>);
  }
  postMessage(sent: CodecJob, transfer: Transferable[] = []): void {
    // Transferred as a real worker would: the sender's buffer is emptied.
    const job = structuredClone(sent, { transfer });
    this.jobs.push(job);
    const r = this.reply(job);
    if (r) queueMicrotask(() => this.send(r));
  }
  terminate(): void {
    this.terminated = true;
  }
}

vi.mock("../../src/core/codec.worker.ts?worker&inline", () => ({ default: FakeWorker }));

async function freshPool() {
  vi.resetModules();
  return import("../../src/core/codec-pool.js");
}

const MiB = 1 << 20;

beforeEach(() => {
  mode = "answer";
  made.length = 0;
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("codec pool", () => {
  it("answers through a worker", async () => {
    const pool = await freshPool();
    await expect(pool.run("deflate", () => new Uint8Array([1, 2, 3]))).resolves.toEqual(new Uint8Array([1, 2, 3]));
  });

  it("gives up on a worker that stays alive but never answers, after a size-scaled deadline", async () => {
    const pool = await freshPool();
    await pool.run("deflate", () => new Uint8Array(4)); // the worker answered once: workers run here
    mode = "silent";
    for (const w of made) w.reply = () => null;
    const settled = vi.fn();
    const job = pool.run("inflate", () => new Uint8Array(MiB), 8 * MiB);
    job.then(settled, settled);
    // 30 s plus about 1 s per MiB of the larger of input and output (8 MiB here).
    await vi.advanceTimersByTimeAsync(30_000 + 7_000);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    await expect(job).rejects.toBeInstanceOf(pool.PoolUnavailable);
    expect(made.every((w) => w.terminated)).toBe(true);
    // Input counts too (it is read before the transfer empties it).
    const big = await freshPool();
    mode = "silent";
    const deflate = big.run("deflate", () => new Uint8Array(8 * MiB));
    deflate.catch(() => {});
    const done = vi.fn();
    deflate.then(done, done);
    await vi.advanceTimersByTimeAsync(37_000);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    await expect(deflate).rejects.toBeInstanceOf(big.PoolUnavailable);
    // The pool is broken from now on: later jobs run on the main thread at once.
    await expect(pool.run("deflate", () => new Uint8Array(4))).rejects.toBeInstanceOf(pool.PoolUnavailable);
  });

  it("rejects jobs queued behind a silent worker too", async () => {
    const pool = await freshPool();
    mode = "silent";
    const jobs = [pool.run("deflate", () => new Uint8Array(4)), pool.run("deflate", () => new Uint8Array(4))];
    for (const j of jobs) j.catch(() => {});
    await vi.advanceTimersByTimeAsync(31_000);
    for (const j of jobs) await expect(j).rejects.toBeInstanceOf(pool.PoolUnavailable);
  });

  it("runs a job on the main thread when the worker failed for a reason other than its data", async () => {
    const pool = await freshPool();
    await pool.run("deflate", () => new Uint8Array(4));
    const w = made[0]!;
    w.reply = (job) => ({ id: job.id, ok: false, limit: false, data: false, message: "Array buffer allocation failed" });
    await expect(pool.run("inflate", () => new Uint8Array(4), 16)).rejects.toBeInstanceOf(pool.PoolUnavailable);
    // Damaged data stays a data error: the main thread would fail the same way.
    w.reply = (job) => ({ id: job.id, ok: false, limit: false, data: true, message: "invalid stored block lengths" });
    const damaged = await pool.run("inflate", () => new Uint8Array(4), 16).catch((e: unknown) => e);
    expect(damaged).toBeInstanceOf(Error);
    expect(damaged).not.toBeInstanceOf(pool.PoolUnavailable);
    w.reply = (job) => ({ id: job.id, ok: false, limit: true, data: true, message: "too long" });
    const { StreamLimitError } = await import("../../src/core/codec.js");
    await expect(pool.run("inflate", () => new Uint8Array(4), 16)).rejects.toBeInstanceOf(StreamLimitError);
    // The pool still works: one job's failure does not break it.
    w.reply = (job) => ({ id: job.id, ok: true, bytes: new Uint8Array([5]) });
    await expect(pool.run("deflate", () => new Uint8Array(4))).resolves.toEqual(new Uint8Array([5]));
  });

  it("runs a job on the main thread when its input could not be made for the worker", async () => {
    const pool = await freshPool();
    const job = pool.run("deflate", () => {
      throw new RangeError("Array buffer allocation failed");
    });
    await expect(job).rejects.toBeInstanceOf(pool.PoolUnavailable);
    await expect(pool.run("deflate", () => new Uint8Array([6]))).resolves.toEqual(new Uint8Array([6]));
  });

  it("keeps a slow worker that answers before its deadline", async () => {
    const pool = await freshPool();
    mode = "silent";
    const job = pool.run("deflate", () => new Uint8Array(4));
    await vi.advanceTimersByTimeAsync(29_000);
    const w = made[0]!;
    w.send({ id: w.jobs[0]!.id, ok: true, bytes: new Uint8Array([9]) });
    await expect(job).resolves.toEqual(new Uint8Array([9]));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(w.terminated).toBe(true); // released when idle, not failed
    mode = "answer";
    await expect(pool.run("deflate", () => new Uint8Array([4]))).resolves.toEqual(new Uint8Array([4]));
  });

  it("makes the inputs of jobs queued in one task in separate tasks once they take long", async () => {
    vi.useRealTimers();
    const pool = await freshPool();
    // Start the simulated clock before warming the pool. A zero-delay timer
    // can run before the MessageChannel budget reset and leave a real timestamp.
    let now = 0;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now);
    try {
      await pool.run("deflate", () => new Uint8Array(4)); // proven, zero simulated time spent
      // Each input takes 20 ms to make (a 4K cel), and every job is queued from the same task.
      let made = 0;
      const jobs = [1, 2, 3, 4].map((n) => pool.run("deflate", () => {
        now += 20;
        made++;
        return new Uint8Array([n]);
      }));
      expect(made).toBe(1);
      await expect(Promise.all(jobs)).resolves.toEqual([1, 2, 3, 4].map((n) => new Uint8Array([n])));
      expect(made).toBe(4);
    } finally {
      clock.mockRestore();
    }
  });
});
