// The `persistrequest` signal (src/ui/page-leave.ts) with stand-ins for window and document.
import { describe, expect, it } from "vitest";
import { watchPageLeave } from "../../src/ui/page-leave.js";
import type { PersistReason } from "../../src/types.js";

function page() {
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible" as DocumentVisibilityState });
  const win = Object.assign(new EventTarget(), { document: doc });
  const work = { dirty: true, version: 1 };
  const asked: PersistReason[] = [];
  const stop = watchPageLeave(win as unknown as Window, () => work, (r) => asked.push(r));
  const hide = () => {
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
  };
  const show = () => {
    doc.visibilityState = "visible";
    doc.dispatchEvent(new Event("visibilitychange"));
  };
  return { doc, win, work, asked, stop, hide, show };
}

describe("persistrequest", () => {
  it("asks once per departure, in the order the page leaves", () => {
    const p = page();
    p.hide();
    p.win.dispatchEvent(new Event("pagehide"));
    p.doc.dispatchEvent(new Event("freeze"));
    expect(p.asked).toEqual(["hidden"]);
    // Shown again: the next departure asks again.
    p.show();
    p.win.dispatchEvent(new Event("pagehide"));
    expect(p.asked).toEqual(["hidden", "pagehide"]);
    p.win.dispatchEvent(new Event("pageshow"));
    p.doc.dispatchEvent(new Event("freeze"));
    expect(p.asked).toEqual(["hidden", "pagehide", "freeze"]);
  });

  it("asks again within a departure only when the work changed", () => {
    const p = page();
    p.hide();
    p.work.version = 2; // a host edit while hidden
    p.win.dispatchEvent(new Event("pagehide"));
    p.doc.dispatchEvent(new Event("freeze"));
    expect(p.asked).toEqual(["hidden", "pagehide"]);
  });

  it("never asks without unsaved work, and stops when disposed", () => {
    const p = page();
    p.work.dirty = false;
    p.hide();
    p.win.dispatchEvent(new Event("pagehide"));
    expect(p.asked).toEqual([]);
    p.work.dirty = true;
    p.doc.dispatchEvent(new Event("resume"));
    p.stop();
    p.doc.dispatchEvent(new Event("freeze"));
    p.win.dispatchEvent(new Event("pagehide"));
    expect(p.asked).toEqual([]);
  });
});
