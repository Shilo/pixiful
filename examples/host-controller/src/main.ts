// Bundled TypeScript entry. The host logic lives in host-app.js so the
// no-build static example can run the very same file.
import type { HostEditorController, HostEditorEvent } from "@pixeldoll/editor";
import { startHostExample } from "./host-app.js";

const { ctl } = await startHostExample(document);

// Typed use of the controller from TypeScript: a scoped subscription.
const controller: HostEditorController = ctl;
const stop: () => void = controller.subscribe((e: HostEditorEvent) => {
  if (e.type === "document") stop();
});
document.body.dataset.ready = "true";
