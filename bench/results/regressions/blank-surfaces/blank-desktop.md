| Build | Renderer used | GPU process dedicated MiB, median (runs) | Renderer private MiB, median (runs) | Sum of medians |
| --- | --- | --- | --- | --- |
| before | unset | 50.5 (50.2, 50.5, 50.5) | 46.7 (46.7, 51.4, 29.0) | 97.2 |
| final-webgl2 | webgl2 | 62.9 (62.6, 62.9, 63.2) | 32.2 (47.3, 30.1, 32.2) | 95.1 |
| fix-webgl2 | webgl2 | 63.5 (63.5, 63.4, 63.5) | 34.1 (52.1, 30.0, 34.1) | 97.6 |
| final-canvas2d | canvas2d | 62.1 (62.1, 62.1, 62.1) | 29.8 (29.8, 29.4, 46.9) | 91.9 |
| merged-canvas2d | canvas2d | 62.1 (62.1, 62.1, 62.0) | 29.4 (29.4, 50.2, 29.3) | 91.5 |
| fix-canvas2d | canvas2d | 72.2 (72.2, 72.0, 72.2) | 29.9 (29.9, 29.6, 29.9) | 102.1 |
