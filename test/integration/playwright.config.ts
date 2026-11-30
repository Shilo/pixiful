import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PE_TEST_PORT_BASE ?? 4317) + 1;

export default defineConfig({
  testDir: ".",
  timeout: 30_000,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}/`, viewport: { width: 1280, height: 800 } },
  webServer: {
    command: `node serve.mjs ${PORT}`,
    url: `http://localhost:${PORT}/healthz`,
    reuseExistingServer: false,
    env: { INTEGRATION_ROOTS: process.env.INTEGRATION_ROOTS ?? "" },
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
    { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: { width: 1280, height: 800 } } },
    { name: "webkit", use: { ...devices["Desktop Safari"], viewport: { width: 1280, height: 800 } } },
  ],
});
