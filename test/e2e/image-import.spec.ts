import { expect, test, type Page } from "@playwright/test";
import { click, docToClient, expectNoErrors, openApp, pixelAt, recoveryDrafts, shadow } from "./helpers.js";
import { encodePng } from "../live/node-codec.js";
import { PixelDocument, projectToBlob } from "../../src/core/index.js";
import type { Editor } from "../../src/editor/editor.js";
import type { PixelEditorElement } from "../../src/element.js";

// WebKit routes requests that bypass the app's service worker. These tests control
// Discord responses at the network boundary and use IndexedDB independently of the PWA.
test.use({ serviceWorkers: "block" });

function png(width: number, height: number, color = [241, 23, 97, 255], landmark?: number[]): Blob {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(color, i);
  if (landmark) for (let y = 14; y < 22; y++) for (let x = 14; x < 22; x++) data.set(landmark, (y * width + x) * 4);
  return encodePng({ width, height, data });
}

async function transfer(page: Page, kind: "drop" | "paste", options: {
  files?: Array<{ name: string; bytes: Blob; type?: string }>;
  data?: Record<string, string>;
  target?: string;
}): Promise<boolean> {
  const { files = [], data = {}, target = ".stage canvas" } = options;
  const payloads = await Promise.all(files.map(async ({ name, bytes, type }) =>
    ({ name, base64: Buffer.from(await bytes.arrayBuffer()).toString("base64"), type })));
  return page.evaluate(({ kind, files, data, target }) => {
    const node = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(target)!;
    const payload = new DataTransfer();
    for (const file of files) payload.items.add(new File([Uint8Array.from(atob(file.base64), (char) => char.charCodeAt(0))], file.name, { type: file.type }));
    for (const [type, value] of Object.entries(data)) payload.setData(type, value);
    const event = kind === "drop"
      ? new DragEvent("drop", { dataTransfer: payload, bubbles: true, cancelable: true, composed: true })
      : new ClipboardEvent("paste", { clipboardData: payload, bubbles: true, cancelable: true, composed: true });
    // Firefox strips file entries from a script-constructed ClipboardEvent's transfer.
    if (event instanceof ClipboardEvent && !event.clipboardData?.files.length) {
      Object.defineProperty(event, "clipboardData", { value: payload });
    }
    node.dispatchEvent(event);
    return event.defaultPrevented;
  }, { kind, target, data, files: payloads });
}

const canvas = (page: Page) => shadow(page).locator(".stage canvas");
const dialog = (page: Page) => shadow(page).getByRole("dialog");

test("opening ImageData keeps caller memory independent of the drawing", async ({ page }) => {
  await openApp(page);
  const pixels = await page.evaluate(async () => {
    const host = document.querySelector<PixelEditorElement>("pixiful-editor")!;
    const input = new ImageData(new Uint8ClampedArray([123, 34, 56, 255, 29, 88, 75, 128]), 2, 1);
    await host.open(input);
    input.data.fill(0);
    const ed = (host as unknown as { ws: { editor: Editor } }).ws.editor;
    return [...ed.doc.readRect(ed.activeLayerId, ed.activeFrameId, { x: 0, y: 0, w: 2, h: 1 }, { committed: true })];
  });
  expect(pixels).toEqual([123, 34, 56, 255, 29, 88, 75, 128]);
});

test("clipboard pixels fill the starter drawing at their exact size and restore after reload", async ({ page }) => {
  await openApp(page);
  expect(await transfer(page, "paste", { files: [{ name: "image.png", type: "image/png", bytes: png(47, 12) }] })).toBe(true);
  await expect(canvas(page)).toHaveAttribute("aria-label", /47.*12/);
  expect(await pixelAt(page, 46, 11)).toEqual([241, 23, 97, 255]);
  await expect(page).toHaveTitle(/•/);
  await expect.poll(async () => (await recoveryDrafts(page)).length).toBe(1);
  await page.reload();
  await expect(canvas(page)).toHaveAttribute("aria-label", /47.*12/);
  expect(await pixelAt(page, 46, 11)).toEqual([241, 23, 97, 255]);
});

