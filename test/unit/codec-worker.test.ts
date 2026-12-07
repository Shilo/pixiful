// The compression worker's script (src/core/codec.worker.ts), run in Node with a stand-in `self`.
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { CodecJob, CodecReply } from "../../src/core/codec.worker.js";

const replies: CodecReply[] = [];
const scope = { postMessage: (m: CodecReply) => replies.push(m), onmessage: null as ((e: MessageEvent<CodecJob>) => Promise<void>) | null };
const Native = { c: globalThis.CompressionStream, d: globalThis.DecompressionStream };

beforeAll(async () => {
  (globalThis as unknown as { self: unknown }).self = scope;
  await import("../../src/core/codec.worker.js");
});
afterEach(() => {
  globalThis.CompressionStream = Native.c;
  globalThis.DecompressionStream = Native.d;
});

async function send(job: Omit<CodecJob, "id">): Promise<CodecReply> {
  replies.length = 0;
  await scope.onmessage!({ data: { id: 1, ...job } } as MessageEvent<CodecJob>);
  return replies[0]!;
}

async function deflated(raw: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([raw as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
}

describe("codec worker", () => {
  it("round-trips a cel", async () => {
    const raw = new Uint8Array(1000).fill(7);
    const packed = await send({ op: "deflate", bytes: raw.slice() });
    expect(packed).toMatchObject({ ok: true });
    const back = await send({ op: "inflate", bytes: (packed as { bytes: Uint8Array<ArrayBuffer> }).bytes, expected: 1000 });
    expect((back as { bytes: Uint8Array }).bytes).toEqual(raw);
  });

  it("reports damaged and oversized data as data errors", async () => {
    expect(await send({ op: "inflate", bytes: new Uint8Array([0xff, 0xff, 0xff, 0xff]), expected: 16 })).toMatchObject({ ok: false, data: true, limit: false });
    const big = await deflated(new Uint8Array(64));
    expect(await send({ op: "inflate", bytes: big as Uint8Array<ArrayBuffer>, expected: 16 })).toMatchObject({ ok: false, data: true, limit: true });
  });

  it("reports failures that are not about the data (out of memory, a missing stream) as such", async () => {
    globalThis.DecompressionStream = function () {
      throw new RangeError("Array buffer allocation failed");
    } as unknown as typeof DecompressionStream;
    expect(await send({ op: "inflate", bytes: await deflated(new Uint8Array(16)) as Uint8Array<ArrayBuffer>, expected: 16 })).toMatchObject({ ok: false, data: false });
    globalThis.DecompressionStream = undefined as unknown as typeof DecompressionStream;
    expect(await send({ op: "inflate", bytes: await deflated(new Uint8Array(16)) as Uint8Array<ArrayBuffer>, expected: 16 })).toMatchObject({ ok: false, data: false });
    globalThis.DecompressionStream = Native.d;
    // The exact-size output buffer cannot be allocated.
    expect(await send({ op: "inflate", bytes: await deflated(new Uint8Array(16)) as Uint8Array<ArrayBuffer>, expected: 2 ** 53 })).toMatchObject({ ok: false, data: false });
    // Compressing has no data errors: any failure is the worker's.
    globalThis.CompressionStream = function () {
      throw new TypeError("boom");
    } as unknown as typeof CompressionStream;
    expect(await send({ op: "zlib", bytes: new Uint8Array(16) })).toMatchObject({ ok: false, data: false });
  });
});
