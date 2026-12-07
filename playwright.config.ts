import { defineConfig, devices } from "@playwright/test";

// PE_TEST_PORT_BASE moves every suite's port (two checkouts can then test at once).
const PORT = Number(process.env.PE_TEST_PORT_BASE ?? 4317);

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
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 } } },
    { name: "webkit", use: { ...devices["Desktop Safari"], viewport: { width: 1440, height: 900 } } },
  ],
});
