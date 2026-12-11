/**
 * Pictures attached to Generate (docs/research/ai/ux-decision.md, "Attached pictures"): pasted into
 * the focused prompt (a paste elsewhere still goes to the canvas), dropped on the bar, or picked
 * from ▾ › Attach picture…; dimmed with the reason where the model or request can't use them, and
 * the Same color (Wand) selection as Generate's area. Every provider request is mocked (ai-helpers.ts).
 */
import { expect, test, type Page } from "@playwright/test";
import { defaultReply, flat, mockProviders, pngBase64, prompt, setUpKey, setupDialog, type Seen } from "./ai-helpers.js";
import { click, docToClient, drawLine, openApp, screenAt, shadow } from "./helpers.js";
import { createPixelLabProvider } from "../../src/ai/providers/pixellab.js";
import type { AiModelInfo } from "../../src/ai/types.js";
import { decodePng } from "../live/node-codec.js";

test.use({ serviceWorkers: "block" });
test.skip(({ browserName }) => browserName !== "chromium", "mocked network flows run once");

const KEY = "pl-test-KEYMARKER-1234";
/** The tiers as the provider names them (never literals: names may change). */
const TIERS = createPixelLabProvider(KEY).models({ signal: new AbortController().signal, fetch }) as readonly AiModelInfo[];
const [FAST, BETTER, BEST] = TIERS.map((m) => m.label) as [string, string, string];
const EDIT_NOTE = TIERS[0]!.attachments!.note!;
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A 16 × 16 green picture: scaled up whole to 64 px before it is sent. */
const GREEN = pngBase64(16, 16, () => [0x30, 0xc0, 0x60, 255]);

async function start(page: Page): Promise<Seen[]> {
  const seen = await mockProviders(page, defaultReply);
  await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
  await openApp(page);
  await setUpKey(page, "PixelLab", KEY);
  return seen;
}

const ed = (page: Page) => shadow(page);
const tokens = (page: Page) => ed(page).locator(".ai-bar .ai-pic");
const options = (page: Page) => ed(page).getByRole("button", { name: "Tool options" }).first();

/** Fires a paste (or a drop) carrying `n` copies of the picture at `selector` inside the editor. */
async function fire(page: Page, type: "paste" | "drop", selector: string, n = 1): Promise<void> {
  await ed(page).locator(selector).first().evaluate((el, [kind, b64, count]) => {
    const dt = new DataTransfer();
    const bytes = Uint8Array.from(atob(b64 as string), (c) => c.charCodeAt(0));
    for (let i = 0; i < (count as number); i++) dt.items.add(new File([bytes], `p${i}.png`, { type: "image/png" }));
    if (kind === "paste") el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true, composed: true }));
    else {
      el.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, bubbles: true, cancelable: true, composed: true }));
      el.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true, composed: true }));
    }
  }, [type, GREEN, n] as const);
}

async function pickTier(page: Page, name: string): Promise<void> {
  await options(page).click();
  await ed(page).getByRole("radio", { name, exact: true }).click();
  await page.keyboard.press("Escape");
}

/** The stage canvas's pixel over document pixel (x, y), as drawn. */
async function shown(page: Page, x: number, y: number): Promise<number[]> {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  // As the page composites it, whatever the render backend (the vector layer over a GPU canvas).
  return screenAt(page, x, y);
}

const lastPost = (seen: Seen[]) => [...seen].reverse().find((s) => s.method === "POST")!;
const notice = (page: Page) => ed(page).locator(".ai-float-text");
const useAs = (page: Page, n: number) => ed(page).getByRole("combobox", { name: `Use picture ${n} as` });

/** The tier the popover shows as chosen (the one that runs). */
async function chosen(page: Page): Promise<string> {
  await options(page).click();
  const label = await ed(page).locator('[data-choice="model"] [role=radio][aria-checked="true"]').getAttribute("aria-label");
  await page.keyboard.press("Escape");
  return label ?? "";
}

