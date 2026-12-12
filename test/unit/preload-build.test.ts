import { describe, expect, it } from "vitest";
import { editorPreloads } from "../../app/preload-build.js";

const chunk = (fileName: string, imports: string[], facadeModuleId: string | null = null, isEntry = false) =>
  ({ type: "chunk" as const, fileName, imports, facadeModuleId, isEntry });

describe("editorPreloads", () => {
  const bundle = {
    "assets/index.js": chunk("assets/index.js", ["assets/runtime.js"], "C:\\repo\\app\\main.ts", true),
    "assets/runtime.js": chunk("assets/runtime.js", []),
    "assets/mount.js": chunk("assets/mount.js", ["assets/document.js", "assets/index.js", "assets/runtime.js"], "C:\\repo\\src\\ui\\mount.ts"),
    "assets/document.js": chunk("assets/document.js", ["assets/buffer.js"]),
    "assets/buffer.js": chunk("assets/buffer.js", []),
    "assets/lazy.js": chunk("assets/lazy.js", ["assets/buffer.js"], "/repo/src/io/gif-encode.ts"),
    "favicon.svg": { type: "asset" as const },
  };

  it("preloads the editor chunk and its static imports, not what the entry already loads", () => {
    expect(editorPreloads(bundle, "/src/ui/mount.ts")).toEqual(["assets/mount.js", "assets/document.js", "assets/buffer.js"]);
  });

  it("finds a grouped editor by its modules when the bundler emits no facade", () => {
    const grouped = { ...bundle["assets/mount.js"], facadeModuleId: null, moduleIds: ["C:\\repo\\src\\ui\\mount.ts"] };
    expect(editorPreloads({ ...bundle, "assets/mount.js": grouped }, "/src/ui/mount.ts"))
      .toEqual(["assets/mount.js", "assets/document.js", "assets/buffer.js"]);
  });

  it("fails the build when the editor chunk is missing", () => {
    expect(() => editorPreloads(bundle, "/src/ui/missing.ts")).toThrow(/No chunk/);
  });
});
