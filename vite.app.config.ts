import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { offlineApp } from "./app/pwa-build.js";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// Relative base: the built app works from any sub-path (GitHub Pages
// project sites live at /<repo>/) without rebuilding.
export default defineConfig({
  root: "app",
  base: process.env.BASE_PATH ?? "./",
  publicDir: "public",
  define: { __PIXIFUL_VERSION__: JSON.stringify(process.env.PIXIFUL_RELEASE_VERSION || `${version}-dev`) },
  plugins: [offlineApp()],
  build: {
    outDir: "../dist-app",
    emptyOutDir: true,
    target: "es2022",
    sourcemap: true,
  },
  server: { port: 5173, strictPort: false },
  preview: { port: 4173 },
});
