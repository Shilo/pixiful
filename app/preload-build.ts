import type { Plugin } from "vite";

/** The part of an output chunk the preload links need. */
interface BundleChunk {
  type: "chunk";
  fileName: string;
  isEntry: boolean;
  facadeModuleId: string | null;
  moduleIds?: readonly string[];
  imports: readonly string[];
}
type Bundle = Record<string, BundleChunk | { type: "asset" }>;

/**
 * The chunks to preload for `module` (src/ui/mount.ts): its chunk and every chunk it imports statically,
 * minus those an entry already loads through its own `<script>`.
 */
export function editorPreloads(bundle: Bundle, module: string): string[] {
  const chunks = Object.values(bundle).filter((c): c is BundleChunk => c.type === "chunk");
  // A grouped chunk can contain the mount module without a separate facade.
  const matches = (id: string) => id.replaceAll("\\", "/").endsWith(module);
  const editor = chunks.find((c) => c.facadeModuleId && matches(c.facadeModuleId))
    ?? chunks.find((c) => c.moduleIds?.some(matches));
  if (!editor) throw new Error(`No chunk for ${module} to preload`);
  const walk = (name: string, into: Set<string>) => {
    if (into.has(name)) return;
    into.add(name);
    const chunk = bundle[name];
    if (chunk?.type === "chunk") for (const dep of chunk.imports) walk(dep, into);
  };
  const loaded = new Set<string>();
  for (const chunk of chunks) if (chunk.isEntry) walk(chunk.fileName, loaded);
  const wanted = new Set<string>();
  walk(editor.fileName, wanted);
  return [...wanted].filter((file) => !loaded.has(file));
}

/**
 * Adds `<link rel="modulepreload">` for the editor chunk and the chunks it imports. Without them the
 * standalone app requests the editor only after its entry script has downloaded and run (and read local
 * recovery), one round trip and a transfer later; with them every chunk downloads alongside the entry.
 */
export function preloadEditorChunk(module = "/src/ui/mount.ts"): Plugin {
  let base = "./";
  return {
    name: "pixiful-preload-editor",
    apply: "build",
    configResolved(config) {
      base = config.base;
    },
    transformIndexHtml: {
      order: "post",
      handler(_html, ctx) {
        if (!ctx.bundle) return [];
        return editorPreloads(ctx.bundle as unknown as Bundle, module).map((file) => ({
          tag: "link",
          attrs: { rel: "modulepreload", crossorigin: true, href: `${base}${file}` },
          injectTo: "head" as const,
        }));
      },
    },
  };
}
