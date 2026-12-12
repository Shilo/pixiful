import { workloads } from "../variants/survey.mjs";

export default {
  description: "Production app and library workflow diagnostics",
  variants: ["survey"],
  params: { task: workloads },
  iterations: 1,
  warmup: 0,
  trials: 1,
  rounds: 1,
};
