import { describe, expect, it } from "vitest";
import { newerBuildTookOver, waitingUpdate } from "../../app/pwa.js";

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
