// Render-backend variant; see harness.mjs for the workloads and backend-*.mjs for the renderer.
import { makeVariant } from "./harness.mjs";

export const { meta, setup, run, teardown } = makeVariant("canvas2d-current");
