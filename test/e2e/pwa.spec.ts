import { expect, test, type Page } from "@playwright/test";
import { cpSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { writeOfflineWorker } from "../../app/pwa-build.js";
import { LEGACY_PROJECT_EXTENSIONS, PROJECT_EXTENSION, PROJECT_FILE_TYPE } from "../../src/core/project-file.js";
import { APP, click, pixelAt, recoveryDrafts, shadow } from "./helpers.js";

async function waitForControl(page: Page, url: string) {
  await page.goto(url);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.waitForFunction(() => document.body.classList.contains("ready") && !!navigator.serviceWorker.controller);
  await page.evaluate(() => {
    (window as unknown as { testInitialController: ServiceWorker | null }).testInitialController = navigator.serviceWorker.controller;
  });
}

const ready = (page: Page) => page.waitForFunction(() => document.body.classList.contains("ready"));
const buildOf = (page: Page) => page.locator("body").getAttribute("data-build");

/** Asks the browser to look for a new build; resolves with what became of the download. */
const findUpdate = (page: Page) => page.evaluate(async () => {
  const reg = await navigator.serviceWorker.ready;
  const state = window as unknown as { testInitialController?: ServiceWorker };
  if (state.testInitialController && reg.active !== state.testInitialController && reg.active?.state === "activated") {
    state.testInitialController = reg.active;
    return "activated";
  }
  const outcome = new Promise<ServiceWorkerState>((resolve) => {
    const watched = new Set<ServiceWorker>();
    const observe = (worker: ServiceWorker | null) => {
      if (!worker || watched.has(worker)) return;
      watched.add(worker);
      const check = () => {
        if (worker.state === "activated" || worker.state === "redundant") {
          reg.removeEventListener("updatefound", watch);
          if (worker.state === "activated") state.testInitialController = worker;
          resolve(worker.state);
        }
      };
      worker.addEventListener("statechange", check);
      check();
    };
    const watch = () => observe(reg.installing);
    reg.addEventListener("updatefound", watch);
    observe(reg.installing ?? reg.waiting);
  });
  await reg.update().catch(() => {});
  return outcome;
});

/** True once the drawing's recovery record holds edits (the app writes it 250 ms after an edit). */
const recovered = async (page: Page) => (await recoveryDrafts(page)).some((draft) => draft.needsFileSave);

/** The build caches the worker currently keeps. */
const buildCaches = (page: Page) => page.evaluate(async () => (await caches.keys()).filter((name) => name.startsWith("pixiful:")).length);

const exportGif = (page: Page) => page.evaluate(async () => {
  const editor = document.querySelector("pixiful-editor") as unknown as { exportImage(options: object): Promise<Blob> };
  return (await editor.exportImage({ format: "gif" })).slice(0, 6).text();
});

const types: Record<string, string> = {
  ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml", ".png": "image/png",
  ".ico": "image/x-icon", ".webmanifest": "application/manifest+json",
};

interface Build { dir: string; tag: string }

/**
 * A copy of the built app as a separate release: its page says data-build="<tag>", every script gets a
 * name of its own (like a real release, whose file names change with their content), and its worker
 * reports `version`. `worker` replaces the worker's source (an older release's).
 */
function makeBuild(tag: string, version: string, worker?: string): Build {
  const dir = mkdtempSync(join(tmpdir(), `pixiful-${tag}-`));
  cpSync(resolve("dist-app"), dir, { recursive: true });
  const index = join(dir, "index.html");
  writeFileSync(index, readFileSync(index, "utf8").replace("<body>", `<body data-build="${tag}">`));
  const assets = join(dir, "assets");
  const scripts = readdirSync(assets).filter((name) => name.endsWith(".js"));
  const renamed = new Map(scripts.map((name) => [name, name.replace(/\.js$/, `-${tag}.js`)]));
  for (const [from, to] of renamed) renameSync(join(assets, from), join(assets, to));
  for (const file of [index, ...[...renamed.values()].map((name) => join(assets, name))]) {
    let text = readFileSync(file, "utf8");
    for (const [from, to] of renamed) text = text.replaceAll(`/${from}`, `/${to}`);
    writeFileSync(file, text);
  }
  writeOfflineWorker(dir, { version, source: worker });
  return { dir, tag };
}

/** Serves one build at a time. `partial` serves another build's index.html (a half-finished CDN rollout). */
function releaseServer(first: Build) {
  const state: { build: Build; partial: Build | null } = { build: first, partial: null };
  const builds = [first];
  const server: Server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    if (!path.startsWith(`/${APP}`)) return res.writeHead(404).end();
    const file = path.slice(APP.length + 1) || "index.html";
    if (file === "host.html") {
      return res.writeHead(200, { "content-type": "text/html" }).end('<!doctype html><input aria-label="Host draft">');
    }
    if (file === "host-worker-a.js" || file === "host-worker-b.js") {
      return res.writeHead(200, { "content-type": "text/javascript" }).end(`
        self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
        self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
      `);
    }
    const root = state.partial && file === "index.html" ? state.partial.dir : state.build.dir;
    try {
      const bytes = readFileSync(join(root, file));
      res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" }).end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(0);
  return {
    state,
    /** The server now has only this build's files. */
    deploy(build: Build) {
      builds.push(build);
      state.build = build;
    },
    async url() {
      if (!server.listening) await new Promise<void>((done) => server.once("listening", done));
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("No test server port");
      return `http://localhost:${address.port}/${APP}`;
    },
    close() {
      server.close();
      for (const build of builds) rmSync(build.dir, { recursive: true, force: true });
    },
  };
}

test("installs under the Pages subpath with file handling, and opens and exports GIFs offline", async ({ page, context }) => {
  await waitForControl(page, APP);
  const manifest = await page.evaluate(async () => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!;
    const manifest = await (await fetch(link.href)).json();
    return { start: new URL(manifest.start_url, link.href).pathname, icons: manifest.icons, display: manifest.display, handlers: manifest.file_handlers };
  });
  expect(manifest.start).toBe(`/${APP}`);
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons.map((icon: { sizes: string; purpose: string }) => [icon.sizes, icon.purpose])).toEqual([
    ["192x192", "any"], ["512x512", "any"], ["512x512", "maskable"], ["512x512", "monochrome"],
  ]);
  expect(Object.values(manifest.handlers[0].accept).flat()).toEqual([".pixiful", ".pxproj", ".png", ".gif", ".jpg", ".jpeg", ".webp", ".aseprite", ".ase"]);
  expect(manifest.handlers[0].accept[PROJECT_FILE_TYPE]).toEqual([PROJECT_EXTENSION, ...LEGACY_PROJECT_EXTENSIONS]);
  await context.setOffline(true);
  const offline = await context.newPage();
  await offline.goto(page.url());
  await ready(offline);
  const tabIcons = await offline.evaluate(async () => {
    const links = document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"]');
    return Promise.all(Array.from(links, async (link) => {
      const image = new Image();
      image.src = link.href;
      await image.decode();
      return [link.rel, new URL(link.href).pathname, `${image.naturalWidth}x${image.naturalHeight}`];
    }));
  });
  expect(tabIcons).toEqual([
    ["icon", `/${APP}favicon.ico`, expect.stringMatching(/^(16x16|32x32|48x48)$/)],
    ["icon", `/${APP}favicon.svg`, "16x16"],
    ["apple-touch-icon", `/${APP}icons/apple-touch-icon.png`, "180x180"],
  ]);
  for (const icon of manifest.icons) {
    const size = await offline.evaluate(async (path) => {
      const img = await createImageBitmap(await (await fetch(path)).blob());
      return `${img.width}x${img.height}`;
    }, icon.src);
    expect(size).toBe(icon.sizes);
  }
  await click(offline, 4, 4);
  await offline.keyboard.press("Alt+n");
  await click(offline, 5, 5);
  expect(await exportGif(offline)).toBe("GIF89a");
});

