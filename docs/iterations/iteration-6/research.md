# Iteration 6: online research

Research by a subagent (Claude Opus 5.5), 2026-11-30. Question: how do loved, beginner-friendly creative apps handle first run, progressive disclosure and immersion, and what do pixel artists complain about in other editors?

**How strong the evidence is.** Several points rest on few primary sources. Many claims about pixel apps come from App Store listings and aggregator summaries. No relevant Reddit or Hacker News thread was found directly. Where a claim could not be verified, this page says so.

## 1. First run, empty canvas, progressive disclosure

- **Excalidraw** shows a welcome splash only while the canvas is empty, with small hints that point at the menu, toolbar and help. It goes as soon as the user picks a tool or draws. <https://plus.excalidraw.com/docs/sdk/excalidraw/api/children-components/welcome-screen>
- **Procreate Pocket** shows the current tool, an ellipsis and two sliders (size and opacity). Everything else is behind the ellipsis; Layers and Colours open as cards. <https://help.procreate.com/pocket/handbook/interface-gestures/interface>
- **Kleki** opens straight to a blank canvas with one toolbar and groups related tools behind a small arrow. A review criticises it for giving beginners little direction. <https://help.kleki.com/manual/tools/>, <https://www.diy.org/tools/kleki-online-paint>
- **Lospec editor and Pixilart** (the pattern to avoid) open with a canvas-size step. <https://apps.lospec.com/pixel-editor>, <https://andrewengelsma.blogspot.com/2020/10/pixilartcom-review.html>
- **Aseprite** (the pro contrast): a new buyer could not get past the start screen. <https://community.aseprite.org/t/i-just-bought-aseprite-and-it-opens-to-a-notepad-style-page-help/14859>
- Not verified: first-run screens of Pixquare, Dotpict, Freeform, FigJam and Piskel.

## 2. Immersive and "alive"

- **Chrome that gets out of the way.** Procreate Pocket can hide the interface when the canvas is tapped. <https://help.procreate.com/pocket/handbook/actions/actions-preferences>
- **Gestures replace buttons.** Two-finger tap to undo and three-finger tap to redo began in Procreate and spread to pixel apps. <https://procreate.com/insight/2018/take-our-undo-gesture>, <https://daringfireball.net/linked/2019/01/10/procreates-undo-gesture>
- **Motion.** tldraw uses springs that keep momentum, and its founder describes many small interactions. <https://threadreaderapp.com/thread/1410173443832745988>
- **Apple's deference principle.** Content takes centre stage and controls float above it. <https://developer.apple.com/design/human-interface-guidelines/layout.md>
- Weak evidence: no citable source on stage colour or palette presentation as a cause of "aliveness".

## 3. Beginner complaints

- **Export blur** is the most common confusion across tools. The file is usually fine; a viewer or engine smooths it. The standard advice is to export at a whole-number scale. <https://community.aseprite.org/t/png-files-are-blurry/7577>, <https://community.aseprite.org/t/resizing-image-without-getting-blurry/8312>, <https://discuss.pencil2d.org/t/when-i-export-my-pixel-art-it-becomes-blurry/6744>
- **Colour picking.** Pixaki reviewers find slider-only picking hard to judge. <https://apps.apple.com/gb/app/pixaki-4/id1447665380>
- **Touch and small screens.** Pixelorama's developers call its UI "not very mobile friendly"; jspaint offers a floating undo button for touch. <https://itch.io/post/12510506>, <https://github.com/1j01/jspaint>
- **Pixel Studio**: complaints are about paywalls, ads and exports that create hard-to-track copies. <https://grand-screen.com/apps/pixel-studio-pixel-art-editor/reviews/>

## 4. Visible palette or hidden popover (mixed evidence)

- Visible: Dotpict (palette below the canvas, 24 colours), Piskel (palette panel), Windows 11 Paint (round swatches in the toolbar). <https://www.gadgetmatch.com/app-for-pixel-art-beginners/>, <https://www.xda-developers.com/windows-11-paint/>
- Hidden: Procreate keeps colours on a card.
- Craft advice favours small visible sets: start with 4 to 8 colours; most popular palettes have about 16. <https://lpc.opengameart.org/node/171054>
- Conclusion: among beginner pixel tools a visible strip looks like the norm, on few sources.

## 5. Canvas size and grid

- Guides agree on 16 × 16 as the beginner start and 32 × 32 as the next step. <https://divoom.com/blogs/pixel-art/pixel-art-canvas-size-guide>
- Aseprite's pixel grid is off by default and appears only when zoomed in; some users ask for it on by default. <https://community.aseprite.org/t/pixel-grid-on-by-default/28382>
- No data on grid defaults for beginners specifically.

## Recommendations and what was done

| # | Recommendation | Decision in iteration 6 |
|---|---|---|
| 1 | Keep opening on a ready canvas (32 × 32 is defensible). | Kept. |
| 2 | Show 8 to 16 swatches from a curated palette; full picker one tap away. | **Done** (palette bar, 12 basics first). |
| 3 | Export at a whole-number upscale by default and say the pixels stay sharp. | **Done** (default up to 8×, "pixels stay sharp"). |
| 4 | Two-finger tap undo, three-finger tap redo. | **Done.** |
| 5 | Keep a visible Undo on touch even at 280 px. | Kept (it was already there). |
| 6 | Dismiss the first-run hint on the first stroke. | Kept; on tiny hosts it now also fades after 4 s. |
| 7 | Fade the chrome while a stroke is in progress. | Kept (it was already there). |
| 8 | Springs for panels, not fixed tweens. | Partly: sheets and switches settle with a small overshoot. Full interruptible springs were not worth their code. |
| 9 | Pixel grid only at high zoom. | Kept (it was already so). |
| 10 | Group Shapes, Select and Move behind one slot. | Rejected; see decisions B. |
| 11 | A visual picker, not bare sliders. | Kept (the picker is a colour field). |
| 12 | Export saves one predictable file. | Kept (one download named after the drawing). |
