import { defineConfig } from "vite";

// Relative base: the built app works from any sub-path (GitHub Pages
// project sites live at /<repo>/) without rebuilding.
export default defineConfig({
  root: "app",
  base: process.env.BASE_PATH ?? "./",
  publicDir: "public",
  build: {
    outDir: "../dist-app",
    emptyOutDir: true,
    target: "es2022",
    sourcemap: true,
  },
  server: { port: 5173, strictPort: false },
  preview: { port: 4173 },
});