test("a coalesced drag on a large imported image previews the latest position once and undoes cleanly", async ({ page }) => {
  const { errors } = await openApp(page);
  const color: [number, number, number, number] = [241, 23, 97, 255];
  const landmark = [19, 204, 80, 255];
  expect(await transfer(page, "paste", { files: [{ name: "wide.png", type: "image/png", bytes: png(2000, 477, color, landmark) }] })).toBe(true);
  await expect(canvas(page)).toHaveAttribute("aria-label", /2000.*477/);
  const renderer = process.env.PE_RENDERER;
  if (renderer === "webgl2" || renderer === "webgpu") {
    await expect(shadow(page).locator(".stage")).toHaveAttribute("data-renderer", renderer);
  }
  await shadow(page).locator("button[data-tool=move]").click();
  const from = await docToClient(page, 900, 200);
  const to = await docToClient(page, 972, 224);
  const result = await page.evaluate(async ({ from, to }) => {
    const host = document.querySelector("pixiful-editor")! as Element & { ws: { editor: Editor } };
    const ed = host.ws.editor;
    const target = host.shadowRoot!.querySelector<HTMLCanvasElement>(".stage canvas")!;
    // Synthetic pointers are not registered with the browser's capture machinery.
    target.setPointerCapture = target.releasePointerCapture = () => {};
    target.dispatchEvent(new PointerEvent("pointerdown", {
      clientX: from.x, clientY: from.y, pointerId: 1, pointerType: "mouse", isPrimary: true,
      buttons: 1, bubbles: true, cancelable: true, composed: true,
    }));
    const updates: number[] = [];
    const previous = ed.pointerMove;
    ed.pointerMove = function (input) {
      updates.push(input.x);
      previous.call(this, input);
    };
    const event = (fraction: number) => new PointerEvent("pointermove", {
      pointerId: 1, pointerType: "mouse", clientX: from.x + (to.x - from.x) * fraction,
      clientY: from.y + (to.y - from.y) * fraction, isPrimary: true, button: -1, buttons: 1,
      bubbles: true, cancelable: true, composed: true,
    });
    const parent = event(1);
    // The browser can adjust the dispatched coordinates after collecting the raw samples.
    const samples = Array.from({ length: 8 }, (_, index) => event((index + 1) / 9));
    Object.defineProperty(parent, "getCoalescedEvents", { value: () => samples });
    try {
      target.dispatchEvent(parent);
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const [panX, panY, zoom] = target.dataset.view!.split(",").map(Number) as [number, number, number];
      const read = (target as unknown as Record<symbol, (x: number, y: number, w: number, h: number, presented: boolean) => Uint8ClampedArray | Promise<Uint8ClampedArray>>)[Symbol.for("pixiful.readScreen")]!;
      const screen = async (x: number, y: number) => [...await read(Math.floor(panX + (x + 0.5) * zoom), Math.floor(panY + (y + 0.5) * zoom), 1, 1, true)];
      const presented = await screen(90, 42);
      const exposed = await screen(12, 42);
      target.dispatchEvent(new PointerEvent("pointerup", {
        clientX: to.x, clientY: to.y, pointerId: 1, pointerType: "mouse", isPrimary: true,
        bubbles: true, cancelable: true, composed: true,
      }));
      return { count: updates.length, x: ed.floating?.x, y: ed.floating?.y, presented, exposed };
    } finally {
      ed.pointerMove = previous;
    }
  }, { from, to });
  expect(result).toMatchObject({ count: 1, x: 72, y: 24, presented: landmark });
  expect(result.exposed).not.toEqual(color);
  await canvas(page).focus();
  await page.keyboard.press("Enter");
  expect(await pixelAt(page, 0, 0)).toEqual([0, 0, 0, 0]);
  expect(await pixelAt(page, 72, 24)).toEqual(color);
  await page.keyboard.press("Control+z");
  expect(await pixelAt(page, 0, 0)).toEqual(color);
  await expectNoErrors(errors);
});