test("an iframe under an active service worker leaves updates to the host", async ({ page }) => {
  const release = releaseServer(makeBuild("a", "1.0.0"));
  try {
    const url = await release.url();
    await page.goto(new URL("host.html", url).href);
    await page.evaluate(() => navigator.serviceWorker.register("host-worker-a.js").then(() => undefined));
    await page.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL.endsWith("/host-worker-a.js"));
    await page.getByRole("textbox", { name: "Host draft" }).fill("Unsaved host work");
    await page.addInitScript(() => {
      if (window.top === window) return;
      const worker = navigator.serviceWorker;
      const calls: string[] = [];
      Object.assign(window, { pixifulWorkerCalls: calls });
      const getRegistration = worker.getRegistration.bind(worker);
      const register = worker.register.bind(worker);
      worker.getRegistration = (...args) => {
        calls.push("getRegistration");
        return getRegistration(...args);
      };
      worker.register = (...args) => {
        calls.push("register");
        return register(...args);
      };
      worker.addEventListener("controllerchange", () => { document.body.dataset.workerChanged = "true"; });
    });
    await page.evaluate((url) => {
      const iframe = document.createElement("iframe");
      iframe.title = "Embedded drawing";
      iframe.src = url;
      document.body.append(iframe);
    }, url);
    const iframe = page.frameLocator('iframe[title="Embedded drawing"]');
    const body = iframe.locator("body");
    await expect(body).toHaveClass(/\bready\b/);
    expect(await body.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    expect(await body.evaluate(() => Reflect.get(window, "pixifulWorkerCalls"))).toEqual([]);

    await page.evaluate(() => navigator.serviceWorker.register("host-worker-b.js").then(() => undefined));
    await page.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL.endsWith("/host-worker-b.js"));
    await expect(body).toHaveAttribute("data-worker-changed", "true");
    expect(await body.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(new URL("host-worker-b.js", url).href);
    expect(await body.evaluate(() => Reflect.get(window, "pixifulWorkerCalls"))).toEqual([]);
    await expect(body).toHaveAttribute("data-build", "a");
    await expect(iframe.locator("#update-notice")).toBeHidden();
    await expect(page.getByRole("textbox", { name: "Host draft" })).toHaveValue("Unsaved host work");
  } finally {
    release.close();
  }
});

