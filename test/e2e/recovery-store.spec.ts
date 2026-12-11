import { expect, test } from "@playwright/test";
import { build } from "vite";

const moduleUrl = "/recovery-store-probe.js";
let moduleSource: string;

test.beforeAll(async () => {
  const output = await build({
    configFile: false, logLevel: "silent",
    build: { lib: { entry: "app/recovery-store.ts", formats: ["es"], fileName: "recovery-store" }, write: false, minify: false },
  });
  if (!Array.isArray(output)) throw new Error("Expected the recovery store bundle");
  const chunk = output[0]?.output[0];
  if (chunk?.type !== "chunk") throw new Error("Missing the recovery store module");
  moduleSource = chunk.code;
});

test.beforeEach(async ({ page }) => {
  await page.route("**" + moduleUrl, (route) => route.fulfill({ body: moduleSource, contentType: "text/javascript" }));
  await page.goto("/healthz");
});

test("Save watermarks reject delayed first writes and preserve newer edits in either transaction order", async ({ page }) => {
  const result = await page.evaluate(async (url) => {
    const store = await import(/* @vite-ignore */ url) as typeof import("../../app/recovery-store.js");
    const rejected = (p: Promise<unknown>) => p.then(() => false, (error) => error instanceof store.RecoveryConflict);
    const results = [];
    for (const clearFirst of [true, false]) {
      const owner = store.newAuthority();
      await store.registerAuthority(owner, false);
      const first = { docId: owner.docId, writeId: "first", seq: 1, title: "Drawing", savedAt: 2, project: "one",
        needsFileSave: true, kind: "drawing" } as const;
      const second = { ...first, writeId: "second", seq: 2, project: "two", savedAt: 1 };
      if (clearFirst) {
        await store.clearThrough(owner, 1);
        await store.writeDraft(owner, second);
      } else {
        await store.writeDraft(owner, second);
        await store.clearThrough(owner, 1);
      }
      results.push({ stale: await rejected(store.writeDraft(owner, first)),
        duplicate: (await store.writeDraft(owner, second)).writeId,
        project: (await store.readDraft(second))?.project,
        gone: await store.readDraft(first) === undefined });
    }
    return results;
  }, moduleUrl);
  expect(result).toEqual(Array(2).fill({ stale: true, duplicate: "second", project: "two", gone: true }));
});

test("claim reads current authority, fences lost replies, and discard cannot be undone by a late write", async ({ page }) => {
  const result = await page.evaluate(async (url) => {
    const store = await import(/* @vite-ignore */ url) as typeof import("../../app/recovery-store.js");
    const rejected = (p: Promise<unknown>) => p.then(() => false, (error) => error instanceof store.RecoveryConflict);
    const owner = store.newAuthority();
    await store.registerAuthority(owner, false);
    const first = { docId: owner.docId, writeId: "one", seq: 1, title: "Drawing", savedAt: 0, project: "first",
      needsFileSave: true, kind: "drawing" } as const;
    const second = { ...first, writeId: "two", seq: 2, project: "second" };
    await store.writeDraft(owner, first);
    // Commit before claim: the stale displayed revision cannot be adopted.
    await store.writeDraft(owner, second);
    const staleClaim = await store.claimDraft(first) === undefined;
    const adopted = (await store.claimDraft(second))!;
    const lostReply = await rejected(store.writeDraft(owner, second));
    const delayedWrite = await rejected(store.writeDraft(owner, { ...second, writeId: "three", seq: 3 }));
    const exactProject = (await store.readDraft(second))?.project;
    const discarded = await store.discardDraft(second);
    const resurrection = await rejected(store.writeDraft(adopted.authority, { ...second, writeId: "late", seq: 3 }));
    return { staleClaim, lostReply, delayedWrite, exactProject, discarded, resurrection, remaining: await store.listDrafts() };
  }, moduleUrl);
  expect(result).toEqual({ staleClaim: true, lostReply: true, delayedWrite: true, exactProject: "second",
    discarded: true, resurrection: true, remaining: [] });
});

test("metadata and project commit atomically on a failed artwork write", async ({ page }) => {
  const result = await page.evaluate(async (url) => {
    const store = await import(/* @vite-ignore */ url) as typeof import("../../app/recovery-store.js");
    const owner = store.newAuthority();
    await store.registerAuthority(owner, false);
    const record = { docId: owner.docId, writeId: "one", seq: 1, title: "Drawing", savedAt: 0, project: "art",
      needsFileSave: true, kind: "drawing" } as const;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (this.name === "projects") throw new DOMException("Quota exceeded", "QuotaExceededError");
      return put.call(this, value, key);
    };
    const aborted = await store.writeDraft(owner, record).then(() => false, () => true);
    IDBObjectStore.prototype.put = put;
    const missing = (await store.listDrafts()).length === 0;
    await store.writeDraft(owner, record);
    return { aborted, missing, project: (await store.readDraft(record))?.project };
  }, moduleUrl);
  expect(result).toEqual({ aborted: true, missing: true, project: "art" });
});
