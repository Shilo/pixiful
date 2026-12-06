/**
 * The Generate tool end to end (docs/research/ai/ux-decision.md): the off
 * state, setup, the first-send notice, create / box edit / actions / frames,
 * job queue and Stop, other providers, errors, and where keys may and may
 * not go. Every provider request is mocked (ai-helpers.ts).
 */
import { expect, test, type Page } from "@playwright/test";
import { defaultReply, flat, generate, keyField, mockProviders, openGenerateRow, project, prompt, PROVIDERS, setUpKey, setupDialog, sprite, type Seen } from "./ai-helpers.js";
import { docToClient, drawLine, openApp, shadow } from "./helpers.js";

test.use({ serviceWorkers: "block" });

const KEY = "pl-test-KEYMARKER-1234";
const generations = (seen: Seen[]) => seen.filter((s) => s.method === "POST");

/** The last undo step's label (what Edit › Undo names). */
async function undoLabel(page: Page): Promise<string | undefined> {
  return page.evaluate(async () => {
    const ws = await (document.querySelector("pixiful-editor") as unknown as { workspace(): Promise<{ editor: { doc: { history: { undoStack: { label: string }[] } } } }> }).workspace();
    return ws.editor.doc.history.undoStack.at(-1)?.label;
  });
}

/** A PixelLab key saved by an earlier version, before setup accepted the notice: the notice still shows. */
async function savedKeyWithoutNotice(page: Page): Promise<void> {
  await page.addInitScript((k) => {
    localStorage.setItem("pixiful:ai:ready", "1");
    localStorage.setItem("pixiful:ai-key:pixellab", k);
  }, KEY);
}

/** Tool options ▾ › Other models › a model. */
async function pickModel(page: Page, name: string): Promise<void> {
  const ed = shadow(page);
  await ed.getByRole("button", { name: "Tool options" }).first().click();
  await ed.getByRole("button", { name: "Other models" }).click();
  await ed.getByRole("radio", { name, exact: true }).click();
  await page.keyboard.press("Escape");
}