async function send(page: Page, seen: Seen[], words: string): Promise<{ path: string; body: Record<string, any> }> {
  const before = seen.length;
  await prompt(page).fill(words);
  await prompt(page).press("Enter");
  await expect.poll(() => seen.slice(before).some((s) => s.method === "POST" && !s.path.endsWith("/balance"))).toBe(true);
  const post = lastPost(seen);
  await expect(ed(page).getByRole("button", { name: "Discard" })).toBeVisible();
  await ed(page).getByRole("button", { name: "Discard" }).click();
  return { path: post.path, body: JSON.parse(post.body) };
}

test.describe("Generate: attached pictures", () => {
  test("a picture pasted into the focused prompt is attached; pasted on the canvas it is placed as today", async ({ page }) => {
    await start(page);
    await prompt(page).focus();
    await fire(page, "paste", ".ai-prompt");
    await expect(tokens(page)).toHaveCount(1);
    await expect(tokens(page).locator(".ai-pic-img")).toHaveAttribute("aria-label", /^Picture 1, 64 × 64/);
    // The same paste with the canvas focused goes to the drawing, not the bar.
    await ed(page).locator(".stage canvas").focus();
    await fire(page, "paste", ".stage canvas");
    await expect(tokens(page)).toHaveCount(1);
    await expect.poll(() => shown(page, 2, 2)).toEqual([0x30, 0xc0, 0x60, 255]);
  });

  test("a Discord link dropped on Generate stays out of the canvas", async ({ page }) => {
    await start(page);
    const accepted = await ed(page).locator(".ai-bar").evaluate((bar) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.setData("text/uri-list", "https://cdn.discordapp.com/attachments/1/2/attachment.png");
      const over = new DragEvent("dragover", { dataTransfer, bubbles: true, cancelable: true });
      bar.dispatchEvent(over);
      const drop = new DragEvent("drop", { dataTransfer, bubbles: true, cancelable: true });
      bar.dispatchEvent(drop);
      return { over: over.defaultPrevented, drop: drop.defaultPrevented };
    });
    expect(accepted).toEqual({ over: true, drop: true });
    await expect(tokens(page)).toHaveCount(0);
    await expect(ed(page).getByRole("dialog")).toHaveCount(0);
  });

  test("one picture stays on the middle tier, sent as its look", async ({ page }) => {
    const seen = await start(page);
    await pickTier(page, BETTER);
    await fire(page, "drop", ".ai-bar");
    await expect(tokens(page)).toHaveCount(1);
    await expect(useAs(page, 1)).toHaveValue("look");
    await expect(notice(page)).toHaveCount(0);
    expect(await chosen(page)).toBe(BETTER);
    const { path, body } = await send(page, seen, "a knight");
    expect(path).toBe("api.pixellab.ai/v2/create-image-pro-flash");
    expect(body.style_image).toMatchObject({ image: { type: "base64" }, usage_description: expect.any(String) });
  });

  test("two content pictures switch up with one notice; removing them restores the chosen tier", async ({ page }) => {
    const seen = await start(page);
    await pickTier(page, BETTER);
    await fire(page, "drop", ".ai-bar", 2);
    await useAs(page, 1).selectOption("content");
    await useAs(page, 2).selectOption("content");
    await expect(notice(page)).toHaveText(`Switched to ${BEST} to use 2 pictures.`);
    await expect(ed(page).locator(".ai-float").getByRole("button", { name: "Undo" })).toBeVisible();
    expect(await chosen(page)).toBe(BEST);
    // The tier that can't use them says why in its tip, and stays pickable.
    await options(page).click();
    await expect(ed(page).getByRole("radio", { name: BETTER, exact: true })).not.toHaveAttribute("aria-disabled", "true");
    await expect(ed(page).getByRole("radio", { name: BETTER, exact: true })).toHaveAttribute("data-tip", /uses 1 picture as a look/);
    await page.keyboard.press("Escape");
    await expect(tokens(page).locator(".ai-pic-off")).toHaveCount(0);
    const { path, body } = await send(page, seen, "a knight");
    expect(path).toBe("api.pixellab.ai/v2/generate-image-v2");
    expect(body.reference_images).toHaveLength(2);
    expect(body.style_image).toBeUndefined();
    await ed(page).getByRole("button", { name: "Remove picture 1" }).click();
    await ed(page).getByRole("button", { name: "Remove picture 1" }).click();
    await expect(tokens(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
    expect(await chosen(page)).toBe(BETTER);
  });

  test("a tier picked by hand with pictures attached is the choice: no switch, the pictures it can't use dim", async ({ page }) => {
    const seen = await start(page);
    await pickTier(page, BETTER);
    await fire(page, "drop", ".ai-bar", 2);
    await useAs(page, 2).selectOption("content");
    await expect(notice(page)).toHaveText(`Switched to ${BEST} to use 2 pictures.`);
    await pickTier(page, BETTER);
    await expect(notice(page)).toHaveCount(0);
    expect(await chosen(page)).toBe(BETTER);
    await expect(tokens(page).nth(1).locator(".ai-pic-img")).toHaveAttribute("aria-label", /not sent: /);
    const { path } = await send(page, seen, "a knight");
    expect(path).toBe("api.pixellab.ai/v2/create-image-pro-flash");
    // Pictures changed: matched again.
    await ed(page).getByRole("button", { name: "Remove picture 1" }).click();
    await expect(notice(page)).toHaveText(`Switched to ${BEST} to use 1 picture.`);
  });

  test("while switched up, the price shown and Try again are the tier that runs", async ({ page }) => {
    const seen = await start(page);
    await pickTier(page, BETTER);
    await fire(page, "drop", ".ai-bar");
    await useAs(page, 1).selectOption("content");
    await expect(notice(page)).toHaveText(`Switched to ${BEST} to use 1 picture.`);
    // The bar's price is the switched-to tier's, as the picker shows it.
    const fee = (await ed(page).locator(".ai-fee").first().evaluate((el) => el.firstChild?.textContent ?? ""))!;
    expect(fee).toMatch(/\d/);
    await options(page).click();
    await expect(ed(page).getByRole("radio", { name: BEST, exact: true })).toHaveAttribute("data-tip", new RegExp(esc(fee)));
    await page.keyboard.press("Escape");
    await prompt(page).fill("a knight");
    await prompt(page).press("Enter");
    await expect.poll(() => lastPost(seen)?.path).toBe("api.pixellab.ai/v2/generate-image-v2");
    const before = seen.filter((s) => s.method === "POST").length;
    await ed(page).getByRole("button", { name: "Try again" }).click();
    await expect.poll(() => seen.filter((s) => s.method === "POST").length).toBeGreaterThan(before);
    expect(lastPost(seen).path).toBe("api.pixellab.ai/v2/generate-image-v2");
  });

  test("Undo keeps the chosen tier and dims the pictures it can't use", async ({ page }) => {
    const seen = await start(page);
    await pickTier(page, BETTER);
    await fire(page, "drop", ".ai-bar");
    await useAs(page, 1).selectOption("content");
    await expect(notice(page)).toHaveText(`Switched to ${BEST} to use 1 picture.`);
    await ed(page).locator(".ai-float").getByRole("button", { name: "Undo" }).click();
    await expect(notice(page)).toHaveCount(0);
    expect(await chosen(page)).toBe(BETTER);
    await expect(tokens(page).locator(".ai-pic-img")).toHaveAttribute("aria-label", new RegExp(`not sent: ${esc(BETTER)} uses 1 picture as a look\\.$`));
    const { path, body } = await send(page, seen, "a knight");
    expect(path).toBe("api.pixellab.ai/v2/create-image-pro-flash");
    expect(body.style_image).toBeUndefined();
    // A changed picture is matched again.
    await useAs(page, 1).selectOption("look");
    await expect(tokens(page).locator(".ai-pic-off")).toHaveCount(0);
  });

  test("the cheapest tier switches up for a look; too many looks dim the extra with the cap", async ({ page }) => {
    await start(page);
    await pickTier(page, FAST);
    await fire(page, "drop", ".ai-bar");
    await expect(notice(page)).toHaveText(`Switched to ${BETTER} to use 1 picture.`);
    await fire(page, "drop", ".ai-bar");
    await expect(ed(page).locator(".ai-bar .ai-pic.ai-pic-off .ai-pic-img")).toHaveAttribute("aria-label", /^Picture 2, .*not sent: Only 1 look is used here\.$/);
    await expect(notice(page)).toHaveText(`Switched to ${BETTER} to use 1 picture.`);
  });

  test("changing art: the middle tier uses one picture with the words, or restyles with it alone; the cheapest can't (dimmed after Undo)", async ({ page }) => {
    const seen = await start(page);
    await ed(page).locator(".stage canvas").focus();
    await page.keyboard.press("b");
    await drawLine(page, [2, 2], [12, 12]);
    await page.keyboard.press("p");
    // The cheapest tier, kept with Undo: the picture dims with why and isn't sent.
    await pickTier(page, FAST);
    await prompt(page).fill("add a hat");
    await fire(page, "drop", ".ai-bar");
    await expect(notice(page)).toHaveText(`Switched to ${BETTER} to use 1 picture.`);
    await ed(page).locator(".ai-float").getByRole("button", { name: "Undo" }).click();
    await expect(ed(page).locator(".ai-bar .ai-pic.ai-pic-off .ai-pic-img")).toHaveAttribute("aria-label", new RegExp(`not sent: ${esc(EDIT_NOTE)}$`));
    const fast = await send(page, seen, "add a hat");
    expect(fast.path).toBe("api.pixellab.ai/v2/edit-image-pixen");
    expect(JSON.stringify(fast.body)).not.toMatch(/reference_image|style_image/);
    await pickTier(page, BETTER);
    // One picture: this tier uses it, no switch.
    await expect(notice(page)).toHaveCount(0);
    const edit = await send(page, seen, "add a hat");
    expect(edit.path).toBe("api.pixellab.ai/v2/edit-image-pro-flash");
    expect(edit.body).toMatchObject({ method: "reference", description: "add a hat", reference_image: { type: "base64" } });
    const restyle = await send(page, seen, "");
    expect(restyle.path).toBe("api.pixellab.ai/v2/edit-image-pro-flash");
    expect(restyle.body).toMatchObject({ method: "reference", reference_image: { type: "base64" } });
    expect(restyle.body.description).toBeUndefined();
  });

  test("▾ › Attach picture… picks one; × removes it", async ({ page }) => {
    await start(page);
    await options(page).click();
    const chooser = page.waitForEvent("filechooser");
    await ed(page).getByRole("button", { name: "Attach picture…" }).click();
    await (await chooser).setFiles({ name: "ref.png", mimeType: "image/png", buffer: Buffer.from(GREEN, "base64") });
    await expect(tokens(page)).toHaveCount(1);
    await ed(page).getByRole("button", { name: "Remove picture 1" }).click();
    await expect(tokens(page)).toHaveCount(0);
  });
});

test.describe("Generate: attached pictures on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("tokens never make the bar overflow; each control is a 44 px target", async ({ page }) => {
    await start(page);
    await pickTier(page, BEST);
    await fire(page, "drop", ".ai-bar", 4);
    await expect(tokens(page)).toHaveCount(4);
    const bar = ed(page).locator(".ai-bar").first();
    const fits = await bar.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const kids = [...el.children].filter((c) => (c as HTMLElement).offsetWidth).map((c) => c.getBoundingClientRect());
      return el.scrollWidth <= el.clientWidth + 1 && r.right <= innerWidth && kids.every((k) => k.right <= r.right + 1);
    });
    expect(fits).toBe(true);
    for (const b of await ed(page).locator(".ai-pic").first().locator("button, select").all()) {
      const box = (await b.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    await expect(ed(page).locator(".ai-go")).toBeInViewport();
  });
});

