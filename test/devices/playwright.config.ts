import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PE_TEST_PORT_BASE ?? 4317) + 3;

export default defineConfig({
  testDir: ".",
  timeout: 45_000,
  fullyParallel: true,
  // No retries: settle() waits for geometry drawn at the current canvas size (iteration 4 root-caused the old flake).
  retries: 0,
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
