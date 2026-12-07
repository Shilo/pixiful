import { expect, test } from "@playwright/test";
import { openApp } from "./helpers";

const frames = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

test("a docked launcher follows the control size when the primary pointer becomes coarse", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "CDP touch emulation");
  await page.setViewportSize({ width: 600, height: 160 });
  await openApp(page);
  await page.evaluate(() => {
    const ws = (document.querySelector("pixiful-editor") as any).ws;
    ws.setPanelEnabled("layers", true, false);
    ws.setPanelEnabled("timeline", true, false);
  });
  const read = () => page.evaluate(async (f) => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const ws = (document.querySelector("pixiful-editor") as any).ws;
    return {
      coarse: matchMedia("(pointer: coarse)").matches,
      chips: [...ws.app.querySelectorAll(":scope > .panel-chip")].map((c: HTMLElement) => {
        const clone = c.cloneNode(true) as HTMLElement;
        clone.removeAttribute("data-docked");
        clone.style.cssText = "position:absolute;visibility:hidden";
        ws.app.append(clone);
        const natural = clone.offsetWidth;
        clone.remove();
        return { label: c.textContent, docked: c.hasAttribute("data-docked"), width: c.offsetWidth, natural, clipped: c.scrollWidth > c.clientWidth + 1 };
      }),
    };
  }, 0);
  console.log("fine", JSON.stringify(await read()));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await cdp.send("Emulation.setEmitTouchEventsForMouse", { enabled: true, configuration: "mobile" });
  const after = await read();
  console.log("coarse", JSON.stringify(after));
  for (const c of after.chips) if (c.docked) expect.soft(c.width, c.label!).toBe(c.natural);
});