test("a partial deploy never activates; an untouched app then updates by itself", async ({ page }) => {
  const a = makeBuild("a", "1.0.0");
  const release = releaseServer(a);
  try {
    const url = await release.url();
    await waitForControl(page, url);
    release.deploy(makeBuild("b", "1.0.1"));
    release.state.partial = a; // the new worker with the old page: its hash does not match
    expect(await findUpdate(page)).toBe("redundant");
    await expect(page.locator("#update-notice")).toBeHidden();
    expect(await buildOf(page)).toBe("a");

    // Nobody has touched the app since it opened: reloading loses nothing, so it just happens.
    release.state.partial = null;
    await page.reload();
    await ready(page);
    void findUpdate(page).catch(() => {}); // the app reloads itself while this waits
    await expect(page.locator("body")).toHaveAttribute("data-build", "b");
    await ready(page);
    await expect(page.locator("#update-notice")).toBeHidden();
  } finally {
    release.close();
  }
});

test("a busy app asks; a failed backup never reloads; Update now keeps the drawing", async ({ page }) => {
  const release = releaseServer(makeBuild("a", "1.0.0"));
  try {
    const url = await release.url();
    await waitForControl(page, url);
    await click(page, 4, 4);
    const ink = await pixelAt(page, 4, 4);
    expect(ink[3]).toBe(255);
    await expect.poll(() => recovered(page)).toBe(true);
    await click(page, 6, 6); // unsaved: leaving would normally ask first
    const geometry = () => page.locator("pixiful-editor").evaluate(async (host: import("../../src/element.js").PixelEditorElement) => {
      const controller = await host.getController();
      const { width, height, zoom } = controller.getState();
      return {
        canvas: host.shadowRoot!.querySelector(".stage canvas")!.getBoundingClientRect().toJSON(),
        start: controller.documentToClient({ x: 0, y: 0 }),
        end: controller.documentToClient({ x: width, y: height }),
        zoom,
      };
    });
    const beforeUpdate = await geometry();

    release.deploy(makeBuild("b", "1.0.1"));
    expect(await findUpdate(page)).toBe("activated");
    const status = page.locator("#update-notice").getByRole("status");
    await expect(status).toBeVisible();
    await expect(status).toHaveText("Version 1.0.1 ready");
    expect(await geometry()).toEqual(beforeUpdate);
    expect(await buildOf(page)).toBe("a");

    // A backup that cannot be written stops the update: no reload, and editing resumes.
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      const add = IDBObjectStore.prototype.add;
      (window as unknown as { restorePut: () => void }).restorePut = () => {
        IDBObjectStore.prototype.put = put;
        IDBObjectStore.prototype.add = add;
      };
      IDBObjectStore.prototype.put = () => { throw new DOMException("Quota exceeded", "QuotaExceededError"); };
      IDBObjectStore.prototype.add = () => { throw new DOMException("Quota exceeded", "QuotaExceededError"); };
    });
    await page.getByRole("button", { name: "Update now" }).click();
    await expect(page.getByText(/^Backup failed\. Save with (Ctrl\+|⌘)S, then update\.$/)).toBeVisible();
    expect(await geometry()).toEqual(beforeUpdate);
    await page.waitForTimeout(500);
    expect(await buildOf(page)).toBe("a");
    expect(await page.evaluate(() => (document.querySelector("pixiful-editor") as HTMLElement).inert)).toBe(false);
    await page.evaluate(() => (window as unknown as { restorePut: () => void }).restorePut());

    const dialogs: string[] = [];
    const watchDialog = (dialog: import("@playwright/test").Dialog) => { dialogs.push(dialog.type()); void dialog.dismiss(); };
    page.on("dialog", watchDialog);
    await page.getByRole("button", { name: "Update now" }).click();
    await expect(page.locator("body")).toHaveAttribute("data-build", "b");
    await ready(page);
    expect(dialogs).toEqual([]);
    expect(await pixelAt(page, 4, 4)).toEqual(ink);
    expect((await pixelAt(page, 6, 6))[3]).toBe(255);
    await expect(page.locator("#update-notice")).toBeHidden();
    // Recovery remains durable if the newly mounted editor leaves before any new edit.
    page.off("dialog", watchDialog);
    page.once("dialog", (dialog) => void dialog.accept());
    await page.reload();
    await ready(page);
    expect(await pixelAt(page, 4, 4)).toEqual(ink);
    expect((await pixelAt(page, 6, 6))[3]).toBe(255);
  } finally {
    release.close();
  }
});

