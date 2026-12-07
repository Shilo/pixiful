// Smoke scenario that proves the harness end to end. The first variant is the baseline.
export default {
  description: "Present a size² ImageData: putImageData directly vs off-screen upload + drawImage blit",
  variants: ["blit-putimagedata", "blit-drawimage"],
  params: { size: [256] },
  iterations: "auto", // per-variant count so one trial takes about targetTrialMs
  targetTrialMs: 10,
  trials: 15,
  warmup: 5,
  rounds: 12,
};
