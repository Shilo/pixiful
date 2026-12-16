/**
 * The Generate tool end to end (docs/research/ai/ux-decision.md): the off
 * state, setup, the first-run notice, create / box edit / actions / frames,
 * job queue and Stop, other providers, errors, and where keys may and may
 * not go. Every provider request is mocked (ai-helpers.ts).
 */
import { expect, test, type Page } from "@playwright/test";
import { defaultReply, flat, generate, keyField, mockProviders, openAiMenu, openGenerateRow, project, prompt, PROVIDERS, setUpKey, setupDialog, sprite, type Seen } from "./ai-helpers.js";
import { docToClient, drawLine, openApp, screenAt, shadow } from "./helpers.js";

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

/** A PixelLab key saved by an earlier version, before setup accepted the notice: the first run still shows it. */
async function savedKeyWithoutNotice(page: Page): Promise<void> {
  await page.addInitScript((k) => {
    localStorage.setItem("pixiful:ai-key:pixellab", k);
  }, KEY);
}

/** Tool options ▾ › Model › a model (round 5 dropped the Other models fold: PixelLab's three tiers sit side by side). */
async function pickModel(page: Page, name: string): Promise<void> {
  const ed = shadow(page);
  await ed.getByRole("button", { name: "Tool options" }).first().click();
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
  // The promise in public-api.md §9: leaving out `ai`, or `ai: false`, means no AI control, shortcut,
  // shortcut-sheet row, AI code download, AI storage or provider request.
  for (const [name, option] of [["without the ai option", ""], ["with ai: false", ", ai: false"]] as const) {
    test(`an embed ${name} shows no AI, loads no AI code and makes no provider request`, async ({ page }) => {
      const seen = await mockProviders(page);
      const aiCode: string[] = [];
      page.on("request", (r) => { if (/\/ai(-[\w-]+)?\.js(\?|$)/.test(new URL(r.url()).pathname)) aiCode.push(r.url()); });
      await page.route("**/ai-off/index.html", (route) => route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><meta charset=utf-8><style>body{margin:0} #box{width:900px;height:640px}</style><div id=box></div>
<script type=module>
import { createPixelEditor } from "/lib/index.js";
window.el = await createPixelEditor(document.querySelector("#box"), { width: 16, height: 16${option} });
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
      await page.keyboard.press("Escape");
      await ed.locator(".stage canvas").focus();
      await page.keyboard.press("Shift+?");
      const sheet = ed.getByRole("dialog", { name: "Shortcuts and gestures" });
      await expect(sheet).toBeVisible();
      await expect(sheet).not.toContainText(/Generate/);
      await page.keyboard.press("Escape");
      const stored = await page.evaluate(() => [localStorage, sessionStorage].flatMap((s) => Object.keys(s)).filter((k) => /ai/i.test(k)));
      expect(stored).toEqual([]);
      expect(aiCode).toEqual([]);
      expect(seen).toEqual([]);
    });
  }
});