async function dragBox(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const a = await docToClient(page, ...from);
  const b = await docToClient(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}

/** A drawing to change: a diagonal line and a bar across the bottom. */
async function drawSomething(page: Page): Promise<void> {
  await shadow(page).locator(".stage canvas").focus();
  await page.keyboard.press("b");
  await drawLine(page, [2, 2], [12, 12]);
  await drawLine(page, [1, 28], [30, 28]);
}

test.describe("AI off", () => {
  test("an embed without the ai option shows no row, no tool and makes no provider request", async ({ page }) => {
    const seen = await mockProviders(page);
    await page.route("**/ai-off/index.html", (route) => route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset=utf-8><style>body{margin:0} #box{width:900px;height:640px}</style><div id=box></div>
<script type=module>
import { createPixelEditor } from "/lib/index.js";
window.el = await createPixelEditor(document.querySelector("#box"), { width: 16, height: 16 });
window.ready = true;
</script>`,
    }));
    await page.goto("ai-off/index.html");
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready);
    const ed = shadow(page);
    await expect(ed.locator(".rail")).toBeVisible();
    await expect(ed.locator('[data-tool="generate"]')).toHaveCount(0);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await ed.locator(".doc-btn").click();
    await ed.getByRole("menuitem", { name: "Edit", exact: true }).click();
    await expect(ed.getByRole("menuitem", { name: "Copy" })).toBeVisible();
    await expect(ed.getByRole("menuitem", { name: /Generate/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
    expect(seen).toEqual([]);
  });
});

test.describe("Generate tool", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "mocked network flows run once");

  test("setup from the Edit row: check the key, the tool appears selected, the prompt is focused", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    const ed = shadow(page);
    await expect(ed.locator('[data-tool="generate"]')).toBeHidden();
    // Nothing AI-related is fetched before the person asks for it.
    expect(seen).toEqual([]);
    // Before setup, P opens it (the shortcut is discoverable), titled for what it does.
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    const dialog = ed.getByRole("dialog", { name: "Generate with AI" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Describe something and AI draws it. Undo brings back what was there.");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await openGenerateRow(page);
    await expect(dialog.getByRole("radio", { name: /PixelLab/ })).toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: "Remember on this device" })).toBeChecked();
    // The full first-send notice is in the dialog: saving a key accepts it.
    await expect(dialog).toContainText("Your words, your colors and the pixels being changed");
    await expect(dialog.getByText("API key", { exact: true })).toBeVisible();
    const input = keyField(page);
    await expect(input).toHaveAttribute("autocomplete", "off");
    await expect(input).toHaveAttribute("spellcheck", "false");
    // A text field drawn as dots: no "Save password?" offer for the key.
    await expect(input).toHaveAttribute("type", "text");
    expect(await input.evaluate((el) => getComputedStyle(el).getPropertyValue("-webkit-text-security"))).toBe("disc");
    for (const opt of ["data-1p-ignore", "data-lpignore", "data-bwignore"]) await expect(input).toHaveAttribute(opt);
    await setUpKey(page, "PixelLab", KEY);
    expect(await page.evaluate(() => localStorage.getItem("pixiful:ai:notice:pixellab"))).toBe("1");
    expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual(["GET api.pixellab.ai/v2/balance"]);
    expect(seen[0]!.headers.authorization).toBe(`Bearer ${KEY}`);
    await expect(prompt(page)).toBeFocused();
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe what to draw");
    await expect(ed.locator(".toast").getByText("AI is ready. Generate is at the end of your tools (P).")).toBeVisible();
    // The Edit row now selects the tool, and P works from the canvas.
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("b");
    await expect(ed.locator('[data-tool="generate"]')).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("p");
    await expect(ed.locator('[data-tool="generate"]')).toHaveAttribute("aria-pressed", "true");
    // Reopening the dialog shows the saved key masked.
    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await ed.getByRole("button", { name: "AI providers…" }).click();
    const providers = ed.getByRole("dialog", { name: "AI providers" });
    await expect(providers.getByText("Saved · ends in …1234")).toBeVisible();
    await expect(providers.getByText(KEY)).toHaveCount(0);
    await expect(providers.getByText("Ready · $24.21 credits")).toBeVisible();
    // Nothing typed: the main button just closes.
    await expect(providers.getByRole("button", { name: "Done" })).toBeVisible();
    await keyField(page).fill("x");
    await expect(providers.getByRole("button", { name: "Check and save" })).toBeVisible();
    await keyField(page).fill("");
    await providers.getByRole("button", { name: "Done" }).click();
    await expect(providers).toBeHidden();
    // The shortcut sheet lists it.
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("Shift+?");
    await expect(ed.getByRole("dialog").filter({ hasText: "Generate with AI" })).toBeVisible();
  });

  test("a rejected key keeps the dialog open with a plain message", async ({ page }) => {
    await mockProviders(page, (req) => (req.path.endsWith("/balance") ? { status: 401, json: { detail: "Invalid token" } } : defaultReply(req)));
    await openApp(page);
    await openGenerateRow(page);
    const dialog = setupDialog(page);
    await keyField(page).fill(KEY);
    await dialog.getByRole("button", { name: "Check and save" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("That API key didn't work with PixelLab.");
    await expect(dialog.getByText("Rejected")).toBeVisible();
    await expect(shadow(page).locator('[data-tool="generate"]')).toBeHidden();
  });

  test("the notice shows once; Cancel sends nothing; create, Keep adds one layer and Undo removes it", async ({ page }) => {
    const seen = await mockProviders(page);
    await savedKeyWithoutNotice(page);
    await openApp(page);
    const ed = shadow(page);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await prompt(page).fill("a sword");
    await prompt(page).press("Enter");
    const notice = ed.getByRole("dialog", { name: "Send to PixelLab?" });
    await expect(notice).toContainText("api.pixellab.ai");
    await expect(notice).toContainText("Pixiful is not affiliated with PixelLab");
    await expect(notice).toContainText("Your words, your colors and the pixels being changed (the area you chose plus a margin around it, the layer, or the whole picture — every frame for Edit all frames) go directly from this browser to api.pixellab.ai");
    await notice.getByRole("button", { name: "Cancel" }).click();
    await expect(notice).toBeHidden();
    expect(generations(seen)).toEqual([]);
    await generate(page, "a sword", "send");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    // One result: no ‹ 1 of 1 ›.
    await expect(ed.locator(".ai-nav")).toHaveCount(0);
    expect(generations(seen).map((s) => s.path)).toEqual(["api.pixellab.ai/v2/create-image-pixflux"]);
    expect(JSON.parse(generations(seen)[0]!.body)).toMatchObject({ description: "a sword", no_background: true });
    // The preview is not in the document yet.
    expect((await project(page)).layers).toBe(1);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("Enter");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeHidden();
    expect((await project(page)).layers).toBe(2);
    await expect(ed.locator(".layer").filter({ hasText: "Generated: a sword" })).toHaveCount(1);
    expect(await undoLabel(page)).toBe("Generate “a sword”");
    const px = await flat(page);
    expect(px.data[(16 * 32 + 16) * 4 + 3]).toBe(255);
    // Second run: no notice this time.
    await generate(page, "a shield");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await expect(ed.getByRole("dialog", { name: /^Send to/ })).toHaveCount(0);
    await ed.getByRole("button", { name: "Discard" }).click();
    expect((await project(page)).layers).toBe(2);
    // Undo from the canvas (in the prompt, Ctrl+Z undoes typing).
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("ControlOrMeta+z");
    expect((await project(page)).layers).toBe(1);
    expect((await flat(page)).data.every((v, i) => i % 4 !== 3 || v === 0)).toBe(true);
  });

  test("a box edit changes only the box: pixels outside stay byte-identical", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    await drawSomething(page);
    const before = await flat(page);
    await setUpKey(page, "PixelLab", KEY);
    await dragBox(page, [14, 4], [22, 12]);
    // The placeholder says the box's size (R9).
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe what goes in the box (9 × 9)");
    await generate(page, "a red hat", "send");
    await shadow(page).getByRole("button", { name: "Keep" }).click();
    expect(generations(seen).map((s) => s.path)).toEqual(["api.pixellab.ai/v2/inpaint"]);
    const after = await flat(page);
    let changed = 0;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const i = (y * 32 + x) * 4;
        const same = [0, 1, 2, 3].every((k) => after.data[i + k] === before.data[i + k]);
        const inside = x >= 14 && x <= 22 && y >= 4 && y <= 12;
        if (!inside) expect(same, `pixel ${x},${y}`).toBe(true);
        else if (!same) changed++;
      }
    }
    expect(changed).toBeGreaterThan(0);
  });

  test("a PixelLab job shows its place in line; Stop cancels it remotely", async ({ page }) => {
    const seen = await mockProviders(page, (req) => {
      if (req.path.endsWith("/generate-image-v2")) return { json: { background_job_id: "job-7" } };
      if (req.path.endsWith("/background-jobs/job-7") && req.method === "GET") return { json: { status: "processing", last_response: { queue_position: 2 } } };
      if (req.method === "DELETE") return { json: {} };
      return defaultReply(req);
    });
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    await pickModel(page, "Pixel art Pro");
    await generate(page, "a knight", "send");
    await expect(ed.locator(".ai-status").getByText(/2nd in line/)).toBeVisible();
    await expect(ed.locator('[data-tool="generate"]')).toHaveAttribute("data-ai-state", "running");
    await ed.getByRole("button", { name: "Stop" }).click();
    await expect(ed.locator(".toast").getByText("Stopped. PixelLab may still bill for this request.")).toBeVisible();
    await expect.poll(() => seen.some((s) => s.method === "DELETE" && s.path.endsWith("/background-jobs/job-7"))).toBe(true);
    await expect(ed.locator(".ai-go")).toBeVisible();
    await expect(ed.locator('[data-tool="generate"]')).not.toHaveAttribute("data-ai-state", "running");
  });

  test("More › Remove background and Make it move (frames) adapt the bar and commit", async ({ page }) => {
    const seen = await mockProviders(page, (req) => {
      if (req.path.endsWith("/remove-background")) return { json: { image: { type: "base64", base64: sprite(32, 32) } } };
      if (req.path.endsWith("/animate-with-text-v3")) return { json: { background_job_id: "anim" } };
      if (req.path.endsWith("/background-jobs/anim")) {
        return { json: { status: "completed", last_response: { images: [0, 1, 2, 3].map(() => ({ type: "base64", base64: sprite(32, 32) })) } } };
      }
      return defaultReply(req);
    });
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    const options = ed.getByRole("button", { name: "Tool options" }).first();
    // An empty canvas has nothing for More to change: no list at all.
    await options.click();
    await expect(ed.getByRole("radio", { name: "Pixel art", exact: true })).toBeVisible();
    await expect(ed.getByRole("button", { name: "More" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await drawSomething(page);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await options.click();
    await ed.getByRole("button", { name: "More" }).click();
    const pop = ed.locator(".options-pop");
    // Grouped by what they do; Edit all frames needs frames to edit.
    for (const heading of ["Fix", "Redraw", "Frames"]) await expect(pop.locator(".ai-group", { hasText: heading })).toHaveCount(1);
    await expect(ed.getByRole("radio", { name: "Make it move" })).toBeVisible();
    await expect(ed.getByRole("radio", { name: "Edit all frames" })).toHaveCount(0);
    await ed.getByRole("radio", { name: "Remove background" }).click();
    await page.keyboard.press("Escape");
    // The picked action shows as a chip before the prompt; × goes back to words.
    await expect(ed.getByRole("group", { name: "Action: Remove background" })).toBeVisible();
    await expect(prompt(page)).toHaveAttribute("placeholder", /optional/);
    await ed.getByRole("button", { name: "Remove background" }).click();
    await ed.getByRole("button", { name: "Keep" }).click();
    expect(generations(seen).at(-1)!.path).toBe("api.pixellab.ai/v2/remove-background");
    expect(await undoLabel(page)).toBe("Remove background");
    // Keep goes back to plain Draw from words.
    await expect(ed.getByRole("group", { name: /^Action:/ })).toBeHidden();
    await expect(ed.locator(".ai-go")).toHaveAccessibleName("Generate");

    await options.click();
    await ed.getByRole("button", { name: "More" }).click();
    await ed.getByRole("radio", { name: "Make it move" }).click();
    await page.keyboard.press("Escape");
    await ed.getByRole("group", { name: "Action: Make it move" }).getByRole("button", { name: "Clear" }).click();
    await expect(ed.getByRole("group", { name: /^Action:/ })).toBeHidden();
    await options.click();
    await ed.getByRole("button", { name: "More" }).click();
    await ed.getByRole("radio", { name: "Make it move" }).click();
    await page.keyboard.press("Escape");
    await generate(page, "walking");
    await expect(ed.locator(".ai-count")).toHaveText("4 frames");
    await expect(ed.locator(".ai-pill")).toHaveText(/^Enter to add frames · Esc to discard( · Hold \\ to compare)?$/);
    // ‹ › step through the frames (the loop stops on the one shown).
    await ed.getByRole("button", { name: "Next frame" }).click();
    await expect(ed.locator(".ai-count")).toHaveText("Frame 2 of 4");
    const frames = (await project(page)).frames;
    await ed.getByRole("button", { name: "Add frames" }).click();
    await expect.poll(async () => (await project(page)).frames).toBe(frames + 4);
  });

  test("scope: a change to this layer, or to the whole picture from an empty layer over art", async ({ page }) => {
    const seen = await mockProviders(page, (req) => {
      if (req.path.endsWith("/edit-image-pixen")) return { json: { background_job_id: "edit" } };
      if (req.path.endsWith("/background-jobs/edit")) return { json: { status: "completed", last_response: { images: [{ type: "base64", base64: sprite(32, 32) }] } } };
      return defaultReply(req);
    });
    await openApp(page);
    await drawSomething(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe a change to this layer");
    const panel = ed.getByRole("complementary", { name: "Layers" });
    if (!(await panel.isVisible())) await ed.getByRole("button", { name: "Layers", exact: true }).click();
    await panel.getByRole("button", { name: "New layer", exact: true }).click();
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe a change to the whole picture");
    await generate(page, "make it night");
    await ed.getByRole("button", { name: "Keep" }).click();
    // The picture as seen went out, and the change came back as a new layer.
    const sent = generations(seen).at(-1)!;
    expect(sent.path).toBe("api.pixellab.ai/v2/edit-image-pixen");
    await expect.poll(async () => (await project(page)).layers).toBe(3);
  });

  test("OpenAI and Gemini create; Gemini's flat background is keyed out", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    const ed = shadow(page);
    await setUpKey(page, "OpenAI", "sk-test-0123456789abcdefghijKEY");
    await generate(page, "a tree", "send");
    await ed.getByRole("button", { name: "Keep" }).click();
    expect(generations(seen).map((s) => s.path)).toEqual(["api.openai.com/v1/images/generations"]);
    expect((await project(page)).layers).toBe(2);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("ControlOrMeta+z");
    expect((await project(page)).layers).toBe(1);

    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await ed.getByRole("button", { name: "AI providers…" }).click();
    await setUpKey(page, "Gemini", "gm-test-KEY-0123456789");
    await generate(page, "a cloud", "send");
    await ed.getByRole("button", { name: "Keep" }).click();
    const gem = generations(seen).at(-1)!;
    expect(gem.path).toMatch(/generativelanguage\.googleapis\.com\/v1beta\/models\/.+:generateContent/);
    expect(gem.url).not.toContain("KEY");
    expect(gem.headers["x-goog-api-key"]).toBe("gm-test-KEY-0123456789");
    const px = await flat(page);
    expect(px.data[3], "corner keyed out").toBe(0);
    expect(px.data[(16 * 32 + 16) * 4 + 3], "subject kept").toBe(255);
  });

  test("402 and 429 show plain messages", async ({ page }) => {
    let status = 402;
    await mockProviders(page, (req) => (req.method === "POST" ? { status, json: { detail: "no" }, headers: status === 429 ? { "retry-after": "30" } : {} } : defaultReply(req)));
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    await generate(page, "a cat", "send");
    await expect(ed.locator(".ai-status.ai-error")).toContainText("Your PixelLab account is out of credit.");
    // The full message is in the toast lane; the bar keeps a short line.
    await expect(ed.locator(".toast").filter({ hasText: "Your PixelLab account is out of credit." })).toBeVisible();
    const link = ed.getByRole("link", { name: "Open PixelLab" });
    await expect(link).toBeVisible();
    expect(await link.evaluate((el) => [getComputedStyle(el).textDecorationLine, getComputedStyle(el).whiteSpace])).toEqual(["none", "nowrap"]);
    status = 429;
    await generate(page, "a cat");
    await expect(ed.locator(".ai-status.ai-error")).toContainText("PixelLab is busy or you've hit its rate limit.");
  });

  test("keys: localStorage only when remembered, never in the project, exports or URLs", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY, false);
    const stores = () => page.evaluate(() => ({ local: JSON.stringify({ ...localStorage }), session: JSON.stringify({ ...sessionStorage }) }));
    let s = await stores();
    expect(s.local).not.toContain("KEYMARKER");
    expect(s.session).toContain("KEYMARKER");
    expect(s.local).toContain('"pixiful:ai:ready":"1"');
    await generate(page, "a gem", "send");
    await shadow(page).getByRole("button", { name: "Keep" }).click();
    const p = await project(page);
    expect(p.text).not.toContain("KEYMARKER");
    const exported = await page.evaluate(async () => {
      const el = document.querySelector("pixiful-editor") as unknown as { exportImage(): Promise<Blob> };
      return new TextDecoder("latin1").decode(await (await el.exportImage()).arrayBuffer());
    });
    expect(exported).not.toContain("KEYMARKER");
    expect(seen.every((r) => !r.url.includes("KEYMARKER"))).toBe(true);
    // Autosave and recovery (IndexedDB) never hold the key, and no provider response is cached.
    await expect.poll(() => page.evaluate(async () => (await indexedDB.databases()).length)).toBeGreaterThan(0);
    await page.waitForTimeout(1500);
    const stored = await page.evaluate(async () => {
      const text = async (v: unknown): Promise<string> => {
        if (v instanceof Blob) return new TextDecoder("latin1").decode(await v.arrayBuffer());
        if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return new TextDecoder("latin1").decode(v as ArrayBuffer);
        if (v && typeof v === "object") return (await Promise.all(Object.values(v).map(text))).join("|");
        return String(v);
      };
      let out = "";
      for (const { name } of await indexedDB.databases()) {
        const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open(name!); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
        for (const store of db.objectStoreNames) {
          const all = await new Promise<unknown[]>((res, rej) => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
          out += await text(all);
        }
        db.close();
      }
      const cached: string[] = [];
      for (const name of await caches.keys()) for (const req of await (await caches.open(name)).keys()) cached.push(req.url);
      return { out, cached };
    });
    expect(stored.out.length).toBeGreaterThan(0);
    expect(stored.out).not.toContain("KEYMARKER");
    expect(stored.cached.filter((u) => PROVIDERS.test(u))).toEqual([]);
    // Remembered: the device copy replaces the tab copy.
    await shadow(page).getByRole("button", { name: "Tool options" }).first().click();
    await shadow(page).getByRole("button", { name: "AI providers…" }).click();
    await setUpKey(page, "PixelLab", KEY, true);
    s = await stores();
    expect(s.local).toContain("KEYMARKER");
    expect(s.session).not.toContain("KEYMARKER");
  });

  test("compact 280×280: Generate fills the tool grid and the prompt sits above the dock", async ({ page }) => {
    await mockProviders(page);
    await page.setViewportSize({ width: 280, height: 280 });
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:ready", "1"));
    await openApp(page);
    const ed = shadow(page);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    // AI was set up before, but this browser has no key: the bar offers to add one.
    await expect(ed.getByText("Add a key to start.")).toBeVisible();
    await ed.getByRole("button", { name: "Add key" }).click();
    const dialog = ed.getByRole("dialog", { name: "Generate with AI" });
    await expect(dialog).toBeVisible();
    // A short window: the actions scroll with the text instead of covering it.
    expect(await dialog.locator(".actions").evaluate((el) => getComputedStyle(el).position)).toBe("static");
    await keyField(page).fill(KEY);
    await dialog.getByRole("button", { name: "Check and save" }).click();
    await expect(dialog).toBeHidden();
    const field = prompt(page);
    await expect(field).toBeVisible();
    const box = (await field.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(280);
    expect(box.y + box.height).toBeLessThanOrEqual(280);
    await expect(ed.locator(".ai-go")).toBeVisible();
    // The tool itself sits in the compact tool grid, inside the editor.
    const tool = (await ed.locator('[data-tool="generate"]').first().boundingBox())!;
    expect(tool.x + tool.width).toBeLessThanOrEqual(280);
    expect(tool.y + tool.height).toBeLessThanOrEqual(280);
    // Results need more room than the slot above the dock has: the bar moves into Tool options ▾,
    // where Keep, Discard and paging stay one tap away.
    await generate(page, "a gem", "send");
    await expect(ed.locator(".ai-bar")).toHaveAttribute("data-phase", "results");
    const keep = ed.getByRole("button", { name: "Keep" });
    if (!(await keep.isVisible())) await ed.locator(".quick-options").click();
    await expect(ed.locator(".options-pop .ai-bar, .bar.ctx .ai-bar").getByRole("button", { name: "Discard" })).toBeVisible();
    const keepBox = (await keep.boundingBox())!;
    expect(keepBox.x + keepBox.width).toBeLessThanOrEqual(280);
    expect(keepBox.y + keepBox.height).toBeLessThanOrEqual(280);
    await keep.click();
    await expect.poll(async () => (await project(page)).layers).toBe(2);
  });

  test("setup only talks to the chosen provider, never with the key in a URL", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    expect(seen.length).toBeGreaterThan(0);
    for (const r of seen) expect(PROVIDERS.test(r.url) && !r.url.includes(KEY)).toBe(true);
  });
});

test.describe("Generate tool: guards and recovery", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "mocked network flows run once");

  /** Set up PixelLab with the first-send notice already accepted. */
  async function ready(page: Page, handle?: Parameters<typeof mockProviders>[1]): Promise<Seen[]> {
    const seen = await mockProviders(page, handle);
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    return seen;
  }

  test("a double Enter starts one run, and a held Enter can't accept the notice unread", async ({ page }) => {
    const seen = await mockProviders(page, async (req) => {
      if (req.method === "POST") await new Promise((r) => setTimeout(r, 300));
      return defaultReply(req);
    });
    await savedKeyWithoutNotice(page);
    await openApp(page);
    const ed = shadow(page);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await prompt(page).fill("a sword");
    await prompt(page).press("Enter");
    const notice = ed.getByRole("dialog", { name: "Send to PixelLab?" });
    await expect(notice).toBeVisible();
    // Send has focus, but the second press of a double Enter (and a held key) is ignored.
    await page.keyboard.press("Enter");
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    await expect(notice).toBeVisible();
    expect(generations(seen)).toEqual([]);
    await expect(notice).toContainText("Your words, your colors and the pixels being changed");
    await notice.getByRole("button", { name: "Send" }).click();
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await ed.getByRole("button", { name: "Discard" }).click();
    // Notice accepted: two quick Enters still make one request.
    await prompt(page).fill("a shield");
    await prompt(page).press("Enter");
    await prompt(page).press("Enter");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await page.waitForTimeout(500);
    expect(generations(seen)).toHaveLength(2);
  });

  test("Pro keeps every image it returns: ‹ 1 of 3 ›", async ({ page }) => {
    await ready(page, (req) => {
      if (req.path.endsWith("/generate-image-v2")) return { json: { background_job_id: "pro" } };
      if (req.path.endsWith("/background-jobs/pro")) return { json: { status: "completed", last_response: { images: [0, 1, 2].map(() => ({ type: "base64", base64: sprite(32, 32) })) } } };
      return defaultReply(req);
    });
    const ed = shadow(page);
    // Each provider's first model shows; the rest are folded under Other models.
    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await expect(ed.getByRole("radio", { name: "Pixel art Pro", exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await pickModel(page, "Pixel art Pro");
    // The chip names the model; where it sends and the cost are in its tooltip.
    await expect(ed.locator(".ai-chip")).toHaveText("Pixel art Pro");
    await expect(ed.locator(".ai-chip")).toHaveAttribute("data-tip", /Sends to PixelLab/);
    // Pro costs 10–25 times the default: the price is on Generate itself (R6).
    await expect(ed.locator(".ai-go")).toHaveAccessibleName("Generate, ≈ $0.08–0.15");
    await generate(page, "a knight");
    await expect(ed.locator(".ai-count")).toHaveText("1 of 3");
    await ed.getByRole("button", { name: "Next result" }).click();
    await expect(ed.locator(".ai-count")).toHaveText("2 of 3");
    // Every candidate is a thumbnail in the Results strip (R3).
    const strip = ed.getByRole("listbox", { name: "Results" });
    await expect(strip.getByRole("option")).toHaveCount(3);
    await expect(strip.getByRole("option", { name: "Result 2" })).toHaveAttribute("aria-selected", "true");
    await strip.getByRole("option", { name: "Result 3" }).click();
    await expect(ed.locator(".ai-count")).toHaveText("3 of 3");
  });

  test("Discard can be undone from its toast; Esc in the prompt moves to the canvas first", async ({ page }) => {
    await ready(page);
    const ed = shadow(page);
    await generate(page, "a gem");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await prompt(page).press("Escape");
    await expect(ed.locator(".stage canvas")).toBeFocused();
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeHidden();
    const toast = ed.locator(".ai-offer");
    await expect(toast).toContainText("Results discarded");
    await toast.getByRole("button", { name: "Undo" }).click();
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await ed.getByRole("button", { name: "Keep" }).click();
    await expect.poll(async () => (await project(page)).layers).toBe(2);
  });

  test("Keep on a layer locked meanwhile refuses once and changes nothing", async ({ page }) => {
    await mockProviders(page, (req) => {
      if (req.path.endsWith("/edit-image-pixen")) return { json: { background_job_id: "edit" } };
      if (req.path.endsWith("/background-jobs/edit")) return { json: { status: "completed", last_response: { images: [{ type: "base64", base64: sprite(32, 32) }] } } };
      return defaultReply(req);
    });
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
    await openApp(page);
    await drawSomething(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    await generate(page, "make it blue");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    const before = await flat(page);
    const panel = ed.getByRole("complementary", { name: "Layers" });
    if (!(await panel.isVisible())) await ed.getByRole("button", { name: "Layers", exact: true }).click();
    const row = panel.locator(".layer").first();
    await row.hover();
    await row.getByRole("button", { name: /^Lock / }).click();
    // Count every message the workspace is asked to show (the editor's refusal and the surface's both go there).
    await page.evaluate(async () => {
      const ws = await (document.querySelector("pixiful-editor") as unknown as { workspace(): Promise<{ notify(...a: unknown[]): void }> }).workspace();
      const w = window as unknown as { shown: string[] };
      w.shown = [];
      const notify = ws.notify.bind(ws);
      ws.notify = (...a: unknown[]) => (w.shown.push(String(a[0])), notify(...a));
    });
    await ed.getByRole("button", { name: "Keep" }).click();
    await expect(ed.locator(".toast:not([hidden])").filter({ hasText: "is locked" })).toHaveCount(1);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as unknown as { shown: string[] }).shown)).toEqual(["“Layer 1” is locked. Unlock it in Layers to draw."]);
    expect((await flat(page)).data).toEqual(before.data);
  });

  test("a box edit under an opaque layer lands above it, so it shows", async ({ page }) => {
    await ready(page);
    const ed = shadow(page);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("b");
    await drawLine(page, [2, 8], [30, 8]);
    const panel = ed.getByRole("complementary", { name: "Layers" });
    if (!(await panel.isVisible())) await ed.getByRole("button", { name: "Layers", exact: true }).click();
    await panel.getByRole("button", { name: "New layer", exact: true }).click();
    await drawLine(page, [2, 8], [30, 8]);
    // Back to the bottom layer, then a box over pixels the top layer covers.
    await panel.locator(".layer").filter({ hasText: "Layer 1" }).locator(".thumb").click();
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await dragBox(page, [4, 4], [12, 12]);
    await generate(page, "a red hat");
    await ed.getByRole("button", { name: "Keep" }).click();
    await expect.poll(async () => (await project(page)).layers).toBe(3);
    const names = JSON.parse((await project(page)).text).layers.map((l: { name: string }) => l.name);
    expect(names.at(-1)).toMatch(/^Generated/);
  });

  test("touch presses on the canvas can't move the box while results wait", async ({ browser }) => {
    const context = await browser.newContext({ hasTouch: true, serviceWorkers: "block" });
    const page = await context.newPage();
    await ready(page);
    const ed = shadow(page);
    await dragBox(page, [4, 4], [12, 12]);
    await generate(page, "a red hat");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    const p = await docToClient(page, 24, 24);
    await page.touchscreen.tap(p.x, p.y);
    await expect(ed.locator(".ai-pill")).toHaveClass(/ai-flash/);
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await ed.getByRole("button", { name: "Keep" }).click();
    // The box was not dropped by the tap: Keep wrote inside it only.
    const px = await flat(page);
    expect(px.data[(24 * 32 + 24) * 4 + 3]).toBe(0);
    await context.close();
  });

  test("a key with impossible characters is refused before any request; Turn off AI forgets everything", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    await openGenerateRow(page);
    const ed = shadow(page);
    const dialog = setupDialog(page);
    await keyField(page).fill("pl test “key”");
    await dialog.getByRole("button", { name: "Check and save" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("That key has characters that can't be right. Paste it again.");
    expect(seen).toEqual([]);
    await expect(dialog.getByRole("button", { name: "Turn off AI" })).toHaveCount(0);
    await setUpKey(page, "PixelLab", KEY);
    await generate(page, "a gem", "send");
    await ed.getByRole("button", { name: "Discard" }).click();
    // Sent prompts are kept for ↑ and Recent (R2), and the dialog says so.
    expect(await page.evaluate(() => localStorage.getItem("pixiful:ai:prompts"))).toBe(JSON.stringify(["a gem"]));
    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await ed.getByRole("button", { name: "AI providers…" }).click();
    await expect(dialog).toContainText("Anyone using this browser profile can use the key and see your recent prompts.");
    // Turn off asks once more, in place.
    await dialog.getByRole("button", { name: "Turn off AI" }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Remove keys and turn off?" }).click();
    await expect(dialog).toBeHidden();
    await expect(ed.locator('[data-tool="generate"]')).toBeHidden();
    const left = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("pixiful:ai")));
    expect(left).toEqual([]);
  });
});

test.describe("Generate tool in a host", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "mocked network flows run once");

  test("host-run only, loaded lazily: Edit turns the tool on with no dialog; a host tool on P keeps P", async ({ page }) => {
    await page.route("**/ai-host-p/index.html", (route) => route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset=utf-8><style>body{margin:0} #box{width:1000px;height:680px}</style><div id=box></div>
<script type=module>
import { createPixelEditor } from "/lib/index.js";
const provider = { id: "demo", label: "Demo", origin: "this page", auth: "host", async connect() { return {
  models: () => [{ id: "m", label: "Demo model", kind: "pixel", edit: "source", transparency: "native", palette: "enforce", maxCount: 1 }],
  async run(req) { return { images: [{ image: { width: req.size.width, height: req.size.height, data: new Uint8ClampedArray(req.size.width * req.size.height * 4).fill(255) }, fit: "exact" }] }; },
} } };
window.el = await createPixelEditor(document.querySelector("#box"), { width: 16, height: 16, ai: { ready: false, load: async () => ({ providers: [provider], notice: false }) } });
const c = await window.el.getController();
c.setHostTools([{ button: { label: "Pins", icon: ["M12 3v18"], key: "P", about: "Place pins" }, interaction: { label: "Pins", cursor: "crosshair", begin: () => {} } }]);
window.ready = true;
</script>`,
    }));
    await page.goto("ai-host-p/index.html");
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready);
    const ed = shadow(page);
    await openGenerateRow(page);
    await expect(ed.getByRole("dialog")).toHaveCount(0);
    const tool = ed.locator('.rail [data-tool="generate"]');
    await expect(tool).toHaveAttribute("aria-pressed", "true");
    await expect(prompt(page)).toBeFocused();
    expect(await tool.getAttribute("data-tip")).not.toMatch(/\|P\|/i);
  });
});

