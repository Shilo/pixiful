import { describe, expect, it } from "vitest";
import { newerBuildTookOver } from "../../app/pwa.js";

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