test.describe("Generate: a Same color (Wand) area", () => {
  test("W keeps Generate on; the color area clicked is the box it changes, sent with its mask", async ({ page }) => {
    const seen = await start(page);
    await ed(page).locator(".stage canvas").focus();
    await page.keyboard.press("b");
    await drawLine(page, [4, 4], [20, 4]);
    await page.keyboard.press("p");
    const rail = ed(page).locator('.rail [data-tool="generate"]');
    await ed(page).locator(".stage canvas").focus();
    await page.keyboard.press("w");
    await expect(rail).toHaveAttribute("aria-pressed", "true");
    await click(page, 10, 4);
    await expect(prompt(page)).toBeVisible();
    await prompt(page).fill("make it gold");
    await prompt(page).press("Enter");
    // The cheapest tier's box edit: its window, edited whole (core keeps only the color area).
    await expect.poll(() => lastPost(seen)?.path).toBe("api.pixellab.ai/v2/edit-image-pixen");
    expect(JSON.parse(lastPost(seen).body)).toMatchObject({ image: { type: "base64" } });
    await expect(rail).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("Generate: tiers for each request", () => {
  const radios = (page: Page) => ed(page).locator('[data-choice="model"] [role=radio]');

  test("Make it move offers two tier choices (cheapest, dearest); a press stores the cheaper tier inside, which a prompt shows again", async ({ page }) => {
    const seen = await start(page);
    await ed(page).locator(".stage canvas").focus();
    await page.keyboard.press("b");
    await drawLine(page, [2, 2], [12, 12]);
    await page.keyboard.press("p");
    await pickTier(page, FAST);
    await options(page).click();
    const more = ed(page).getByRole("button", { name: "More" });
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
    await ed(page).getByRole("radio", { name: "Make it move" }).click();
    await expect(radios(page)).toHaveText([FAST, BEST]);
    await ed(page).getByRole("radio", { name: BEST, exact: true }).click();
    await expect(ed(page).getByRole("radio", { name: BEST, exact: true })).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
    await prompt(page).fill("walking");
    await prompt(page).press("Enter");
    await expect.poll(() => lastPost(seen)?.path).toBe("api.pixellab.ai/v2/animate-pixminimax");
    await ed(page).getByRole("button", { name: "Discard" }).click();
    await ed(page).getByRole("group", { name: "Action: Make it move" }).getByRole("button", { name: "Clear" }).click();
    expect(await chosen(page)).toBe(BETTER);
    await options(page).click();
    await expect(radios(page)).toHaveText([FAST, BETTER, BEST]);
  });
});

test.describe("Generate: tiers on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

  test("each tier choice is a 44 px target", async ({ page }) => {
    await start(page);
    await options(page).click();
    // Measured once the popover has finished opening (it scales in).
    await expect.poll(() => ed(page).locator('[data-choice="model"] [role=radio]').evaluateAll((els) => Math.min(...els.map((e) => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height))))).toBeGreaterThanOrEqual(44);
  });
});

async function dragBox(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const a = await docToClient(page, ...from);
  const b = await docToClient(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}

async function line(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  await ed(page).locator(".stage canvas").focus();
  await page.keyboard.press("b");
  await drawLine(page, from, to);
  await page.keyboard.press("p");
}

test.describe("Generate: a box over nothing draws something new", () => {
  test("a box on an empty part of the layer is a create at the box, kept only inside it", async ({ page }) => {
    const seen = await start(page);
    await line(page, [2, 2], [6, 2]);
    const before = await flat(page);
    await dragBox(page, [14, 14], [21, 19]);
    await prompt(page).fill("a coin");
    await prompt(page).press("Enter");
    await expect.poll(() => lastPost(seen)?.path).toBe("api.pixellab.ai/v2/create-image-pixen");
    const body = JSON.parse(lastPost(seen).body);
    expect(body.image).toBeUndefined();
    expect(body.description).toBe("a coin");
    await ed(page).getByRole("button", { name: "Keep" }).click();
    const after = await flat(page);
    const inBox = (i: number) => {
      const x = (i / 4) % after.width, y = Math.floor(i / 4 / after.width);
      return x >= 14 && x <= 21 && y >= 14 && y <= 19;
    };
    let inside = 0;
    for (let i = 0; i < after.data.length; i += 4) {
      if (inBox(i)) inside += after.data[i + 3]! ? 1 : 0;
      else expect(after.data.slice(i, i + 4)).toEqual(before.data.slice(i, i + 4));
    }
    expect(inside).toBeGreaterThan(0);
  });

  test("one picture with words on a box of art moves Fast up to the inpaint with the picture as context; two move it to Best's redraw, the window first", async ({ page }) => {
    const seen = await start(page);
    await line(page, [2, 2], [12, 12]);
    await pickTier(page, FAST);
    await dragBox(page, [4, 4], [10, 10]);
    await fire(page, "drop", ".ai-bar");
    await prompt(page).fill("add a crown");
    await expect(notice(page)).toHaveText(`Switched to ${BETTER} to use 1 picture.`);
    // The chip says what the picture is for here, from the provider's data.
    await expect(tokens(page).locator(".ai-pic-as")).toHaveText(TIERS[1]!.attachments!.as!.kinds!.selection!);
    await prompt(page).press("Enter");
    await expect.poll(() => lastPost(seen)?.path).toBe("api.pixellab.ai/v2/inpaint-image-pro-flash");
    const inpaint = JSON.parse(lastPost(seen).body);
    expect(inpaint).toMatchObject({ mask_image: { type: "base64" }, context_image: { type: "base64" }, bounding_box: { y: 0 } });
    expect(inpaint.description).toMatch(/^add a crown\nPicture: shown on the left of the context image\.$/);
    expect(inpaint.bounding_box.x).toBeGreaterThan(0);
    // (The mocked reply leaves the box unchanged, so it is refused as empty: new words clear that.)
    await prompt(page).fill("");
    await prompt(page).fill("add a crown");
    await fire(page, "drop", ".ai-bar");
    // Two on an edit: the first is the look and the second content unless chosen, so Best's redraw takes both.
    await expect(notice(page)).toHaveText(`Switched to ${BEST} to use 2 pictures.`);
    await expect(useAs(page, 1)).toHaveValue("look");
    await expect(useAs(page, 2)).toHaveValue("content");
    await prompt(page).press("Enter");
    await expect.poll(() => lastPost(seen)?.path).toBe("api.pixellab.ai/v2/generate-image-v2");
    const body = JSON.parse(lastPost(seen).body);
    expect(body.description).toBe("add a crown");
    expect(body.reference_images).toHaveLength(2);
    expect(body.reference_images[0].usage_description).toMatch(/existing art to keep/i);
    expect(body.style_image).toMatchObject({ image: { type: "base64" } });
  });
});

test.describe("Generate: uploads are exactly the pixels", () => {
  // Brave's fingerprinting protection flips low bits in canvas PNG output, and PixelLab refused the
  // noisy inpaint mask with HTTP 422 ("Mask RGB must be pure white or black").
  test("a canvas that adds noise to PNG output, as Brave does, still sends a pure black and white mask", async ({ page }) => {
    await page.addInitScript(() => {
      const noisy = (ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, w: number, h: number) => {
        const d = ctx.getImageData(0, 0, w, h);
        for (let i = 0; i < d.data.length; i += 4 * 7) d.data[i] = d.data[i]! ^ 1;
        ctx.putImageData(d, 0, 0);
      };
      const off = OffscreenCanvas.prototype.convertToBlob;
      OffscreenCanvas.prototype.convertToBlob = function (o) {
        noisy(this.getContext("2d") as OffscreenCanvasRenderingContext2D, this.width, this.height);
        return off.call(this, o);
      };
      const html = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (cb, ...rest) {
        noisy(this.getContext("2d")!, this.width, this.height);
        return html.call(this, cb, ...rest);
      };
    });
    const seen = await start(page);
    await line(page, [2, 2], [12, 12]);
    await pickTier(page, BETTER);
    await dragBox(page, [4, 4], [10, 10]);
    await prompt(page).fill("add a santa hat");
    await prompt(page).press("Enter");
    await expect.poll(() => lastPost(seen)?.path).toBe("api.pixellab.ai/v2/inpaint-image-pro-flash");
    const mask = await decodePng(new Blob([Buffer.from(JSON.parse(lastPost(seen).body).mask_image.base64, "base64")]));
    const colors = new Set(new Uint32Array(mask.data.buffer, mask.data.byteOffset, mask.width * mask.height));
    expect([...colors].sort()).toEqual([0xff000000, 0xffffffff]);
    // The patch is live: the same canvas encoder in this page does add noise.
    const viaCanvas = await page.evaluate(async () => {
      const c = new OffscreenCanvas(8, 8);
      const g = c.getContext("2d")!;
      g.fillStyle = "#fff";
      g.fillRect(0, 0, 8, 8);
      const b = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
      return btoa(String.fromCharCode(...b));
    });
    const raw = await decodePng(new Blob([Buffer.from(viaCanvas, "base64")]));
    expect(new Set(new Uint32Array(raw.data.buffer, raw.data.byteOffset, 64)).size).toBeGreaterThan(1);
  });
});

test.describe("Generate: a picture's caption", () => {
  async function caption(page: Page, text: string): Promise<void> {
    await tokens(page).first().locator(".ai-pic-img").click();
    const field = ed(page).getByRole("textbox", { name: "Caption for picture 1" });
    await expect(field).toHaveAttribute("placeholder", "What is this for? (optional)");
    await field.fill(text);
    await field.press("Enter");
    await expect(tokens(page).first().locator(".ai-pic-img")).toHaveAttribute("aria-label", new RegExp(`“${text}”`));
  }

  test("PixelLab: the caption is the picture's usage_description", async ({ page }) => {
    const seen = await start(page);
    await pickTier(page, BEST);
    await fire(page, "drop", ".ai-bar");
    await caption(page, "use this sword");
    await prompt(page).fill("a knight");
    await prompt(page).press("Enter");
    await expect.poll(() => lastPost(seen)?.path).toBe("api.pixellab.ai/v2/generate-image-v2");
    expect(JSON.parse(lastPost(seen).body).style_image.usage_description).toBe("use this sword");
  });

  test("OpenAI: the caption is a line after the prompt", async ({ page }) => {
    const seen = await mockProviders(page, (req) => (req.path === "api.openai.com/v1/images/edits"
      ? { json: { data: [{ b64_json: pngBase64(64, 64, () => [200, 30, 30, 255]) }] } } : defaultReply(req)));
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:openai", "1"));
    await openApp(page);
    await setUpKey(page, "OpenAI", "sk-test-0123456789abcdefghijKEY");
    await fire(page, "drop", ".ai-bar");
    await caption(page, "use this sword");
    await prompt(page).fill("a knight");
    await prompt(page).press("Enter");
    await expect.poll(() => lastPost(seen)?.path).toBe("api.openai.com/v1/images/edits");
    expect(lastPost(seen).body).toContain("a knight");
    expect(lastPost(seen).body).toContain("Picture: use this sword.");
  });
});

test.describe("Generate: pictures across requests", () => {
  test("Best without words on art: the picture dims and Enter asks for words", async ({ page }) => {
    const seen = await start(page);
    await line(page, [2, 2], [12, 12]);
    await pickTier(page, BEST);
    await fire(page, "drop", ".ai-bar");
    await expect(notice(page)).toHaveCount(0);
    await expect(tokens(page).locator(".ai-pic-img")).toHaveAttribute("aria-label", /not sent: /);
    await expect(tokens(page).locator(".ai-pic-as")).toHaveText("Not used");
    const posts = seen.filter((s) => s.method === "POST").length;
    await prompt(page).press("Enter");
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe what you want first.");
    expect(seen.filter((s) => s.method === "POST").length).toBe(posts);
  });

  test("the pictures and the Colors choice stay when the provider changes", async ({ page }) => {
    const seen = await start(page);
    await fire(page, "drop", ".ai-bar");
    await options(page).click();
    await ed(page).getByRole("radio", { name: "AI's colors" }).click();
    await ed(page).getByRole("button", { name: "AI providers…" }).click();
    await expect(setupDialog(page)).toBeVisible();
    await setUpKey(page, "Gemini", "gm-test-KEY-0123456789");
    await expect(tokens(page)).toHaveCount(1);
    await options(page).click();
    await expect(ed(page).getByRole("radio", { name: "AI's colors" })).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
    await prompt(page).fill("a cloud");
    await prompt(page).press("Enter");
    await expect.poll(() => lastPost(seen)?.path ?? "").toMatch(/:generateContent$/);
    const parts = JSON.parse(lastPost(seen).body).contents[0].parts;
    expect(parts.filter((p: { inlineData?: unknown }) => p.inlineData)).toHaveLength(1);
  });

  test("Make it move takes a picture as the pose it ends on", async ({ page }) => {
    const seen = await start(page);
    await line(page, [2, 2], [12, 12]);
    await pickTier(page, BETTER);
    await options(page).click();
    const more = ed(page).getByRole("button", { name: "More" });
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
    await ed(page).getByRole("radio", { name: /^Make it move…?$/ }).click();
    // Attaching stays offered for an action that takes a picture.
    await expect(ed(page).getByRole("button", { name: "Attach picture…" })).toBeVisible();
    await page.keyboard.press("Escape");
    await fire(page, "drop", ".ai-bar", 2);
    const as = TIERS[1]!.actions!.find((a) => a.id === "animate")!.pictures!.as!;
    await expect(tokens(page).locator(".ai-pic-as")).toHaveText([as, "Not used"]);
    await prompt(page).fill("waving");
    await prompt(page).press("Enter");
    await expect.poll(() => lastPost(seen)?.path).toBe("api.pixellab.ai/v2/animate-pixminimax");
    const body = JSON.parse(lastPost(seen).body);
    expect(body.last_frame).toMatchObject({ type: "base64" });
    expect(body.first_frame).toMatchObject({ type: "base64" });
  });

  for (const [provider, key, at] of [
    ["OpenAI", "sk-test-0123456789abcdefghijKEY", /^api\.openai\.com\/v1\/images\/generations$/],
    ["Gemini", "gm-test-KEY-0123456789", /:generateContent$/],
  ] as const) {
    test(`${provider}: a box over nothing is a create at the box, kept only inside it`, async ({ page }) => {
      const seen = await mockProviders(page, defaultReply);
      await page.addInitScript((id) => localStorage.setItem(`pixiful:ai:notice:${id}`, "1"), provider.toLowerCase());
      await openApp(page);
      await setUpKey(page, provider, key);
      await line(page, [2, 2], [6, 2]);
      const before = await flat(page);
      await dragBox(page, [14, 14], [21, 19]);
      await prompt(page).fill("a coin");
      await prompt(page).press("Enter");
      await expect.poll(() => lastPost(seen)?.path ?? "").toMatch(at);
      const sent = lastPost(seen).body;
      // A create: no art goes out (the words ask for the box's size).
      expect(sent).toContain("8×6 pixels");
      if (provider === "Gemini") expect(JSON.parse(sent).contents[0].parts).toHaveLength(1);
      await ed(page).getByRole("button", { name: "Keep" }).click();
      const after = await flat(page);
      let inside = 0;
      for (let i = 0; i < after.data.length; i += 4) {
        const x = (i / 4) % after.width, y = Math.floor(i / 4 / after.width);
        if (x >= 14 && x <= 21 && y >= 14 && y <= 19) inside += after.data[i + 3]! ? 1 : 0;
        else expect(after.data.slice(i, i + 4), `${x},${y}`).toEqual(before.data.slice(i, i + 4));
      }
      expect(inside).toBeGreaterThan(0);
    });
  }
});
