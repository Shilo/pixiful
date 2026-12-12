import type { Rolldown } from "vite";

export const editorChunk: Rolldown.CodeSplittingGroup = {
  // Dialogs and the host controller reuse the editor's helpers. Keep these with mount
  // so sharing them never introduces a dependent request. Follow static edges only,
  // leaving anything shared with a public entry (in particular the engine) alone.
  debugName: "mount",
  includeDependenciesRecursively: false,
  name(id, ctx) {
    const seen = new Set([id]);
    let mounted = false;
    for (const path of seen) {
      if (/[/\\]src[/\\]ui[/\\]mount\.ts$/.test(path)) {
        mounted = true;
        continue;
      }
      const module = ctx.getModuleInfo(path);
      // The app also imports the core barrel, but tree-shakes its unused exports.
      // A re-export there (for example the GIF codec) is not an editor dependency.
      if (module?.isEntry || /[/\\]src[/\\]core[/\\]index\.ts$/.test(path)) return null;
      for (const parent of module?.importers ?? []) seen.add(parent);
    }
    return mounted ? "mount" : null;
  },
};
