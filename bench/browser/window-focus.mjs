// document.hasFocus() alone can pass with a browser behind another desktop window.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { join } from "node:path";

export function windowFocus(remote = false) {
  if (remote) return {
    async begin(page) {
      await page.bringToFront();
      return pageFocus(page);
    },
    close() {},
  };
  if (process.platform !== "win32") throw new Error("Native window validation requires Windows");
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-File", join(import.meta.dirname, "window-focus.ps1")],
    { windowsHide: true, stdio: ["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  async function ask(command) {
    child.stdin.write(command + "\n");
    const line = await lines.next();
    if (line.done) throw new Error("Window monitor exited");
    return line.value;
  }
  return {
    async begin(page) {
      await page.bringToFront();
      const token = "Pixiful-" + randomBytes(8).toString("hex");
      const old = await page.title();
      await page.evaluate((t) => { document.title = t; }, token);
      const state = await ask(token);
      await page.evaluate((t) => { document.title = t; }, old);
      if (!["active", "activated"].includes(state)) throw new Error("Benchmark window " + state);
      const checkPage = await pageFocus(page);
      return async () => {
        const { focused } = await checkPage();
        const [checks, misses] = (await ask("end")).split(" ").map(Number);
        if (!checks || misses !== 0) throw new Error(`Lost foreground (focused=${focused}, misses=${misses}/${checks})`);
        return { state, checks, misses, focused };
      };
    },
    close() { child.stdin.end(); },
  };
}

async function pageFocus(page) {
  await page.waitForFunction(() => !document.hidden && document.hasFocus(), undefined, { timeout: 3000 });
  await page.evaluate(() => {
    const observer = new AbortController();
    const lose = () => observer.abort();
    // Focusing the editor inside the app iframe blurs its parent window.
    // Still reject focus leaving the tab while the child owns keyboard input.
    function checkBlur() {
      queueMicrotask(() => {
        if (!document.hasFocus()) return lose();
        const child = document.activeElement;
        if (child instanceof HTMLIFrameElement && child.contentDocument) {
          child.contentWindow.addEventListener("blur", checkBlur, { signal: observer.signal });
        }
      });
    }
    window.addEventListener("blur", checkBlur, { signal: observer.signal });
    document.addEventListener("visibilitychange", lose, { signal: observer.signal });
    window.checkBenchFocus = () => {
      const focused = !document.hidden && document.hasFocus() && !observer.signal.aborted;
      observer.abort();
      return focused;
    };
  });
  return async () => {
    const focused = await page.evaluate(() => window.checkBenchFocus?.());
    if (!focused) throw new Error("Lost page focus or visibility");
    return { focused };
  };
}