test("leaving the page during an update backup starts no second write; the backup still completes", async ({ page }) => {
  const release = releaseServer(makeBuild("a", "1.0.0"));
  try {
    await waitForControl(page, await release.url());
    await click(page, 4, 4);
    await expect.poll(() => recovered(page)).toBe(true);
    release.deploy(makeBuild("b", "1.0.1"));
    expect(await findUpdate(page)).toBe("activated");
    // Count the snapshots the app takes, and hold the backup's until the page has been hidden.
    await page.evaluate(() => {
      const el = document.querySelector("pixiful-editor") as unknown as { getProject(): Promise<Blob> };
      const w = window as unknown as { snapshots: number; releaseBackup: () => void };
      const native = el.getProject.bind(el);
      const gate = new Promise<void>((resolve) => (w.releaseBackup = resolve));
      w.snapshots = 0;
      el.getProject = async () => {
        if (w.snapshots++ === 0) await gate;
        return native();
      };
    });
    const snapshots = () => page.evaluate(() => (window as unknown as { snapshots: number }).snapshots);
    await click(page, 6, 6); // not yet stored when the backup starts (the autosave waits 250 ms)
    await page.getByRole("button", { name: "Update now" }).click();
    await expect.poll(snapshots).toBe(1);
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      Reflect.deleteProperty(document, "visibilityState");
    });
    await page.waitForTimeout(500);
    expect(await snapshots()).toBe(1);
    await page.evaluate(() => (window as unknown as { releaseBackup: () => void }).releaseBackup());
    await expect(page.locator("body")).toHaveAttribute("data-build", "b");
    await ready(page);
    expect((await pixelAt(page, 6, 6))[3]).toBe(255);
    await expect(page.locator('.recovery-warning[role="status"]')).toHaveText("");
  } finally {
    release.close();
  }
});

