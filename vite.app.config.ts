import { defineConfig } from "vite";
import { offlineApp } from "./app/pwa-build.js";
import { countVersion } from "./scripts/release-plan.mjs";
import { minifyCssLiterals } from "./scripts/minify-css.mjs";

// Releases stamp their version; other builds show the version they would get, marked -dev
// ("dev" alone in a shallow clone, which cannot count its history).
function devVersion(): string {
  try {
    return `${countVersion(process.cwd()).version}-dev`;
  } catch {
    return "dev";
  }
}

const version = process.env.PIXIFUL_RELEASE_VERSION || devVersion();

// Relative base: the built app works from any sub-path (GitHub Pages
// project sites live at /<repo>/) without rebuilding.
export default defineConfig({
  root: "app",
  base: process.env.BASE_PATH ?? "./",
  publicDir: "public",
  define: { __PIXIFUL_VERSION__: JSON.stringify(version) },
  plugins: [offlineApp(version), minifyCssLiterals()],
  build: {
    outDir: "../dist-app",
    emptyOutDir: true,
    target: "es2022",
    sourcemap: true,
  },
  server: { port: 5173, strictPort: false },
  preview: { port: 4173 },
});
