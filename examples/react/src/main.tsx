import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import type { SaveResult } from "@pixeldoll/editor";
import { PixelEditor } from "./PixelEditor.js";

function App() {
  const [saved, setSaved] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const onSave = async (r: SaveResult) => {
    // Stand-in for an upload owned by the host app.
    await new Promise((res) => setTimeout(res, 150));
    setSaved(URL.createObjectURL(r.png));
  };
  return (
    <main style={{ padding: 24, display: "grid", gap: 16 }}>
      <h1 style={{ margin: 0 }}>Item icon</h1>
      <p role="status">{dirty ? "Unsaved changes" : "Up to date"}</p>
      <PixelEditor width={16} height={16} title="Item icon" saveLabel="Upload" onSave={onSave} onDirtyChange={setDirty} />
      {saved && <img alt="Uploaded icon" src={saved} width={64} height={64} style={{ imageRendering: "pixelated" }} />}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
