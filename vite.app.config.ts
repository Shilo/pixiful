import { defineConfig } from "vite";
import { editorChunk } from "./scripts/editor-chunk.js";
import { offlineApp } from "./app/pwa-build.js";
import { preloadEditorChunk } from "./app/preload-build.js";
import { buildIdentity } from "./scripts/release-plan.mjs";
import { minifyCssLiterals } from "./scripts/minify-css.mjs";

const { version, commit } = buildIdentity(process.cwd());

// Relative base: the built app works from any sub-path (GitHub Pages
// project sites live at /<repo>/) without rebuilding.
export default defineConfig({
  root: "app",
  base: process.env.BASE_PATH ?? "./",
  publicDir: "public",
  define: { __PIXIFUL_VERSION__: JSON.stringify(version), __PIXIFUL_COMMIT__: JSON.stringify(commit ?? null), __PIXIFUL_LIB__: "false" },
  plugins: [offlineApp(version), preloadEditorChunk(), minifyCssLiterals()],
  build: {
    outDir: "../dist-app",
    emptyOutDir: true,
    target: "es2022",
    sourcemap: true,
    rolldownOptions: {
      output: {
        // License notices of ported code (/*! … */) stay, moved to the end of their chunk.
        minify: { codegen: { legalComments: "eof" } },
        comments: { legal: true },
        codeSplitting: {
          groups: [{
            // These modules already load with the editor. Keep the list explicit
            // so optional codecs and GPU backends keep their own load paths.
            name: "editor-core",
            test: /[/\\]src[/\\](?:errors|core[/\\](?:buffer(?:-share)?|codec(?:-offload)?|color|composite|document|export|history|palette|project(?:-owned)?|raster|selection|session))\.ts$/,
            includeDependenciesRecursively: false,
          }, editorChunk],
        },
      },
    },
  },
  server: { port: 5173, strictPort: false },
  preview: { port: 4173 },
});
