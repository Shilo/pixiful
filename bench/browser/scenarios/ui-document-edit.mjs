export default {
  description: "Read committed pixels during an edit or resize and redraw an existing canvas",
  variants: ["ui/document-edit"],
  params: { op: ["read", "resize"], res: [2160] },
  iterations: 1,
  trials: 3,
  warmup: 1,
  rounds: 7,
};
