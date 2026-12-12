// Time the built app's Save from request through recovery cleanup. The in-memory handle
// controls picker and filesystem latency, so the comparison measures the app itself.
export default {
  description: "Standalone Save of a loaded HD drawing to Pixiful or Aseprite",
  variants: ["load/standalone-save?app=/bench/browser/builds/before-app/index.html", "load/standalone-save"],
  params: { res: [1080], layers: [1], format: ["pixiful", "aseprite"] },
  unthrottledSetup: true,
  iterations: 1,
  trials: 3,
  warmup: 1,
  rounds: 10,
  viewport: "1440x900",
  initScript: () => {
    if (window === window.top) return;

    const sink = { picks: 0, writes: 0, closes: 0, bytes: 0, mime: "", writtenAt: 0 };
    window.__pixifulSaveSink = sink;
    Object.defineProperty(window, "showSaveFilePicker", { value: async () => {
      sink.picks++;
      return {
        name: `fixture.${sink.format}`,
        createWritable: async () => ({
          write: async (blob) => {
            sink.writes++;
            sink.bytes = blob.size;
            sink.mime = blob.type;
            sink.writtenAt = performance.now();
          },
          close: async () => { sink.closes++; },
        }),
      };
    } });
  },
};
