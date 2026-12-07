import { defineConfig, devices } from "@playwright/test";

// PE_TEST_PORT_BASE moves every suite's port (two checkouts can then test at once).
const PORT = Number(process.env.PE_TEST_PORT_BASE ?? 4317);
// PE_RENDERER=webgl2 (or canvas2d, auto) runs the suite with that render backend on every editor of
// the app origin that sets no explicit `renderer`, through the `pixiful-renderer` localStorage
// override (docs/architecture/public-api.md).
const RENDERER = process.env.PE_RENDERER;
const storageState = RENDERER
  ? { cookies: [], origins: [{ origin: `http://localhost:${PORT}`, localStorage: [{ name: "pixiful-renderer", value: RENDERER }] }] }
  : undefined;
// PE_GPU=hardware asks headless Chromium for the real GPU instead of SwiftShader (bench/browser/run.mjs --gpu).
const hardwareArgs = ["--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "win32" ? ["--use-angle=d3d11"] : process.platform === "darwin" ? ["--use-angle=metal"] : ["--use-angle=vulkan", "--enable-features=Vulkan"])];
const gpuArgs = process.env.PE_GPU === "hardware" ? hardwareArgs : [];

export default defineConfig({
  testDir: "test/e2e",
  timeout: 30_000,
  fullyParallel: true,
  globalSetup: "./test/e2e/global-setup.ts",
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}/`,
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    storageState,
  },
  webServer: {
    // Serves the production build of the app under a GitHub-Pages-style
    // sub-path, plus the example host apps.
    command: `node test/e2e/serve.mjs ${PORT}`,
    url: `http://localhost:${PORT}/healthz`,
    // Never reuse: a server left by another checkout would serve that checkout's build and pass or fail for the wrong code.
    reuseExistingServer: false,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, launchOptions: { args: gpuArgs } } },
    { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 } } },
    { name: "webkit", use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 } } },
    // PE_EDGE=1 adds installed Microsoft Edge on the real GPU: Playwright's Chromium cannot create a
    // WebGPU device on Windows, branded Edge can (docs/research/stack-refactor/15-webgpu-backend.md).
    ...(process.env.PE_EDGE
      ? [{ name: "msedge", use: { ...devices["Desktop Edge"], channel: "msedge", viewport: { width: 1440, height: 900 }, launchOptions: { args: [...hardwareArgs, "--enable-unsafe-webgpu"] } } }]
      : []),
  ],
});
