/**
 * The idle-prefetched dialogs chunk (src/ui/lazy-dialogs.ts): an open asked for while it loads runs
 * on the editor that asked, and a failed fetch is reported there.
 */
import { describe, expect, it, vi } from "vitest";
import { createI18n } from "../../src/ui/i18n.js";

const opened: string[] = [];
vi.mock("../../src/ui/rare-dialogs.js", () => {
  return {
    styleDialogs: (ws: { name: string }) => void opened.push(`style ${ws.name}`),
    openRenameDialog: (ws: { name: string }) => void opened.push(`rename ${ws.name}`),
  };
});

const editor = (name: string) => ({
  name,
  destroyed: false,
  notices: [] as string[],
  t: createI18n().t,
  attempt(run: () => void) {
    run();
  },
  notify(text: string) {
    this.notices.push(text);
  },
});

describe("lazy dialogs", () => {
  it("opens a dialog asked for while the chunk loads on the editor that asked, even after another editor that asked first was removed", async () => {
    vi.resetModules();
    const lazy = await import("../../src/ui/lazy-dialogs.js");
    const a = editor("a");
    const b = editor("b");
    lazy.openRenameDialog(a as never);
    a.destroyed = true;
    lazy.openRenameDialog(b as never);
    await vi.waitFor(() => expect(opened).toEqual(["style b", "rename b"]));
    const c = editor("c");
    lazy.openRenameDialog(c as never);
    expect(opened).toEqual(["style b", "rename b", "style c", "rename c"]);
  });

  it("reports a failed fetch on the editor whose open waits", async () => {
    vi.resetModules();
    vi.doMock("../../src/ui/rare-dialogs.js", () => Promise.reject(new Error("offline")));
    const lazy = await import("../../src/ui/lazy-dialogs.js");
    const a = editor("a");
    const b = editor("b");
    lazy.openRenameDialog(a as never);
    lazy.openRenameDialog(b as never);
    await vi.waitFor(() => expect(b.notices.length).toBe(1));
    expect(a.notices).toEqual([]);
    vi.doUnmock("../../src/ui/rare-dialogs.js");
  });
});
