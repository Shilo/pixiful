import { expect, test, type Page } from "@playwright/test";
import { openApp, shadow } from "./helpers";

/**
 * The narrowed render (render-plan.ts): an editor event renders only the parts it can change, and
 * the chrome always runs. These guard the two ways that can go wrong: a part that misses a change,
 * and a node written by both the chrome and a part (each render would then flip it).
 */

type Internals = {
  ws: {
    render(parts?: number): void;
    layoutChrome(): void;
    zenMode: boolean;
    setZenMode(on: boolean): void;
    setPanelEnabled(id: string, on: boolean, focus: boolean): void;
    panels: Map<string, unknown>;
    els: Record<string, HTMLElement>;
    editor: any; // the editor, untyped here: the probe calls many of its methods
  };
};

const frames = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

async function setClips(page: Page) {
  await page.evaluate(() => {
    const e = (document.querySelector("pixiful-editor") as unknown as Internals).ws.editor;
    e.setClips(Object.freeze([{ key: "walk", name: "Walk", occurrences: Object.freeze(e.doc.frames.map((f: { id: string }) => ({ frameId: f.id }))) }]));
  });
}

test.describe("narrowed renders", () => {
  test("No clip: Previous and Next frame stay disabled when an unrelated change renders", async ({ page }) => {
    await openApp(page);
    await page.keyboard.press("Alt+n");
    await setClips(page);
    await page.evaluate(() => (document.querySelector("pixiful-editor") as unknown as Internals).ws.editor.setActiveClip(null));
    const state = () => page.evaluate(() => {
      const e = (document.querySelector("pixiful-editor") as unknown as Internals).ws.els as Record<string, HTMLButtonElement>;
      return [e.prevFrame!.disabled, e.nextFrame!.disabled, e.playBtn!.disabled];
    });
    await expect.poll(state).toEqual([true, true, true]);
    // A tool switch renders the tool and options, not the frames: the chrome must not re-enable them.
    await page.keyboard.press("e");
    await page.evaluate(frames);
    expect(await state()).toEqual([true, true, true]);
    // Choosing a clip enables them again.
    await page.evaluate(() => {
      const e = (document.querySelector("pixiful-editor") as unknown as Internals).ws.editor;
      e.setActiveClip(e.clips[0]);
    });
    await expect.poll(state).toEqual([false, false, false]);
  });

  test("a focused opacity or duration field shows the current value once it loses focus", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    await page.keyboard.press("Shift+n"); // a second layer opens the Layers panel
    await page.keyboard.press("Alt+n"); // a second frame opens the Animate panel
    const opacity = ed.getByRole("slider", { name: "Layer opacity" });
    const duration = ed.getByRole("spinbutton", { name: "Frame duration in milliseconds" });
    await expect(opacity).toBeVisible();
    await expect(duration).toBeVisible();

    // While a field has focus a render leaves its value alone; another path changes the value.
    await opacity.focus();
    await page.evaluate(() => {
      const e = (document.querySelector("pixiful-editor") as unknown as Internals).ws.editor;
      e.doc.updateLayer(e.activeLayerId, { opacity: 0.25 }, "Opacity");
    });
    await page.evaluate(frames);
    await expect(opacity).toHaveValue("100");
    await duration.focus();
    await expect(opacity).toHaveValue("25");

    await page.evaluate(() => {
      const e = (document.querySelector("pixiful-editor") as unknown as Internals).ws.editor;
      e.doc.setFrameDuration(e.activeFrameId, 250);
    });
    await page.evaluate(frames);
    await expect(duration).not.toHaveValue("250");
    await ed.locator(".stage canvas").focus();
    await expect(duration).toHaveValue("250");
  });

  // Differential: after each random editor action, the narrowed render must leave the same DOM as a
  // full render. A node that differs is either missed by a part (stale) or written by two writers.
  for (const seed of [1, 7, 42]) {
    test(`a narrowed render leaves the same DOM as a full render (seed ${seed})`, async ({ page }) => {
      // 120 actions take about 50 s in WebKit alone, so leave room for a loaded full-suite run.
      test.setTimeout(180_000);
      await openApp(page);
      await page.evaluate(() => {
        const host = document.querySelector("pixiful-editor") as unknown as Internals & { shadowRoot: ShadowRoot };
        const ws = host.ws;
        for (const id of ws.panels.keys()) ws.setPanelEnabled(id, true, false);
      });
      const found: string[] = [];
      const log: string[] = [];
      for (let i = 0; i < 120; i++) {
        const r = await page.evaluate(async ({ i, seed }) => {
          const host = document.querySelector("pixiful-editor") as unknown as Internals & { shadowRoot: ShadowRoot };
          const ws = host.ws;
          const root = host.shadowRoot;
          const w = window as unknown as { __rnd?: () => number };
          if (!w.__rnd) {
            let s = seed;
            w.__rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
          }
          const rnd = w.__rnd;
          const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]!;
          const ed = ws.editor;
          const tools = ["pencil", "eraser", "fill", "picker", "select", "move", "shape", "hand"];
          const point = (x: number, y: number) => ({ x, y, button: 0, pressure: 1, shift: false, alt: false, ctrl: false, pointerType: "mouse" });
          const actions: Array<[string, () => unknown]> = [
            ["tool", () => ed.setTool(pick(tools))],
            ["primary", () => ed.setPrimary((0xff000000 | Math.floor(rnd() * 0xffffff)) >>> 0)],
            ["primaryPal", () => ed.setPrimary(pick([...ed.doc.palette]))],
            ["secondary", () => ed.setSecondary(pick([...ed.doc.palette]))],
            ["swap", () => ed.swapColors()],
            ["addLayer", () => ed.doc.layers.length < 5 && ed.addLayer()],
            ["addFrame", () => ed.doc.frames.length < 5 && ed.addFrame(rnd() < 0.5)],
            ["layer", () => ed.setActiveLayer(pick(ed.doc.layers as Array<{ id: string }>).id)],
            ["frame", () => ed.setActiveFrame(pick(ed.doc.frames as Array<{ id: string }>).id)],
            ["hide", () => { const l = pick(ed.doc.layers as Array<{ id: string; visible: boolean }>); ed.doc.updateLayer(l.id, { visible: !l.visible }); }],
            ["lock", () => { const l = pick(ed.doc.layers as Array<{ id: string; locked: boolean }>); ed.doc.updateLayer(l.id, { locked: !l.locked }); }],
            ["opacity", () => ed.doc.updateLayer(pick(ed.doc.layers as Array<{ id: string }>).id, { opacity: Math.round(rnd() * 100) / 100 })],
            ["rename", () => ed.doc.updateLayer(pick(ed.doc.layers as Array<{ id: string }>).id, { name: "N" + Math.floor(rnd() * 99) })],
            ["moveLayer", () => ed.doc.moveLayer(pick(ed.doc.layers as Array<{ id: string }>).id, Math.floor(rnd() * ed.doc.layers.length))],
            ["removeLayer", () => ed.doc.layers.length > 1 && ed.doc.removeLayer(pick(ed.doc.layers as Array<{ id: string }>).id)],
            ["removeFrame", () => ed.doc.frames.length > 1 && ed.doc.removeFrame(pick(ed.doc.frames as Array<{ id: string }>).id)],
            ["duration", () => ed.doc.setFrameDuration(pick(ed.doc.frames as Array<{ id: string }>).id, 10 * (1 + Math.floor(rnd() * 30)))],
            ["palette", () => ed.doc.setPalette([...ed.doc.palette, (0xff000000 | Math.floor(rnd() * 0xffffff)) >>> 0])],
            ["paletteDrop", () => ed.doc.palette.length > 2 && ed.doc.setPalette(ed.doc.palette.slice(1))],
            ["onion", () => ed.setOnionSkin(!ed.onionSkin)],
            ["settings", () => ed.updateSettings({ size: 1 + Math.floor(rnd() * 5), mirrorX: rnd() < 0.3 })],
            ["selectAll", () => ed.selectAll()],
            ["deselect", () => ed.deselect()],
            ["invert", () => ed.invertSelection()],
            ["nudge", () => ed.nudge(1, 0)],
            ["flip", () => ed.transform("flipH")],
            ["delete", () => ed.deleteSelection()],
            ["cancelFloat", () => ed.cancelFloating()],
            ["undo", () => ed.undo()],
            ["redo", () => ed.redo()],
            ["stroke", () => { const x = Math.floor(rnd() * 16), y = Math.floor(rnd() * 16); ed.pointerDown(point(x, y)); ed.pointerMove(point(x + 2, y)); ed.pointerUp(point(x + 2, y)); }],
            ["strokeOpen", () => ed.pointerDown(point(3, 3))],
            ["strokeClose", () => ed.pointerUp()],
            ["release", () => ed.releaseTool()],
            ["zen", () => ws.setZenMode(!ws.zenMode)],
            ["markSaved", () => ed.markSaved()],
            ["markUnsaved", () => ed.markUnsaved()],
            ["resize", () => ed.doc.resize(16 + Math.floor(rnd() * 3) * 8, 16 + Math.floor(rnd() * 3) * 8)],
            ["paste", () => ed.paste()],
            ["merge", () => ed.doc.layers.length > 1 && ed.doc.mergeDown(ed.doc.layers.at(-1).id)],
            ["dupLayer", () => ed.doc.layers.length < 5 && ed.doc.duplicateLayer(ed.activeLayerId)],
            ["clips", () => {
              const fr = ed.doc.frames as Array<{ id: string }>;
              ed.setClips(Object.freeze([
                { key: "a", name: "Walk", occurrences: Object.freeze(fr.map((f) => ({ frameId: f.id }))) },
                { key: "b", name: "Run", occurrences: Object.freeze([...fr, ...fr].map((f, n) => ({ frameId: f.id, label: n % 2 ? "x" : undefined }))) },
              ]));
            }],
            ["noClips", () => ed.setClips(null)],
            ["activeClip", () => ed.clips && ed.setActiveClip(rnd() < 0.3 ? null : pick([...ed.clips]))],
            ["occ", () => ed.activeClip && ed.selectOccurrence(Math.floor(rnd() * ed.activeClip.occurrences.length))],
            ["hostTool", () => ed.setHostTool(rnd() < 0.5 ? "Bones" : null)],
            ["moveFrame", () => ed.doc.moveFrame(pick(ed.doc.frames as Array<{ id: string }>).id, Math.floor(rnd() * ed.doc.frames.length))],
          ];
          const snap = () => {
            const out: string[] = [];
            const walk = (n: Element, depth: number) => {
              // Tooltips and toasts come and go on timers; the canvas follows the viewport.
              if (n.getAttribute("role") === "tooltip" || n.classList.contains("toast") || n.tagName === "CANVAS") return;
              // Positions, sizes, zen's timers (idle, intro, animation) and the zoom a refit picks follow
              // layout, the viewport and time, not the render.
              const zoom = (v: string) => v.replace(/\d+(\.\d+)?×/g, "N×");
              const attrs = [...n.attributes]
                .filter((a) => !a.name.startsWith("data-zen") && a.name !== "data-art-room")
                .map((a) => {
                  if (a.name === "style") return `style=${a.value.split(";").map((d) => d.trim()).filter((d) => d && !/^(--pixiful-|left|top|right|bottom|translate|width|height|transform)/.test(d)).join("; ")}`;
                  if (a.name === "class") return `class=${a.value.split(/\s+/).filter((c) => !["animating", "ctx-live"].includes(c)).join(" ")}`;
                  return `${a.name}=${zoom(a.value)}`;
                })
                .sort().join(" ");
              let extra = "";
              if (n instanceof HTMLInputElement || n instanceof HTMLSelectElement || n instanceof HTMLOutputElement) extra += ` value=${n.value}`;
              if (n instanceof HTMLElement) extra += ` hidden=${n.hidden}` + ("disabled" in n ? ` disabled=${(n as HTMLButtonElement).disabled}` : "");
              const text = zoom([...n.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join("").trim());
              out.push(`${" ".repeat(depth)}<${n.tagName.toLowerCase()} ${attrs}${extra}>${text}`);
              for (const c of n.children) walk(c, depth + 1);
            };
            for (const c of root.children) walk(c, 0);
            return out;
          };
          const settle = async () => {
            await new Promise((r) => setTimeout(r, 0));
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(0))));
            await new Promise((r) => setTimeout(r, 0));
          };
          const [name, fn] = pick(actions);
          let err = "";
          try { fn(); } catch (e) { err = String(e).slice(0, 60); }
          // Wait until the DOM stops changing (zen and panel animations end in a refit), then compare.
          await settle();
          let a = snap();
          for (let tries = 0; tries < 10; tries++) {
            await settle();
            const again = snap();
            if (again.join("\n") === a.join("\n")) break;
            a = again;
          }
          ws.render();
          await settle();
          const b = snap();
          const diffs: string[] = [];
          for (let k = 0; k < Math.max(a.length, b.length); k++) if (a[k] !== b[k]) diffs.push(`- ${a[k]}\n+ ${b[k]}`);
          // A layout pass forced now must find the chrome as the passes that ran (or skipped) left it.
          const docking = () => [...root.querySelectorAll<HTMLElement>(".app > .float")].map((el) =>
            [el.className, el.hidden, el.dataset.docked, el.dataset.dockEdge, el.dataset.launcher, el.dataset.density,
              ...["--pixiful-dock-x", "--pixiful-dock-y", "--pixiful-dock-width", "max-height"].map((p) => el.style.getPropertyValue(p))].join("|"));
          const laidOut = docking();
          ws.layoutChrome();
          await settle();
          const relaid = docking();
          for (let k = 0; k < Math.max(laidOut.length, relaid.length); k++) if (laidOut[k] !== relaid[k]) diffs.push(`layout - ${laidOut[k]}\n       + ${relaid[k]}`);
          return { name: name + (err ? "!" : ""), diff: diffs.length ? `#${i} ${name}:\n${diffs.slice(0, 6).join("\n")}` : null };
        }, { i, seed });
        log.push(r.name);
        if (r.diff) found.push(`${r.diff}\n  recent: ${log.slice(-6).join(", ")}`);
      }
      expect(found, found.slice(0, 5).join("\n---\n")).toEqual([]);
    });
  }
});

