import { resolve } from "node:path";
import { buildIdentity } from "../../scripts/release-plan.mjs";

/**
 * Reads the checkout's revision once, before any browser starts, for tests that compare it with the build.
 * Git runs as a child process: spawned mid-suite, when a full run has used up the machine's memory, process
 * creation alone can stall for tens of seconds, and a synchronous spawn inside a test also freezes its worker
 * and spends the test's whole timeout.
 */
export default function globalSetup(): void {
  process.env.PIXIFUL_E2E_COMMIT = buildIdentity(resolve(import.meta.dirname, "../..")).commit ?? "";
}
