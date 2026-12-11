import { describe, expect, it, vi } from "vitest";
import { newerBuildTookOver, recentUpdateReload, waitingUpdate } from "../../app/pwa.js";

it("recognizes only a recent old updater mark that a modern reload has not superseded", () => {
  const now = 100_000;
  const storage = new Map<string, string>();
  const legacyKey = "pixiful:update-reload";
  const modernKey = "pixiful:update-reload-v2";
  const time = vi.spyOn(Date, "now").mockReturnValue(now);
  vi.stubGlobal("sessionStorage", { getItem: (key: string) => storage.get(key) ?? null });
  try {
    storage.set(legacyKey, String(now - 2000));
    expect(recentUpdateReload()).toBe(true);
    storage.set(modernKey, String(now - 1000));
    expect(recentUpdateReload()).toBe(false);
    storage.delete(modernKey);
    storage.set(legacyKey, String(now - 60_000));
    expect(recentUpdateReload()).toBe(false);
  } finally {
    vi.unstubAllGlobals();
    time.mockRestore();
  }
});

const worker = () => ({}) as ServiceWorker;

describe("newerBuildTookOver", () => {
  it("is true when a different worker takes over a page that started under one", () => {
    expect(newerBuildTookOver(worker(), worker())).toBe(true);
  });

  it("is false when the first install claims a page that started uncontrolled", () => {
    expect(newerBuildTookOver(null, worker())).toBe(false);
  });

  it("is false when controllerchange arrives late for the worker the page already saw at launch", () => {
    // Linux WebKit sets `controller` a task before dispatching controllerchange: an untouched page
    // that started in between reloaded into a nonexistent update (render-backends e2e, CI on 410a778).
    const first = worker();
    expect(newerBuildTookOver(first, first)).toBe(false);
  });
});

describe("waitingUpdate", () => {
  it("is the waiting worker when it would replace an active one", () => {
    const active = worker();
    const waiting = worker();
    expect(waitingUpdate({ active, waiting })).toBe(waiting);
  });

  it("is null during a first install, with no active worker", () => {
    expect(waitingUpdate({ active: null, waiting: worker() })).toBeNull();
    expect(waitingUpdate(undefined)).toBeNull();
  });

  it("is null in the task between activation setting active and clearing waiting (the first install too)", () => {
    const first = worker();
    expect(waitingUpdate({ active: first, waiting: first })).toBeNull();
  });
});
