# Pixiful performance

On a Pixel 8 Pro, moving and placing a masked image went from **2.62 seconds to 0.31 seconds**. On Windows, stepping one HD animation frame went from **140 ms to 16 ms**. Most of those gains were already in 0.5.67. The later releases cut the cost of drawing mirrored lines and handling long brush movements.

## How much less time does editing take?

**Shorter bars mean less time.** The outline shows [pre-optimizations](https://github.com/Shilo/pixiful/tree/pre-optimizations), the striped bar shows [v0.5.67](https://github.com/Shilo/pixiful/tree/v0.5.67) and the solid bar shows the latest build measured for that action. Each row identifies the tag or short commit hash. Each group starts at zero and scales to its November time. Compare lengths within a group only.

![Time per action on Windows and Pixel, with exact values in the table below](milestones.svg)

Median milliseconds, in the same order as the bars. Percentages show time saved since November, rounded from the displayed medians. Saving 50% means finishing in half the time. Saving 90% means finishing in one tenth of the time.

| Action | Windows · Chromium | Pixel 8 Pro · Chrome |
|---|---:|---:|
| 32 px brush move | 3.17 → 0.415 → 0.16 **(95% saved)** | 7.21 → 0.873 → 0.63 **(91% saved)** |
| Masked drag | 1158.52 → 294.74 → 292.86 **(75% saved)** | 2619.26 → 320.01 → 309.79 **(88% saved)** |
| HD frame step | 139.81 → 17.32 → 16.21 **(88% saved)** | 95.78 → 70.92 → 63.27 **(34% saved)** |
| Mirrored line release | 26.29 → 4.24 → 0.42 **(98% saved)** | 40.76 → 5 → 1.24 **(97% saved)** |
| Open project | 39.6 → 24.59 → 22.57 **(43% saved)** | 75.33 → 49.84 → 51.23 **(32% saved)** |
| Save project | 82.32 → 48.7 → 36.55 **(56% saved)** | 174.3 → 97.68 → 98.71 **(43% saved)** |
| Install 128 clips | 4.34 → 0.548 → 0.758 **(83% saved)** | 15.66 → 1.42 → 1.48 **(91% saved)** |

**Which builds are compared?** The [milestone study](../research/stack-refactor/29-performance-milestones.md) tested the Canvas 2D baseline `c861684c`, the optimized 0.5.67 release (`5dcc237d` source) and the December 12 builds. The solid bars use the following revisions.

- **Brush movement** uses `13923d70`, the editor shipped in [0.5.73](https://github.com/Shilo/pixiful/tree/v0.5.73). This row spans two runs of the same warmed workload. Its 95% and 91% reductions are descriptive estimates. In the original run alone, November → `003987b2` measured 3.17 → 0.403 ms and 7.21 → 0.895 ms, about **87% and 88% less**. The follow-up below repeated 0.5.67.
- **Mirrored line release** uses `003987b2`. Tracking the reflected regions separately reduced the tiles copied for restore and undo. The renderer still receives a single combined rectangle.
- **All other rows** use `5b317991`. These actions were last measured in the broad comparison. The chart makes no prediction about their exact times in 0.5.73.

### Why are some later times higher?

The percentages compare the last bar with November. A later build can still take longer than **v0.5.67**. Four medians rose in that comparison.

| Action | Extra time vs v0.5.67 | 95% interval for later time ÷ v0.5.67 time |
|---|---:|---:|
| Windows · install 128 clips | 0.210 ms | 0.788–2.376 |
| Pixel · install 128 clips | 0.060 ms | 0.960–1.273 |
| Pixel · open project | 1.39 ms | 0.891–1.254 |
| Pixel · save project | 1.03 ms | 0.885–1.066 |

All four intervals include 1, meaning equal times are compatible with the measurements. The runs cannot distinguish variability from a real slowdown or identify a cause. Windows clip installation has the widest interval. Its median rose about 38% because the starting time was only 0.548 ms. A focused repeat would help resolve that uncertainty.

Most of the benefit for dragging, opening and saving came before 0.5.67. The small differences after that release were inconclusive for those actions, as were the higher clip installation medians. Local startup and pan cadence also showed no clear gain over November.

## What changed in the latest brush update?

The [controlled brush comparison](../research/stack-refactor/30-brush-frame-work.md) interleaved 0.5.67, 0.5.70 (`0c488d8c` source) and the 0.5.73 editor. Each cell shows those **three versions in order**, in ms. The percentages here compare only the last two versions.

| Warm 32 px pencil | Windows · Chromium | Pixel 8 Pro · Chrome |
|---|---:|---:|
| One movement | 0.255 → 0.260 → 0.160 **(38% saved)** | 0.852 → 0.830 → 0.630 **(24% saved)** |
| All 18 input handlers | 5.948 → 6.127 → 4.093 (33% saved) | 19.057 → 18.435 → 15.410 (16% saved) |
| Animation callback to next task | 0.648 → 0.655 → 0.425 (35% saved) | 1.650 → 1.700 → 1.420 (16% saved) |
| Release alone | 0.145 → 0.155 → 0.138 (unclear) | 0.765 → 0.735 → 0.708 (unclear) |
| Last movement to task after release | 33.900 → 33.952 → 33.785 (0.5% saved) | 35.832 → 35.600 → 34.887 (2% saved) |

For long, unrestricted strokes, the pencil merges overlapping stamps into runs along each row. This saves work inside the input handler. The final row also waits for two animation ticks, about 33.3 ms at 60 Hz. A faster handler can leave more time to draw without changing when the browser schedules those ticks. This test cannot measure when light reaches the screen.

The earlier 21% Pixel callback increase did not repeat. Windows Firefox movement improved by one timer step (0.02 ms), with inconclusive total input time and a 32% higher but inconclusive callback estimate. Windows WebKit movement took 48% less time, but 96 of 128 intervals exceeded 25 ms in each build. These results do not establish smoother playback or faster drawing in Safari.

## Technical comparisons across the project

Each row compares two builds in one study. Times are medians in ms. The letters identify the revisions and fixtures below. These workloads differ from the overview, so their percentages cannot be added or multiplied together.

| Operation | Study | Windows · Chromium | Pixel 8 Pro · Chrome |
|---|:---:|---:|---:|
| Cold library to first mark | A | 527.15 → 380.3 (28% saved) | 637.47 → 538.45 (16% saved) |
| Open HD project | B | 162.51 → 86.52 (47% saved) | 307.34 → 248.61 (19% saved) |
| Save HD project | B | 467.08 → 151.38 (68% saved) | 1207.36 → 480.73 (60% saved) |
| Standalone Pixiful Save | B | 323.78 → 130.2 (60% saved) | 530.62 → 240.05 (55% saved) |
| Standalone Aseprite Save | B | 447.78 → 126.16 (72% saved) | 1014.71 → 313.45 (69% saved) |
| Magic wand | B | 2.24 → 0.268 (88% saved) | 4.77 → 0.66 (86% saved) |
| Invert selection | B | 3.12 → 0.355 (89% saved) | 6.16 → 0.947 (85% saved) |
| Rotate selection | B | 57.81 → 7.91 (86% saved) | 74.17 → 22.12 (70% saved) |
| Mirrored filled rectangle | B | 5.32 → 0.7 (87% saved) | 11.51 → 0.915 (92% saved) |
| Host reads part of a cel | B | 1.25 → 0.72 (42% saved) | 4.08 → 2.39 (41% saved) |
| Replace hosted clip | C | 8.04 → 2.96 (63% saved) | 29.61 → 8.24 (72% saved) |
| Keyboard step in hosted clip | C | 2.93 → 0.585 (80% saved) | 10.74 → 1.69 (84% saved) |
| Install 256 ordered clips | D | 16.8 → 0.82 (95% saved) | 39.45 → 1.35 (97% saved) |
| Recovery preview | E | 149.6 → 88.42 (41% saved) | 260.4 → 186.5 (28% saved) |

- **A · [Cold startup](../research/stack-refactor/27-performance-regression-review.md)** — `c861684c` → `92f0ee21`. Fresh iframe, cache disabled, 80 ms latency and 10/2 Mbps. The first drawing uses Canvas 2D. Automatic mode can promote to WebGL 2 later and leaves WebGPU opt-in. Host controls and dialog styles load with their features.
- **B · [Files, selections and drawing](../research/stack-refactor/26-historical-comparison.md)** — `ca0823cd` → `520b8016`. The December 6 baseline already includes earlier Move and build changes. Project I/O used two HD layers. Standalone Save encoded only the chosen format for one HD layer into a warmed memory sink, excluding picker and disk time. Selection tests used 1024² artwork with a 32² wand and invert target. Host reads copied a 960 × 1080 region. Rectangle time measures input dispatch.
- **C · [Filmstrip updates](../research/stack-refactor/27-performance-regression-review.md)** — `ca0823cd` → `92f0ee21`. The clip repeated 128 painted 8² frames twice. Replacement and keyboard stepping include the next task. Reusing tiles avoids rebuilding unchanged labels and thumbnails on every step.
- **D · [Host API validation](../research/stack-refactor/27-performance-regression-review.md)** — `92f0ee21` → `e885eea2`. Synchronous `setClips` with 256 clips of 31 ordered positions on 1,024 frames. A shared index scans frame IDs only as far as needed. Small or front-only clips showed no clear benefit.
- **E · [Recovery preview](../research/stack-refactor/25-windows-pixel-followup.md)** — `eea71658` → `42c5fe71`. Four HD layers. Sampling before compositing reduces thumbnail work while preserving project validation.

## Reading and reproducing the results

The overview measures a complete masked drag with 12 paced moves and placement, a frame step, two-layer 512² project I/O and an ordered 128-clip installation. Save ends at Blob creation. Open includes the first complete drawing. Brush movement measures one synchronous dispatch after warmup, on four 1920 × 1080 layers at 25% zoom. The physical Pixel 8 Pro ran Chrome over USB debugging.

The studies interleave builds and repeat controls to detect drift. The overview uses 100 × (1 − later median / earlier median). Consult the linked reports for confidence intervals, adjusted tests, tail timings, seeds and exact runner settings. An unclear result leaves room for either a gain or a slowdown. November gestures whose viewport shifted and produced different artwork were excluded from the affected comparisons.

For more detail see the [renderer comparison](../research/stack-refactor/18-before-after.md), [Windows and Pixel API tests](../research/stack-refactor/24-windows-pixel-performance.md), [brush history and control changes](../research/stack-refactor/28-brush-and-release.md), [milestone runner](../../bench/browser/variants/ui/milestones.mjs) and [HD stroke runner](../../bench/browser/variants/ui/hd-stroke.mjs).
