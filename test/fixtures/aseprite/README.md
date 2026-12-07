# Aseprite fixtures

Small sprites made with a real Aseprite (1.3.18) by `make-fixtures.lua`. Each one exercises a feature that changes what the canvas shows. They are this project's own files, under its MIT license.

| File | Covers |
|---|---|
| `rgba-layers-frames` | Layers, frames with different durations, hidden layer, layer and cel opacity, cel offsets (also negative), an empty cel |
| `blend-modes` | Every layer blend mode over a gradient |
| `groups` | Nested, hidden and collapsed groups, a hidden child |
| `indexed-background` | Indexed color with transparent index 3, a background layer, palette alpha |
| `grayscale` | Grayscale with alpha |
| `linked-tags-slices` | Linked cels, tags, slices, user data |
| `tilemap` | A tileset and a tilemap layer over an image layer |
| `z-index` | Cels drawn above or below their layer (z-index) |
| `compose-groups` | A group of two layers as Aseprite 1.3 saves it (group opacity and blend are not stored) |
| `composed-group` | The same file with composed groups switched on (header flag 2) and a Multiply group at 50%, patched in by `make-composed-group.mjs`, because Aseprite 1.3 writes that flag only with an experimental setting |
| `animation-24` | 24 frames |
| `background-z` | A cel set behind a Background (z-index −1), which Aseprite still draws on top |
| `z-over-background` | Layers over a Background whose cels move up (z-index +2) in frame 2 |
| `edge-layers` | A Background with cels at other z-indexes and a frame without a cel, a layer drawn only at another z-index, a group holding only an empty group |
| `per-frame-palettes` | Indexed frames with their own palettes of 16, 16 and 32 colors, built by `make-byte-fixtures.mjs` |
| `slice-keys` | A slice with a second key from frame 3, built by `make-byte-fixtures.mjs` (Aseprite's Lua API sets one key for every frame) |

`reference/` holds what Aseprite draws for each file: one raw RGBA file per frame (`<name>.f<N>.rgba`) and a JSON summary, made by `render-reference.lua`. `test/unit/aseprite.test.ts` compares Pixiful with them.

## Regenerate

```powershell
$ase = "C:\Program Files (x86)\Steam\steamapps\common\Aseprite\Aseprite.exe"
& $ase -b --script-param out=. --script make-fixtures.lua
node make-composed-group.mjs
node make-byte-fixtures.mjs
Get-ChildItem *.aseprite | ForEach-Object {
  $compose = if ($_.BaseName -eq "composed-group") { "1" } else { "0" }
  & $ase -b --script-param in=$($_.FullName) --script-param out=reference/$($_.BaseName) --script-param compose=$compose --script render-reference.lua
}
```

`test/unit/aseprite-cli.test.ts` runs the real Aseprite on Pixiful's saved files when `ASEPRITE` names the executable: it compares Aseprite's drawing of every saved fixture and edit, then has Aseprite save the file again and checks that Pixiful still opens the same drawing.
