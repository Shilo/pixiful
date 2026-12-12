# Pixiful performance follow-up before merge

December 12, 2026 · [Original historical comparison](26-historical-comparison.md) · [Pull request](https://github.com/Shilo/pixiful/pull/3)

## What changes while drawing

**A large drawing finishes updating sooner.** On the USB Pixel 8 Pro, stepping through an HD animation without a pause fell from 80 to 58 ms. The longest gap during that work fell from 80 to 19 ms. On Windows Chromium the same step fell from 94 to 28 ms. For an eight-layer visibility change, the Pixel took 120 ms instead of 152 ms and Windows took 65 ms instead of 164 ms. These are whole-editor comparisons against the December 6 Canvas 2D version, on the same machine within each row.

**Tool shortcuts do less work.** On the phone, the median time from the shortcut through the next task fell from 12.39 to 6.39 ms. The visible change was much smaller, from 16.94 to 16.49 ms. The desktop shortcut result was inconclusive. For 4K panning the extra 0.015 ms per dispatch on the phone disappeared in a controlled repeat.

**The package fits both original limits.** The browser can start drawing without downloading host controls or the styles for dialogs. A host that calls `getController()` still pays for those controls. The dialog code is prefetched in idle time.

**Brush movement is faster on both devices.** With a 32 px brush over four full HD layers, Chromium handled a movement in 1.69 ms versus 4.08 ms. The Pixel took 1.76 ms versus 5.70 ms. On Windows, resolving hover styles after release brought the next frame task back near the December baseline. The Pixel's interval from the last move through that frame was 1.55 ms longer in the first Q run. See the release analysis below. No comparison here establishes a guaranteed frame rate.

## What was measured

- **N** is [pre-optimizations](https://github.com/Shilo/pixiful/tree/pre-optimizations), the annotated tag on `c861684cb035e5a3b152572a849d66212309e3ce`. It precedes the November 30 Move and timeline work, December minification, and both GPU backends. Some earlier caching already existed.
- **A** is the previously frozen December 6 editor `ca0823cd`. It is the parent of the first production optimization in the December campaign. Starting at the introduction of WebGL 2 would miss earlier work.
- **B** is this PR before follow-up fixes, `d8ca61ab`. **G** is an intermediate local build with the input and startup changes before the final blending loop. **J** is `e2f65054`. **K** is `73b6367f`, which also skips a redundant layout when the unsaved dot changes. **M** is `d3e696eb` with the review fixes for clip validation and layout reuse. **P** is the local prototype applying a deferred style read to all input devices. **Q** is `b421aa92`, restricted to a fine pointer with hover. Letters are local to this report.
- Same Windows machine, Pixel 8 Pro and [harness and statistical method](26-historical-comparison.md#how-to-read-the-measurements) as the first comparison. Windows ran headed with native foreground checks. Android Chrome ran on the phone via USB with page focus checks. No timed run overlapped another on the same device. The phone reported both normal and light thermal status during the campaign. Clock speed varied. Compare within a row only.
- In the tables, **before** and **candidate** are median / p95 milliseconds. The ratio divides the candidate by the first baseline, with a round-clustered 95% bootstrap interval. The next column is the adjusted Mann–Whitney p value. The last numeric column gives the duplicate baseline median and its adjusted p. Holm adjustment is within each run and metric. A win requires p below .05, an interval wholly below one and no split between the controls. A split calls for a repeat. Unclear results do not establish equality. Small runs give imprecise tails.
- A step or visibility change ends after the new artwork is presented by the editor. The gap is the longest observed interval between tasks during that change. Brush move and release measure synchronous dispatch. The frame task includes the wait for the next animation frame and task. None measures physical display latency. The brush harness verifies landmarks, exact whole-cel digests across builds, one history entry and exact undo.


## Compared with the tagged November build

| Device | Workflow | Before | Candidate | Ratio [95% CI] | p | Control / p | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Chromium | Brush release (K vs Nov) | 3.69 / 5.98 | 2.32 / 3.01 | 0.629 [0.363, 1.22] | 0.052 | 3.52 / 0.637 | unclear |
| Chromium | Cold library (K vs Nov) | 540.79 / 542.83 | 378.59 / 392.73 | 0.7 [0.698, 0.71] | 0.004 | 534.81 / 1.000 | faster |
| Chromium | HD brush move (K vs Nov) | 4.99 / 8.93 | 3.5 / 5.15 | 0.702 [0.314, 1.26] | 0.081 | 4.95 / 0.793 | unclear |
| Chromium | HD rapid step (K vs Nov) | 102.08 / 133.84 | 31.66 / 67.49 | 0.31 [0.239, 0.358] | 0.002 | 105.56 / 0.495 | faster |
| Chromium | HD rapid step gap (K vs Nov) | 102.06 / 133.83 | 21.43 / 25.62 | 0.21 [0.174, 0.231] | <.001 | 105.55 / 0.495 | faster |
| Chromium | Last move to frame task (K vs Nov) | 34.44 / 34.84 | 41.6 / 44.54 | 1.21 [1.18, 1.26] | <.001 | 34.33 / 0.958 | slower |
| Chromium | Masked Move (K vs Nov) | 69.52 / 81.58 | 4.92 / 9.51 | 0.071 [0.067, 0.083] | 0.004 | 68.95 / 0.277 | faster |
| Chromium | Release to frame task (K vs Nov) | 17.7 / 18.16 | 24.71 / 27.34 | 1.4 [1.34, 1.51] | <.001 | 17.55 / 0.713 | slower |
| Pixel | Brush release (K vs Nov) | 3.07 / 3.96 | 3.32 / 3.7 | 1.08 [0.795, 1.35] | 0.793 | 3.08 / 0.674 | unclear |
| Pixel | Cold library (K vs Nov) | 645.64 / 661.68 | 521.34 / 541.22 | 0.807 [0.8, 0.84] | 0.004 | 644.97 / 0.898 | faster |
| Pixel | HD brush move (K vs Nov) | 8.82 / 12.09 | 2.02 / 8.42 | 0.228 [0.215, 0.242] | 0.002 | 8.83 / 0.713 | faster |
| Pixel | HD rapid step (K vs Nov) | 78.43 / 89.23 | 48.79 / 73.9 | 0.622 [0.588, 0.688] | 0.004 | 76.66 / 0.495 | faster |
| Pixel | HD rapid step gap (K vs Nov) | 78.38 / 89.2 | 18.54 / 26.44 | 0.237 [0.216, 0.275] | <.001 | 76.63 / 0.495 | faster |
| Pixel | Last move to frame task (K vs Nov) | 35.71 / 39.66 | 35.81 / 36.8 | 1 [0.962, 1.03] | 0.875 | 36.37 / 0.318 | unclear |
| Pixel | Masked Move (K vs Nov) | 156.52 / 184.7 | 6.35 / 16.5 | 0.041 [0.04, 0.043] | 0.004 | 155.95 / 1.000 | faster |
| Pixel | Release to frame task (K vs Nov) | 18.71 / 22.33 | 19.13 / 20.55 | 1.02 [0.934, 1.09] | 0.713 | 19.22 / 0.494 | unclear |

## Compared with the December 6 baseline

The same workload can appear several times. The letter identifies the exact candidate for each run. The J desktop step and Pixel brush movement controls split, so use the fresh K runs for the step and Q runs for the brush. A gap row shows the median and p95 of each trial's longest gap. Clip timings include the task following the call or keypress. The clip contains 128 source frames and repeats them after the first pass.

### Windows Chromium

| Device | Workflow | Before | Candidate | Ratio [95% CI] | p | Control / p | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Chromium | 4K pan (G) | 0.08 / 0.155 | 0.08 / 0.165 | 1 [0.941, 1.06] | 0.962 | 0.075 / 0.417 | unclear |
| Chromium | Brush release (J) | 3.25 / 3.52 | 1.86 / 2.66 | 0.575 [0.331, 1.17] | 0.017 | 2.86 / 0.930 | unclear |
| Chromium | Brush release (K) | 3.51 / 5.59 | 2.15 / 2.63 | 0.611 [0.393, 0.993] | 0.021 | 2.42 / 0.212 | faster |
| Chromium | Brush release (M) | 2.5 / 4.03 | 2.55 / 2.86 | 1.02 [0.399, 1.65] | 0.659 | 2.83 / 0.860 | unclear |
| Chromium | Brush release (P) | 3.01 / 4.55 | 2.21 / 3.03 | 0.735 [0.244, 1.24] | 0.035 | 3.41 / 1.000 | unclear |
| Chromium | Brush release (Q) | 3.08 / 4.81 | 2.27 / 3.54 | 0.736 [0.363, 0.883] | 0.015 | 3.06 / 0.544 | faster |
| Chromium | Cold app (M) | 465.69 / 475.03 | 401.95 / 407.84 | 0.863 [0.838, 0.878] | 0.004 | 468.09 / 1.000 | faster |
| Chromium | Cold library (M) | 542.43 / 565.54 | 383.98 / 393.26 | 0.708 [0.684, 0.72] | 0.004 | 549.11 / 0.798 | faster |
| Chromium | HD brush move (J) | 4.3 / 8.13 | 2.68 / 3.83 | 0.623 [0.405, 0.698] | 0.005 | 4.4 / 0.791 | faster |
| Chromium | HD brush move (K) | 3.33 / 7.53 | 2.52 / 3.9 | 0.758 [0.342, 1.23] | 0.052 | 4.1 / 0.345 | unclear |
| Chromium | HD brush move (M) | 4.04 / 7.88 | 2.11 / 3.85 | 0.523 [0.306, 0.813] | 0.043 | 4.55 / 0.930 | faster |
| Chromium | HD brush move (P) | 4.1 / 7.97 | 2.37 / 3.81 | 0.577 [0.405, 0.848] | 0.018 | 4.47 / 0.977 | faster |
| Chromium | HD brush move (Q) | 4.08 / 7.93 | 1.69 / 3.96 | 0.415 [0.255, 0.725] | 0.011 | 4.34 / 0.312 | faster |
| Chromium | HD PNG shown (J) | 63.44 / 65.45 | 56.87 / 82.67 | 0.896 [0.865, 1.12] | 0.104 | 63.44 / 0.536 | unclear |
| Chromium | HD rapid step (J) | 99.09 / 109.56 | 32.1 / 62.23 | 0.324 [0.263, 0.357] | 0.002 | 95.49 / 0.004 | control split |
| Chromium | HD rapid step (K) | 94.41 / 101.83 | 28.3 / 50.49 | 0.3 [0.253, 0.394] | <.001 | 94.52 / 0.480 | faster |
| Chromium | HD rapid step gap (J) | 99.07 / 109.54 | 20.12 / 27.12 | 0.203 [0.172, 0.245] | <.001 | 95.48 / 0.004 | control split |
| Chromium | HD rapid step gap (K) | 94.39 / 101.82 | 17.05 / 27.96 | 0.181 [0.17, 0.217] | <.001 | 94.51 / 0.480 | faster |
| Chromium | HD visibility (J) | 164.27 / 211.36 | 65.12 / 86.11 | 0.396 [0.368, 0.413] | 0.002 | 163.89 / 0.564 | faster |
| Chromium | HD visibility gap (J) | 164.26 / 211.35 | 20.53 / 28.91 | 0.125 [0.113, 0.14] | <.001 | 163.87 / 0.564 | faster |
| Chromium | Last move to frame task (J) | 35.31 / 36.75 | 41.71 / 43.31 | 1.18 [1.03, 1.21] | 0.005 | 34.78 / 0.724 | slower |
| Chromium | Last move to frame task (K) | 35.41 / 38.8 | 40.9 / 43.68 | 1.15 [1.08, 1.22] | 0.003 | 35.97 / 1.000 | slower |
| Chromium | Last move to frame task (M) | 34.61 / 37.14 | 41 / 43.21 | 1.18 [1.03, 1.24] | 0.003 | 35.54 / 0.133 | slower |
| Chromium | Last move to frame task (P) | 34.54 / 36.64 | 36.41 / 36.71 | 1.05 [1, 1.06] | 0.089 | 34.64 / 0.665 | unclear |
| Chromium | Last move to frame task (Q) | 35.39 / 36.49 | 36.12 / 37.17 | 1.02 [0.98, 1.04] | 0.436 | 35.35 / 0.665 | unclear |
| Chromium | Pan task (G) | 0.625 / 2.71 | 0.565 / 1.62 | 0.904 [0.728, 0.95] | 0.018 | 0.61 / 0.798 | faster |
| Chromium | Release to frame task (J) | 18.31 / 19.63 | 23.45 / 25.86 | 1.28 [1.06, 1.38] | 0.006 | 17.75 / 0.596 | slower |
| Chromium | Release to frame task (K) | 17.95 / 21.18 | 23.26 / 25.71 | 1.3 [1.15, 1.43] | 0.002 | 19.05 / 0.521 | slower |
| Chromium | Release to frame task (M) | 17.68 / 20.03 | 23.53 / 25.38 | 1.33 [1.03, 1.44] | 0.005 | 18.62 / 0.077 | slower |
| Chromium | Release to frame task (P) | 17.48 / 19.65 | 18.65 / 19.15 | 1.07 [0.986, 1.08] | 0.603 | 17.57 / 0.751 | unclear |
| Chromium | Release to frame task (Q) | 18.4 / 19.33 | 18.26 / 19.45 | 0.992 [0.935, 1.02] | 0.237 | 18.06 / 0.470 | unclear |
| Chromium | Replace clip (M) | 7.79 / 10.25 | 2.66 / 6.05 | 0.341 [0.269, 0.448] | 0.009 | 7.52 / 0.250 | faster |
| Chromium | Shortcut (J) | 3.64 / 7.71 | 2.04 / 4.79 | 0.56 [0.281, 1.68] | 0.055 | 4.38 / 0.724 | unclear |
| Chromium | Shortcut (M) | 2.4 / 6.63 | 3.04 / 5.18 | 1.27 [0.422, 1.97] | 0.769 | 4.18 / 0.769 | unclear |
| Chromium | Shortcut shown (J) | 16.61 / 18.09 | 16.62 / 17.38 | 1 [0.997, 1.01] | 0.344 | 16.49 / 0.104 | unclear |
| Chromium | Step clip (M) | 3.14 / 6.31 | 0.735 / 2.7 | 0.234 [0.149, 0.523] | 0.009 | 3.31 / 0.443 | faster |

### Pixel 8 Pro

| Device | Workflow | Before | Candidate | Ratio [95% CI] | p | Control / p | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Pixel | 4K pan (G) | 0.095 / 0.205 | 0.095 / 0.195 | 1 [0.9, 1.11] | 1.000 | 0.095 / 1.000 | unclear |
| Pixel | Brush release (J) | 3.16 / 4.55 | 3.39 / 4.45 | 1.07 [0.787, 1.75] | 0.331 | 4.14 / 0.310 | unclear |
| Pixel | Brush release (K) | 3.4 / 4.87 | 4.32 / 5.27 | 1.27 [1.03, 1.52] | 0.089 | 3.85 / 0.385 | unclear |
| Pixel | Brush release (M) | 4.14 / 5.28 | 3.55 / 4.96 | 0.857 [0.7, 1.78] | 0.596 | 3.63 / 0.724 | unclear |
| Pixel | Brush release (P) | 3 / 4.66 | 3.15 / 5.05 | 1.05 [0.72, 1.45] | 0.931 | 2.77 / 0.436 | unclear |
| Pixel | Brush release (Q) | 3.04 / 4.75 | 3.24 / 5.25 | 1.06 [0.802, 1.4] | 0.583 | 3.66 / 0.194 | unclear |
| Pixel | Cold app (M) | 593.99 / 617.83 | 496.11 / 520.34 | 0.835 [0.792, 0.884] | 0.004 | 584.93 / 1.000 | faster |
| Pixel | Cold library (M) | 660.12 / 698.43 | 508.11 / 514.4 | 0.77 [0.747, 0.782] | 0.004 | 654.08 / 0.371 | faster |
| Pixel | HD brush move (J) | 5.68 / 8.01 | 1.69 / 5.91 | 0.298 [0.269, 0.317] | <.001 | 6.12 / 0.022 | control split |
| Pixel | HD brush move (K) | 5.72 / 8.55 | 1.83 / 6.28 | 0.319 [0.306, 0.337] | <.001 | 5.82 / 0.273 | faster |
| Pixel | HD brush move (M) | 5.64 / 8.41 | 1.68 / 5.86 | 0.299 [0.282, 0.318] | <.001 | 5.83 / 0.377 | faster |
| Pixel | HD brush move (P) | 5.56 / 7.88 | 1.78 / 5.57 | 0.32 [0.293, 0.34] | <.001 | 5.58 / 0.751 | faster |
| Pixel | HD brush move (Q) | 5.7 / 8.01 | 1.76 / 5.59 | 0.308 [0.291, 0.327] | <.001 | 5.66 / 0.840 | faster |
| Pixel | HD PNG shown (J) | 166.01 / 171.81 | 158.48 / 170.27 | 0.955 [0.925, 0.991] | 0.187 | 166.65 / 0.216 | unclear |
| Pixel | HD rapid step (J) | 74.08 / 100.13 | 48.76 / 59.3 | 0.658 [0.551, 0.682] | 0.002 | 74.97 / 0.875 | faster |
| Pixel | HD rapid step (K) | 80.36 / 90.01 | 57.84 / 87.35 | 0.72 [0.554, 0.82] | 0.012 | 80.81 / 0.930 | faster |
| Pixel | HD rapid step gap (J) | 74.06 / 100.1 | 17.63 / 25.36 | 0.238 [0.192, 0.254] | <.001 | 74.96 / 0.875 | faster |
| Pixel | HD rapid step gap (K) | 80.29 / 90 | 18.97 / 30.01 | 0.236 [0.226, 0.252] | <.001 | 80.69 / 0.930 | faster |
| Pixel | HD visibility (J) | 152.38 / 219.86 | 119.85 / 146.79 | 0.787 [0.762, 0.859] | 0.002 | 151.51 / 0.793 | faster |
| Pixel | HD visibility gap (J) | 152.24 / 219.83 | 25.53 / 34.13 | 0.168 [0.152, 0.201] | <.001 | 151.43 / 0.793 | faster |
| Pixel | Last move to frame task (J) | 35.39 / 36.56 | 35.45 / 37.22 | 1 [0.978, 1.01] | 0.860 | 35.86 / 0.480 | unclear |
| Pixel | Last move to frame task (K) | 34.89 / 40.12 | 35.62 / 37.78 | 1.02 [0.952, 1.04] | 0.910 | 35.83 / 0.226 | unclear |
| Pixel | Last move to frame task (M) | 35.7 / 41.63 | 36.29 / 36.85 | 1.02 [0.919, 1.04] | 0.659 | 35.84 / 1.000 | unclear |
| Pixel | Last move to frame task (P) | 35.15 / 36.25 | 36.09 / 40.67 | 1.03 [1.01, 1.05] | 0.006 | 34.81 / 0.840 | slower |
| Pixel | Last move to frame task (Q) | 35.15 / 38.23 | 36.7 / 40.57 | 1.04 [1.01, 1.1] | 0.035 | 35.12 / 0.840 | slower |
| Pixel | Pan task (G) | 1.47 / 3.01 | 1.2 / 2.66 | 0.81 [0.678, 0.861] | 0.005 | 1.46 / 0.201 | faster |
| Pixel | Release to frame task (J) | 17.65 / 18.03 | 17.3 / 19.78 | 0.98 [0.97, 1.06] | 0.377 | 18.53 / 0.185 | unclear |
| Pixel | Release to frame task (K) | 16.92 / 22.48 | 17.58 / 19.43 | 1.04 [0.898, 1.09] | 0.521 | 17.78 / 0.307 | unclear |
| Pixel | Release to frame task (M) | 18.22 / 22.31 | 18.48 / 19.34 | 1.01 [0.872, 1.07] | 0.860 | 18.3 / 1.000 | unclear |
| Pixel | Release to frame task (P) | 17.26 / 17.99 | 18.03 / 19.36 | 1.04 [0.995, 1.1] | 0.017 | 17.67 / 0.112 | unclear |
| Pixel | Release to frame task (Q) | 17.64 / 19.99 | 17.88 / 19.87 | 1.01 [0.969, 1.08] | 0.312 | 17.21 / 0.665 | unclear |
| Pixel | Replace clip (M) | 39.12 / 44.4 | 15.83 / 19.75 | 0.405 [0.355, 0.475] | 0.009 | 36.64 / 0.742 | faster |
| Pixel | Shortcut (J) | 12.39 / 19.8 | 6.39 / 12.16 | 0.516 [0.461, 0.56] | <.001 | 12.29 / 0.659 | faster |
| Pixel | Shortcut (M) | 13.37 / 20.97 | 6.26 / 12.24 | 0.468 [0.417, 0.515] | <.001 | 12.85 / 0.734 | faster |
| Pixel | Shortcut shown (J) | 16.94 / 32.74 | 16.49 / 18.15 | 0.974 [0.957, 0.995] | 0.027 | 16.72 / 0.156 | faster |
| Pixel | Step clip (M) | 15.64 / 68.27 | 2.71 / 8.4 | 0.173 [0.142, 0.22] | 0.009 | 14.57 / 0.742 | faster |

### Windows Firefox and WebKit

Local cold loads here use the unthrottled loopback connection. A simulated phone and Windows WebKit cannot establish iOS performance. The latter's brush intervals remain long even when synchronous dispatch is fast.

| Device | Workflow | Before | Candidate | Ratio [95% CI] | p | Control / p | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Firefox | Brush release (J) | 0.84 / 0.996 | 0.66 / 0.782 | 0.786 [0.511, 0.902] | 0.003 | 0.86 / 0.443 | faster |
| Firefox | Brush release (K) | 0.84 / 1.21 | 0.56 / 0.772 | 0.667 [0.522, 0.857] | 0.001 | 0.83 / 0.528 | faster |
| Firefox | Brush release (P) | 0.82 / 1 | 0.74 / 1.01 | 0.902 [0.75, 1.25] | 0.337 | 0.86 / 1.000 | unclear |
| Firefox | Cold library (J) | 45.32 / 57.28 | 48.28 / 60.79 | 1.07 [0.879, 1.08] | 0.887 | 46.12 / 0.887 | unclear |
| Firefox | HD brush move (J) | 4.74 / 8.65 | 2.48 / 5.28 | 0.523 [0.327, 0.639] | 0.004 | 4.73 / 0.609 | faster |
| Firefox | HD brush move (K) | 4.6 / 7.98 | 1.33 / 4.1 | 0.289 [0.271, 0.321] | 0.002 | 4.45 / 0.834 | faster |
| Firefox | HD brush move (P) | 4.8 / 7.61 | 2.38 / 5.27 | 0.496 [0.361, 0.585] | 0.004 | 4.64 / 0.371 | faster |
| Firefox | HD rapid step (J) | 84.83 / 97.5 | 49.54 / 59.15 | 0.584 [0.547, 0.635] | 0.004 | 83.85 / 0.443 | faster |
| Firefox | HD rapid step gap (J) | 84.83 / 97.48 | 18.6 / 27.28 | 0.219 [0.2, 0.238] | 0.002 | 83.83 / 0.443 | faster |
| Firefox | Last move to frame task (J) | 38.54 / 39.95 | 39.34 / 46.08 | 1.02 [0.971, 1.19] | 0.307 | 37.68 / 0.307 | unclear |
| Firefox | Last move to frame task (K) | 38 / 38.68 | 36.78 / 39.62 | 0.968 [0.956, 1.01] | 0.318 | 38.46 / 0.431 | unclear |
| Firefox | Last move to frame task (P) | 39.04 / 41.4 | 38.1 / 39.25 | 0.976 [0.868, 1.02] | 0.125 | 38.72 / 0.798 | unclear |
| Firefox | Release to frame task (J) | 21.66 / 23.09 | 27.32 / 29.66 | 1.26 [0.95, 1.36] | 0.201 | 20.94 / 0.337 | unclear |
| Firefox | Release to frame task (K) | 21.21 / 21.9 | 19.98 / 22.93 | 0.942 [0.917, 1] | 0.052 | 21.73 / 0.400 | unclear |
| Firefox | Release to frame task (P) | 22.84 / 24.58 | 21.4 / 22.49 | 0.937 [0.781, 1.03] | 0.041 | 21.82 / 0.371 | unclear |
| WebKit | Brush release (J) | 1.42 / 3.05 | 2.56 / 6.38 | 1.8 [0.704, 2.78] | 0.523 | 2.32 / 0.443 | unclear |
| WebKit | Brush release (K) | 1.87 / 3.64 | 2.52 / 4 | 1.35 [0.652, 2.74] | 0.227 | 1.86 / 0.674 | unclear |
| WebKit | Brush release (P) | 1.28 / 2.98 | 2.06 / 2.69 | 1.61 [0.585, 2.7] | 0.443 | 2.1 / 0.443 | unclear |
| WebKit | Cold library (J) | 138.4 / 139.54 | 123.58 / 124 | 0.893 [0.785, 0.898] | 0.021 | 125.68 / 0.609 | faster |
| WebKit | HD brush move (J) | 2.98 / 7.77 | 0.96 / 2.85 | 0.322 [0.307, 0.336] | 0.004 | 3.05 / 0.307 | faster |
| WebKit | HD brush move (K) | 3.04 / 8.82 | 0.98 / 2.95 | 0.322 [0.312, 0.329] | 0.002 | 3.1 / 0.226 | faster |
| WebKit | HD brush move (P) | 3.14 / 9.56 | 1 / 3.58 | 0.318 [0.282, 0.333] | 0.004 | 3.13 / 0.848 | faster |
| WebKit | HD rapid step (J) | 201.12 / 208.59 | 76.62 / 83.42 | 0.381 [0.314, 0.383] | 0.004 | 200.82 / 0.798 | faster |
| WebKit | HD rapid step gap (J) | 201.09 / 208.56 | 75.48 / 78.36 | 0.375 [0.311, 0.383] | 0.002 | 200.8 / 0.898 | faster |
| WebKit | Last move to frame task (J) | 107.2 / 108.43 | 107.36 / 124.41 | 1 [0.863, 1.16] | 1.000 | 108.12 / 0.443 | unclear |
| WebKit | Last move to frame task (K) | 108.35 / 123.41 | 107.74 / 117.01 | 0.994 [0.762, 1.01] | 0.189 | 107.44 / 0.431 | unclear |
| WebKit | Last move to frame task (P) | 107.02 / 122.66 | 106 / 124.38 | 0.99 [0.759, 1.15] | 0.201 | 108.1 / 0.609 | unclear |
| WebKit | Release to frame task (J) | 31.16 / 31.96 | 45.94 / 62.71 | 1.47 [1.05, 2] | 0.015 | 30.7 / 0.898 | slower |
| WebKit | Release to frame task (K) | 31.97 / 46.95 | 46.3 / 56.29 | 1.45 [0.685, 1.53] | 0.318 | 31.06 / 0.431 | unclear |
| WebKit | Release to frame task (P) | 31.36 / 45.68 | 31.5 / 61.99 | 1 [0.688, 2.02] | 0.307 | 30.4 / 0.159 | unclear |

## Why the results changed

### Drawing and redraws

The [normal blend loop](../../../src/core/composite.ts) uses packed integer math when the layer opacity is one and the backdrop is opaque. Every source alpha, including 255, follows the same calculation over mixed artwork. An opaque prefix copies eight pixels at a time. Red and blue occupy separate 16-bit lanes, with green computed separately. Integer division by 255 has no half ties. The regression test checks all 16,777,216 combinations of two channel values and source alpha. Fractional layer opacity, translucent backdrops and blend modes retain their reference paths.

The first attempt still branched on each opaque source pixel. On the Pixel, the intermediate G step took 105.16 ms versus 97.76 ms for A, despite shorter task gaps. J then completed in 48.76 versus 74.08 ms in a new interleaved run. The redraw budget is unchanged. An experimental scheduling change increased a desktop visibility gap from 21.66 to 25.24 ms, so it was dropped.

[Undo patches](../../../src/core/document.ts) inspect far tile corners before scanning the rest. If none differs, every word is still compared. An experiment that copied short rows with a scalar loop increased median Pixel release from 4.16 to 4.78 ms against B and was discarded. Synchronous acceptance, refusal rollback, committed reads and undo remain intact.

### Input, host behavior and files

- [Pointer input](../../../src/ui/render/input.ts) reuses hover storage and coordinates within a move. Keyboard and tooltip listeners run only while needed. Freehand strokes still consume coalesced samples.
- [Tool switches](../../../src/ui/workspace.ts) update the affected controls. A repeated tool can reuse its previous layout only when all measured inputs agree. The unsaved dot is absolutely positioned. Revealing history, renaming the document, changing panel placement and changing geometry still invalidate layout.
- [Clip validation](../../../src/host/controller.ts) copies input before looking up frame references. A label getter that deletes a frame referenced earlier in the list can no longer leave a stale occurrence. Large clips use a single frame ID set for the copied list.
- [PNG decoding](../../../src/io/png.ts) checks CRCs four bytes at a time and reconstructs scanlines in place. Exact straight-alpha decoding remains in place. Opening an HD PNG through presentation showed no reliable difference against A on either device. The old canvas path could alter translucent pixels. The loading benchmark checks dimensions, so separate decoder tests check bytes.
- Automatic rendering still uses Canvas 2D first and promotes to WebGL 2 when available. WebGPU remains explicitly selectable under [ADR 0009](../../architecture/adr/0009-render-backends.md).

### The last frame of a stroke

Synchronous release can finish quickly while the frame that follows still arrives late. In Windows Chromium, M took 2.55 ms to handle release, but the next frame task finished 23.53 ms after release compared with 17.68 ms for A. In a five-round diagnostic, forcing a computed-style read at the start of the next frame accounted for 2.79–7.49 ms in M. The source update took 0.02–0.06 ms, GPU draw submission at most 0.02 ms and the cursor 0.46–0.67 ms. These diagnostic timings include instrumentation. The historical editor had already done a full toolbar layout before that frame.

Removing the pointer lockout or suppressing the fade changed the interaction, so neither experiment shipped. Flushing styles in a microtask cost 4.81 ms in the input task. An idle callback often came too late. The separate task in P reduced the desktop release-to-frame median from 23.70 to 18.65 ms in the same A/M/P/A run. The direct P/M ratio was 0.787 [0.719, 0.987], adjusted p = .009 with control p = .751. On the Pixel, time from the last move through the frame task rose from 35.15 ms in A to 36.09 ms in P. The final change keeps the original scheduling for touch. A new stroke or teardown cancels outstanding work. The browser can still choose to paint first.

The Q repeat on Windows reduced release to frame task from 24.63 ms for M to 18.26 ms for Q, ratio 0.741 [0.693, 0.786], adjusted p < .001. From the last move, it fell from 41.98 to 36.12 ms, ratio 0.860 [0.817, 0.888], p = .001. For those direct comparisons the two tests per metric are M against Q and the duplicate A against A. Neither control split. This changes when styles resolve. It does not eliminate the style work and can spend several milliseconds in a task between inputs.

On the Pixel, Q took 36.70 ms from the last move versus 35.15 ms for A. A second 14-round A/M/Q/A run with seed 1937 gave 35.48 versus 35.24 ms, ratio 1.01 [0.989, 1.07], p = .206. The repeat did show a slower release-to-frame task, 18.10 versus 17.11 ms, ratio 1.06 [1.01, 1.11], p = .018. Its duplicate A was 17.06 ms, p = .597. Synchronous release was 3.02 versus 3.21 ms, p = .696. These windows overlap and the signals differ between runs. A small end-of-stroke delay remains possible. The repeat used the phone while the desktop ran functional tests. Only one phone benchmark ran at a time.

## Download cost

Gzip bytes per file, summed for each graph. The limits are unchanged.

| What loads | B | Q | Target |
|---|---:|---:|---:|
| Library loader | 2,911 | 2,915 | 3,072 |
| Editor chunk | 123,510 | 119,371 | 119,808 |
| First interaction, three files | 148,751 | 144,782 | 145,408 |
| Controller chunk for hosts | 9,202 | 12,757 | — |
| Idle dialogs | 10,404 | 12,748 | — |
| Standalone startup JavaScript | 160,896 | 156,778 | — |

The standalone startup graph fell from six scripts to five. For a host that loads the controller and the idle dialogs, the three disjoint library groups total 168,357 bytes in B and 170,287 in Q, an increase of 1,930 bytes. The initial library graph is still larger than A's 106,197 bytes. The build guard checks that both optional groups stay outside it. The nine public entry points retain their runtime export names.

## Verification and limits

- The production WebGL 2 journey on Windows Chromium and USB Chrome passed with foreground focus. Each checked all 1,024 pixels through drawing, moving, undo, redo, recovery and reopening. The journey also exercises selection, cancellation and zoom. A test editor on each device loaded host controls and a wide dialog, changed the host's selected value and removed the editor twice. The stylesheet count went from one to two to three and returned to zero. Both devices switched from Generate to Select and Pencil without contacting a provider.
- Review reproduced two gaps. A later input getter could delete an earlier clip reference. Two panel placements could share dimensions despite different docking attributes. Both focused tests failed first, then passed with the fixes. A separate browser test covers leaving Generate while the underlying editor already uses Select.
- TypeScript, locale checks, production builds, strict bundle checks and 1,544 unit tests passed with 17 skipped. Four independent Node probes passed when rerun, including 600 generated PNGs against the earlier decoder, 200 mask sequences and 3,000 wand cases.
- The first forced-backend pass on Windows included 24 clean-install integration passes. With the installed Edge build one Canvas 2D mapping test reached its 30 second timeout after 27.3 seconds in navigation. It passed in isolation with the same timeout. The tests use the actual WebGPU option where available, without changing automatic selection.
- The measurements cover the named hardware, browsers, fixtures and public flows. Paid providers, physical iOS and Safari, and other GPUs were outside this run. No comparison against a native editor or another product was made.

## Reproducing the comparisons

Use the [original build and run instructions](26-historical-comparison.md#reproduction) with the revisions above. Build both outputs in isolation, copy them to ignored `bench/browser/builds/<label>` and `<label>-app`, and interleave the earlier build, candidate and duplicate earlier build. Use the same browser and foreground checks in every arm. The exception for the diagnostic four-arm runs is listed below. Check every round for errors and visibility. For pencil and Move, require matching SHA-256 digests and geometry where recorded. Use [compare-metrics](../../../bench/browser/compare-metrics.mjs) for the secondary timings.

R/T/W/I are rounds, timed trials, warmups and iterations per trial. Pass each parameter separately using `--param key=value`. On Android use `pointer=touch`, with the focus and loopback setup from the original report. Do not compare wall times from different runs as paired observations.

| Candidate and comparison | R/T/W/I | Seed and variants |
|---|---|---|
| K against N | 7/1/0/1 | 1571, `load/mount-cold --network reference` and `ui/image-move` with `pattern=masked verify=1 placement=1` |
| K against N | 8/1/1/1 and 8/3/1/1 | 1571, pencil with `moves=16 samples=1 zoom=0.25` for identical geometry, then rapid step |
| G, four arms A/B/G/A | 7/1/0/1 | 853, `ui/hd-pan` with `layers=4 res=2160`. To retest the input change from source, compare A, B, `4cdbc383` and A. G includes the concurrent host and build changes |
| J | 8/3/1/1 | 997, `ui/hd-layer-toggle layers=8` and `ui/hd-frame-step frames=4 layers=3`, both `sample=shown` |
| J | 9/2/1/7 and 8/2/1/7 | 997, `ui/tool-switch layers=8` and the same with `sample=shown` |
| J | 9/1/0/1 and 9/1/1/1 | 997, `load/open-image res=1080 format=png` and pencil |
| J on Windows Firefox and WebKit | 7/1/0/1, 7/2/1/1 and 7/1/1/1 | 991, local cold mount, rapid step and pencil |
| K | 9/3/1/1 and 10/1/1/1 | 1117, rapid step and pencil. Pencil adds `probeRelease=1` and uses A/J/K/A |
| K on Windows Firefox and WebKit | 8/1/1/1 | 1139, pencil |
| M | 7/3/1/1 and 10/2/1/7 | 1777, `ui/clip-step frames=128 painted=1 settled=1 replace=1,0 requery=1` and tool switch |
| M | 9/1/1/1 and 7/1/0/1 | 1777, pencil and both cold cases (`load/mount-cold` and `load/app-cold`, reference network) |
| P and Q | 12/1/1/1 | 1853 for P and 1877 for Q, pencil with A/M/P/A or A/M/Q/A |
| P on Windows Firefox and WebKit | 7/1/1/1 | 1853, pencil with A/P/A |

Pencil is `ui/hd-stroke moves=24 size=32 samples=4 layers=4 releaseFrame=1 verify=1` unless explicitly overridden. N uses its own zoom and sample count. Only the cold cases marked reference use the simulated 80 ms, 10 Mbps down and 2 Mbps up link.
