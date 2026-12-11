export default {
  description: "Drag and place a full-coverage image with the Move tool, with a fixed path across raw-sample counts",
  variants: ["ui/image-move"],
  params: { width: [2000], height: [477], samples: [8] },
  iterations: 1,
  trials: 1,
  warmup: 1,
  rounds: 7,
  viewport: "1440x900",
};