test("a tab two builds behind keeps its lazy files until it closes; new windows start on the newest", async ({ page, context }) => {
  test.setTimeout(60_000);
  const release = releaseServer(makeBuild("a", "1.0.0"));
  try {
    const url = await release.url();
    await waitForControl(page, url);
    await click(page, 4, 4); // busy: this tab stays on its build and asks

    release.deploy(makeBuild("b", "1.0.1"));
    expect(await findUpdate(page)).toBe("activated");
    await expect(page.getByText("Version 1.0.1 ready")).toBeVisible();
    await page.getByRole("button", { name: "Dismiss update notice" }).click();
    await expect(page.locator("#update-notice")).toBeHidden();

    release.deploy(makeBuild("c", "1.0.2"));
    expect(await findUpdate(page)).toBe("activated");
    await expect(page.getByText("Version 1.0.2 ready")).toBeVisible();
    expect(await buildOf(page)).toBe("a");

    // The server has only build c now. This tab's GIF encoder comes from build a's kept files.
    expect(await exportGif(page)).toBe("GIF89a");

    const fresh = await context.newPage();
    await fresh.goto(url);
    await ready(fresh);
    expect(await buildOf(fresh)).toBe("c");
    await expect(fresh.locator("#update-notice")).toBeHidden();
    // Build b has no window left; build a stays for the open tab.
    await expect.poll(() => buildCaches(fresh)).toBe(2);

    await page.close();
    await fresh.reload();
    await ready(fresh);
    await expect.poll(() => buildCaches(fresh)).toBe(1);
  } finally {
    release.close();
  }
});

