# First pixel

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="wordmark-dark.svg">
  <img src="wordmark.svg" width="240" alt="Pixiful">
</picture>

The apricot square begins the blue P and hints at a lowercase i. The curve turns into three pixel steps. The same shape opens the name, so the wordmark can stand alone.

## Choose the artwork

| Use | On light | On dark | Minimum size |
| --- | --- | --- | --- |
| Project heading or byline | [Wordmark](wordmark.svg) | [Wordmark](wordmark-dark.svg) | 96 px wide |
| Avatar or compact link | [Mark](mark.svg) | [Mark](mark-dark.svg) | 16 px square |

Use the supplied outlines. The lettering is custom and requires no font. Give each side at least one dot width of clear space, measured at the displayed size. Keep the square separate and the opening clear. Scale uniformly. Avoid outlining the P, rounding its steps, adding shadows or placing the logo directly over busy artwork.

Use **Pixiful** as the accessible name when the logo identifies the product. If adjacent text already says Pixiful, use an empty image alt. Embedded editors keep the host's identity.

## Color

| Surface | First pixel | P | Remaining letters |
| --- | --- | --- | --- |
| White `#FFFFFF` | `#B8530A` | `#125FDC` | Ink `#161618` |
| Ink `#161618` | `#FFB264` | `#529BFF` | White `#FFFFFF` |

Use the brighter pair on the app tile and dark backgrounds. The deeper pair keeps the small square and the P legible on white.

For single-color reproduction, fill both parts with the same contrasting ink. Keep the gap between them transparent.

## App assets

- [SVG favicon](https://pixiful.app/favicon.svg) uses a 16-unit grid and adapts to the browser theme. The [ICO fallback](https://pixiful.app/favicon.ico) has 16, 32 and 48 px tiles.
- Standard [192 px](https://pixiful.app/icons/icon-192.png) and [512 px](https://pixiful.app/icons/icon-512.png) icons use a rounded ink tile. Center the full mark viewBox at 75% of the tile width.
- The [maskable icon](https://pixiful.app/icons/maskable-512.png) uses a 336 px mark on a 512 px opaque tile. The entire drawing fits inside the [central safe circle](https://www.w3.org/TR/appmanifest/#icon-masks). The [monochrome icon](https://pixiful.app/icons/monochrome-512.png) uses the same placement with a transparent background for system tinting.
- The [Apple touch icon](https://pixiful.app/icons/apple-touch-icon.png) centers a 144 px mark on a solid 180 px square. The operating system supplies the corner mask.
- The [link preview](https://pixiful.app/og.png) is 1280 × 640 px. Upload this same file to the GitHub repository social preview. It stays outside the offline cache.

When revising the artwork, check both themes and the true 16 px size. Update the [page links](https://github.com/Shilo/pixiful/blob/main/app/index.html) and [manifest](https://pixiful.app/manifest.webmanifest) together. Run the [offline installation test](https://github.com/Shilo/pixiful/blob/main/test/e2e/pwa.spec.ts) against the production build.
