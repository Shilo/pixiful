import { defineConfig } from "vitest/config";

/** Opt-in live provider tests (`npm run test:live`). They spend real credit; never run in CI. */
export default defineConfig({
  test: {
    include: ["test/live/**/*.live.test.ts"],
    environment: "node",
    testTimeout: 300_000,
    fileParallelism: false,
  },
});