test("a captured mouse drag moves an imported image and restores its original pixels on undo", async ({ page }) => {
  const { errors } = await openApp(page);
  const base = [241, 23, 97, 255];
  const landmark = [19, 204, 80, 255];
  await transfer(page, "paste", { files: [{ name: "wide.png", type: "image/png", bytes: png(2000, 477, base, landmark) }] });
  await expect(canvas(page)).toHaveAttribute("aria-label", /2000.*477/);
  await shadow(page).locator("button[data-tool=move]").click();
  const from = await docToClient(page, 900, 200);
  const to = await docToClient(page, 1000, 230);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  await canvas(page).press("Enter");
  expect(await pixelAt(page, 0, 0)).toEqual([0, 0, 0, 0]);
  expect(await pixelAt(page, 117, 47)).toEqual(landmark);
  await canvas(page).press("Control+z");
  expect(await pixelAt(page, 0, 0)).toEqual(base);
  expect(await pixelAt(page, 17, 17)).toEqual(landmark);
  await expectNoErrors(errors);
});

test("an untyped image file pastes as movable pixels on existing work", async ({ page }) => {
  await openApp(page);
  await click(page, 1, 1);
  const original = await pixelAt(page, 1, 1);
  expect(await transfer(page, "paste", { files: [{ name: "sprite.png", bytes: png(4, 4) }] })).toBe(true);
  await expect(shadow(page).locator("button[data-tool=move]")).toHaveAttribute("aria-pressed", "true");
  await canvas(page).focus();
  await page.keyboard.press("Escape");
  expect(await pixelAt(page, 14, 14)).toEqual([0, 0, 0, 0]);
  await shadow(page).locator("button[data-tool=pencil]").click();
  await transfer(page, "paste", { files: [{ name: "sprite.png", bytes: png(4, 4) }] });
  await expect(shadow(page).locator("button[data-tool=move]")).toHaveAttribute("aria-pressed", "true");
  await canvas(page).focus();
  await page.keyboard.press("Enter");
  expect(await pixelAt(page, 14, 14)).toEqual([241, 23, 97, 255]);
  expect(await pixelAt(page, 1, 1)).toEqual(original);
});

test("page hide leaves a floating paste editable and confirmed New checkpoints its pixels", async ({ page }) => {
  await openApp(page);
  const editor = shadow(page);
  const newDrawing = async (size: string) => {
    await editor.locator(".doc-btn").click();
    await editor.getByRole("menuitem", { name: "New…", exact: true }).click();
    await dialog(page).getByRole("button", { name: size, exact: true }).click();
    await dialog(page).getByRole("button", { name: "Create", exact: true }).click();
    await expect(dialog(page)).toHaveCount(0);
  };
  await newDrawing("16 × 16");
  await transfer(page, "paste", { files: [{ name: "pixel.png", bytes: png(1, 1) }] });
  await expect(editor.locator("button[data-tool=move]")).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveTitle(/• Untitled/);
  const hidden = await editor.evaluate(async (element) => {
    const host = element as unknown as Pick<import("../../src/element.js").PixelEditorElement, "getProject"> & { ws: { editor: Editor } };
    const read = host.getProject;
    let captures = 0;
    host.getProject = function () { captures++; return read.call(this); };
    try {
      window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
      await Promise.resolve(); // The flush's write microtask has sampled the dirty state.
    } finally { host.getProject = read; }
    const floating = host.ws.editor.floating;
    return { captures, position: floating && [floating.x, floating.y] as const };
  });
  expect(hidden.captures).toBe(0);
  expect(await recoveryDrafts(page)).toHaveLength(0);
  expect(hidden.position).not.toBeNull();

  await newDrawing("32 × 32");
  await expect(canvas(page)).toHaveAttribute("aria-label", /32.*32/);
  await expect.poll(() => recoveryDrafts(page)).toMatchObject([{ width: 16, height: 16, needsFileSave: true }]);
  await editor.locator(".doc-btn").click();
  await editor.getByRole("menuitem", { name: "Recover work…" }).click();
  await dialog(page).getByRole("button", { name: "Recover", exact: true }).click();
  await expect(canvas(page)).toHaveAttribute("aria-label", /16.*16/);
  const [x, y] = hidden.position!;
  expect(await pixelAt(page, x, y)).toEqual([241, 23, 97, 255]);
});

