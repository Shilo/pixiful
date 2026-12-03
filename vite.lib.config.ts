import { defineConfig } from "vite";
import { minifyCssLiterals } from "./scripts/minify-css.mjs";

export default defineConfig({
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
      entry: { index: "src/index.ts", core: "src/core/index.ts" },
      formats: ["es"],
    },
    rolldownOptions: {
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "chunks/[name]-[hash].js",
      },
    },
  },
});
