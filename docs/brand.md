# Pixiful brand assets

Use these files to link to Pixiful, feature it in a project, or write about it.

## Logos

All logos have transparent backgrounds. The previews follow your theme. Choose the `-light` file for a light background and the plain filename for a dark one.

| Preview | Best for | Download |
| --- | --- | --- |
| <picture><source media="(prefers-color-scheme: dark)" srcset="../app/public/brand/horizontal.svg"><img src="../app/public/brand/horizontal-light.svg" width="192" alt="Pixiful horizontal"></picture> | Article headers, navigation and credits | Dark background [SVG](https://pixiful.app/brand/horizontal.svg) · [PNG](https://pixiful.app/brand/horizontal.png)<br>Light background [SVG](https://pixiful.app/brand/horizontal-light.svg) · [PNG](https://pixiful.app/brand/horizontal-light.png) |
| <picture><source media="(prefers-color-scheme: dark)" srcset="../app/public/brand/stacked.svg"><img src="../app/public/brand/stacked-light.svg" width="128" alt="Pixiful stacked"></picture> | Project pages, posters and title slides | Dark background [SVG](https://pixiful.app/brand/stacked.svg) · [PNG](https://pixiful.app/brand/stacked.png)<br>Light background [SVG](https://pixiful.app/brand/stacked-light.svg) · [PNG](https://pixiful.app/brand/stacked-light.png) |

## Icons

The app icon has its own ink background. The mark is transparent.

| Preview | Best for | Download |
| --- | --- | --- |
| <img src="../app/public/brand/icon.svg" width="80" alt="Pixiful on an ink tile"> | Avatars and app tiles | [SVG](https://pixiful.app/brand/icon.svg) · [PNG 192 px](https://pixiful.app/icons/icon-192.png) · [512 px](https://pixiful.app/icons/icon-512.png) |
| <picture><source media="(prefers-color-scheme: dark)" srcset="../app/public/brand/mark.svg"><img src="../app/public/brand/mark-light.svg" width="52" alt="Pixiful mark"></picture> | Places beside the product name | Dark background [SVG](https://pixiful.app/brand/mark.svg)<br>Light background [SVG](https://pixiful.app/brand/mark-light.svg) |
| <img src="../app/public/favicon.svg" width="32" alt="Pixiful favicon"> | Browser tabs and small links | [Adaptive SVG](https://pixiful.app/favicon.svg) · [PNG 16 px](https://pixiful.app/brand/favicon-16.png) · [32 px](https://pixiful.app/brand/favicon-32.png) · [48 px](https://pixiful.app/brand/favicon-48.png) · [ICO](https://pixiful.app/favicon.ico) |
| <img src="../app/public/icons/maskable-512.png" width="64" alt="Pixiful with room for a device mask"> | Home screens that crop icons | [Maskable, 512 px](https://pixiful.app/icons/maskable-512.png) · [Apple touch icon, 180 px](https://pixiful.app/icons/apple-touch-icon.png) |
| <img src="../app/public/icons/monochrome-512.png" width="48" alt="Single-color Pixiful silhouette"> | Systems that tint the icon | [Monochrome 512 px](https://pixiful.app/icons/monochrome-512.png) |

## Social preview

The website and the GitHub repository share this 1280 × 640 image. [Download PNG](https://pixiful.app/og.png).

<img src="../app/public/og.png" alt="Pixiful. Full of pixels, not tools." width="640">

## Colors

| Name | Hex | Use |
| --- | --- | --- |
| Ink | `#161618` | Icon tile, social background and lettering on light surfaces |
| White | `#FFFFFF` | Lettering on dark surfaces |
| Sky | `#529BFF` | P on dark surfaces |
| Apricot | `#FFB264` | First pixel on dark surfaces |
| Blue | `#125FDC` | P on light surfaces |
| Burnt orange | `#B8530A` | First pixel on light surfaces |

## Link to Pixiful

Save both horizontal SVGs in your site's `/brand/` folder. This link follows the reader's color preference. If your header stays dark in both themes, use `horizontal.svg` throughout.

```html
<a href="https://pixiful.app/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="/brand/horizontal.svg">
    <img src="/brand/horizontal-light.svg" alt="Pixiful" width="166" height="48">
  </picture>
</a>
```

For a square link, save `icon.svg` in the same folder.

```html
<a href="https://pixiful.app/">
  <img src="/brand/icon.svg" alt="Pixiful" width="48" height="48">
</a>
```

## Usage guidelines

- Write **Pixiful** with a capital P. Use `pixiful` for the npm package.
- Leave at least the width of the apricot square clear around the logo.
- Keep the proportions and colors intact. Don't stretch, rotate, recolor or add effects to the artwork.
- Use a plain background with enough contrast. Use the icon if the name would be too small.
- Keep the horizontal logo at least 96 px wide and the mark at least 16 px wide.
- Don't use the artwork as your own mark or suggest that Pixiful endorses or sponsors your project.

Pixiful uses the [MIT license](../LICENSE). For questions about the artwork, [open an issue](https://github.com/Shilo/pixiful/issues/new).

---

## Maintaining the brand artwork

The first pixel starts the P and echoes the dot of an i. Three steps turn its curve into a pixel edge. In the horizontal logo the mark opens the name. In the stacked logo a plain P below the mark avoids repeating the accent.

### SVG masters

The [brand folder](../app/public/brand/) holds the outlined horizontal, stacked and mark pairs. The unsuffixed versions sit on dark backgrounds. The `-light` versions use deeper colors for contrast on white. The lettering requires no fonts.

Edit `mark.svg` to change the app tile geometry. Keep both logo pairs and the light mark in sync. The adaptive `favicon.svg` and pixel-aligned `favicon-tile.svg` handle small sizes. The script builds `icon.svg` from the mark.

### Rebuild the exports

From the repository root, use Node.js and ImageMagick 7 with the RSVG renderer and Segoe UI installed. Run `npm run brand`. The [export script](../scripts/brand.mjs) writes transparent logo PNGs, the browser SVG and multi-size ICO, three favicon PNGs, the app icons and the social preview. Review both themes and the actual 16 px favicon. Keep the maskable artwork inside the central safe circle.

Run `npm run build:app` before the [offline installation tests](../test/e2e/pwa.spec.ts). The installed app skips the brand downloads and social preview.

### Recreate og.png

The same command places the dark-background horizontal logo and the tagline on a 1280 × 640 ink canvas. Only the decorative corner steps enter the outer 5% on each side. Keep the PNG opaque and under 1 MB.

Publish [app/public/og.png](../app/public/og.png) at the URL in [app/index.html](../app/index.html). Upload that exact file under GitHub repository **Settings → General → Social preview**. Compare both downloads with the committed file by SHA-256.