test("oversized paste on a deliberate canvas requires a new drawing or cancellation", async ({ page }) => {
  await openApp(page);
  await click(page, 1, 1);
  const original = await pixelAt(page, 1, 1);
  const files = [{ name: "large.png", type: "image/png", bytes: png(65, 37) }];
  await transfer(page, "paste", { files });
  await expect(dialog(page)).toContainText(/larger than this canvas/);
  await expect(dialog(page)).toContainText(/closes this one/);
  await expect(dialog(page).getByRole("button", { name: "Place in drawing" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  expect(await pixelAt(page, 1, 1)).toEqual(original);
  await transfer(page, "paste", { files });
  await dialog(page).getByRole("button", { name: "Open as new drawing" }).click();
  await expect(canvas(page)).toHaveAttribute("aria-label", /65.*37/);
  await expect(page).toHaveTitle(/• large/);
  expect(await pixelAt(page, 64, 36)).toEqual([241, 23, 97, 255]);
});

for (const kind of ["drop", "paste"] as const) {
  test(`an oversized ${kind} opens at full size on a freshly created blank drawing`, async ({ page }) => {
    await openApp(page);
    await shadow(page).locator(".doc-btn").click();
    await shadow(page).getByRole("menuitem", { name: "New…", exact: true }).click();
    await dialog(page).getByRole("button", { name: "Create", exact: true }).click();
    await expect(dialog(page)).toHaveCount(0);
    const files = [{ name: "wide.png", bytes: png(72, 8) }];
    await transfer(page, kind, { files });
    await expect(canvas(page)).toHaveAttribute("aria-label", /72.*8/);
    await expect(dialog(page)).toHaveCount(0);
    expect(await pixelAt(page, 71, 7)).toEqual([241, 23, 97, 255]);
  });
}

test("undoing to a blank canvas still asks before replacing the drawing", async ({ page }) => {
  await openApp(page);
  await click(page, 1, 1);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page).toHaveTitle("Untitled · Pixiful");
  await transfer(page, "drop", { files: [{ name: "wide.png", bytes: png(72, 8) }] });
  await expect(dialog(page)).toContainText("Opening a new drawing closes this one.");
  await dialog(page).getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(canvas(page)).toHaveAttribute("aria-label", /32.*32/);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  expect((await pixelAt(page, 1, 1))[3]).toBe(255);
});

test("a multi-file drop on editor chrome lets the user choose and place one image", async ({ page }) => {
  await openApp(page);
  await click(page, 1, 1);
  const original = await pixelAt(page, 1, 1);
  expect(await transfer(page, "drop", { target: ".doc-btn", files: [
    { name: "first.png", bytes: png(4, 4, [21, 98, 180, 255]) },
    { name: "second.png", bytes: png(4, 4) },
  ] })).toBe(true);
  await dialog(page).getByRole("combobox").selectOption({ label: "second.png" });
  await dialog(page).getByRole("button", { name: "Continue" }).click();
  await dialog(page).getByRole("button", { name: "Place in drawing" }).click();
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await pixelAt(page, 14, 14)).toEqual([241, 23, 97, 255]);
  expect(await pixelAt(page, 1, 1)).toEqual(original);
});

test("a copied project file uses the normal open confirmation", async ({ page }) => {
  await openApp(page);
  await click(page, 1, 1);
  const doc = new PixelDocument({ width: 17, height: 9 });
  doc.addLayer("Imported layer");
  const files = [{ name: "sprite.pixiful", bytes: await projectToBlob(doc) }];
  await transfer(page, "paste", { files });
  await expect(dialog(page)).toContainText("Open another drawing?");
  await dialog(page).getByRole("button", { name: "Keep editing" }).click();
  await expect(canvas(page)).toHaveAttribute("aria-label", /32.*32/);
  await transfer(page, "paste", { files });
  await dialog(page).getByRole("button", { name: "Open file", exact: true }).click();
  await expect(canvas(page)).toHaveAttribute("aria-label", /17.*9/);
  await expect(page).toHaveTitle("sprite · Pixiful");
  const project = await page.evaluate(async () => {
    const editor = document.querySelector("pixiful-editor") as import("../../src/element.js").PixelEditorElement;
    return (await editor.getProject()).text();
  });
  expect(project).toContain("Imported layer");
});

test("a Discord HTML image uses its signed source and keeps the existing drawing when the request goes stale", async ({ page }) => {
  await openApp(page);
  const url = "https://cdn.discordapp.com/attachments/123/456/sprite.png?ex=1&is=2&hm=signature";
  const input = (original: string) => ({ data: {
    "text/html": `<a href="${original.replaceAll("&", "&amp;")}"><img src="https://media.discordapp.net/attachments/123/456/sprite.png?width=100&amp;format=webp"></a>`,
    "text/uri-list": "https://discord.com/channels/123/456",
  } });
  let release!: () => void;
  const hold = new Promise<void>((resolve) => { release = resolve; });
  await page.route("https://cdn.discordapp.com/attachments/123/456/sprite.png?*", async (route) => {
    if (route.request().url() === url) await hold;
    await route.fulfill({ headers: { "content-type": "image/png", "access-control-allow-origin": "*" }, body: Buffer.from(await png(47, 12).arrayBuffer()) });
  });
  const requested = page.waitForRequest(url);
  await transfer(page, "drop", input(url));
  const request = await requested;
  expect(await request.headerValue("referer")).toBeNull();
  await click(page, 1, 1);
  release();
  await expect(shadow(page).getByRole("status").filter({ hasText: /drawing changed during the download/ })).toBeVisible();
  await expect(canvas(page)).toHaveAttribute("aria-label", /32.*32/);
  await expect(dialog(page)).toHaveCount(0);
  // A new drop on the same drawing can still be applied.
  await transfer(page, "drop", input(url.replace("hm=signature", "hm=second")));
  await dialog(page).getByRole("button", { name: "Open as new drawing" }).click();
  await expect(canvas(page)).toHaveAttribute("aria-label", /47.*12/);
  expect(await pixelAt(page, 46, 11)).toEqual([241, 23, 97, 255]);
});

test("a fixed host accepts image drops into its cel and keeps its session", async ({ page }) => {
  await openApp(page);
  const id = await page.evaluate(async () => {
    const editor = document.querySelector("pixiful-editor") as import("../../src/element.js").PixelEditorElement;
    return (await editor.getController()).load({
      width: 8, height: 8, layers: [{ key: "art" }], frames: [{ key: "frame" }], policy: { preset: "fixed-structure" },
    }).sessionId;
  });
  await transfer(page, "drop", { files: [{ name: "sprite.png", bytes: png(4, 4) }] });
  await expect(shadow(page).locator("button[data-tool=move]")).toHaveAttribute("aria-pressed", "true");
  await canvas(page).focus();
  await page.keyboard.press("Enter");
  expect(await pixelAt(page, 2, 2)).toEqual([241, 23, 97, 255]);
  expect(await page.evaluate(async () => {
    const editor = document.querySelector("pixiful-editor") as import("../../src/element.js").PixelEditorElement;
    return (await editor.getController()).getState().sessionId;
  })).toBe(id);
});

test("an expired Discord attachment leaves the canvas intact and offers a file fallback", async ({ page }) => {
  await openApp(page);
  const url = "https://media.discordapp.net/attachments/123/456/expired.png?ex=1&is=2&hm=expired";
  await page.route(url, (route) => route.fulfill({ status: 403, headers: { "access-control-allow-origin": "*" } }));
  await transfer(page, "drop", { data: { DownloadURL: `image/png:expired.png:${url}` } });
  await expect(shadow(page).getByRole("status").filter({ hasText: /Save it to your device and drop the file here/ })).toBeVisible();
  await expect(canvas(page)).toHaveAttribute("aria-label", /32.*32/);
  await expect(dialog(page)).toHaveCount(0);
});
