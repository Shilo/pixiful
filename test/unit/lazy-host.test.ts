// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import { PixelDocument } from "../../src/core/index.js";
import { Editor } from "../../src/editor/editor.js";
import { Workspace } from "../../src/ui/workspace.js";
import { FakeViewport } from "./host-fixture.js";

function fixture(): Workspace {
  const div = () => document.createElement("div");
  const root = div().attachShadow({ mode: "open" });
  const editor = new Editor(new PixelDocument({ width: 8, height: 8 }));
  return {
    editor, viewport: new FakeViewport(editor), root, app: div(), disposers: [],
    els: { hostControls: div(), timelineControls: div(), hostStatus: div(), hostStatusLive: div(), toolbarFit: div() },
    hostSaveListeners: new Set(), hostToast: { hide() {} }, syncPanels() {}, queueRender() {},
    controller: Workspace.prototype.controller,
  } as unknown as Workspace;
}

it("installs host controls before the controller resolves and reuses nodes only within their group", async () => {
  const ws = fixture();
  const original = new CSSStyleSheet();
  ws.root.adoptedStyleSheets = [original];
  const pending = ws.controller();
  expect(ws.controller()).toBe(pending);
  const controller = await pending;
  expect(ws.root.adoptedStyleSheets).toHaveLength(2);
  const button = { kind: "button" as const, id: "same", label: "First", onClick: vi.fn() };
  const next = { ...button, label: "Second", onClick: vi.fn() };
  controller.setHostChrome({ controls: [button], timelineControls: [button] });
  const first = ws.els.hostControls.querySelector("button")!;
  expect(first.textContent).toBe("First");
  controller.setHostChrome({ controls: [next], timelineControls: [button] });
  expect(ws.els.hostControls.querySelector("button")).toBe(first);
  expect(first.textContent).toBe("Second");
  expect(ws.els.timelineControls.textContent).toBe("First");
  first.click();
  expect(next.onClick).toHaveBeenCalledOnce();
  expect(button.onClick).not.toHaveBeenCalled();
  controller.dispose();
  for (const dispose of ws.disposers) dispose();
  expect(ws.root.adoptedStyleSheets).toEqual([original]);
});

it("leaves no styles when the workspace is removed during the controller import", async () => {
  const ws = fixture();
  const pending = ws.controller();
  ws.destroyed = true;
  expect((await pending).active).toBe(false);
  expect(ws.root.adoptedStyleSheets).toHaveLength(0);
  expect(ws.root.childNodes).toHaveLength(0);
});
