import { expect, test, type Page } from "@playwright/test";
import { openApp } from "./helpers";

const frames = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

async function chips(page: Page) {
  await page.evaluate(frames);
  await page.evaluate(frames);
  return page.evaluate(() => {
    const ws = (document.querySelector("pixiful-editor") as any).ws;
    return [...ws.app.querySelectorAll(":scope > .panel-chip")].map((c: HTMLElement) => {
      const label = c.querySelector(".panel-chip-label") as HTMLElement;
      const clone = c.cloneNode(true) as HTMLElement;
      clone.removeAttribute("data-docked");
      clone.style.cssText = "position:absolute;visibility:hidden";
      ws.app.append(clone);
      const natural = clone.offsetWidth;
      clone.remove();
      return { label: label.textContent, docked: c.hasAttribute("data-docked"), width: c.offsetWidth, natural, overflow: c.scrollWidth > c.clientWidth + 1 };
    });
  });
}

test("a docked panel launcher takes its natural width after the host crosses the label breakpoint", async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 260 });
  await openApp(page);
  await page.evaluate(() => {
    const ws = (document.querySelector("pixiful-editor") as any).ws;
    ws.setPanelEnabled("layers", true, false);
    ws.setPanelEnabled("timeline", true, false);
  });
  const log: string[] = [];
  for (const [w, h] of [[420, 260], [290, 190], [310, 190], [290, 190], [290, 210]] as const) {
    await page.setViewportSize({ width: w, height: h });
    const c = await chips(page);
    log.push(`${w}x${h} ${JSON.stringify(c)}`);
  }
  console.log(log.join("\n"));
  // Every docked launcher is as wide as its content.
  for (const [w, h] of [[420, 260], [290, 190], [310, 190], [290, 190], [290, 210]] as const) {
    await page.setViewportSize({ width: w, height: h });
    for (const c of await chips(page)) if (c.docked) expect.soft(c.width, `${w}x${h} ${c.label}`).toBe(c.natural);
  }
});