test("a tab whose build cannot ask for updates is freed by a plain refresh", async ({ page }) => {
  test.setTimeout(60_000);
  // This page's own update code is switched off, like v0.0.82's, which only told people to close every window.
  await page.addInitScript(() => {
    const container = ServiceWorkerContainer.prototype;
    const original = { register: container.register, postMessage: ServiceWorker.prototype.postMessage };
    (window as unknown as { original: typeof original }).original = original;
    container.register = () => new Promise(() => {});
    container.getRegistration = () => Promise.resolve(undefined);
    container.addEventListener = () => {};
    ServiceWorker.prototype.postMessage = () => {};
  });
  const legacy = readFileSync(resolve("test/e2e/fixtures/pwa-worker-0.0.82.js"), "utf8");
  const release = releaseServer(makeBuild("old", "0.0.82", legacy));
  try {
    const url = await release.url();
    await page.goto(url);
    await page.evaluate(async () => {
      const { original } = window as unknown as { original: { register: ServiceWorkerContainer["register"] } };
      await original.register.call(navigator.serviceWorker, "sw.js", { updateViaCache: "none" });
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await page.waitForFunction(() => document.body.classList.contains("ready") && !!navigator.serviceWorker.controller);
    expect(await buildOf(page)).toBe("old");

    release.deploy(makeBuild("new", "1.0.1"));
    // The refresh still shows the old build: the old worker answers it. The browser's update check on that
    // navigation installs the new build, which activates by itself.
    await page.reload();
    await ready(page);
    const active = () => page.evaluate(() => new Promise<string | null>((resolve) => {
      const { original } = window as unknown as { original: { postMessage: (this: ServiceWorker, message: unknown, transfer: Transferable[]) => void } };
      const channel = new MessageChannel();
      channel.port1.onmessage = (event) => resolve(event.data?.version ?? null);
      setTimeout(() => resolve(null), 500);
      navigator.serviceWorker.ready.then((reg) => original.postMessage.call(reg.active!, { type: "version" }, [channel.port2]));
    }));
    await expect.poll(active, { timeout: 20_000 }).toBe("1.0.1");
    await page.reload();
    await ready(page);
    expect(await buildOf(page)).toBe("new");
    // No window runs the old build any more: its files go once the replaced page has closed.
    await expect.poll(() => buildCaches(page), { timeout: 10_000 }).toBe(1);
  } finally {
    release.close();
  }
});

test("files opened with the installed app open in the editor", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium browsers open files with installed web apps (File Handling API).");
  await page.addInitScript(() => {
    const canvas = new OffscreenCanvas(3, 2);
    canvas.getContext("2d")!.fillRect(0, 0, 1, 1);
    const file = canvas.convertToBlob({ type: "image/png" }).then((blob) => new File([blob], "tiny-sprite.png", { type: "image/png" }));
    // Chromium has its own (read-only) launchQueue: replace it with one that delivers a file.
    Object.defineProperty(window, "launchQueue", {
      configurable: true,
      value: { setConsumer: (consumer: (params: object) => void) => consumer({ files: [{ name: "tiny-sprite.png", getFile: () => file }] }) },
    });
  });
  await page.goto(APP);
  await ready(page);
  await expect.poll(() => page.evaluate(() => {
    const info = (document.querySelector("pixiful-editor") as unknown as { info: { width: number; height: number; title: string } | null }).info;
    return info && `${info.width}x${info.height} ${info.title}`;
  })).toBe("3x2 tiny-sprite");
});

for (const name of ["Opened-project.pixiful", "Older-project.pxproj"]) {
  test(`a ${name.slice(name.lastIndexOf("."))} project opened with the installed app opens, and Save writes back to it`, async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "Only Chromium browsers open files with installed web apps (File Handling API).");
    const project = readFileSync(resolve(import.meta.dirname, "../fixtures/project/v1-before-codec.pxproj"), "utf8");
    await page.addInitScript(({ name, project }) => {
      const w = window as unknown as { pickerCalls: number; written: string[] };
      w.pickerCalls = 0;
      w.written = [];
      Object.defineProperty(window, "showSaveFilePicker", { value: async () => void w.pickerCalls++ });
      const handle = {
        name,
        getFile: async () => new File([project], name),
        createWritable: async () => ({ write: async (b: Blob) => void w.written.push(await b.text()), close: async () => {} }),
      };
      Object.defineProperty(window, "launchQueue", {
        configurable: true,
        value: { setConsumer: (consumer: (params: object) => void) => consumer({ files: [handle] }) },
      });
    }, { name, project });
    await page.goto(APP);
    await ready(page);
    const title = name.slice(0, name.lastIndexOf("."));
    await expect.poll(() => page.evaluate(() => {
      const info = (document.querySelector("pixiful-editor") as unknown as { info: { width: number; height: number; title: string } | null }).info;
      return info && `${info.width}x${info.height} ${info.title}`;
    })).toBe(`13x7 ${title}`);
    await click(page, 1, 1);
    await page.keyboard.press("Control+s");
    await expect.poll(() => page.evaluate(() => (window as unknown as { written: string[] }).written.length)).toBe(1);
    const { pickerCalls, written } = await page.evaluate(() => {
      const w = window as unknown as { pickerCalls: number; written: string[] };
      return { pickerCalls: w.pickerCalls, written: w.written };
    });
    // The opened file is the save target: no picker, and the project format is written into it.
    expect(pickerCalls).toBe(0);
    expect(JSON.parse(written[0]!).format).toBe("pixel-editor-project");
  });
}