test.describe("layout passes", () => {
  test("a tool switch lays out once: the frames after it write nothing", async ({ page }) => {
    await openApp(page);
    await page.keyboard.press("Shift+n"); // a second layer: the Layers panel docks too
    await page.evaluate(frames);
    const records = await page.evaluate(async () => {
      const root = document.querySelector("pixiful-editor")!.shadowRoot!;
      const canvas = root.querySelector<HTMLElement>(".stage canvas")!;
      const out: string[] = [];
      for (const k of ["e", "b", "g", "b"]) {
        canvas.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, composed: true }));
        // The render and its layout pass run in this task's microtasks.
        await new Promise((r) => setTimeout(r, 0));
        const seen: MutationRecord[] = [];
        const mo = new MutationObserver((list) => seen.push(...list));
        mo.observe(root, { subtree: true, attributes: true, childList: true, characterData: true });
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
        seen.push(...mo.takeRecords());
        mo.disconnect();
        // The observers see the groups the pass resized; the pass that follows finds nothing to do.
        out.push(...seen.filter((m) => !(m.target as Element).closest?.(".tip, canvas")).map((m) => `${k}: ${(m.target as Element).className} ${m.attributeName ?? m.type}`));
      }
      return out;
    });
    expect(records).toEqual([]);
  });

  test("the panel separator has its value from the start and follows the width", async ({ page }) => {
    await openApp(page);
    const ed = shadow(page);
    // Hidden panels already carry a value, so a panel that appears is never announced without one.
    const values = await page.evaluate(() => [...document.querySelector("pixiful-editor")!.shadowRoot!.querySelectorAll(".panel-resize")]
      .map((h) => ["aria-valuemin", "aria-valuemax", "aria-valuenow"].map((a) => h.getAttribute(a))));
    expect(values.length).toBeGreaterThan(0);
    for (const v of values) expect(v.every((x) => /^\d+$/.test(x ?? ""))).toBe(true);
    // Opening the panel writes the measured width in the same task, not a frame later.
    const now = await page.evaluate(async () => {
      const root = document.querySelector("pixiful-editor")!.shadowRoot!;
      root.querySelector<HTMLButtonElement>('button[aria-label="Layers"]')!.click();
      await new Promise((r) => setTimeout(r, 0));
      const panel = root.querySelector<HTMLElement>('aside[aria-label="Layers"]')!;
      return [panel.querySelector(".panel-resize")!.getAttribute("aria-valuenow"), String(panel.offsetWidth)];
    });
    expect(now[0]).toBe(now[1]);
    const panel = ed.getByRole("complementary", { name: "Layers" });
    const handle = panel.getByRole("separator", { name: "Layers width" });
    await handle.focus();
    await handle.press("ArrowLeft");
    const width = await panel.evaluate((el) => (el as HTMLElement).offsetWidth);
    await expect(handle).toHaveAttribute("aria-valuenow", String(width));
  });
});
