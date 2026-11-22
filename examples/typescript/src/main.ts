// Embeds the editor in a panel with host-owned persistence and typed API use.
import { createPixelEditor, type PixelEditorElement, type SaveResult } from "@pixeldoll/editor";

const KEY = "ts-example-project";
const state = document.querySelector<HTMLParagraphElement>("#state")!;

async function persist(result: SaveResult): Promise<void> {
  // Host storage: keep the editable project so layers and frames survive.
  localStorage.setItem(KEY, await result.project.text());
  state.textContent = `Saved ${result.title}: ${result.width}×${result.height}, ${result.layers} layer(s), ${result.frames} frame(s).`;
}

const editor: PixelEditorElement = await createPixelEditor(document.querySelector("#editor")!, {
  width: 24,
  height: 24,
  title: "Hero",
  theme: "light",
  project: localStorage.getItem(KEY) ?? undefined,
  onSave: persist,
  onDirtyChange: (dirty) => {
    state.textContent = dirty ? "Unsaved changes" : "All changes saved";
  },
});
state.textContent = "Ready";

document.querySelector("#export")!.addEventListener("click", async () => {
  const multi = (editor.info?.frames ?? 1) > 1;
  const blob = await editor.exportImage({ format: multi ? "gif" : "png", scale: 4 });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `hero.${multi ? "gif" : "png"}`;
  a.click();
});
