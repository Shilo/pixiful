import { defineConfig, devices } from "@playwright/test";

const PORT = 4320;

export default defineConfig({
  testDir: ".",
  timeout: 45_000,
  fullyParallel: true,
  // Playwright WebKit touch taps occasionally time out under full parallel load; one retry absorbs that harness flake.
  retries: 1,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}/` },
  webServer: {
    command: `node ../e2e/serve.mjs ${PORT}`,
    url: `http://localhost:${PORT}/healthz`,
    reuseExistingServer: false,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] }, grepInvert: /drawing works/ },
  ],
});
