// Which per-frame changes make Chromium compute IntersectionObserver intersections?
import { chromium } from "@playwright/test";

const browser = await chromium.launch({ args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"] });
const modes = ["none", "webgl", "webgl+prop", "webgl@sentinel", "webgl+prop@sentinel", "none@sentinel"];
for (const mode of modes) {
  const page = await browser.newPage();
  await page.setContent(`<div id=stage style="position:relative;width:390px;height:600px"><canvas id=c width=390 height=600 style="position:absolute;inset:0"></canvas><canvas id=g width=390 height=600 style="position:absolute;inset:0"></canvas><div id=sentinel style="position:absolute;inset:0;pointer-events:none"></div><span id=cap style="position:absolute;left:var(--x,0px)">cap</span></div>`);
  const client = await page.context().newCDPSession(page);
  const events = [];
  client.on("Tracing.dataCollected", (e) => events.push(...e.value));
  await client.send("Tracing.start", { categories: "blink,cc,devtools.timeline,disabled-by-default-devtools.timeline", transferMode: "ReportEvents" });
  await page.evaluate(async (mode) => {
    const stage = document.getElementById("stage");
    new IntersectionObserver(() => {}, { rootMargin: "200px" }).observe(mode.endsWith("@sentinel") ? document.getElementById("sentinel") : stage);
    const ctx = document.getElementById("c").getContext("2d");
    const gl = document.getElementById("g").getContext("webgl2");
    for (let i = 0; i < 120; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      if (mode === "canvas2d") { ctx.fillStyle = `rgb(${i},0,0)`; ctx.fillRect(0, 0, 390, 600); }
      if (mode.startsWith("webgl")) { gl.clearColor(i / 120, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
      if (mode === "attr-child") document.getElementById("c").dataset.view = String(i);
      if (mode.includes("+prop")) stage.style.setProperty("--x", `${i}px`);
      if (mode === "prop-child") document.getElementById("cap").style.setProperty("--y", `${i}px`);
      if (mode === "attr-observed") stage.dataset.v = String(i);
    }
  }, mode);
  const done = new Promise((r) => client.once("Tracing.tracingComplete", r));
  await client.send("Tracing.end");
  await done;
  const io = events.filter((e) => e.name === "IntersectionObserverController::computeIntersections" && e.ph === "X");
  const sum = io.reduce((s, e) => s + (e.tdur ?? e.dur ?? 0), 0) / 1000;
  console.log(mode.padEnd(14), "computeIntersections", String(io.length).padStart(4), "calls", sum.toFixed(2), "ms thread");
  await page.close();
}
await browser.close();
