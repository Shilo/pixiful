export default {
  description: "Drag a reflected fixed-structure host group through a shared native write boundary",
  variants: ["ui/host-move"],
  params: { samples: [1] },
  iterations: 1,
  trials: 1,
  warmup: 1,
  rounds: 7,
  viewport: "1440x900",
};