test.describe("Generate tool", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "mocked network flows run once");

  test("leaving Generate for Select restores the ordinary controls even when Select is already active underneath", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    const ed = shadow(page);
    const canvas = ed.locator(".stage canvas");
    const select = ed.locator('button[data-tool="select"]');
    await canvas.press("m");
    await expect(select).toHaveAttribute("aria-pressed", "true");
    await canvas.press("p");
    await expect(prompt(page)).toBeVisible();
    await canvas.press("m");
    await expect(prompt(page)).toBeHidden();
    await expect(ed.locator(".app")).not.toHaveClass(/\bai-on\b/);
    await expect(select).toHaveAttribute("aria-pressed", "true");
    await expect(ed.locator('[data-tool="generate"]')).toHaveAttribute("aria-pressed", "false");
    expect(seen).toEqual([]);
  });

  test("first use: Generate shows from the start, asks for a key with the words kept, and AI providers sets it up", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    const ed = shadow(page);
    // Shown by default: no key needed to find it.
    await expect(ed.locator('[data-tool="generate"]')).toBeVisible();
    // Nothing AI-related is fetched before the person asks for it.
    expect(seen).toEqual([]);
    // P picks it: the usual bar, saying what Generate needs first.
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await expect(ed.locator('[data-tool="generate"]')).toHaveAttribute("aria-pressed", "true");
    await expect(ed.locator(".ai-connect")).toHaveText("Generate asks for an AI key first.");
    await prompt(page).fill("a red apple");
    await prompt(page).press("Enter");
    // Generate opens the key dialog, titled for what it does; its button saves the key and runs.
    let dialog = ed.getByRole("dialog", { name: "Generate with AI" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Describe something and AI draws it. Undo brings back what was there.");
    // Its price is on the button that starts the paid run (ruling 11): PixelLab's first model, before any key.
    await expect(dialog.locator(".actions .primary")).toHaveText("Save and generate 1–2¢");
    await expect(dialog.locator(".actions .primary .btn-price")).toHaveText("1–2¢");
    // A provider that states no price: just the words, under the notice that says who bills.
    await dialog.getByRole("radio", { name: /OpenAI/ }).check();
    await expect(dialog.locator(".actions .primary")).toHaveText("Save and generate");
    await dialog.getByRole("radio", { name: /PixelLab/ }).check();
    // Cancelled: the words stay and nothing ran.
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(prompt(page)).toHaveValue("a red apple");
    expect(seen).toEqual([]);
    await prompt(page).fill("");
    await openGenerateRow(page);
    dialog = setupDialog(page);
    await expect(dialog.getByRole("radio", { name: /PixelLab/ })).toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: "Remember on this device" })).not.toBeChecked();
    // What leaves the editor, said calmly in the dialog: saving a key accepts it.
    await expect(dialog).toContainText("Your prompt, any pictures you attach and the part of your drawing the request needs, which can include nearby pixels and other frames, go straight from this browser to api.pixellab.ai. PixelLab bills your own account under its terms. Pixiful isn't affiliated with PixelLab.");
    await expect(dialog).toContainText("Results may also appear in your PixelLab gallery.");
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
    // The canvas takes focus, as after P: a tool letter typed next never lands in a paid prompt (round 6 QA, D2).
    await expect(ed.locator(".stage canvas")).toBeFocused();
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe what to draw");
    // No first-run toast (round 5, ruling 13): the selected rail button and the focused prompt say it, and Try one carries the tip.
    await expect(ed.locator(".toast").getByText(/AI is ready/)).toHaveCount(0);
    await expect(ed.locator('[data-tool="generate"]')).toHaveAttribute("aria-pressed", "true");
    // P works from the canvas.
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
    // The account line says it all, unclipped; the intro is for first setup only.
    await expect(providers.getByText("$24.21 credits", { exact: true })).toBeVisible();
    await expect(providers.getByText("Describe something and AI draws it.")).toHaveCount(0);
    // Nothing typed: one button closes it (Done), not Close plus Done.
    await expect(providers.getByRole("button", { name: "Done" })).toBeVisible();
    await expect(providers.getByRole("button", { name: /^(Close|Cancel)$/ })).toBeHidden();
    await keyField(page).fill("x");
    await expect(providers.getByRole("button", { name: "Check and save" })).toBeVisible();
    await expect(providers.getByRole("button", { name: "Cancel" })).toBeVisible();
    await keyField(page).fill("");
    await providers.getByRole("button", { name: "Done" }).click();
    await expect(providers).toBeHidden();
    // The shortcut sheet lists it, and the Generate keys.
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("Shift+?");
    const sheet = ed.getByRole("dialog").filter({ hasText: "Generate with AI" });
    await expect(sheet).toBeVisible();
    const keys = sheet.locator("section").filter({ has: page.getByRole("heading", { name: "Generate", exact: true }) });
    await expect(keys).toContainText("Enter");
    // Discard has its own key: Esc never throws results away (round 6 QA, F4).
    await expect(keys).toContainText("Delete");
    await expect(keys).toContainText("← / →");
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
    await expect(shadow(page).locator('[data-tool="generate"]')).toHaveAttribute("aria-pressed", "false");
    // A message about what was typed goes as soon as the key changes.
    await keyField(page).fill("");
    await dialog.getByRole("button", { name: "Check and save" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("Paste an API key first.");
    await keyField(page).pressSequentially("p");
    await expect(dialog.locator(".error-text")).toBeEmpty();
  });

  test("a rejected replacement key says the new key failed and the saved one is kept", async ({ page }) => {
    let reject = false;
    await mockProviders(page, (req) => (reject && req.path.endsWith("/balance") ? { status: 401, json: { detail: "Invalid token" } } : defaultReply(req)));
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    reject = true;
    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await ed.getByRole("button", { name: "AI providers…" }).click();
    const providers = ed.getByRole("dialog", { name: "AI providers" });
    await keyField(page).fill("pl-test-OTHER-0000");
    await providers.getByRole("button", { name: "Check and save" }).click();
    await expect(providers.getByRole("alert")).toHaveText("That new API key didn't work with PixelLab. The saved key is kept.");
    await expect(providers.getByText("New key rejected")).toBeVisible();
    await expect(providers.getByText("Saved · ends in …1234")).toBeVisible();
    // M7: it reads at 4.5:1 or more on the chosen row's tint, in both themes.
    const status = providers.locator(".ai-provider-status", { hasText: "New key rejected" });
    for (const theme of ["dark", "light"]) {
      await page.evaluate((t) => document.querySelector("pixiful-editor")!.setAttribute("theme", t), theme);
      const ratio = await status.evaluate((el) => {
        // The text over the row's tint over the dialog, composited as drawn.
        const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
        const paint = (color: string) => {
          c.fillStyle = color;
          c.fillRect(0, 0, 1, 1);
          return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
        };
        paint(getComputedStyle(el.closest("dialog")!).backgroundColor);
        const bg = paint(getComputedStyle(el.closest(".ai-provider")!).backgroundColor);
        const fg = paint(getComputedStyle(el).color);
        const lum = (rgb: number[]) => rgb.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
        const [a, b] = [lum(fg), lum(bg)];
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      });
      expect(ratio, theme).toBeGreaterThanOrEqual(4.5);
    }
  });

  test("the first run says where it goes in a toast, once, without asking; create, Keep draws into the blank layer and Undo clears it", async ({ page }) => {
    const seen = await mockProviders(page);
    await savedKeyWithoutNotice(page);
    await openApp(page);
    const ed = shadow(page);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await prompt(page).fill("a sword");
    await prompt(page).press("Enter");
    // No question before the run (ai-providers §9.2): it starts at once, and a toast says where it goes, with the terms.
    const toast = ed.locator(".ai-offer");
    await expect(toast).toHaveText("Generating with PixelLab. Your prompt, any pictures you attach and the part of your drawing the request needs go straight to PixelLab.Terms");
    const terms = toast.getByRole("link", { name: "Terms" });
    await expect(terms).toHaveAttribute("href", "https://www.pixellab.ai/termsofservice");
    await expect(terms).toHaveAttribute("target", "_blank");
    await expect(terms).toHaveAttribute("rel", /noopener/);
    await expect(ed.getByRole("dialog")).toHaveCount(0);
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("pixiful:ai:notice:pixellab"))).toBe("1");
    // One result: no ‹ 1 of 1 ›.
    await expect(ed.locator(".ai-nav")).toHaveCount(0);
    expect(generations(seen).map((s) => s.path)).toEqual(["api.pixellab.ai/v2/create-image-pixen"]);
    expect(JSON.parse(generations(seen)[0]!.body)).toMatchObject({ description: "a sword", no_background: true });
    // The preview is not in the document yet.
    expect((await project(page)).layers).toBe(1);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("Enter");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeHidden();
    expect((await project(page)).layers).toBe(1); // A create on a blank drawing goes into its one layer (round 5).
    // The layer keeps its name; the undo step names what was drawn.
    await expect(ed.locator(".layer").filter({ hasText: "Generated: a sword" })).toHaveCount(0);
    expect(await undoLabel(page)).toBe("Generate “a sword”");
    const px = await flat(page);
    expect(px.data[(16 * 32 + 16) * 4 + 3]).toBe(255);
    // Second run: no notice this time (the first one is put away so a new one would show).
    await toast.evaluate((el) => { (el as HTMLElement).hidden = true; });
    await generate(page, "a shield");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await expect(toast).toBeHidden();
    await expect(ed.getByRole("dialog")).toHaveCount(0);
    await ed.getByRole("button", { name: "Discard" }).click();
    expect((await project(page)).layers).toBe(1);
    // Undo from the canvas (in the prompt, Ctrl+Z undoes typing): first it brings the discarded result back (round 6 QA, F4), then it undoes the Keep.
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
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
    // The box covers part of the drawn line, so it is an edit (a box over nothing is a create).
    await dragBox(page, [8, 4], [16, 12]);
    // The placeholder says the box's size (R9).
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe what goes in the box (9 × 9)");
    await generate(page, "a red hat");
    await shadow(page).getByRole("button", { name: "Keep" }).click();
    expect(generations(seen).map((s) => s.path)).toEqual(["api.pixellab.ai/v2/edit-image-pixen"]);
    const after = await flat(page);
    let changed = 0;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const i = (y * 32 + x) * 4;
        const same = [0, 1, 2, 3].every((k) => after.data[i + k] === before.data[i + k]);
        const inside = x >= 8 && x <= 16 && y >= 4 && y <= 12;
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
    await pickModel(page, "Best");
    await generate(page, "a knight");
    // Round 6 (C7, C8): the place in line is on the canvas tag, not in the bar.
    await expect(ed.locator(".ai-tag")).toHaveText(/2nd in line/);
    await expect(ed.locator('[data-tool="generate"]')).toHaveAttribute("data-ai-state", "running");
    // Stop ignores presses for its first 600 ms, so a double click on Generate starts one run (round 6, A1).
    await page.waitForTimeout(600);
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
    await expect(ed.getByRole("radio", { name: "Fast", exact: true })).toBeVisible();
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
    // Remove background has an option (Detailed edges): it is chosen first and shows it, then runs with its button (L4).
    await ed.getByRole("radio", { name: "Remove background" }).click();
    await expect(ed.getByRole("switch", { name: "Detailed edges" })).toBeVisible();
    expect(generations(seen).filter((r) => r.path.endsWith("/remove-background"))).toHaveLength(0);
    await page.keyboard.press("Escape");
    await expect(pop).toHaveCount(0);
    await ed.locator(".ai-go").click();
    await ed.getByRole("button", { name: "Keep" }).click();
    expect(generations(seen).at(-1)!.path).toBe("api.pixellab.ai/v2/remove-background");
    expect(await undoLabel(page)).toBe("Remove background");
    // Keep goes back to plain Draw from words.
    await expect(ed.getByRole("group", { name: /^Action:/ })).toBeHidden();
    await expect(ed.locator(".ai-go")).toHaveAccessibleName(/^Generate(, |$)/);

    // More stays open as it was left, for the rest of the session.
    await options.click();
    await expect(ed.getByRole("button", { name: "More" })).toHaveAttribute("aria-expanded", "true");
    await ed.getByRole("radio", { name: "Make it move" }).click();
    await page.keyboard.press("Escape");
    await ed.getByRole("group", { name: "Action: Make it move" }).getByRole("button", { name: "Clear" }).click();
    await expect(ed.getByRole("group", { name: /^Action:/ })).toBeHidden();
    await options.click();
    await ed.getByRole("radio", { name: "Make it move" }).click();
    await page.keyboard.press("Escape");
    await generate(page, "walking");
    // Round 5 (ruling 9): the frames play as a loop with ❚❚; the main button says how many it adds, its tip where.
    await expect(ed.locator(".ai-frames-at")).toHaveText("4 frames");
    const add = ed.getByRole("button", { name: "Add 4 frames" });
    await expect(add).toHaveAttribute("data-tip", /Adds 4 frames after frame 1/);
    await ed.getByRole("button", { name: "Pause" }).click();
    await expect(ed.getByRole("button", { name: "Play" })).toBeVisible();
    await expect(ed.locator(".ai-frames-at")).toHaveText(/^Frame \d of 4$/);
    // ← → step through the frames while it stands still.
    const at = Number((await ed.locator(".ai-frames-at").textContent())!.match(/\d/)![0]);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("ArrowRight");
    await expect(ed.locator(".ai-frames-at")).toHaveText(`Frame ${(at % 4) + 1} of 4`);
    const frames = (await project(page)).frames;
    await add.click();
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
    // A layer edit (edit-image-pixen) takes none of Fast's style words: no Options to set that wouldn't be sent.
    const trigger = ed.getByRole("button", { name: "Tool options" }).first();
    await trigger.click();
    await expect(ed.getByRole("radio", { name: "Fast", exact: true })).toBeVisible();
    await expect(ed.locator("#ai-options")).toHaveCount(0);
    await page.keyboard.press("Escape");
    const panel = ed.getByRole("complementary", { name: "Layers" });
    if (!(await panel.isVisible())) await ed.getByRole("button", { name: "Layers", exact: true }).click();
    await panel.getByRole("button", { name: "New layer", exact: true }).click();
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe a change to the whole picture");
    // The whole picture without a box goes out as the same layer edit: still none.
    await trigger.click();
    await expect(ed.getByRole("radio", { name: "Fast", exact: true })).toBeVisible();
    await expect(ed.locator("#ai-options")).toHaveCount(0);
    await page.keyboard.press("Escape");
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
    await generate(page, "a tree");
    await ed.getByRole("button", { name: "Keep" }).click();
    expect(generations(seen).map((s) => s.path)).toEqual(["api.openai.com/v1/images/generations"]);
    expect((await project(page)).layers).toBe(1); // A create on a blank drawing goes into its one layer (round 5).
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("ControlOrMeta+z");
    expect((await project(page)).layers).toBe(1);

    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await ed.getByRole("button", { name: "AI providers…" }).click();
    // The dialog loads on its own the first time: wait for it, or setUpKey would open it again.
    await expect(setupDialog(page)).toBeVisible();
    await setUpKey(page, "Gemini", "gm-test-KEY-0123456789");
    await generate(page, "a cloud");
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
    await generate(page, "a cat");
    await expect(ed.locator(".ai-float-text")).toContainText("Your PixelLab account is out of credit.");
    // Beside the bar the full message sits in the card, so no toast repeats it; the field keeps a ⚠ (round 5, ruling 5).
    await expect(ed.locator(".ai-warn")).toBeVisible();
    await expect(ed.locator(".ai-status")).toHaveCount(0);
    await expect(ed.locator(".toast").filter({ hasText: "Your PixelLab account is out of credit." })).toHaveCount(0);
    const link = ed.getByRole("link", { name: "Open PixelLab" });
    await expect(link).toBeVisible();
    expect(await link.evaluate((el) => [getComputedStyle(el).textDecorationLine, getComputedStyle(el).whiteSpace])).toEqual(["none", "nowrap"]);
    status = 429;
    await generate(page, "a cat");
    await expect(ed.locator(".ai-float-text")).toContainText("PixelLab is busy or you've hit its rate limit.");
  });

  test("keys: localStorage only when remembered, never in the project, exports or URLs", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY, false);
    const stores = () => page.evaluate(() => ({ local: JSON.stringify({ ...localStorage }), session: JSON.stringify({ ...sessionStorage }) }));
    let s = await stores();
    expect(s.local).not.toContain("KEYMARKER");
    expect(s.session).toContain("KEYMARKER");
    // No start-up flag: Generate shows by default.
    expect(s.local).not.toContain("pixiful:ai:ready");
    await generate(page, "a gem");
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
    await expect(setupDialog(page)).toBeVisible();
    await setUpKey(page, "PixelLab", KEY, true);
    s = await stores();
    expect(s.local).toContain("KEYMARKER");
    expect(s.session).not.toContain("KEYMARKER");
  });

  test("compact 280×280: Generate fills the tool grid and the prompt sits above the dock", async ({ page }) => {
    await mockProviders(page);
    await page.setViewportSize({ width: 280, height: 280 });
    await openApp(page);
    const ed = shadow(page);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    // No key in this browser: Generate asks for one first (with no words, it only sets up).
    await expect(ed.locator(".ai-connect")).toBeVisible();
    await ed.locator(".ai-go").click();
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
    await generate(page, "a gem");
    await expect(ed.locator(".ai-bar")).toHaveAttribute("data-phase", "results");
    const keep = ed.getByRole("button", { name: "Keep" });
    if (!(await keep.isVisible())) await ed.locator(".quick-options").click();
    await expect(ed.locator(".options-pop .ai-bar, .bar.ctx .ai-bar").getByRole("button", { name: "Discard" })).toBeVisible();
    const keepBox = (await keep.boundingBox())!;
    expect(keepBox.x + keepBox.width).toBeLessThanOrEqual(280);
    expect(keepBox.y + keepBox.height).toBeLessThanOrEqual(280);
    await keep.click();
    await expect.poll(async () => (await project(page)).layers).toBe(1); // A create on a blank drawing goes into its one layer (round 5).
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

  /** Set up PixelLab with the first-run notice already shown. */
  async function ready(page: Page, handle?: Parameters<typeof mockProviders>[1]): Promise<Seen[]> {
    const seen = await mockProviders(page, handle);
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    return seen;
  }

  test("a double Enter starts one run, with the first-run notice shown once", async ({ page }) => {
    const seen = await mockProviders(page, async (req) => {
      // Long enough that the second Enter of a double press lands while the first run still works.
      if (req.method === "POST") await new Promise((r) => setTimeout(r, 1000));
      return defaultReply(req);
    });
    await savedKeyWithoutNotice(page);
    await openApp(page);
    const ed = shadow(page);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await prompt(page).fill("a sword");
    // The notice asks nothing, so a double Enter (and a held key) can't answer anything unread: one run starts.
    await prompt(page).press("Enter");
    await prompt(page).press("Enter");
    await page.keyboard.down("Enter");
    await page.keyboard.up("Enter");
    await expect(ed.locator(".ai-offer")).toContainText("Generating with PixelLab.");
    await expect(ed.getByRole("dialog")).toHaveCount(0);
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    expect(generations(seen)).toHaveLength(1);
    await ed.getByRole("button", { name: "Discard" }).click();
    // Two quick Enters still make one request.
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
    // Round 5 (ruling 12): PixelLab's tiers sit side by side (Fast | Better | Best), with no Other models fold.
    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await expect(ed.getByRole("radiogroup", { name: "Model" }).getByRole("radio")).toHaveText(["Fast", "Better", "Best"]);
    await expect(ed.getByRole("button", { name: "Other models" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await pickModel(page, "Best");
    // The chip names provider and tier; its tip has the price and the balance.
    await expect(ed.locator(".ai-chip")).toHaveText("PixelLab · Best", { useInnerText: true });
    await expect(ed.locator(".ai-chip")).toHaveAttribute("data-tip", /8–15¢.per.run.·.\$24\.21.credits/);
    // One price format, beside Generate and read with it (ruling 11).
    await expect(ed.locator(".ai-go")).toHaveAccessibleName("Generate, 8–15¢");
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

  test("Discard can be undone from its toast; Esc in the prompt moves to the canvas and never discards", async ({ page }) => {
    await ready(page);
    const ed = shadow(page);
    await generate(page, "a gem");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await prompt(page).press("Escape");
    await expect(ed.locator(".stage canvas")).toBeFocused();
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await page.keyboard.press("Delete");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeHidden();
    const toast = ed.locator(".ai-offer");
    await expect(toast).toContainText("Result discarded");
    await toast.getByRole("button", { name: "Undo" }).click();
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await ed.getByRole("button", { name: "Keep" }).click();
    await expect.poll(async () => (await project(page)).layers).toBe(1); // A create on a blank drawing goes into its one layer (round 5).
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

  test("Keep on a result that changes nothing keeps nothing and says so", async ({ page }) => {
    // The provider hands back the very picture it was sent.
    await mockProviders(page, (req) => {
      if (req.path.endsWith("/edit-image-pixen")) return { json: { images: [{ type: "base64", base64: (JSON.parse(req.body) as { image: { base64: string } }).image.base64 }] } };
      return defaultReply(req);
    });
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
    await openApp(page);
    await drawSomething(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    const before = await flat(page);
    const steps = await undoLabel(page);
    await generate(page, "make it blue");
    await ed.getByRole("button", { name: "Keep" }).click();
    await expect(ed.locator(".toast:not([hidden])").filter({ hasText: "No changes to keep." })).toHaveCount(1);
    // Nothing kept: no undo step, the same pixels, and the bar is ready for the next request.
    await expect(ed.getByRole("button", { name: "Keep" })).toHaveCount(0);
    expect(await undoLabel(page)).toBe(steps);
    expect((await flat(page)).data).toEqual(before.data);
    expect((await project(page)).layers).toBe(1);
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
    // Round 5: Keep itself flashes (the hint under the art is gone).
    await expect(ed.getByRole("button", { name: "Keep" })).toHaveClass(/ai-flash/);
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    await ed.getByRole("button", { name: "Keep" }).click();
    // The box was not dropped by the tap: Keep wrote inside it only.
    const px = await flat(page);
    expect(px.data[(24 * 32 + 24) * 4 + 3]).toBe(0);
    await context.close();
  });

  test("a key with impossible characters is refused before any request; Remove all keys forgets everything", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    await openGenerateRow(page);
    const ed = shadow(page);
    const dialog = setupDialog(page);
    await keyField(page).fill("pl test “key”");
    await dialog.getByRole("button", { name: "Check and save" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("That key has characters that can't be right. Paste it again.");
    expect(seen).toEqual([]);
    await expect(dialog.getByRole("button", { name: "Remove all keys…" })).toHaveCount(0);
    await setUpKey(page, "PixelLab", KEY);
    await generate(page, "a gem");
    await ed.getByRole("button", { name: "Discard" }).click();
    // Sent prompts are kept for ↑ and Recent (R2), and the dialog says so.
    expect(await page.evaluate(() => localStorage.getItem("pixiful:ai:prompts"))).toBe(JSON.stringify([{ text: "a gem", scope: "create" }]));
    await ed.getByRole("button", { name: "Tool options" }).first().click();
    await ed.getByRole("button", { name: "AI providers…" }).click();
    await expect(dialog).toContainText("Anyone using this browser profile can use the key and see your recent prompts.");
    // Remove asks once more, in place.
    await dialog.getByRole("button", { name: "Remove all keys…" }).click();
    const sure = ed.getByRole("alertdialog", { name: "Remove all keys?" });
    await expect(sure).toContainText("This removes every saved key");
    // An alert dialog, described by what goes (round 5 a11y).
    await expect(sure).toHaveAccessibleDescription(/^This removes every saved key/);
    // Cancel goes back to the providers, nothing removed (M8).
    await sure.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Remove all keys…" })).toBeVisible();
    await dialog.getByRole("button", { name: "Remove all keys…" }).click();
    await sure.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(sure).toBeHidden();
    // Generate stays, asking for a key again; only Main › AI › Use AI hides it.
    await expect(ed.locator('[data-tool="generate"]')).toBeVisible();
    await expect(ed.locator(".ai-connect")).toBeVisible();
    const left = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("pixiful:ai")));
    expect(left).toEqual([]);
  });
});

test.describe("Generate tool in a host", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "mocked network flows run once");

  test("host-run only, loaded lazily: shown from the start, AI › Generate… selects it with no dialog; a host tool on P keeps P", async ({ page }) => {
    await page.route("**/ai-host-p/index.html", (route) => route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset=utf-8><style>body{margin:0} #box{width:1000px;height:680px}</style><div id=box></div>
<script type=module>
import { createPixelEditor } from "/lib/index.js";
const provider = { id: "demo", label: "Demo", origin: "this page", auth: "host", async connect() { return {
  models: () => [{ id: "m", label: "Demo model", kind: "pixel", edit: "source", transparency: "native", palette: "enforce", maxCount: 1 }],
  async run(req) { return { images: [{ image: { width: req.size.width, height: req.size.height, data: new Uint8ClampedArray(req.size.width * req.size.height * 4).fill(255) }, fit: "exact" }] }; },
} } };
window.el = await createPixelEditor(document.querySelector("#box"), { width: 16, height: 16, ai: { load: async () => ({ providers: [provider], notice: false }) } });
const c = await window.el.getController();
c.setHostTools([{ button: { label: "Pins", icon: ["M12 3v18"], key: "P", about: "Place pins" }, interaction: { label: "Pins", cursor: "crosshair", begin: () => {} } }]);
window.ready = true;
</script>`,
    }));
    await page.goto("ai-host-p/index.html");
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready);
    const ed = shadow(page);
    await expect(ed.locator('.rail [data-tool="generate"]')).toBeVisible();
    await openAiMenu(page, "Generate…");
    await expect(ed.getByRole("dialog")).toHaveCount(0);
    const tool = ed.locator('.rail [data-tool="generate"]');
    await expect(tool).toHaveAttribute("aria-pressed", "true");
    await expect(ed.locator(".stage canvas")).toBeFocused();
    expect(await tool.getAttribute("data-tip")).not.toMatch(/\|P\|/i);
  });

  test("a host's own access: Sign in opens the host's sign-in, a changed or rejected key is followed at once", async ({ page }) => {
    await page.route("**/ai-host-auth/index.html", (route) => route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta charset=utf-8><style>body{margin:0} #box{width:1000px;height:680px}</style><div id=box></div>
<script type=module>
import { createPixelEditor } from "/lib/index.js";
// The host's credentials and sign-in, as an app with its own account flow holds them.
window.host = { key: "", used: [], activity: [], signIns: 0, finish: null };
const auth = (message) => Object.assign(new Error(message), { name: "AiError", code: "auth" });
const studio = { id: "studio", label: "Studio", origin: "studio.example", auth: "host",
  async connect() {
    const key = host.key;
    if (!key) throw auth("Connect your Studio account to generate.");
    return {
      models: () => [{ id: "m", label: "Studio model", kind: "pixel", edit: "source", transparency: "native", palette: "enforce" }],
      async run(req) {
        host.used.push(key);
        if (key === "revoked") throw auth("");
        // A red dot on clear, not a flat fill: a flat picture is all background, comes back empty, and is never offered (round 6 QA, F2).
        const { width, height } = req.size, data = new Uint8ClampedArray(width * height * 4);
        data.set([200, 0, 0, 255], ((height >> 1) * width + (width >> 1)) * 4);
        return { images: [{ image: { width, height, data }, fit: "exact" }] };
      },
    };
  },
  signIn() { host.signIns++; return new Promise((done) => (host.finish = done)); },
};
window.el = await createPixelEditor(document.querySelector("#box"), { width: 16, height: 16, ai: {
  providers: [studio], notice: false, onActivity: (e) => host.activity.push(e.type === "error" ? "error:" + e.code : e.type),
} });
window.ready = true;
</script>`,
    }));
    await page.goto("ai-host-auth/index.html");
    await page.waitForFunction(() => (window as unknown as { ready?: boolean }).ready);
    const ed = shadow(page);
    const host = <T>(fn: string) => page.evaluate((f) => new Function(`return window.host.${f}`)() as unknown, fn) as Promise<T>;
    const signIn = ed.getByRole("button", { name: "Sign in", exact: true });
    // Signed out: the bar says the host's words, never asks for a key, and Generate opens the host's sign-in.
    await ed.locator('.rail [data-tool="generate"]').click();
    await expect(ed.locator(".ai-connect")).toHaveText("Connect your Studio account to generate.");
    await expect(ed.getByRole("button", { name: /Fix key|Add key/ })).toHaveCount(0);
    await generate(page, "a hat");
    expect(await host<number>("signIns")).toBe(1);
    // A second press opens the sign-in again (a host's that never closes blocks nothing); only the latest runs.
    await ed.locator(".ai-go").click();
    expect(await host<number>("signIns")).toBe(2);
    // The host's sign-in closes signed in: the providers are read again and the run goes on with the same words.
    await page.evaluate(() => { const h = (window as unknown as { host: { key: string; finish(): void } }).host; h.key = "first"; h.finish(); });
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    expect(await host<string[]>("used")).toEqual(["first"]);
    await ed.getByRole("button", { name: "Discard" }).click();
    // The host's key stops working: its own sign-in is one press away, and the host hears "auth".
    await page.evaluate(() => void ((window as unknown as { host: { key: string } }).host.key = "revoked"));
    await generate(page, "a hat");
    await expect(ed.locator(".ai-float-text")).toHaveText("Studio needs you to sign in again.");
    expect(await host<string[]>("activity")).toContain("error:auth");
    await signIn.click();
    await page.evaluate(() => { const h = (window as unknown as { host: { key: string; finish(): void } }).host; h.key = "second"; h.finish(); });
    await expect(ed.locator(".ai-float-text")).toBeHidden();
    // Another account, from now on: the next run uses its key, with no reload and no key dialog.
    await generate(page, "a hat");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    expect(await host<string[]>("used")).toEqual(["first", "revoked", "second"]);
    await expect(ed.getByRole("dialog")).toHaveCount(0);
  });
});

test.describe("Generate tool: retry and style words", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "mocked network flows run once");

  test("a rate limit offers Try again with a countdown, then sends the same request again", async ({ page }) => {
    let limited = true;
    const seen = await mockProviders(page, (req) => req.method === "POST" && limited
      ? { status: 429, json: { detail: "slow down" }, headers: { "retry-after": "3", "access-control-expose-headers": "retry-after" } }
      : defaultReply(req));
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    await generate(page, "a cat");
    // Round 5 (ruling 5): the field keeps a ⚠, the sentence is in one card beside the bar, and the main button is Try again.
    const again = ed.locator(".ai-bar .ai-go.ai-again");
    await expect(ed.locator(".ai-warn")).toBeVisible();
    await expect(ed.locator(".ai-float-text")).toContainText("PixelLab is busy or you've hit its rate limit.");
    await expect(ed.locator(".ai-float .ai-again")).toHaveCount(0);
    await expect(ed.locator(".ai-chip")).toBeVisible();
    await expect(again).toHaveClass(/primary/);
    // The prompt keeps its 240 px however the bar fills (ruling 6).
    const field = await ed.locator(".ai-prompt").boundingBox();
    expect(field!.width).toBeGreaterThanOrEqual(239);
    await expect(again).toHaveAccessibleName(/^Retry in [1-3] s, 1–2¢$/);
    // Still focusable while it counts down, saying why (A6).
    await expect(again).toHaveAttribute("aria-disabled", "true");
    // Enter in the words waits too: nothing is sent before the countdown ends.
    await prompt(page).focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    expect(generations(seen)).toHaveLength(1);
    await expect(again).toHaveAttribute("aria-disabled", "true");
    limited = false;
    await expect(again).toHaveAccessibleName("Try again, 1–2¢", { timeout: 5000 });
    await expect(again).not.toHaveAttribute("aria-disabled");
    await again.click();
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    const posts = generations(seen);
    expect(posts).toHaveLength(2);
    expect(posts[1]!.body).toBe(posts[0]!.body);
  });

  test("at 1280 the model chip, the words and the main button keep their places while it runs and while a rate limit counts down", async ({ page }, info) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    let release = () => {};
    const held = new Promise<void>((done) => (release = done));
    await mockProviders(page, async (req) => {
      if (req.method !== "POST") return defaultReply(req);
      await held;
      return { status: 429, json: { detail: "slow down" }, headers: { "retry-after": "30", "access-control-expose-headers": "retry-after" } };
    });
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    await prompt(page).fill("a cat");
    const at = async () => {
      const chip = (await ed.locator(".ai-chip").boundingBox())!;
      const field = (await prompt(page).boundingBox())!;
      // Generate, then Stop, then Retry in N s: one place, one width.
      const main = (await ed.locator(".ai-bar :is(.ai-go, .ai-stop)").boundingBox())!;
      return { chip: chip.x, field: field.width, main: [main.x, main.width] };
    };
    const idle = await at();
    // Sized to its words, not to a 17-letter countdown (live: 122 px). Measured in the bar's own font: Linux's DejaVu Sans
    // makes Generate itself 120 px, where Windows' Segoe UI makes it 100.
    const countdown = await ed.locator(".ai-bar .ai-go").evaluate((el) => {
      const probe = el.ownerDocument.createElement("span");
      probe.textContent = "Try again in 18 s";
      probe.style.cssText = "position: absolute; visibility: hidden; white-space: nowrap";
      el.append(probe);
      const css = getComputedStyle(el);
      const width = probe.getBoundingClientRect().width + parseFloat(css.paddingLeft) + parseFloat(css.paddingRight);
      probe.remove();
      return width;
    });
    expect(idle.main[1]).toBeLessThan(countdown);
    const still = async () => {
      const now = await at();
      expect(Math.abs(now.chip - idle.chip)).toBeLessThanOrEqual(1);
      expect(Math.abs(now.field - idle.field)).toBeLessThanOrEqual(1);
      expect(Math.abs(now.main[0]! - idle.main[0]!)).toBeLessThanOrEqual(1);
      expect(Math.abs(now.main[1]! - idle.main[1]!)).toBeLessThanOrEqual(1);
      expect(await ed.locator(".ai-bar").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    };
    await prompt(page).press("Enter");
    await expect(ed.getByRole("button", { name: "Stop" })).toBeVisible();
    // Live: the chip moved 42 px right as Stop took Generate's place and the state pushed the words aside.
    await still();
    // Round 6 (C7): no state in the bar while it runs; the time is on the canvas tag.
    await expect(ed.locator(".ai-bar .ai-status")).toHaveCount(0);
    release();
    await expect(ed.locator(".ai-bar .ai-go.ai-again")).toHaveAccessibleName(/^Retry in \d+ s/);
    // Live: 26 px left while "Try again in 18 s" counted down.
    await still();
    // The card's last line never holds its seconds alone ("19 s.").
    await expect(ed.locator(".ai-float-text")).toHaveCSS("text-wrap", /pretty/);
    await page.screenshot({ path: info.outputPath("1280-countdown.png") });
  });

  test("PixelLab's style choices read as an artist would; a changed one puts a dot on ▾ that names it", async ({ page }) => {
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
    // Round 5 (ruling 6): no option chips in the bar; a dot on ▾, whose tip names what isn't the default.
    await expect(ed.getByRole("group", { name: /^Options:/ })).toHaveCount(0);
    const trigger = ed.getByRole("button", { name: "Tool options" }).first();
    await expect(ed.locator(".app")).toHaveClass(/\bai-set\b/);
    await expect(trigger).toHaveAttribute("data-tip", /Generate · No outline, Side/);
    const dot = await trigger.locator(".dropdown-chevron").evaluate((el) => getComputedStyle(el, "::after").content);
    expect(dot).toBe('""');
    // The words keep their room: at least 240 px with settings changed.
    expect((await prompt(page).boundingBox())!.width).toBeGreaterThanOrEqual(239);
    await generate(page, "a cat");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    const body = JSON.parse(generations(seen)[0]!.body) as { outline?: string; view?: string };
    expect([body.outline, body.view]).toEqual(["lineless", "side"]);
    await ed.getByRole("button", { name: "Discard" }).click();
    await trigger.click();
    await ed.locator("#ai-options").click();
    await ed.getByRole("combobox", { name: "Outline" }).selectOption({ label: "Automatic" });
    await ed.getByRole("combobox", { name: "View" }).selectOption({ label: "Automatic" });
    await page.keyboard.press("Escape");
    await expect(ed.locator(".app")).not.toHaveClass(/\bai-set\b/);
    await expect(trigger).toHaveAttribute("data-tip", /Generate$/);
  });
});

test.describe("Generate tool: the live PixelLab run", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "mocked network flows run once");

  /** PixelLab's jobs (Pro, layer edits) answered at once with `count` results; the rest as by default. */
  const jobs = (count = 1) => (req: Seen) => {
    if (/\/(generate-image-v2|edit-image-pixen)$/.test(req.path)) return { json: { background_job_id: "job-1" } };
    if (req.path.endsWith("/background-jobs/job-1")) {
      return { json: { status: "completed", last_response: { images: Array.from({ length: count }, () => ({ type: "base64", base64: sprite(32, 32) })) } } };
    }
    return defaultReply(req);
  };

  async function start(page: Page, handle: Parameters<typeof mockProviders>[1] = jobs()): Promise<Seen[]> {
    const seen = await mockProviders(page, handle);
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    return seen;
  }

  /** Something drawn, then back to Generate. */
  async function art(page: Page): Promise<void> {
    await drawSomething(page);
    await shadow(page).locator(".stage canvas").focus();
    await page.keyboard.press("p");
  }

  /** The stage canvas's pixel over document pixel (x, y), as drawn (the preview included). */
  async function shown(page: Page, x: number, y: number): Promise<number[]> {
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    // As the page composites it, whatever the render backend (the vector layer over a GPU canvas).
    return screenAt(page, x, y);
  }

  const options = (page: Page) => shadow(page).getByRole("button", { name: "Tool options" }).first();

  /** Tool options ▾ › More › an action, then the popover closed. */
  async function pickAction(page: Page, name: string): Promise<void> {
    const ed = shadow(page);
    await options(page).click();
    const more = ed.getByRole("button", { name: "More" });
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
    // Only an action with no words and no options runs at once (L4); the rest are picked, then run.
    const now = ed.locator(".options-pop [data-now]").filter({ has: page.locator(`text="${name}"`) });
    if (await now.count()) {
      await now.click();
      await expect(ed.locator(".options-pop")).toHaveCount(0);
      return;
    }
    // A row that shows its options first ends in "…" (round 5).
    await ed.getByRole("radio", { name: new RegExp(`^${name}…?$`) }).click();
    if (await ed.locator(".options-pop").count()) await page.keyboard.press("Escape");
    await expect(ed.locator(".options-pop")).toHaveCount(0);
    // An action without words runs with Generate; one with words waits for them.
    if (await prompt(page).isHidden()) await ed.locator(".ai-go").click();
  }

  test("the bar keeps its size and the artwork its zoom through an action, an error and results", async ({ page }) => {
    let fail = false;
    const ok = jobs();
    await page.setViewportSize({ width: 800, height: 600 });
    await start(page, (req) => (fail && req.method === "POST" ? { status: 503, json: { detail: "The upstream image worker pool is saturated; please retry later." } }
      : req.path.endsWith("/animate-with-text-v3") ? { json: { background_job_id: "anim" } }
      : req.path.endsWith("/background-jobs/anim") ? { json: { status: "completed", last_response: { images: [0, 1, 2, 3].map(() => ({ type: "base64", base64: sprite(32, 32) })) } } }
      : ok(req)));
    await art(page);
    const ed = shadow(page);
    const bar = ed.locator(".ai-bar");
    const view = () => ed.locator(".stage canvas").getAttribute("data-view");
    const size = async () => {
      const b = (await bar.boundingBox())!;
      // One row: nothing inside the bar wraps or spills.
      expect(await bar.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
    };
    const zoom = await view();
    const idle = await size();
    await pickAction(page, "Make it move");
    expect(await size()).toEqual(idle);
    expect(await view()).toBe(zoom);
    fail = true;
    await generate(page, "walking slowly to the left");
    await expect(bar.locator(".ai-warn")).toBeVisible();
    expect(await size()).toEqual(idle);
    expect(await view()).toBe(zoom);
    fail = false;
    await ed.getByRole("group", { name: "Action: Make it move" }).getByRole("button", { name: "Clear" }).click();
    expect(await size()).toEqual(idle);
    await generate(page, "make it night");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    expect(await view()).toBe(zoom);
    // Results (‹ 1 of 3 ›, Try again, Discard, Keep) fit the same bar: the words give way.
    expect(await size()).toEqual(idle);
    // So do frames (❚❚ 4 frames, Before, Try again, Discard, Add 4 frames), with no second Tool options button.
    await ed.getByRole("button", { name: "Discard" }).click();
    await pickAction(page, "Make it move");
    await generate(page, "walking slowly to the left");
    await expect(ed.getByRole("button", { name: "Add 4 frames" })).toBeVisible();
    expect(await size()).toEqual(idle);
    await expect(ed.locator(".options-more")).toBeHidden();
  });

  for (const [width, height] of [[800, 600], [375, 812]] as const) {
    test(`at ${width}×${height} the popover with More open stays in the window and AI providers is reachable`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await start(page);
      await art(page);
      const ed = shadow(page);
      await options(page).click();
      await ed.getByRole("button", { name: "More" }).click();
      // The popover frame (Tool options sits in it and scrolls inside it).
      const pop = ed.locator(".options-pop").locator("xpath=..");
      const inside = async () => {
        await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
        const b = (await pop.boundingBox())!;
        expect(b.y).toBeGreaterThanOrEqual(0);
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.y + b.height).toBeLessThanOrEqual(height);
        expect(b.x + b.width).toBeLessThanOrEqual(width);
      };
      await inside();
      // An action's options open under it: placed again, still inside.
      await ed.getByRole("radio", { name: "Make it move" }).click();
      await inside();
      const providers = ed.getByRole("button", { name: "AI providers…" });
      await providers.scrollIntoViewIfNeeded();
      await expect(providers).toBeInViewport();
      await providers.click();
      await expect(ed.getByRole("dialog", { name: "AI providers" })).toBeVisible();
    });
  }

  test("each action keeps its own words, and an error goes once what is asked changes", async ({ page }) => {
    let fail = true;
    const ok = jobs();
    await start(page, (req) => (fail && req.method === "POST" ? { status: 503, json: {} } : ok(req)));
    await art(page);
    const ed = shadow(page);
    const error = ed.locator(".ai-bar .ai-warn:not([hidden])");
    await prompt(page).fill("make it night");
    await pickAction(page, "Make it move");
    // Its own empty field and hint, not the words meant for the picture.
    await expect(prompt(page)).toHaveValue("");
    await expect(prompt(page)).toHaveAttribute("placeholder", "How it moves, like “walking”");
    await generate(page, "walking");
    await expect(error).toBeVisible();
    // Typing makes a new request: the failure goes.
    await prompt(page).press("End");
    await prompt(page).pressSequentially("!");
    await expect(error).toHaveCount(0);
    await prompt(page).press("Enter");
    await expect(error).toBeVisible();
    // Back to words: their own draft, and no failure from the other request.
    await ed.getByRole("group", { name: "Action: Make it move" }).getByRole("button", { name: "Clear" }).click();
    await expect(prompt(page)).toHaveValue("make it night");
    await expect(error).toHaveCount(0);
    await pickAction(page, "Make it move");
    await expect(prompt(page)).toHaveValue("walking!");
    fail = false;
  });

  test("models keep their order; the chosen one is marked in place and its price is read with it", async ({ page }) => {
    await start(page);
    const ed = shadow(page);
    await pickModel(page, "Best");
    await options(page).click();
    // Round 5 (ruling 12): the tiers Fast | Better | Best, side by side; the chosen one's line says what it gives and its price.
    const models = ed.locator(".options-pop").getByRole("radiogroup", { name: "Model" }).getByRole("radio");
    await expect(models).toHaveCount(3);
    await expect(models.nth(0)).toHaveAccessibleName("Fast");
    await expect(models.nth(1)).toHaveAccessibleName("Better");
    await expect(models.nth(2)).toHaveAccessibleName("Best");
    await expect(models.nth(2)).toHaveAttribute("aria-checked", "true");
    await expect(models.nth(2)).toHaveAttribute("data-tip", /8–15¢/);
    await expect(ed.locator("#ai-model-about")).toHaveText(/^The most detail, and slowest\..* · 8–15¢\sper\srun$/);
    // One Tab stop for the model choice; arrows move and choose (A1); Esc goes back to the ▾ that opened it (A3; round 6, D12: the one door).
    expect(await models.evaluateAll((els) => els.map((el) => (el as HTMLElement).tabIndex))).toEqual([-1, -1, 0]);
    await page.keyboard.press("Escape");
    const trigger = ed.getByRole("button", { name: "Tool options" }).first();
    await trigger.click();
    await models.nth(2).focus();
    await page.keyboard.press("ArrowUp");
    await expect(models.nth(1)).toBeFocused();
    await expect(models.nth(1)).toHaveAttribute("aria-checked", "true");
    await page.keyboard.press("Escape");
    await expect(ed.locator(".options-pop")).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(ed.locator(".ai-chip")).toHaveText("PixelLab · Better", { useInnerText: true });
  });

  test("‹ › keep focus; Keep hands focus to the drawing so Ctrl+Z undoes it; the hint follows Undo", async ({ page }) => {
    await start(page, jobs(3));
    const ed = shadow(page);
    await pickModel(page, "Best");
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe what to draw");
    await generate(page, "a knight");
    await expect(ed.locator(".ai-count")).toHaveText("1 of 3");
    // Try again is read with Pro's price, and the results still fit the bar (nothing spills under Tool options).
    await expect(ed.locator(".ai-bar .ai-again")).toHaveAccessibleName("Try again, 8–15¢");
    expect(await ed.locator(".ai-bar").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    const next = ed.getByRole("button", { name: "Next result" });
    await next.click();
    await expect(ed.locator(".ai-count")).toHaveText("2 of 3");
    await expect(next).toBeFocused();
    await next.click();
    await expect(ed.locator(".ai-count")).toHaveText("3 of 3");
    await expect(next).toBeFocused();
    await ed.getByRole("button", { name: "Keep" }).click();
    await expect.poll(async () => (await project(page)).layers).toBe(1); // A create on a blank drawing goes into its one layer (round 5).
    await expect(ed.locator(".stage canvas")).toBeFocused();
    // Round 6 (A4): the words stay to refine and run again; the hint is for what is there now.
    await expect(prompt(page)).toHaveValue("a knight");
    await expect(prompt(page)).not.toHaveAttribute("placeholder", "Describe what to draw");
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(async () => (await project(page)).layers).toBe(1);
    await expect(prompt(page)).toHaveAttribute("placeholder", "Describe what to draw");
    // Undo of Keep brings the three results back (round 6, A4).
    await expect(ed.locator(".ai-count")).toHaveText("3 of 3");
  });

  test("an action this canvas is too small for at any box is not listed", async ({ page }) => {
    await start(page);
    await art(page);
    const ed = shadow(page);
    await options(page).click();
    await ed.getByRole("button", { name: "More" }).click();
    // Round 5 (ruling 14): Fix upscaled pixel art needs 256 × 256, which this 32 × 32 canvas never has.
    await expect(ed.getByRole("radio", { name: /Fix upscaled pixel art/ })).toHaveCount(0);
    await expect(ed.getByRole("button", { name: /Fix upscaled pixel art/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
    // More stays open the next time, for this session.
    await options(page).click();
    await expect(ed.getByRole("button", { name: "More" })).toHaveAttribute("aria-expanded", "true");
  });

  test("a layer's result previews at that layer, under the layers above it", async ({ page }) => {
    await start(page);
    const ed = shadow(page);
    await drawSomething(page);
    const panel = ed.getByRole("complementary", { name: "Layers" });
    if (!(await panel.isVisible())) await ed.getByRole("button", { name: "Layers", exact: true }).click();
    await panel.getByRole("button", { name: "New layer", exact: true }).click();
    await ed.locator(".stage canvas").focus();
    await drawLine(page, [1, 16], [30, 16]);
    await panel.locator(".layer").filter({ hasText: "Layer 1" }).locator(".thumb").click();
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    const line = await shown(page, 16, 16);
    const replaced = await shown(page, 2, 2);
    await pickAction(page, "Clean up");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    // The result (a red square in the middle) stands in for Layer 1: the line above still covers it…
    expect(await shown(page, 16, 16)).toEqual(line);
    // …it shows where nothing is above it…
    const [r, g, b] = await shown(page, 12, 12);
    expect(r).toBeGreaterThan(150);
    expect(Math.max(g!, b!)).toBeLessThan(110);
    // …and Layer 1's own pixels that it replaces are gone from the preview.
    expect(await shown(page, 2, 2)).not.toEqual(replaced);
  });

  /** The document's rectangle on the stage, in page pixels. */
  const artBox = (page: Page) => page.evaluate(() => {
    const c = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
    const [panX, panY, zoom, dpr] = c.dataset.view!.split(",").map(Number) as [number, number, number, number];
    const b = c.getBoundingClientRect();
    return { x: b.left + panX / dpr, y: b.top + panY / dpr, width: (32 * zoom) / dpr, height: (32 * zoom) / dpr };
  });
  const apart = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
    a.x >= b.x + b.width - 0.5 || a.x + a.width <= b.x + 0.5 || a.y >= b.y + b.height - 0.5 || a.y + a.height <= b.y + 0.5;

  for (const n of [2, 16]) {
    test(`${n} results are one line of thumbnails by the bar or the edge, paged with ← →`, async ({ page }) => {
      await start(page, jobs(n));
      const ed = shadow(page);
      await pickModel(page, "Best");
      await generate(page, "a knight");
      // Round 5 (ruling 8): one line for 2 to 64 results (the grid is gone); it scrolls past its room.
      // Round 6 (A3): a row under the bar, or where the row would cover the art a column beside it, two columns from 16 (round 6 QA, D4).
      const row = ed.getByRole("listbox", { name: "Results" });
      await expect(row.getByRole("option")).toHaveCount(n);
      await expect(row).not.toHaveClass(/ai-grid|ai-sheet/);
      const vertical = (await row.getAttribute("aria-orientation")) === "vertical";
      const lines = await row.getByRole("option").evaluateAll((all, v) => new Set(all.map((o) => (v ? (o as HTMLElement).offsetLeft : (o as HTMLElement).offsetTop))).size, vertical);
      expect(lines).toBe(vertical && n >= 16 ? 2 : 1);
      expect(apart((await row.boundingBox())!, await artBox(page))).toBe(true);
      await row.getByRole("option", { name: "Result 1", exact: true }).click();
      await page.keyboard.press("ArrowRight");
      await expect(ed.locator(".ai-count")).toHaveText(`2 of ${n}`);
      await expect(row.getByRole("option", { name: "Result 2", exact: true })).toBeFocused();
      await page.keyboard.press("ArrowLeft");
      await expect(ed.locator(".ai-count")).toHaveText(`1 of ${n}`);
    });
  }

  // Round 6 (A3) replaced M8's refit: the strip never changes the zoom; it moves clear of the art instead.
  test("the results strip never covers or refits the artwork, and stays anchored through a resize (round 6, A3)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page, jobs(16));
    const ed = shadow(page);
    await pickModel(page, "Best");
    const zoom = await ed.locator(".stage canvas").getAttribute("data-view");
    await generate(page, "a knight");
    const row = ed.getByRole("listbox", { name: "Results" });
    await expect(row.getByRole("option")).toHaveCount(16);
    expect(await ed.locator(".stage canvas").getAttribute("data-view")).toBe(zoom);
    const settle = () => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    const check = async () => {
      await settle();
      const r = (await row.boundingBox())!;
      const bar = (await ed.locator(".bar.ctx").boundingBox())!;
      const app = (await ed.locator(".app").boundingBox())!;
      if ((await row.getAttribute("aria-orientation")) === "vertical") {
        // A column 12 px right of the art, inside the editor (round 6 QA, D4).
        const art = await artBox(page);
        expect(Math.abs(art.x + art.width + 12 - r.x)).toBeLessThanOrEqual(1);
        expect(r.x + r.width).toBeLessThanOrEqual(app.x + app.width - 8 + 0.5);
      } else {
        // 8 px under the bar, centered on it.
        expect(Math.abs(r.y - (bar.y + bar.height + 8))).toBeLessThanOrEqual(1);
        expect(Math.abs(r.x + r.width / 2 - (bar.x + bar.width / 2))).toBeLessThanOrEqual(1);
      }
      expect(apart(r, await artBox(page))).toBe(true);
    };
    await check();
    await page.setViewportSize({ width: 800, height: 600 });
    await settle();
    await page.setViewportSize({ width: 1280, height: 800 });
    await check();
    for (const [width, height] of [[375, 812], [280, 600], [1280, 800]] as const) await page.setViewportSize({ width, height });
    await check();
  });

  test("the results row stays clear of the bar and the palette in a smaller window", async ({ page }) => {
    await start(page, jobs(12));
    const ed = shadow(page);
    await pickModel(page, "Best");
    await generate(page, "a knight");
    const grid = ed.getByRole("listbox", { name: "Results" });
    await expect(grid.getByRole("option")).toHaveCount(12);
    // A smaller window: the row stays by the bar, never over it or the palette (M3).
    await page.setViewportSize({ width: 800, height: 600 });
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    const clear = async (other: string) => {
      const a = (await grid.boundingBox())!;
      const b = (await ed.locator(other).boundingBox())!;
      return a.x >= b.x + b.width || a.x + a.width <= b.x || a.y >= b.y + b.height || a.y + a.height <= b.y;
    };
    expect(await clear(".bar.ctx")).toBe(true);
    expect(await clear(".palette")).toBe(true);
  });

  test("on a phone, results keep the count, Before, Try again, Discard and Keep in the bar above the dock", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await start(page, jobs(3));
    const ed = shadow(page);
    await pickModel(page, "Best");
    await generate(page, "a knight");
    const bar = ed.locator(".bar.ctx .ai-bar");
    await expect(bar).toHaveAttribute("data-phase", "results");
    // The words wait (folded away) so the decision fits; focus stays in the editor (the drawing took it while it ran).
    await expect(bar.getByRole("button", { name: "Keep" })).toBeVisible();
    // ‹ › give way on phones: the count opens the sheet, ← → page (round 6 QA, D9).
    await expect(bar.getByRole("button", { name: /^Result 1 of 3/ })).toBeVisible();
    await expect(bar.getByRole("button", { name: "Next result" })).toBeHidden();
    for (const name of ["Before", "Try again, 8–15¢", "Discard"]) await expect(bar.getByRole("button", { name, exact: true })).toBeVisible();
    // No thumbnails until the count is pressed (ruling 1).
    await expect(ed.getByRole("listbox", { name: "Results" })).toBeHidden();
    await expect(prompt(page)).toBeHidden();
    await expect(ed.locator(".stage canvas")).toBeFocused();
    expect(await bar.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await project(page)).layers).toBe(1); // A create on a blank drawing goes into its one layer (round 5).
    await expect(prompt(page)).toBeVisible();
  });

  test("each model keeps its own option values for the session", async ({ page }) => {
    await start(page);
    const ed = shadow(page);
    await options(page).click();
    await ed.locator("#ai-options").click();
    await ed.getByRole("combobox", { name: "Outline" }).selectOption({ label: "No outline" });
    await ed.getByRole("radio", { name: "Best", exact: true }).click();
    await ed.getByRole("radio", { name: "Fast", exact: true }).click();
    // Back on Fast: its outline is still the one chosen (it was reset on every switch).
    await expect(ed.getByRole("combobox", { name: "Outline" }).locator("option:checked")).toHaveText("No outline");
  });

  test("switching the tier in the popover moves neither the model's name, the price, Generate nor the popover", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await start(page);
    const ed = shadow(page);
    const chip = ed.locator(".ai-chip");
    await options(page).click();
    const right = async (sel: string) => { const b = (await ed.locator(sel).first().boundingBox())!; return Math.round(b.x + b.width); };
    const at = async () => [await right(".ai-chip"), await right(".ai-fee"), await right(".ai-go"), await right(".options-pop"), Math.round((await ed.locator(".options-pop").boundingBox())!.x)];
    const first = await at();
    for (const name of ["Better", "Best", "Fast"]) {
      await ed.getByRole("radio", { name, exact: true }).click();
      await expect(chip).toHaveText(new RegExp(`${name}$`), { useInnerText: true });
      expect(await at()).toEqual(first);
    }
  });

  test("picking an action redraws the open popover, and an armed action shows no model Options (M10)", async ({ page }) => {
    await start(page);
    await art(page);
    const ed = shadow(page);
    await options(page).click();
    await ed.getByRole("radio", { name: "Better", exact: true }).click();
    await expect(ed.locator("#ai-options")).toBeVisible();
    const more = ed.getByRole("button", { name: "More" });
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
    await ed.getByRole("radio", { name: "Make it move…" }).click();
    await expect(ed.locator(".options-pop")).toBeVisible();
    await expect(ed.getByRole("radio", { name: "Make it move…" })).toHaveAttribute("aria-checked", "true");
    await expect(ed.locator("#ai-options")).toHaveCount(0);
  });

  test("an armed action that every model runs the same way names no model; its options are under ▾", async ({ page }) => {
    const seen = await start(page);
    await art(page);
    const ed = shadow(page);
    const chip = ed.locator(".ai-chip");
    /** Chosen in More, not run (pickAction presses Apply for one without words). */
    const arm = async (name: string) => {
      await options(page).click();
      const more = ed.getByRole("button", { name: "More" });
      if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
      await ed.getByRole("radio", { name: `${name}…` }).click();
      await page.keyboard.press("Escape");
      await expect(ed.getByRole("group", { name: `Action: ${name}` })).toBeVisible();
    };
    // Reduce colors is the same call on Fast, Better and Best: the model isn't a choice here, its options are.
    await arm("Reduce colors");
    await expect(chip).toHaveCount(0);
    await options(page).click();
    await expect(ed.getByRole("combobox", { name: "Colors to use" })).toBeVisible();
    await page.keyboard.press("Escape");
    // Convert to pixel art differs by model: the model chip stays.
    await ed.getByRole("group", { name: "Action: Reduce colors" }).getByRole("button", { name: "Clear" }).click();
    await arm("Convert to pixel art");
    await expect(chip).toHaveText("PixelLab · Fast", { useInnerText: true });
    expect(generations(seen)).toHaveLength(0);
  });

  for (const [width, height] of [[1024, 700], [800, 600], [375, 812], [280, 600]] as const) {
    test(`at ${width}×${height} no bar label is cut short of its first word, and nothing spills out of the bar`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await start(page, async (req) => {
        if (req.method !== "POST") return defaultReply(req);
        await new Promise((done) => setTimeout(done, 4000));
        return { status: 503, json: {} };
      });
      await art(page);
      const ed = shadow(page);
      // Panels open take the bar's room (live: "D…" and "Pixel a…" while running at 1024 with Layers and the timeline).
      if (width >= 1024) {
        await ed.getByRole("button", { name: "Layers", exact: true }).click();
        await ed.getByRole("button", { name: "Animate", exact: true }).click();
        await ed.locator(".stage canvas").focus();
        await page.keyboard.press("p");
      }
      const cut = () => ed.locator(".ai-bar").evaluate((bar) => {
        const out: string[] = [];
        for (const el of bar.querySelectorAll<HTMLElement>(".ai-act > span, .ai-chip .dropdown-content, .ai-status > span:not([aria-hidden])")) {
          if (!el.offsetParent || !el.textContent) continue;
          const probe = document.createElement("span");
          probe.style.cssText = "position:absolute;visibility:hidden;white-space:pre";
          const cs = getComputedStyle(el);
          Object.assign(probe.style, { fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, letterSpacing: cs.letterSpacing });
          probe.textContent = el.textContent.split(/\s/)[0]!;
          el.ownerDocument.body.append(probe);
          if (el.getBoundingClientRect().width + 0.5 < probe.getBoundingClientRect().width) out.push(el.textContent);
          probe.remove();
        }
        // A cut action name shows its "…": its first word alone would read as the whole name ("Make" for Make it move).
        for (const el of bar.querySelectorAll<HTMLElement>(".ai-act .ai-wr")) if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth < 8) out.push(`${el.parentElement!.textContent} shows no …`);
        // Whatever can't shrink must still fit: a bar wider than its box clips Stop (800 × 600 while running).
        if (bar.scrollWidth > bar.clientWidth + 1) out.push(`bar overflows by ${bar.scrollWidth - bar.clientWidth}px`);
        return out;
      });
      expect(await cut()).toEqual([]);
      await options(page).click();
      await ed.getByRole("button", { name: "More" }).click();
      await ed.getByRole("radio", { name: "Draw in this style…" }).click();
      await page.keyboard.press("Escape");
      await prompt(page).fill("a knight in silver armor");
      expect(await cut()).toEqual([]);
      // While it runs, and once it fails.
      await ed.locator(".ai-go").click();
      if (width >= 800) {
        await expect(ed.getByRole("button", { name: "Stop" })).toBeVisible();
        expect(await cut()).toEqual([]);
      }
      await expect(ed.locator(".ai-float-text")).toBeVisible({ timeout: 10_000 });
      expect(await cut()).toEqual([]);
    });
  }

  test("a server error's Details lead with the HTTP status, and its message asks for no other words", async ({ page }) => {
    await start(page, (req) => (req.method === "POST" ? { status: 500, json: { detail: "stubbed server error" } } : defaultReply(req)));
    const ed = shadow(page);
    await generate(page, "a cat");
    await expect(ed.locator(".ai-float-text")).toHaveText("PixelLab didn't finish. Try again in a minute.");
    await ed.locator(".ai-float").getByRole("button", { name: "Details" }).click();
    const details = ed.getByRole("dialog", { name: "Details" });
    await expect(details).toContainText("HTTP 500");
    await expect(details).toContainText("stubbed server error");
  });

  test("a number past its range reads as the value kept", async ({ page }) => {
    await start(page);
    await art(page);
    const ed = shadow(page);
    await options(page).click();
    await ed.getByRole("button", { name: "More" }).click();
    await ed.getByRole("radio", { name: "Reduce colors…" }).click();
    const count = ed.getByRole("spinbutton", { name: "Number of colors" });
    await count.fill("999");
    await count.press("Tab");
    await expect(count).toHaveValue("256");
    // Closed and opened again, it still reads 256.
    await page.keyboard.press("Escape");
    await options(page).click();
    await expect(ed.getByRole("spinbutton", { name: "Number of colors" })).toHaveValue("256");
  });

  test("a paid job that fails says what it cost", async ({ page }) => {
    await start(page, (req) => {
      if (req.path.endsWith("/generate-image-v2")) return { json: { background_job_id: "job-1" } };
      if (req.path.endsWith("/background-jobs/job-1")) return { json: { status: "failed", usage: { type: "usd", usd: 0.02 }, last_response: { error: "GPU fault" } } };
      return defaultReply(req);
    });
    const ed = shadow(page);
    await pickModel(page, "Best");
    await generate(page, "a knight");
    await expect(ed.locator(".ai-float-text")).toHaveText("PixelLab couldn't finish this: GPU fault. It cost 2¢.", { timeout: 15_000 });
  });

  test("on an empty frame of an animation, More still lists the extras that work across frames", async ({ page }) => {
    await start(page);
    await art(page);
    const ed = shadow(page);
    await ed.getByRole("button", { name: "Animate", exact: true }).click();
    await ed.getByRole("button", { name: "New frame", exact: true }).click();
    await expect.poll(async () => (await project(page)).frames).toBe(2);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await options(page).click();
    const more = ed.getByRole("button", { name: "More" });
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
    // The art is on the other frame: Edit all frames and Reduce colors in all frames work; a picture extra has nothing here.
    await expect(ed.getByRole("radio", { name: "Edit all frames…" })).toBeVisible();
    await expect(ed.getByRole("radio", { name: /^Reduce colors in all frames/ })).toBeVisible();
    await expect(ed.getByRole("radio", { name: /^Remove background/ })).toHaveCount(0);
    // Copy look copies this frame, which is empty.
    await expect(ed.getByRole("radio", { name: /^Copy look/ })).toHaveCount(0);
  });

  test("Edit all frames on more frames than one run takes shows the price of every part, then runs them in turn", async ({ page }) => {
    // Each edit-animation-v2 call answers one frame per frame sent.
    const seen = await start(page, (req) => {
      if (req.method === "POST" && req.path.endsWith("/edit-animation-v2")) return { json: { background_job_id: `ef-${(JSON.parse(req.body) as { frames: unknown[] }).frames.length}` } };
      const n = /\/background-jobs\/ef-(\d+)$/.exec(req.path)?.[1];
      if (n) return { json: { status: "completed", usage: { type: "usd", usd: 0.08 }, last_response: { images: Array.from({ length: +n }, () => ({ type: "base64", base64: sprite(32, 32) })) } } };
      return defaultReply(req);
    });
    await art(page);
    const ed = shadow(page);
    await ed.getByRole("button", { name: "Animate", exact: true }).click();
    for (let i = 0; i < 16; i++) await ed.getByRole("button", { name: "New frame", exact: true }).click();
    await expect.poll(async () => (await project(page)).frames).toBe(17);
    await ed.getByRole("option", { name: "Frame 1", exact: true }).click();
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    // Its row says the same price as the bar will: one price for every part (M11).
    await options(page).click();
    const more = ed.getByRole("button", { name: "More" });
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
    const row = ed.getByRole("radio", { name: "Edit all frames…" });
    await expect(row.locator(".ai-row-price")).toHaveText("16–30¢");
    await expect(row).toHaveAccessibleDescription(/16–30¢$/);
    await row.click();
    await page.keyboard.press("Escape");
    // 17 frames at 32 px: 16 per run, so two parts, priced together before anything is sent.
    await expect(ed.locator(".ai-bar .ai-go")).toHaveAccessibleName("Generate, 16–30¢, runs in 2 parts");
    await generate(page, "give him a red cape");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible({ timeout: 10_000 });
    const posts = generations(seen).filter((s) => s.path.endsWith("/edit-animation-v2"));
    expect(posts.map((s) => (JSON.parse(s.body) as { frames: unknown[] }).frames.length)).toEqual([9, 8]);
  });

  test("Remove all keys also forgets this session's action words, action options and More's open state", async ({ page }) => {
    await start(page);
    await art(page);
    const ed = shadow(page);
    await pickAction(page, "Make it move");
    await prompt(page).fill("jumping");
    await options(page).click();
    const frames = ed.getByRole("spinbutton", { name: "Frames" });
    await frames.fill("12");
    await frames.press("Tab");
    await ed.getByRole("button", { name: "AI providers…" }).click();
    await ed.getByRole("dialog", { name: "AI providers" }).getByRole("button", { name: "Remove all keys…" }).click();
    await ed.getByRole("alertdialog", { name: "Remove all keys?" }).getByRole("button", { name: "Remove", exact: true }).click();
    await setUpKey(page, "PixelLab", KEY);
    await options(page).click();
    await expect(ed.getByRole("button", { name: "More" })).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Escape");
    await pickAction(page, "Make it move");
    await expect(prompt(page)).toHaveValue("");
    await options(page).click();
    await expect(ed.getByRole("spinbutton", { name: "Frames" })).toHaveValue("8");
  });

  test("Use AI off: back to the tool before Generate, P is free, a key check never turns it on, and it stays off after a reload", async ({ page }) => {
    await mockProviders(page);
    await openApp(page);
    const ed = shadow(page);
    const tool = ed.locator('.rail [data-tool="generate"]');
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("e");
    await expect(ed.locator('.rail [data-tool="eraser"]')).toHaveAttribute("aria-pressed", "true");
    await setUpKey(page, "PixelLab", KEY);
    await openAiMenu(page, "Use AI");
    await expect(tool).toBeHidden();
    await expect(ed.locator('.rail [data-tool="eraser"]')).toHaveAttribute("aria-pressed", "true");
    await expect(ed.locator(".notice")).toHaveText("AI is off on this device. Turn it back on in Main menu › AI › Use AI.");
    expect(await page.evaluate(() => localStorage.getItem("pixiful-ai-off"))).toBe("1");
    // P is free while AI is off: no tool, no dialog.
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await expect(tool).toBeHidden();
    await expect(ed.getByRole("dialog")).toHaveCount(0);
    // A key checked in AI providers while off leaves it off.
    await openAiMenu(page, "AI providers");
    await keyField(page).fill(KEY);
    await setupDialog(page).getByRole("button", { name: "Check and save" }).click();
    await expect(setupDialog(page)).toBeHidden();
    await expect(tool).toBeHidden();
    // Off survives a reload, with the key still saved.
    await page.reload();
    await page.waitForFunction(() => document.body.classList.contains("ready"));
    await expect(tool).toBeHidden();
    await ed.locator(".doc-btn").click();
    await ed.getByRole("menuitem", { name: "AI", exact: true }).click();
    await expect(ed.getByRole("menuitemcheckbox", { name: "Use AI" })).toHaveAttribute("aria-checked", "false");
    // AI › Generate… turns it back on and selects it.
    await ed.getByRole("menuitem", { name: "Generate…", exact: true }).click();
    await expect(tool).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => localStorage.getItem("pixiful-ai-off"))).toBeNull();
    await page.reload();
    await page.waitForFunction(() => document.body.classList.contains("ready"));
    await expect(tool).toBeVisible();
  });

  test("first use: a cancelled Generate never runs later, even once a key is saved", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    const ed = shadow(page);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await prompt(page).fill("a blue gem");
    await ed.locator(".ai-go").click();
    await expect(setupDialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(setupDialog(page)).toBeHidden();
    await setUpKey(page, "PixelLab", KEY);
    await page.waitForTimeout(300);
    expect(seen.filter((r) => r.method === "POST")).toHaveLength(0);
    await expect(prompt(page)).toHaveValue("a blue gem");
  });

  test("first use: Save and generate runs the words typed before setup, once", async ({ page }) => {
    const seen = await mockProviders(page);
    await openApp(page);
    const ed = shadow(page);
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    await prompt(page).fill("a blue gem");
    await ed.locator(".ai-go").click();
    const dialog = setupDialog(page);
    await keyField(page).fill(KEY);
    await dialog.getByRole("button", { name: "Save and generate" }).click();
    await expect(dialog).toBeHidden();
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    const posts = seen.filter((r) => r.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0]!.body).toContain("a blue gem");
    // Saving another key later starts nothing by itself.
    await ed.getByRole("button", { name: "Discard" }).click();
    await openAiMenu(page, "AI providers");
    await setupDialog(page).getByRole("radio", { name: /OpenAI/ }).check();
    await keyField(page).fill("sk-test-0000000000000000");
    await setupDialog(page).getByRole("button", { name: "Check and save" }).click();
    await expect(setupDialog(page)).toBeHidden();
    expect(seen.filter((r) => r.method === "POST")).toHaveLength(1);
  });

  test("a layer drawn on during the run: Keep puts the result on a new layer and says so", async ({ page }) => {
    await start(page, async (req) => {
      if (req.method === "POST") await new Promise((done) => setTimeout(done, 1500));
      return defaultReply(req);
    });
    await art(page);
    const ed = shadow(page);
    await pickAction(page, "Clean up");
    // While it runs, the bar still names what runs.
    await expect(ed.getByRole("button", { name: "Stop" })).toBeVisible();
    await expect(ed.locator(".ai-bar .ai-act")).toContainText("Clean up");
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("b");
    await drawLine(page, [20, 4], [28, 4]);
    await expect(ed.locator('[data-tool="generate"]')).toHaveAttribute("data-ai-state", "ready");
    await page.keyboard.press("p");
    await ed.getByRole("button", { name: "Keep" }).click();
    await expect(ed.locator(".feedback").getByText("The layer changed since the AI started, so the result went on a new layer.")).toBeVisible();
    await expect.poll(async () => (await project(page)).layers).toBe(2);
  });

  // ─────────────── round 5 layout (docs/research/ai/ux-decision.md, round 5 rulings)

  for (const [width, height] of [[280, 280], [375, 812]] as const) {
    test(`at ${width}×${height} results keep Keep visible in the bar, with the words folded away`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await start(page, jobs(3));
      const ed = shadow(page);
      await pickModel(page, "Best");
      await generate(page, "a knight");
      const bar = ed.locator(".bar.ctx .ai-bar");
      await expect(bar).toHaveAttribute("data-phase", "results");
      // Ruling 1: compact results live in the bar alone; nothing in it spills.
      const keep = bar.getByRole("button", { name: "Keep" });
      await expect(keep).toBeInViewport({ ratio: 1 });
      // On phones ‹ › give way and the count opens the sheet (round 6 QA, D9).
      await expect(bar.getByRole("button", { name: /^Result 1 of 3/ })).toBeInViewport({ ratio: 1 });
      await expect(prompt(page)).toBeHidden();
      expect(await bar.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await keep.click();
      await expect.poll(async () => (await project(page)).layers).toBe(1); // A create on a blank drawing goes into its one layer (round 5).
    });
  }

  test("on a phone an armed action's chip names it in full, shortening with … only when the bar has no room", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await start(page);
    await art(page);
    await pickAction(page, "Make it move");
    const ed = shadow(page);
    const group = ed.getByRole("group", { name: "Action: Make it move" });
    await expect(group.getByRole("button", { name: "Clear Make it move" })).toBeVisible();
    // Live at 375: "Make ×", its first word alone, read as the whole name.
    await expect(group.locator(":scope > span")).toHaveText("Make it move");
    expect(await group.locator(".ai-wr").evaluate((el) => [el.scrollWidth <= el.clientWidth + 1, getComputedStyle(el).textOverflow])).toEqual([true, "ellipsis"]);
    expect(await ed.locator(".bar.ctx").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  });

  test("on a 375×812 touch screen an armed Make it move reads in full, and while it runs the bar keeps Stop and the tag its seconds", async ({ browser }, info) => {
    // Touch: 44 px controls. Live, the running bar outgrew the phone by 14 px as its seconds grew and folded into the dock's ▾ with Stop.
    const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 }, serviceWorkers: "block" });
    const page = await context.newPage();
    await start(page, (req) => (req.path.endsWith("/animate-with-text-v3") ? "hang" : jobs()(req)));
    await art(page);
    await pickAction(page, "Make it move");
    const ed = shadow(page);
    const ctx = ed.locator(".bar.ctx");
    const bar = ctx.locator(".ai-bar");
    /** Whatever shows in the bar, left to right, overlapping nothing and inside it. */
    const tidy = () => bar.evaluate((el) => {
      const out: string[] = [];
      const shown = [...el.querySelectorAll<HTMLElement>(":scope > .ai-act, :scope > .ai-prompt, .ai-rest > *")].filter((x) => x.offsetWidth)
        .map((x) => ({ name: x.className, r: x.getBoundingClientRect() })).sort((a, b) => a.r.left - b.r.left);
      for (let i = 1; i < shown.length; i++) if (shown[i]!.r.left < shown[i - 1]!.r.right - 0.5) out.push(`${shown[i - 1]!.name} overlaps ${shown[i]!.name}`);
      const ctx = el.closest(".bar")!;
      const box = ctx.getBoundingClientRect();
      if (shown.some((x) => x.r.left < box.left - 0.5 || x.r.right > box.right + 0.5)) out.push("spills out of the options bar");
      if (ctx.scrollWidth > ctx.clientWidth + 1) out.push("options bar overflows");
      return out;
    });
    const group = ed.getByRole("group", { name: "Action: Make it move" });
    // Live: "Make it …", with "2–9¢" pressed between the words and Generate. Generate's name keeps the price.
    await expect(group.locator(":scope > span")).toHaveText("Make it move");
    expect(await group.locator(".ai-wr").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await expect(bar.locator(".ai-fee")).toBeHidden();
    await expect(bar.locator(".ai-go")).toHaveAccessibleName(/^Generate, 2–9¢$/);
    expect(await tidy()).toEqual([]);
    await page.screenshot({ path: info.outputPath("375-touch-armed.png") });
    await page.clock.install();
    await prompt(page).fill("walking");
    await bar.locator(".ai-go").click();
    const stop = bar.getByRole("button", { name: "Stop" });
    // Round 6 (C7, C8): the seconds are on the canvas tag; the bar keeps the words and Stop.
    const state = ed.locator(".ai-tag");
    await expect(stop).toBeVisible();
    for (const [ms, time] of [[0, /\b\d s$/], [11_000, /\b1\d s$/], [61_000, /\b1:1\d$/]] as const) {
      await page.clock.fastForward(ms);
      await expect(state).toHaveText(time);
      await expect(ctx).not.toHaveAttribute("data-launcher");
      await expect(stop).toBeInViewport({ ratio: 1 });
      const b = (await stop.boundingBox())!;
      expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
      // The seconds show in full.
      expect(await state.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await expect(state).toBeInViewport({ ratio: 1 });
      expect(await tidy()).toEqual([]);
      if (ms === 11_000) await page.screenshot({ path: info.outputPath("375-touch-running.png") });
    }
    await context.close();
  });

  test("at 1280 an armed action without words keeps its price and Apply where the price and Generate stand", async ({ page }, info) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await start(page);
    await art(page);
    const ed = shadow(page);
    const box = async (sel: string) => (await ed.locator(sel).boundingBox())!;
    const generate = await box(".ai-bar .ai-go");
    const bar = await box(".ai-bar");
    await options(page).click();
    const more = ed.getByRole("button", { name: "More" });
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
    await ed.getByRole("radio", { name: "Reduce colors…" }).click();
    await page.keyboard.press("Escape");
    await expect(ed.locator(".ai-bar .ai-go")).toHaveAccessibleName(/^Apply/);
    await expect(prompt(page)).toBeHidden();
    // Live: Apply ended 284 px short of the bar's end, away from where Generate sits.
    const apply = await box(".ai-bar .ai-go");
    expect(Math.abs(apply.x - generate.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(apply.width - generate.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(apply.x + apply.width - (bar.x + bar.width))).toBeLessThanOrEqual(1);
    const fee = await box(".ai-bar .ai-fee");
    expect(apply.x - (fee.x + fee.width)).toBeLessThanOrEqual(8);
    await page.screenshot({ path: info.outputPath("1280-armed.png") });
  });

  for (const width of [375, 280]) {
    test(`at ${width} px one result keeps the words in the bar beside its buttons, with no empty stretch`, async ({ page }) => {
      await page.setViewportSize({ width, height: 600 });
      await start(page);
      await generate(page, "a knight");
      const ctx = shadow(page).locator(".bar.ctx");
      const keep = ctx.getByRole("button", { name: "Keep" });
      await expect(keep).toBeInViewport({ ratio: 1 });
      // No ‹ › to make room for: the words fill the bar as on a wide one (the smallest phone has no room for them).
      if (width > 300) {
        await expect(prompt(page)).toBeVisible();
        await expect(prompt(page)).toHaveValue("a knight");
        const field = (await prompt(page).boundingBox())!;
        const first = (await ctx.getByRole("button", { name: "Before" }).boundingBox())!;
        const bar = (await ctx.boundingBox())!;
        expect(field.width).toBeGreaterThanOrEqual(100);
        expect(field.x - bar.x).toBeLessThanOrEqual(12);
        expect(first.x - (field.x + field.width)).toBeLessThanOrEqual(8);
      } else await expect(prompt(page)).toBeHidden();
      expect(await ctx.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    });
  }

  for (const [width, height] of [[375, 812], [280, 280]] as const) {
    test(`on a ${width}×${height} touch screen 64 results keep the bar on screen as 44 px targets, the count and Keep (H1)`, async ({ browser }) => {
      const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width, height }, serviceWorkers: "block" });
      const page = await context.newPage();
      // Make it move on Best runs animate-pixminimax (Fast's is animate-with-text-v3).
      await mockProviders(page, (req) => (/\/(animate-with-text-v3|animate-pixminimax)$/.test(req.path) ? { json: { background_job_id: "anim" } }
        : req.path.endsWith("/background-jobs/anim") ? { json: { status: "completed", last_response: { images: [0, 1, 2, 3].map(() => ({ type: "base64", base64: sprite(32, 32) })) } } }
        : jobs(64)(req)));
      await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
      await openApp(page);
      await setUpKey(page, "PixelLab", KEY);
      const ed = shadow(page);
      await pickModel(page, "Best");
      // The smallest host keeps the idle bar in the dock's ▾ sheet: results bring it back to the bar.
      if (!(await prompt(page).isVisible())) await options(page).click();
      await generate(page, "a knight");
      const ctx = ed.locator(".bar.ctx");
      const bar = ctx.locator(".ai-bar");
      await expect(bar).toHaveAttribute("data-phase", "results");
      await expect(ctx).not.toHaveAttribute("data-launcher");
      await expect(ed.locator(".options-pop")).toHaveCount(0);
      const keep = bar.getByRole("button", { name: "Keep" });
      await expect(keep).toBeInViewport({ ratio: 1 });
      expect((await keep.boundingBox())!.width).toBeGreaterThanOrEqual(width > 300 ? 64 : 56);
      // 44 px touch targets (round 6 QA, M1); Discard says its word where it fits (D9). Under 340 px "Change the words"
      // takes Before's place (round 6 QA, M4; holding the count shows the picture before).
      for (const name of [width > 340 ? "Before" : "Change the words", "Try again, 8–15¢", "Discard"]) {
        const b = (await bar.getByRole("button", { name, exact: true }).boundingBox())!;
        expect(Math.round(Math.min(b.width, b.height))).toBe(44);
      }
      const count = bar.locator(".ai-count");
      await expect(count).toHaveText("1/64");
      expect((await count.boundingBox())!.width).toBeGreaterThanOrEqual(44);
      // ‹ › give way on phones; the count opens the sheet.
      expect(await bar.getByRole("button", { name: "Next result" }).isVisible()).toBe(false);
      const used = await bar.evaluate((el) => [...el.querySelectorAll<HTMLElement>("button")].filter((b) => b.offsetWidth)
        .reduce((r, b) => [Math.min(r[0]!, b.getBoundingClientRect().left), Math.max(r[1]!, b.getBoundingClientRect().right)], [Infinity, -Infinity]));
      expect(used[1]! - used[0]!).toBeLessThanOrEqual(350 - 10);
      expect(await ctx.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      /** How much the space before the first control and the space after Keep differ, inside the options bar: centered, not pushed to one end. */
      const lopsided = () => ctx.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const shown = [...el.querySelectorAll<HTMLElement>(".ai-bar :is(button, .ai-frames-at)")].filter((b) => b.offsetWidth).map((b) => b.getBoundingClientRect());
        return Math.abs(Math.min(...shown.map((b) => b.left)) - r.left - (r.right - Math.max(...shown.map((b) => b.right))));
      });
      expect(await lopsided()).toBeLessThanOrEqual(4);
      if (width > 300) {
        // Frames: ❚❚ as an icon and "Add 4" where "Add 4 frames" doesn't fit; its name says it all.
        await bar.getByRole("button", { name: "Discard" }).click();
        await art(page);
        await pickAction(page, "Make it move");
        await generate(page, "walking");
        const add = bar.getByRole("button", { name: "Add 4 frames" });
        await expect(add).toHaveText("Add 4");
        await expect(add).toBeInViewport({ ratio: 1 });
        const pause = (await bar.getByRole("button", { name: "Pause" }).boundingBox())!;
        expect([Math.round(pause.width), Math.round(pause.height)]).toEqual([44, 44]);
        expect(await ctx.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        expect(await lopsided()).toBeLessThanOrEqual(4);
      }
      await context.close();
    });
  }

  test("on a 280×280 touch screen the bar keeps the prompt, its price and Generate on one row without folding", async ({ browser }) => {
    const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 280, height: 280 }, serviceWorkers: "block" });
    const page = await context.newPage();
    await mockProviders(page);
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    // Generate is a 44 px arrow, so even Best's longer price fits a 280 px options bar.
    await pickModel(page, "Best");
    const bar = ed.locator(".bar.ctx");
    await expect(bar).not.toHaveAttribute("data-launcher");
    const mid = async (sel: string) => {
      const b = (await bar.locator(sel).boundingBox())!;
      return Math.round(b.y + b.height / 2);
    };
    const y = await mid(".ai-prompt");
    expect(await mid(".ai-fee")).toBe(y);
    expect(await mid(".ai-go")).toBe(y);
    expect(await bar.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await context.close();
  });

  test("in a 260 px embed the ▾ sheet keeps the prompt, its price and Generate on one row (M2)", async ({ browser }) => {
    const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 260, height: 280 }, serviceWorkers: "block" });
    const page = await context.newPage();
    await mockProviders(page);
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    // Best's longer price leaves a 260 px options bar no room: the bar folds into the ▾ sheet.
    await pickModel(page, "Best");
    await expect(ed.locator(".bar.ctx")).toHaveAttribute("data-launcher");
    await options(page).click();
    const row = ed.locator(".options-pop .ai-bar");
    await expect(row.locator(".ai-prompt")).toBeVisible();
    // Measured once the sheet has stopped scaling in: mid-animation its rows sit 1 to 3 px apart.
    await row.evaluate((el) => Promise.all((el.getRootNode() as ShadowRoot).getAnimations()
      .filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));
    const mid = async (sel: string) => {
      const b = (await row.locator(sel).boundingBox())!;
      return Math.round(b.y + b.height / 2);
    };
    const y = await mid(".ai-prompt");
    expect(await mid(".ai-fee")).toBe(y);
    expect(await mid(".ai-go")).toBe(y);
    expect((await row.locator(".ai-prompt").boundingBox())!.width).toBeGreaterThan(80);
    await context.close();
  });

  test("in a 260 px embed the folded bar survives the ▾ sheet closing: it folds again and the sheet shows the prompt", async ({ browser }) => {
    const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 260, height: 280 }, serviceWorkers: "block" });
    const page = await context.newPage();
    await mockProviders(page);
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
    await openApp(page);
    await setUpKey(page, "PixelLab", KEY);
    const ed = shadow(page);
    await pickModel(page, "Best");
    const ctx = ed.locator(".bar.ctx");
    await expect(ctx).toHaveAttribute("data-launcher");
    // Opening ▾ moves the folded bar into the sheet; closing it used to leave an empty options bar and no prompt anywhere.
    for (let i = 0; i < 2; i++) {
      await options(page).click();
      await expect(ed.locator(".options-pop .ai-bar .ai-prompt")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(ed.locator(".options-pop")).toHaveCount(0);
      await expect(ctx).toHaveAttribute("data-launcher");
      await expect(ctx.locator(".ai-bar")).toHaveCount(1);
    }
    await context.close();
  });

  test("on a phone the results sheet and the popover are sheets above the dock, at most 60% tall, rows one line", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await start(page, jobs(16));
    const ed = shadow(page);
    const app = (await ed.locator(".app").boundingBox())!;
    const barTop = async () => (await ed.locator(".bar.ctx").boundingBox())!.y;
    await pickModel(page, "Best");
    await generate(page, "a knight");
    // The count opens the thumbnails as a sheet (ruling 1), never over the bar.
    await ed.locator(".ai-count").click();
    const sheet = ed.locator(".ai-strip.ai-sheet");
    await expect(sheet).toBeVisible();
    let b = (await sheet.boundingBox())!;
    expect(b.height).toBeLessThanOrEqual(app.height * 0.6 + 1);
    expect(b.y + b.height).toBeLessThanOrEqual(await barTop() + 1);
    await expect(sheet.getByRole("option")).toHaveCount(16);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await ed.getByRole("button", { name: "Discard" }).click();
    await art(page);
    // The popover with More open (ruling 3, 15): a sheet on the dock, within 60% of the editor.
    await options(page).click();
    await ed.getByRole("button", { name: "More" }).click();
    const frame = ed.locator(".options-pop").locator("xpath=..");
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    b = (await frame.boundingBox())!;
    expect(b.height).toBeLessThanOrEqual(app.height * 0.6 + 1);
    expect(b.y + b.height).toBeLessThanOrEqual(await barTop() + 1);
    expect(b.x).toBeLessThanOrEqual(9);
    expect(b.x + b.width).toBeGreaterThanOrEqual(app.width - 9);
    // Each extra is one line: its name and its price.
    const rows = ed.locator(".options-pop .ai-row");
    expect(await rows.count()).toBeGreaterThan(4);
    for (const h of await rows.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))) expect(h).toBeLessThanOrEqual(31);
    await expect(rows.first().locator(".ai-row-price")).toHaveText(/^\d+(–\d+)?¢$/);
    await page.keyboard.press("Escape");
    await expect(ed.locator(".options-pop")).toHaveCount(0);
  });

  test("after Keep the layer the run changed is active again, and a box result stays on its own layer", async ({ page }) => {
    await start(page);
    await art(page);
    const ed = shadow(page);
    const active = () => page.evaluate(async () => {
      const ws = await (document.querySelector("pixiful-editor") as unknown as { workspace(): Promise<{ editor: { activeLayerId: string; doc: { layers: { id: string; name: string }[] } } }> }).workspace();
      return ws.editor.doc.layers.find((l) => l.id === ws.editor.activeLayerId)!.name;
    });
    expect(await active()).toBe("Layer 1");
    await dragBox(page, [4, 4], [12, 12]);
    await generate(page, "a red hat");
    await ed.getByRole("button", { name: "Keep" }).click();
    await expect.poll(async () => (await project(page)).layers).toBe(2);
    // Ruling 2: the next request changes the art, not the result's patch layer.
    expect(await active()).toBe("Layer 1");
  });

  test("an armed action outlines the area it changes, says what it is, and its button says Apply", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await start(page);
    await art(page);
    const ed = shadow(page);
    // Pixels along the top edge of the art's box (x 20–29, y 2), where nothing is drawn.
    const edge = () => page.evaluate(async () => {
      const c = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
      const [panX, panY, zoom] = c.dataset.view!.split(",").map(Number) as [number, number, number];
      const y = Math.floor(panY + 2 * zoom);
      // As the page composites it, whatever the render backend.
      const read = (c as unknown as Record<symbol, (x: number, y: number, w: number, h: number) => Uint8ClampedArray | Promise<Uint8ClampedArray>>)[Symbol.for("pixiful.readScreen")]!;
      return [...(await read(Math.floor(panX + 20 * zoom), y, Math.floor(9 * zoom), 1))];
    });
    // The dark half of the marching outline (the checker under it is light).
    const dark = (px: number[]) => px.some((v, i) => i % 4 === 0 && v < 110 && px[i + 1]! < 110 && px[i + 2]! < 120);
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    expect(dark(await edge())).toBe(false);
    // Armed, not run: chosen in More, then the popover closed.
    await options(page).click();
    const more = ed.getByRole("button", { name: "More" });
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
    await ed.getByRole("radio", { name: "Reduce colors…" }).click();
    await page.keyboard.press("Escape");
    await expect(ed.locator(".options-pop")).toHaveCount(0);
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    // Ruling 2: the outline it will change, as while running (painted on a later frame under load).
    await expect.poll(async () => dark(await edge())).toBe(true);
    // Ruling 7: a neutral chip names it (not the accent), and with no words the main button applies it.
    const chip = ed.getByRole("group", { name: "Action: Reduce colors" });
    await expect(chip).toBeVisible();
    const [chipBg, accent] = await chip.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).getPropertyValue("--pixiful-accent-tint")]);
    expect(chipBg).not.toBe(accent.trim());
    // The send arrow alone: its name says Apply.
    await expect(ed.locator(".ai-go .ai-label")).toBeHidden();
    await expect(ed.locator(".ai-go")).toHaveAccessibleName(/^Apply, 1¢$/);
    // An action with words is generated from them.
    await chip.getByRole("button", { name: "Clear" }).click();
    await pickAction(page, "Make it move");
    await expect(ed.locator(".ai-go")).toHaveAccessibleName(/^Generate, /);
  });

  test("tips show for focus the person moves, never for focus the editor moves, and never over a message (M6)", async ({ page }) => {
    await start(page);
    const ed = shadow(page);
    const tip = ed.locator(".app > .tip");
    // A popover opened with Enter moves focus into it: no tip pops over its rows.
    await options(page).focus();
    await page.keyboard.press("Enter");
    await expect(ed.locator(".options-pop")).toBeVisible();
    await page.waitForTimeout(150);
    await expect(tip).toBeHidden();
    // Tab is the person's own move: its tip shows.
    await page.keyboard.press("Tab");
    await expect(tip).toBeVisible();
    await page.keyboard.press("Escape");
    // A message in the toast lane: a hover tip that would cover it goes to the other side, or doesn't show.
    await page.evaluate(async () => {
      const ws = await (document.querySelector("pixiful-editor") as unknown as { workspace(): Promise<{ notify(m: string): void }> }).workspace();
      ws.notify("No changes to keep.");
    });
    const toast = ed.locator(".feedback > :not([hidden])").filter({ hasText: "No changes to keep." });
    await expect(toast).toBeVisible();
    for (const control of [ed.locator(".ai-go"), ed.locator(".ai-chip")]) {
      await control.hover();
      await page.waitForTimeout(700);
      if (await tip.isVisible()) {
        const [a, b] = [(await tip.boundingBox())!, (await toast.boundingBox())!];
        expect(a.x >= b.x + b.width || a.x + a.width <= b.x || a.y >= b.y + b.height || a.y + a.height <= b.y).toBe(true);
      }
      await page.mouse.move(5, 450);
    }
  });

  // Round 6 (A2) replaced M9: P focusing the field let the next tool letter type into a paid prompt
  // ("bpa tiny blue gem" in the round 6 audit). P selects the tool; Enter or / then opens the field.
  test("P selects Generate and keeps the canvas focused; Enter or / then focuses the prompt (round 6, A2)", async ({ page }) => {
    await start(page);
    const ed = shadow(page);
    const canvas = ed.locator(".stage canvas");
    await canvas.focus();
    await page.keyboard.press("b");
    await page.keyboard.press("p");
    await expect(ed.locator('.rail [data-tool="generate"]')).toHaveAttribute("aria-pressed", "true");
    await expect(canvas).toBeFocused();
    await expect(ed.locator(".ai-suggest")).toHaveCount(0);
    await page.keyboard.press("Enter");
    await expect(prompt(page)).toBeFocused();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(canvas).toBeFocused();
    await page.keyboard.press("/");
    await expect(prompt(page)).toBeFocused();
    await expect(prompt(page)).toHaveValue("");
  });

  test("a running action outlines the same area its armed outline showed (M5)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await start(page, (req) => (req.method === "POST" ? "hang" : jobs()(req)));
    await art(page);
    const ed = shadow(page);
    // Where the stage as drawn differs from the stage before arming: the outline's rectangle. Running draws
    // it in the accent (round 6 QA, D6), so the pixels differ, but the area must not.
    await page.evaluate(async () => {
      await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
      const c = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
      const read = (c as unknown as Record<symbol, (x: number, y: number, w: number, h: number) => Uint8ClampedArray | Promise<Uint8ClampedArray>>)[Symbol.for("pixiful.readScreen")]!;
      (window as unknown as { base: Uint8ClampedArray }).base = await read(0, 0, c.width, c.height);
    });
    const stage = () => page.evaluate(async () => {
      await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
      const c = document.querySelector("pixiful-editor")!.shadowRoot!.querySelector(".stage canvas") as HTMLCanvasElement;
      const read = (c as unknown as Record<symbol, (x: number, y: number, w: number, h: number) => Uint8ClampedArray | Promise<Uint8ClampedArray>>)[Symbol.for("pixiful.readScreen")]!;
      const d = await read(0, 0, c.width, c.height), base = (window as unknown as { base: Uint8ClampedArray }).base;
      let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i] === base[i] && d[i + 1] === base[i + 1] && d[i + 2] === base[i + 2]) continue;
        const x = (i / 4) % c.width, y = Math.floor(i / 4 / c.width);
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
      return [x0, y0, x1, y1];
    });
    await options(page).click();
    const more = ed.getByRole("button", { name: "More" });
    if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
    await ed.getByRole("radio", { name: "Reduce colors…" }).click();
    await page.keyboard.press("Escape");
    await expect(ed.locator(".options-pop")).toHaveCount(0);
    const armed = await stage();
    await ed.locator(".ai-go").click();
    await expect(ed.locator(".ai-bar")).toHaveAttribute("data-phase", "running");
    expect(armed[2]).toBeGreaterThan(armed[0]!);
    expect(await stage()).toEqual(armed);
  });

  test("the empty field's list offers quick actions that fit the art, with their price", async ({ page }) => {
    await start(page);
    const ed = shadow(page);
    const acts = ed.locator(".ai-suggest [data-act]");
    // Nothing to change on an empty canvas: examples and the tip only.
    await prompt(page).click();
    await expect(ed.locator(".ai-suggest")).toBeVisible();
    await expect(acts).toHaveCount(0);
    await expect(ed.locator(".ai-suggest-tip")).toHaveText("Tip: drag on the canvas to change just one part.");
    await prompt(page).press("Escape");
    await art(page);
    await prompt(page).click();
    await expect(ed.getByRole("group", { name: "Quick actions" })).toBeVisible();
    // Make it move asks for words first (…); it is offered for a sprite this small (ruling 4). The others run at once.
    expect(await acts.evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")))).toEqual(["Remove background 1¢", "Clean up 1¢", "Make it move… 2–9¢"]);
    await acts.filter({ hasText: "Make it move" }).click();
    await expect(ed.getByRole("group", { name: "Action: Make it move" })).toBeVisible();
    await expect(prompt(page)).toBeFocused();
  });

  test("at 280×280 the list stays in the window and scrolls; a reopened list has no row left highlighted (M1)", async ({ page }) => {
    await page.setViewportSize({ width: 280, height: 280 });
    await start(page);
    const ed = shadow(page);
    const list = ed.locator(".ai-suggest");
    const inWindow = async () => {
      const app = (await ed.locator(".app").boundingBox())!;
      const b = (await list.boundingBox())!;
      const field = (await prompt(page).boundingBox())!;
      expect(b.y).toBeGreaterThanOrEqual(app.y + 8 - 0.5);
      expect(b.y + b.height).toBeLessThanOrEqual(field.y + 0.5);
      expect(await list.evaluate((el) => getComputedStyle(el).overflowY)).toBe("auto");
    };
    await art(page);
    await prompt(page).click();
    await expect(ed.getByRole("group", { name: "Quick actions" })).toBeAttached();
    await inWindow();
    // ↓ walks into the list (the row scrolls into view), Esc closes it, ↓ opens it again with nothing chosen.
    await prompt(page).press("ArrowDown");
    await expect(list.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
    await prompt(page).press("Escape");
    await expect(list).toHaveCount(0);
    // Esc also left the field (round 6 QA, F6); back in it, the list opens again with nothing chosen.
    await prompt(page).focus();
    await expect(list).toBeVisible();
    await expect(list.locator('[aria-selected="true"]')).toHaveCount(0);
    await expect(prompt(page)).not.toHaveAttribute("aria-activedescendant");
  });

  test("a failure is one card beside the bar with real fix buttons; Fix key opens the providers dialog on Done", async ({ page }) => {
    let status = 401;
    await start(page, (req) => (req.method === "POST" && status ? { status, json: { detail: "bad key" } } : defaultReply(req)));
    const ed = shadow(page);
    await generate(page, "a cat");
    const card = ed.locator(".ai-float");
    await expect(card).toHaveCount(1);
    await expect(card.locator(".ai-float-text")).toHaveText("PixelLab didn't accept the key. Check it in AI providers.");
    await expect(ed.locator(".ai-warn")).toBeVisible();
    await expect(ed.locator(".toast").filter({ hasText: "didn't accept the key" })).toHaveCount(0);
    const fix = card.getByRole("button", { name: "Fix key" });
    await expect(fix).toHaveClass(/\bsecondary\b/);
    await expect(prompt(page)).toHaveAttribute("aria-describedby", "ai-float-text");
    status = 0;
    await fix.click();
    // Polish 12: a saved key needs nothing typed, so Done takes focus; Remove is a capsule; the radios are labeled.
    const dialog = ed.getByRole("dialog", { name: "AI providers" });
    await expect(dialog.getByRole("button", { name: "Done" })).toBeFocused();
    await expect(dialog.getByRole("button", { name: "Remove", exact: true })).toHaveClass(/\bsecondary\b/);
    await expect(dialog.getByRole("group", { name: "Provider to use" })).toBeVisible();
    await expect(dialog.getByText("Provider to use")).toBeVisible();
  });

  test("a locked or hidden layer is refused before paying, with buttons to unlock, show or use a new layer", async ({ page }) => {
    const seen = await start(page);
    await art(page);
    const ed = shadow(page);
    const setLayer = (patch: { locked?: boolean; visible?: boolean }) => page.evaluate(async (p) => {
      const ws = await (document.querySelector("pixiful-editor") as unknown as { workspace(): Promise<{ editor: { activeLayerId: string; doc: { updateLayer(id: string, patch: object): void } } }> }).workspace();
      ws.editor.doc.updateLayer(ws.editor.activeLayerId, p);
    }, patch);
    await setLayer({ locked: true });
    await prompt(page).fill("make it night");
    const card = ed.locator(".ai-float");
    await expect(card.locator(".ai-float-text")).toHaveText("“Layer 1” is locked. Unlock it, or draw on a new layer.");
    await expect(ed.locator(".ai-go")).toHaveAttribute("aria-disabled", "true");
    await prompt(page).press("Enter");
    await page.waitForTimeout(300);
    expect(generations(seen)).toHaveLength(0);
    await card.getByRole("button", { name: "Unlock layer" }).click();
    await expect(card).toBeHidden();
    await setLayer({ visible: false });
    await expect(card.locator(".ai-float-text")).toHaveText("“Layer 1” is hidden. Show it, or draw on a new layer.");
    await expect(card.getByRole("button", { name: "Show layer" })).toBeVisible();
    await card.getByRole("button", { name: "Use a new layer" }).click();
    await expect(card).toBeHidden();
    expect((await project(page)).layers).toBe(2);
    expect(generations(seen)).toHaveLength(0);
  });

  test("at 280×280 a refusal card stays in the window with its fixes in one row (M3)", async ({ page }) => {
    await page.setViewportSize({ width: 280, height: 280 });
    await start(page);
    await art(page);
    const ed = shadow(page);
    await page.evaluate(async () => {
      const ws = await (document.querySelector("pixiful-editor") as unknown as { workspace(): Promise<{ editor: { activeLayerId: string; doc: { updateLayer(id: string, patch: object): void } } }> }).workspace();
      ws.editor.doc.updateLayer(ws.editor.activeLayerId, { visible: false });
    });
    const card = ed.locator(".ai-float");
    await expect(card.getByRole("button", { name: "Show layer" })).toBeVisible();
    const app = (await ed.locator(".app").boundingBox())!;
    const b = (await card.boundingBox())!;
    expect(b.y).toBeGreaterThanOrEqual(app.y + 8 - 0.5);
    const tops = await card.locator(".ai-float-acts > *").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(tops).toHaveLength(2);
    expect(new Set(tops).size).toBe(1);
  });

  test("a canvas under 4 × 4 is refused before Generate is pressed: aria-disabled, and Enter says why (M4)", async ({ page }) => {
    const seen = await start(page);
    const ed = shadow(page);
    await page.evaluate(() => (document.querySelector("pixiful-editor") as unknown as { newDocument(w: number, h: number): Promise<void> }).newDocument(3, 3));
    await ed.locator(".stage canvas").focus();
    await page.keyboard.press("p");
    const why = "Drawing something new needs a canvas of at least 4 × 4 pixels. Make the canvas bigger first.";
    await expect(ed.locator(".ai-float-text")).toHaveText(why);
    await expect(ed.locator(".ai-go")).toHaveAttribute("aria-disabled", "true");
    await prompt(page).fill("a cat");
    const live = ed.locator(".app > [role=status][aria-live]").first();
    await live.evaluate((el) => (el.textContent = ""));
    await prompt(page).press("Enter");
    await expect(live).toHaveText(why);
    await expect(ed.locator(".ai-float-text")).toHaveText(why);
    expect(generations(seen)).toHaveLength(0);
  });

  test("touch: no key names in the hints", async ({ browser }) => {
    const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 400, height: 800 }, serviceWorkers: "block" });
    const page = await context.newPage();
    await mockProviders(page);
    await page.addInitScript(() => localStorage.setItem("pixiful:ai:notice:pixellab", "1"));
    await openApp(page);
    const ed = shadow(page);
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    await setUpKey(page, "PixelLab", KEY);
    await generate(page, "a gem");
    await expect(ed.getByRole("button", { name: "Keep" })).toBeVisible();
    // Before is held to compare, and its tip has no key name on touch.
    const before = ed.getByRole("button", { name: "Before" });
    await expect(before).toBeVisible();
    await expect(before).not.toHaveAttribute("data-tip", /\\/);
    await expect(ed.locator(".ai-pill")).toHaveCount(0);
    await context.close();
  });
});
