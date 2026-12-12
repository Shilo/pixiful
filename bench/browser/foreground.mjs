/** Top-level production app, one disposable origin per run. Pass --cdp for USB Chrome. */
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import assert from "node:assert/strict";
import { windowFocus } from "./window-focus.mjs";

const { values: opt } = parseArgs({
  options: {
    cdp: { type: "string" },
    foreground: { type: "boolean" },
    channel: { type: "string" },
    renderer: { type: "string" },
    app: { type: "string", default: "dist-app" },
    out: { type: "string", default: "test-results/journey.json" },
  },
});
const root = resolve(opt.app);
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  if (path === "/blank") return res.writeHead(200, { "content-type": "text/html" }).end("<title>Bench</title>");
  const file = resolve(root, "." + (path === "/" ? "/index.html" : path));
  if (!file.startsWith(root + sep)) return res.writeHead(403).end();
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const origin = "http://127.0.0.1:" + port;
const adb = (...args) => execFileSync("adb", args, { encoding: "utf8" });
let browser, local, page, session, reverse, disposable, monitor;
const log = { app: opt.app, errors: [], device: opt.cdp ? "Pixel" : "Windows" };
try {
  if (opt.cdp) {
    adb("reverse", "--no-rebind", "tcp:" + port, "tcp:" + port);
    reverse = true;
    adb("shell", "input", "keyevent", "KEYCODE_WAKEUP");
    browser = await chromium.connectOverCDP(opt.cdp);
  } else {
    local = await chromium.launchServer({ headless: false, channel: opt.channel });
    browser = await chromium.connect(local.wsEndpoint());
  }
  const context = opt.cdp ? browser.contexts()[0] : await browser.newContext();
  page = await context.newPage();
  page.on("pageerror", (e) => log.errors.push(String(e)));
  await page.bringToFront();
  session = await context.newCDPSession(page);
  await page.goto(origin + "/blank");
  assert(
    await page.evaluate(
      async () =>
        !localStorage.length &&
        !(await indexedDB.databases()).length &&
        !(await navigator.serviceWorker.getRegistrations()).length &&
        !(await caches.keys()).length,
    ),
  );
  disposable = true;
  if (opt.renderer) await page.evaluate((name) => localStorage.setItem("pixiful-renderer", name), opt.renderer);
  const backend = () =>
    page.waitForFunction(
      (name) => document.querySelector("pixiful-editor").shadowRoot.querySelector(".stage").dataset.renderer === name,
      opt.renderer ?? "webgl2",
      { timeout: 10000 },
    );
  const ready = () => page.waitForFunction(() => document.body.classList.contains("ready"));
  const editor = page.locator("pixiful-editor");
  await page.goto(origin);
  await ready();
  log.readyMs = await page.evaluate(() => performance.now());
  if (opt.foreground) monitor = windowFocus(!!opt.cdp);
  const checkEditing = await monitor?.begin(page);
  log.version = browser.version();
  await page.evaluate(() => navigator.wakeLock?.request("screen").catch(() => {}));
  await backend();
  const points = await editor.evaluate((el) => {
    if (document.hidden) throw new Error("Hidden");
    el.setTool("pencil");
    el.setColor("#fa6313");
    el.setBrushSize(1);
    const { viewport: vp, editor: ed } = el.ws;
    window.historyEvents = 0;
    ed.events.on("history", () => window.historyEvents++);
    const x = Math.floor(ed.doc.width / 2),
      y = Math.floor(ed.doc.height / 2);
    const point = (dx, dy) => vp.toClient(x + dx + 0.5, y + dy + 0.5);
    const tick = (t) => {
      if (window.last) window.gaps.push(t - window.last);
      window.last = t;
      requestAnimationFrame(tick);
    };
    window.gaps = [];
    window.events = [];
    requestAnimationFrame(tick);
    for (const name of ["pointerdown", "pointerup", "gotpointercapture", "pointercancel"]) {
      window.addEventListener(
        name,
        (e) => window.events.push([name, e.pointerType, e.isTrusted, performance.now()]),
        true,
      );
    }
    return { x, y, start: point(-3, 0), end: point(2, 0), moved: point(2, 3), center: point(0, 0), zoom: vp.zoom };
  });
  log.points = points;
  const touch = (type, pts) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: pts.map(({ x, y }, id) => ({ x, y, id, force: 1, radiusX: 2, radiusY: 2 })),
    });
  const drag = async (a, b) => {
    if (opt.cdp) {
      await touch("touchStart", [a]);
      for (let i = 1; i <= 8; i++)
        await touch("touchMove", [{ x: a.x + ((b.x - a.x) * i) / 8, y: a.y + ((b.y - a.y) * i) / 8 }]);
      await touch("touchEnd", []);
    } else {
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y, { steps: 8 });
      await page.mouse.up();
    }
  };
  const verify = async (dy) =>
    editor.evaluate(
      async (el, { dy, x, y }) => {
        const { editor: ed } = el.ws,
          doc = ed.doc;
        const data = doc.peekCel(ed.activeLayerId, ed.activeFrameId)?.data;
        if (!data?.length) throw new Error("No artwork");
        for (let i = 0; i < data.length; i++) {
          const set = ((i / doc.width) | 0) === y + dy && i % doc.width >= x - 3 && i % doc.width <= x + 2;
          if (data[i] !== (set ? 0xff1363fa : 0)) throw new Error("Unexpected native pixel " + i + ": " + data[i]);
        }
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const canvas = el.shadowRoot.querySelector(".stage canvas");
        const [ox, oy, z] = canvas.dataset.view.split(",").map(Number);
        const rgba = await canvas[Symbol.for("pixiful.readScreen")](
          Math.floor(ox + (x + 0.5) * z),
          Math.floor(oy + (y + dy + 0.5) * z),
          1,
          1,
          true,
        );
        if (String(rgba) !== "250,99,19,255") throw new Error("Wrong screen landmark " + rgba);
        return { checked: data.length, rgba: [...rgba], renderer: canvas.parentElement.dataset.renderer };
      },
      { dy, ...points },
    );
  const { start, end, moved, center } = points;
  await drag(start, end);
  log.draw = await verify(0);
  await editor.evaluate((el) => el.setTool("move"));
  await drag(end, moved);
  await page.keyboard.press("Enter");
  log.move = await verify(3);
  const tap = async (pts) => {
    await touch("touchStart", pts);
    await touch("touchEnd", []);
  };
  const fingers = (d) => [-1, 1].map((s) => ({ x: center.x + s * d, y: center.y }));
  if (opt.cdp) {
    // With Move active the first contact lifts again. Undo cancels that preview.
    const revision = await editor.evaluate((el) => el.ws.editor.doc.history.revision);
    await tap(fingers(35));
    log.cancel = await verify(3);
    assert(
      await editor.evaluate((el, rev) => !el.ws.editor.floating && el.ws.editor.doc.history.revision === rev, revision),
    );
    // Hand allows the taps to reach the placed edit without starting another lift.
    await editor.evaluate((el) => el.setTool("hand"));
    await tap(fingers(35));
  } else await page.keyboard.press("Control+z");
  log.undo = await verify(0);
  if (opt.cdp) await tap([...fingers(35), { x: center.x, y: center.y - 35 }]);
  else await page.keyboard.press("Control+y");
  log.redo = await verify(3);
  await touch("touchStart", fingers(35));
  for (let d = 40; d <= 75; d += 5) await touch("touchMove", fingers(d));
  await touch("touchEnd", []);
  log.pinch = await editor.evaluate((el) => el.ws.viewport.zoom);
  assert(log.pinch > points.zoom);
  Object.assign(log, await page.evaluate(() => ({ gaps: window.gaps, events: window.events })));
  assert(
    log.events.every((e) => e[2]) &&
      log.events.filter((e) => e[0] === "pointerdown" && e[1] === (opt.cdp ? "touch" : "mouse")).length >= 2,
  );
  // This Playwright version tests the truthiness of the predicate's Promise
  // before awaiting it. Poll the resolved transaction result instead.
  log.stored = await page.evaluate(async () => {
    const text = await (await document.querySelector("pixiful-editor").getProject()).text();
    const read = async () => {
      const ptr = JSON.parse(sessionStorage.getItem("pixiful:recovery-drawing"));
      if (!ptr) return false;
      return new Promise((resolve, reject) => {
        const open = indexedDB.open("pixiful-recovery");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction(["heads", "projects"]);
          tx.onabort = () => {
            db.close();
            reject(tx.error);
          };
          const head = tx.objectStore("heads").get(ptr.docId),
            project = tx.objectStore("projects").get(ptr.docId);
          tx.oncomplete = () => {
            db.close();
            const draft = head.result?.draft;
            // The pre-undo save can have exactly the same bytes as the final redo.
            // Require the acknowledgement of this history event as well as its pixels.
            if (draft?.writeId !== ptr.writeId || project.result !== text) return resolve(false);
            window.firstMatchingSeq ??= draft.seq;
            resolve(
              draft.seq === window.historyEvents && {
                firstMatchingSeq: window.firstMatchingSeq,
                finalSeq: draft.seq,
                historyEvents: window.historyEvents,
              },
            );
          };
        };
      });
    };
    const end = performance.now() + 10000;
    do {
      const confirmed = await read();
      if (confirmed) return confirmed;
      await new Promise((resolve) => setTimeout(resolve, 100));
    } while (performance.now() < end);
    throw new Error("No matching committed project for history event " + window.historyEvents);
  });
  assert.equal(log.stored.finalSeq, log.stored.historyEvents);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  log.editing = await checkEditing?.();
  await page.reload();
  await ready();
  const checkRecovery = await monitor?.begin(page);
  await backend();
  log.resume = await editor.evaluate((el) => ({
    dirty: el.dirty,
    hasPointer: !!sessionStorage.getItem("pixiful:recovery-drawing"),
    hasCel: el.ws.editor.doc.hasCel(el.ws.editor.activeLayerId, el.ws.editor.activeFrameId),
    visible: !document.hidden,
  }));
  log.recovered = await verify(3);
  log.warm = await page.evaluate(() => ({ ms: performance.now(), controlled: !!navigator.serviceWorker.controller }));
  await editor.evaluate(async (el) => {
    const project = await el.getProject();
    el.markSaved();
    await el.loadProject(project);
  });
  log.reopen = await verify(3);
  await editor.evaluate((el) => {
    el.setTool("select");
    el.ws.editor.updateSettings({ selectMode: "wand" });
  });
  const target = await editor.evaluate((el, { x, y }) => el.ws.viewport.toClient(x + 0.5, y + 3.5), points);
  if (opt.cdp) await tap([target]);
  else await page.mouse.click(target.x, target.y);
  log.wand = await editor.evaluate((el, { x, y }) => {
    const { selection, doc } = el.ws.editor;
    if (!selection || selection.mask.length !== doc.width * doc.height) throw new Error("Missing wand selection");
    for (let i = 0; i < selection.mask.length; i++) {
      const expected = ((i / doc.width) | 0) === y + 3 && i % doc.width >= x - 3 && i % doc.width <= x + 2;
      if (selection.mask[i] !== Number(expected)) throw new Error("Incorrect connected artwork");
    }
    return selection.bounds;
  }, points);
  log.recovery = await checkRecovery?.();
  assert.deepEqual(log.errors, []);
  assert(log.warm.controlled && log.resume.dirty && log.resume.visible);
  for (const step of [log.draw, log.move, log.undo, log.redo, log.recovered, log.reopen]) {
    assert.equal(step.renderer, opt.renderer ?? "webgl2");
  }
  console.log("Verified", log.device, log.app, log.reopen);
} catch (error) {
  log.failure = String(error);
  throw error;
} finally {
  monitor?.close();
  if (disposable) {
    await page.goto(origin + "/blank", { timeout: 5000 }).catch(() => {});
    await session
      .send("Storage.clearDataForOrigin", { origin, storageTypes: "all" })
      .catch((e) => log.errors.push(String(e)));
  }
  await page?.close().catch(() => {});
  await browser?.close().catch(() => {});
  if (local) {
    const pid = local.process().pid;
    await local.close().catch(() => {});
    if (process.platform === "win32" && local.process().exitCode == null) {
      try {
        execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"]);
      } catch {}
    }
  }
  server.close();
  if (reverse) adb("reverse", "--remove", "tcp:" + port);
  await writeFile(opt.out, JSON.stringify(log, null, 2));
}