test("installed-app file launches guard dirty work and bind Save to the winning file", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium browsers open files with installed web apps (File Handling API).");
  const project = readFileSync(resolve(import.meta.dirname, "../fixtures/project/v1-before-codec.pxproj"), "utf8");
  type Launches = {
    launch(name: string, hold?: boolean): void;
    release(name: string): void;
    finished(name: string): Promise<void>;
    writes: string[];
  };
  await page.addInitScript((project) => {
    const w = window as unknown as Launches;
    const reads = new Map<string, () => void>();
    const completed = new Map<string, Promise<void>>();
    w.writes = [];
    Object.defineProperty(window, "showSaveFilePicker", { value: async () => { throw new Error("Unexpected picker"); } });
    Object.defineProperty(window, "launchQueue", {
      configurable: true,
      value: { setConsumer: (consume: (params: object) => Promise<void>) => {
        w.launch = (name, hold = false) => {
          const file = new File([project], name + ".pixiful");
          const read = hold ? new Promise<File>((resolve) => reads.set(name, () => resolve(file))) : Promise.resolve(file);
          completed.set(name, consume({ files: [{
            name: file.name,
            getFile: () => read,
            createWritable: async () => ({ write: async () => { w.writes.push(name); }, close: async () => {} }),
          }] }));
        };
        w.release = (name) => reads.get(name)!();
        w.finished = (name) => completed.get(name)!;
      } },
    });
  }, project);
  await page.goto(APP);
  await ready(page);
  const launch = (name: string, hold = false) => page.evaluate(({ name, hold }) =>
    (window as unknown as Launches).launch(name, hold), { name, hold });
  const finished = (name: string) => page.evaluate((name) => (window as unknown as Launches).finished(name), name);
  const saveTargets = () => page.evaluate(() => (window as unknown as Launches).writes);
  const dialog = shadow(page).getByRole("dialog", { name: "Open another drawing?" });

  await launch("First");
  await finished("First");
  await expect(page).toHaveTitle("First · Pixiful");
  await click(page, 1, 1);
  const before = await pixelAt(page, 1, 1);
  await expect(page).toHaveTitle("• First · Pixiful");
  await launch("Canceled");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Keep editing" }).click();
  await finished("Canceled");
  await expect(page).toHaveTitle("• First · Pixiful");
  expect(await pixelAt(page, 1, 1)).toEqual(before);
  await shadow(page).locator(".stage canvas").focus();
  await page.keyboard.press("Control+s");
  await expect.poll(saveTargets).toEqual(["First"]);
  await expect(page).toHaveTitle("First · Pixiful");

  await launch("Slow", true);
  await launch("Winner");
  await finished("Winner");
  await page.evaluate(() => (window as unknown as Launches).release("Slow"));
  await finished("Slow");
  await expect(page).toHaveTitle("Winner · Pixiful");
  await click(page, 1, 1);
  await expect(page).toHaveTitle("• Winner · Pixiful");
  await page.keyboard.press("Control+s");
  await expect.poll(saveTargets).toEqual(["First", "Winner"]);
  await expect(page).toHaveTitle("Winner · Pixiful");
  await click(page, 4, 4);
  await expect(page).toHaveTitle("• Winner · Pixiful");
  await launch("Confirmed");
  await dialog.getByRole("button", { name: "Open file", exact: true }).click();
  await finished("Confirmed");
  await expect(page).toHaveTitle("Confirmed · Pixiful");
  await click(page, 1, 1);
  await page.keyboard.press("Control+s");
  await expect.poll(saveTargets).toEqual(["First", "Winner", "Confirmed"]);
});

