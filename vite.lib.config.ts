import { defineConfig } from "vite";
import { editorChunk } from "./scripts/editor-chunk.js";
import { minifyCssLiterals } from "./scripts/minify-css.mjs";
import { buildIdentity } from "./scripts/release-plan.mjs";

const { version, commit } = buildIdentity(process.cwd());

export default defineConfig({
  define: { __PIXIFUL_VERSION__: JSON.stringify(version), __PIXIFUL_COMMIT__: JSON.stringify(commit ?? null), __PIXIFUL_LIB__: "true" },
  publicDir: false,
  plugins: [minifyCssLiterals()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    minify: true,
    // Maps ship next to the files, but no file carries a sourceMappingURL comment
    // (the inlined GIF worker included), so stock distribution guards accept the package.
    sourcemap: "hidden",
    lib: {
      entry: {
        index: "src/index.ts", core: "src/core/index.ts", version: "src/version.ts",
        ai: "src/ai/index.ts", "ai-pixellab": "src/ai/providers/pixellab.ts",
        "ai-openai": "src/ai/providers/openai.ts", "ai-gemini": "src/ai/providers/gemini.ts", "ai-sdk": "src/ai/ai-sdk.ts",
        "ai-http": "src/ai/http.ts",
      },
      formats: ["es"],
    },
    rolldownOptions: {
      // Lets core.js and the editor chunk import the error classes straight from index.js (their one
      // definition, see src/errors.ts) instead of splitting them into a chunk that index.js would have
      // to load first. Every entry still exports only its public names (index.js reuses them).
      preserveEntrySignatures: "allow-extension",
      output: {
        // Vite builds ES libraries with codegen off (compressed and mangled, but whitespace and
        // module comments kept). Pages that load the package straight from a CDN don't re-minify,
        // so emit fully minified code; compress and mangle stay on and /* @__PURE__ */ survives.
        // License notices of ported code (/*! … */) stay, moved to the end of their chunk.
        minify: { codegen: { legalComments: "eof" } },
        comments: { legal: true },
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name]-[hash].js",
        codeSplitting: { groups: [editorChunk] },
      },
    },
  },
});
