import type { Plugin, ResolvedConfig } from "vite";
import type { OutputBundle, OutputChunk } from "rolldown";

/**
 * Adds `<link rel="modulepreload">` for the editor chunk (src/ui/mount.ts) and the chunks it
 * imports, so the standalone app downloads them while the entry script loads instead of after
 * it has run and the element asked for them (one round trip plus the entry's transfer earlier).
 * Measured in docs/research/stack-refactor/13-load-paths.md.
 */
export function preloadEditorChunk(entry = "/src/ui/mount.ts"): Plugin {
  let config: ResolvedConfig;
  return {
    name: "pixiful-preload-editor-chunk",
    apply: "build",
    configResolved(resolved) {
      config = resolved;
    },
    transformIndexHtml: {
      order: "post",
      handler(_html, ctx) {
        const bundle = ctx.bundle as OutputBundle | undefined;
        if (!bundle) return [];
        const chunks = Object.values(bundle).filter((c): c is OutputChunk => c.type === "chunk");
        const editor = chunks.find((c) => c.facadeModuleId?.replaceAll("\\", "/").endsWith(entry));
        if (!editor) throw new Error(`preloadEditorChunk: no chunk for ${entry}`);
        // Everything the page entry loads statically is already requested by its <script>.
        const loaded = new Set<string>();
        const walk = (name: string, into: Set<string>) => {
          if (into.has(name)) return;
          into.add(name);
          const c = bundle[name];
          if (c?.type === "chunk") for (const dep of c.imports) walk(dep, into);
        };
        for (const c of chunks) if (c.isEntry) walk(c.fileName, loaded);
        const wanted = new Set<string>();
        walk(editor.fileName, wanted);
        return [...wanted].filter((f) => !loaded.has(f)).map((f) => ({
          tag: "link",
          attrs: { rel: "modulepreload", crossorigin: true, href: `${config.base}${f}` },
          injectTo: "head" as const,
        }));
      },
    },
  };
}