test("an installed-app launch received during an update backup waits for the current drawing", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Only Chromium browsers open files with installed web apps (File Handling API).");
  type PendingLaunch = {
    launch: () => Promise<void>;
    backupStarted: boolean;
    finishBackup: () => void;
  };
  await page.addInitScript(() => {
    const w = window as unknown as PendingLaunch;
    Object.defineProperty(window, "launchQueue", {
      configurable: true,
      value: { setConsumer: (consume: (params: object) => Promise<void>) => {
        w.launch = () => consume({ files: [{
          name: "arrived.png",
          getFile: async () => {
            const canvas = new OffscreenCanvas(3, 2);
            canvas.getContext("2d")!.fillRect(0, 0, 1, 1);
            return new File([await canvas.convertToBlob()], "arrived.png", { type: "image/png" });
          },
        }] });
      } },
    });
  });
  const release = releaseServer(makeBuild("a", "1.0.0"));
  try {
    await waitForControl(page, await release.url());
    await click(page, 1, 1);
    await expect.poll(() => recovered(page)).toBe(true);
    await page.evaluate(() => {
      const w = window as unknown as PendingLaunch;
      const el = document.querySelector("pixiful-editor") as unknown as { getProject(): Promise<Blob> };
      const getProject = el.getProject.bind(el);
      el.getProject = async () => {
        w.backupStarted = true;
        await new Promise<void>((resolve) => { w.finishBackup = resolve; });
        el.getProject = getProject;
        return getProject();
      };
    });
    release.deploy(makeBuild("b", "1.0.1"));
    expect(await findUpdate(page)).toBe("activated");
    await page.getByRole("button", { name: "Update now" }).click();
    await page.waitForFunction(() => (window as unknown as PendingLaunch).backupStarted);
    await page.evaluate(() => (window as unknown as PendingLaunch).launch());
    await expect(page).toHaveTitle("• Untitled · Pixiful");
    await page.evaluate(() => (window as unknown as PendingLaunch).finishBackup());
    const dialog = shadow(page).getByRole("dialog", { name: "Open another drawing?" });
    await dialog.getByRole("button", { name: "Open file", exact: true }).click();
    await expect(page).toHaveTitle("arrived · Pixiful");
    expect(await buildOf(page)).toBe("a");
  } finally {
    release.close();
  }
});

test("a hidden blank tab updates without leaving a backup a closed tab could orphan", async ({ page }) => {
  test.setTimeout(60_000);
  const release = releaseServer(makeBuild("a", "1.0.0"));
  try {
    const url = await release.url();
    await waitForControl(page, url);
    await page.waitForTimeout(10_500); // past QUIET_UPDATE_MS: the update now waits for a hidden tab
    release.deploy(makeBuild("b", "1.0.1"));
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
    await expect(page.locator("#update-notice")).toBeVisible();
    // Count every record the update writes, then hide the untouched tab to start a quiet update.
    await page.evaluate(() => {
      const add = IDBObjectStore.prototype.add;
      const put = IDBObjectStore.prototype.put;
      const count = (store: IDBObjectStore) => {
        if (store.name === "heads") sessionStorage.setItem("test-head-writes", String(Number(sessionStorage.getItem("test-head-writes")) + 1));
      };
      IDBObjectStore.prototype.add = function (this: IDBObjectStore, ...args: Parameters<typeof add>) { count(this); return add.apply(this, args); };
      IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<typeof put>) { count(this); return put.apply(this, args); };
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(page.locator("body")).toHaveAttribute("data-build", "b");
    await ready(page);
    expect(await page.evaluate(() => sessionStorage.getItem("test-head-writes"))).toBeNull();
    await page.waitForTimeout(500);
    expect(await recoveryDrafts(page)).toEqual([]);
    await expect(shadow(page).locator(".recovery-notice")).toBeHidden();
    await expect(shadow(page).locator(".doc-btn .recovery-badge")).toBeHidden();
  } finally {
    release.close();
  }
});