test.describe("Generate tool: retry and style words", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "mocked network flows run once");

  test("a rate limit offers Try again with a countdown, then sends the same request again", async ({ page }) => {
    let limited = true;
    const seen = await mockProviders(page, (req) => req.method === "POST" && limited
      ? { status: 429, json: { detail: "slow down" }, headers: { "retry-after": "2", "access-control-expose-headers": "retry-after" } }
      : defaultReply(req));
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    await generate(page, "a cat");
    const again = ed.locator(".ai-bar .ai-again");
    await expect(again).toHaveAccessibleName(/^Try again in [12] s$/);
    await expect(again).toBeDisabled();
    limited = false;
    await expect(again).toHaveAccessibleName("Try again", { timeout: 5000 });
    await expect(again).toBeEnabled();
    await again.click();
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    const posts = generations(seen);
    expect(posts).toHaveLength(2);
    expect(posts[1]!.body).toBe(posts[0]!.body);
  });

  test("PixelLab's style choices read as an artist would; a changed one shows as a bar chip that resets", async ({ page }) => {
    const seen = await mockProviders(page);
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await ed.locator("#ai-options").click();
    const outline = ed.getByRole("combobox", { name: "Outline" });
    await expect(outline.locator("option")).toHaveText(["Automatic", "Black outline", "Colored outline", "Soft outline", "No outline"]);
    await outline.selectOption({ label: "No outline" });
    await ed.getByRole("combobox", { name: "View" }).selectOption({ label: "Side" });
    await page.keyboard.press("Escape");
    const chip = ed.getByRole("group", { name: "Options: No outline, Side" });
    await expect(chip).toHaveText("No outline · Side");
    await generate(page, "a cat");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    const body = JSON.parse(generations(seen)[0]!.body) as { outline?: string; view?: string };
    expect([body.outline, body.view]).toEqual(["lineless", "side"]);
    await ed.getByRole("button", { name: "Discard" }).click();
    await chip.getByRole("button", { name: "Reset options" }).click();
    await expect(chip).toHaveCount(0);
  });
});
