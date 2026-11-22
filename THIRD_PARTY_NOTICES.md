# Third-party notices

The published package and the standalone app contain **no third-party code and no runtime dependencies**. Every source file, the icon set, the default palette, the favicon and the sample artwork were written for this project.

Algorithms implemented independently from public descriptions (no code copied):

| Algorithm | Source of the description |
|---|---|
| Line rasterisation | J. E. Bresenham, "Algorithm for computer control of a digital plotter", IBM Systems Journal, 1965 |
| Ellipse rasterisation | A. Zingl, "A Rasterizing Algorithm for Drawing Curves", 2012 |
| Scanline flood fill | Textbook scanline seed-fill (e.g. Heckbert, "A Seed Fill Algorithm", Graphics Gems, 1990) |
| Colour quantisation | P. Heckbert, "Color Image Quantization for Frame Buffer Display" (median cut), 1982 |
| GIF encoding / LZW | CompuServe "Graphics Interchange Format Version 89a" specification, 1990 |
| Pixel-perfect strokes | Common pixel-art editor behaviour (remove the corner pixel of L-shaped steps), re-derived |

Projects studied for research only (not incorporated, including those with permissive licences): see [docs/research/license-audit.md](docs/research/license-audit.md). Development tooling licences: [docs/research/dependency-licenses.md](docs/research/dependency-licenses.md).
