# First pixel

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="wordmark-dark.svg">
  <img src="wordmark.svg" width="240" alt="Pixiful">
</picture>

The blue square begins the P and hints at a lowercase i. The curve turns into three pixel steps. The same shape opens the name, so the wordmark can stand alone.

## Choose the artwork

| Use | On light | On dark | Minimum size |
| --- | --- | --- | --- |
| Project heading or byline | [Wordmark](wordmark.svg) | [Wordmark](wordmark-dark.svg) | 96 px wide |
| Avatar or compact link | [Mark](mark.svg) | [Mark](mark-dark.svg) | 16 px square |

Use the supplied outlines. The lettering is custom and requires no font. Give each side at least one blue square of clear space, measured at the displayed size. Keep the square separate and the opening clear. Scale uniformly. Avoid outlining the P, rounding its steps, adding shadows or placing the logo directly over busy artwork.

Use **Pixiful** as the accessible name when the logo identifies the product. If adjacent text already says Pixiful, use an empty image alt. Embedded editors keep the host's identity.

## Color

| Surface | Lettering | First pixel |
| --- | --- | --- |
| White `#FFFFFF` | Ink `#161618` | Blue `#0072EB` |
| Ink `#161618` | White `#FFFFFF` | Sky `#48AEFF` |

For single-color reproduction, fill both parts with the same contrasting ink. Keep the gap between them transparent.

## App assets

- [SVG favicon](../../app/public/favicon.svg) uses a 16-unit grid and adapts to the browser theme. The [ICO fallback](../../app/public/favicon.ico) has 16, 32 and 48 px tiles.
- Standard [192 px](../../app/public/icons/icon-192.png) and [512 px](../../app/public/icons/icon-512.png) icons use a rounded ink tile. Center the full mark viewBox at 75% of the tile width.
- The [maskable icon](../../app/public/icons/maskable-512.png) uses a 336 px mark on a 512 px opaque tile. The entire drawing fits inside the [central safe circle](https://www.w3.org/TR/appmanifest/#icon-masks). The [monochrome icon](../../app/public/icons/monochrome-512.png) uses the same placement with a transparent background for system tinting.
- The [Apple touch icon](../../app/public/icons/apple-touch-icon.png) centers a 144 px mark on a solid 180 px square. The operating system supplies the corner mask.
- The [link preview](../../app/public/og.png) is 1200 × 630 px. It stays outside the offline cache.

When revising the artwork, check both themes and the true 16 px size. Update the [page links](../../app/index.html) and [manifest](../../app/public/manifest.webmanifest) together. Run the [offline installation test](../../test/e2e/pwa.spec.ts) against the production build.
