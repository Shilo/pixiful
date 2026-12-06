-- Generates the Aseprite fixtures in this folder with a real Aseprite.
--   Aseprite.exe -b --script-param out=<dir> --script make-fixtures.lua
-- Each fixture exercises one canvas-facing feature (see README.md). They are
-- our own files, so they ship under the project's MIT license.

local out = app.params["out"] or "."
local function path(name) return app.fs.joinPath(out, name .. ".aseprite") end
local rgba = app.pixelColor.rgba

local function fill(img, x0, y0, w, h, c)
  for y = y0, y0 + h - 1 do
    for x = x0, x0 + w - 1 do img:drawPixel(x, y, c) end
  end
end

local function save(spr, name)
  spr:saveAs(path(name))
  spr:close()
end

-- RGBA: three layers, three frames with different durations, hidden layer,
-- layer opacity, cel opacity, cel offsets (including negative), empty cel.
do
  local s = Sprite(16, 12, ColorMode.RGB)
  local bg = s.layers[1]
  bg.name = "base"
  local mid = s:newLayer()
  mid.name = "mid"
  mid.opacity = 128
  local top = s:newLayer()
  top.name = "top"
  local hidden = s:newLayer()
  hidden.name = "hidden"
  hidden.isVisible = false
  s:newFrame()
  s:newFrame()
  s.frames[1].duration = 0.1
  s.frames[2].duration = 0.25
  s.frames[3].duration = 0.04
  for f = 1, 3 do
    local a = Image(16, 12, ColorMode.RGB)
    fill(a, 0, 0, 16, 12, rgba(30 * f, 60, 90, 255))
    s:newCel(bg, f, a, Point(0, 0))
    local b = Image(6, 5, ColorMode.RGB)
    fill(b, 0, 0, 6, 5, rgba(255, 0, 0, 255))
    b:drawPixel(0, 0, rgba(0, 255, 0, 100))
    s:newCel(mid, f, b, Point(f * 2, 3))
    if f ~= 2 then
      local c = Image(5, 5, ColorMode.RGB)
      fill(c, 0, 0, 5, 5, rgba(250, 250, 0, 200))
      local cel = s:newCel(top, f, c, Point(-2 + f * 4, -2))
      cel.opacity = f == 3 and 100 or 255
    end
    local d = Image(16, 12, ColorMode.RGB)
    fill(d, 0, 0, 16, 12, rgba(0, 0, 255, 255))
    s:newCel(hidden, f, d, Point(0, 0))
  end
  save(s, "rgba-layers-frames")
end

-- Every blend mode, one layer each over a gradient.
do
  local modes = {
    BlendMode.NORMAL, BlendMode.MULTIPLY, BlendMode.SCREEN, BlendMode.OVERLAY, BlendMode.DARKEN,
    BlendMode.LIGHTEN, BlendMode.COLOR_DODGE, BlendMode.COLOR_BURN, BlendMode.HARD_LIGHT,
    BlendMode.SOFT_LIGHT, BlendMode.DIFFERENCE, BlendMode.EXCLUSION, BlendMode.HUE,
    BlendMode.SATURATION, BlendMode.COLOR, BlendMode.LUMINOSITY, BlendMode.ADDITION,
    BlendMode.SUBTRACT, BlendMode.DIVIDE,
  }
  local w = #modes * 4
  local s = Sprite(w, 16, ColorMode.RGB)
  local base = s.layers[1]
  base.name = "gradient"
  local g = Image(w, 16, ColorMode.RGB)
  for y = 0, 15 do
    for x = 0, w - 1 do
      g:drawPixel(x, y, rgba((x * 13) % 256, y * 16, 255 - (x * 7) % 256, y < 12 and 255 or 128))
    end
  end
  s:newCel(base, 1, g, Point(0, 0))
  for i, m in ipairs(modes) do
    local l = s:newLayer()
    l.name = "blend " .. i - 1
    l.blendMode = m
    l.opacity = (i % 3 == 0) and 160 or 255
    local img = Image(4, 16, ColorMode.RGB)
    for y = 0, 15 do
      for x = 0, 3 do img:drawPixel(x, y, rgba(200, (y * 40) % 256, 64 * x, y < 8 and 255 or 140)) end
    end
    s:newCel(l, 1, img, Point((i - 1) * 4, 0))
  end
  save(s, "blend-modes")
end

-- Groups: nested groups, hidden group, hidden child, collapsed group.
do
  local s = Sprite(8, 8, ColorMode.RGB)
  local a = s.layers[1]
  a.name = "ground"
  s:newCel(a, 1, Image(8, 8, ColorMode.RGB), Point(0, 0))
  fill(a:cel(1).image, 0, 6, 8, 2, rgba(0, 128, 0, 255))
  local g = s:newGroup()
  g.name = "player"
  local body = s:newLayer()
  body.name = "body"
  body.parent = g
  local bi = Image(4, 4, ColorMode.RGB)
  fill(bi, 0, 0, 4, 4, rgba(0, 0, 200, 255))
  s:newCel(body, 1, bi, Point(2, 2))
  local inner = s:newGroup()
  inner.name = "face"
  inner.parent = g
  local eye = s:newLayer()
  eye.name = "eye"
  eye.parent = inner
  local ei = Image(1, 1, ColorMode.RGB)
  ei:drawPixel(0, 0, rgba(255, 255, 255, 255))
  s:newCel(eye, 1, ei, Point(3, 3))
  local hg = s:newGroup()
  hg.name = "hidden group"
  hg.isVisible = false
  local hl = s:newLayer()
  hl.name = "under hidden group"
  hl.parent = hg
  local hi = Image(8, 8, ColorMode.RGB)
  fill(hi, 0, 0, 8, 8, rgba(255, 0, 255, 255))
  s:newCel(hl, 1, hi, Point(0, 0))
  local hc = s:newLayer()
  hc.name = "hidden child"
  hc.parent = g
  hc.isVisible = false
  s:newCel(hc, 1, Image(hi), Point(0, 0))
  g.isExpanded = false
  save(s, "groups")
end

-- Indexed: transparent index 3, background layer, two frames, palette with alpha.
do
  local s = Sprite(6, 6, ColorMode.INDEXED)
  local pal = Palette(8)
  pal:setColor(0, Color{ r = 0, g = 0, b = 0, a = 255 })
  pal:setColor(1, Color{ r = 255, g = 0, b = 0, a = 255 })
  pal:setColor(2, Color{ r = 0, g = 255, b = 0, a = 255 })
  pal:setColor(3, Color{ r = 9, g = 9, b = 9, a = 255 })
  pal:setColor(4, Color{ r = 0, g = 0, b = 255, a = 128 })
  pal:setColor(5, Color{ r = 255, g = 255, b = 0, a = 255 })
  pal:setColor(6, Color{ r = 0, g = 255, b = 255, a = 255 })
  pal:setColor(7, Color{ r = 255, g = 255, b = 255, a = 255 })
  s:setPalette(pal)
  s.transparentColor = 3
  local bg = s.layers[1]
  app.activeLayer = bg
  app.command.BackgroundFromLayer()
  bg = s.layers[1]
  local fg = s:newLayer()
  fg.name = "fg"
  s:newFrame()
  for f = 1, 2 do
    local b = s:newCel(bg, f, Image(6, 6, ColorMode.INDEXED), Point(0, 0)).image
    for y = 0, 5 do
      for x = 0, 5 do b:drawPixel(x, y, (x + y + f) % 2 == 0 and 3 or 7) end
    end
    local i = Image(4, 4, ColorMode.INDEXED)
    i:clear(3)
    i:drawPixel(0, 0, 1)
    i:drawPixel(1, 1, 2)
    i:drawPixel(2, 2, 4)
    i:drawPixel(3, 3, 5 + f - 1)
    s:newCel(fg, f, i, Point(f, 1))
  end
  save(s, "indexed-background")
end

-- Grayscale with alpha.
do
  local s = Sprite(5, 4, ColorMode.GRAYSCALE)
  local l = s.layers[1]
  local i = Image(5, 4, ColorMode.GRAYSCALE)
  for y = 0, 3 do
    for x = 0, 4 do i:drawPixel(x, y, app.pixelColor.graya(x * 60, 255 - y * 60)) end
  end
  s:newCel(l, 1, i, Point(0, 0))
  save(s, "grayscale")
end

-- Linked cels, tags, slices, user data.
do
  local s = Sprite(8, 8, ColorMode.RGB)
  local l = s.layers[1]
  l.name = "walk"
  l.data = "layer note"
  l.color = Color{ r = 255, g = 128, b = 0 }
  local i = Image(4, 4, ColorMode.RGB)
  fill(i, 0, 0, 4, 4, rgba(200, 50, 50, 255))
  local cel = s:newCel(l, 1, i, Point(1, 1))
  cel.data = "cel note"
  app.activeFrame = s.frames[1]
  app.command.NewFrame{ content = "cellinked" }
  app.command.NewFrame{ content = "cellinked" }
  app.command.NewFrame{ content = "empty" }
  local j = Image(4, 4, ColorMode.RGB)
  fill(j, 0, 0, 4, 4, rgba(50, 50, 200, 255))
  s:newCel(l, 4, j, Point(3, 3))
  s.frames[4].duration = 0.3
  local t1 = s:newTag(1, 3)
  t1.name = "idle"
  t1.aniDir = AniDir.PING_PONG
  t1.color = Color{ r = 0, g = 200, b = 0 }
  local t2 = s:newTag(4, 4)
  t2.name = "hit"
  t2.repeats = 2
  local sl = s:newSlice(Rectangle(1, 1, 4, 4))
  sl.name = "hitbox"
  sl.pivot = Point(2, 3)
  sl.center = Rectangle(1, 1, 2, 2)
  sl.data = "slice note"
  s.data = "sprite note"
  s.gridBounds = Rectangle(0, 0, 4, 4)
  if s.properties then
    s.properties.speed = 3
    s.properties.name = "hero"
  end
  save(s, "linked-tags-slices")
end

-- Tilemap layer over an image layer.
do
  local s = Sprite(8, 8, ColorMode.RGB)
  s.gridBounds = Rectangle(0, 0, 4, 4)
  local base = s.layers[1]
  base.name = "base"
  local bi = Image(8, 8, ColorMode.RGB)
  fill(bi, 0, 0, 8, 8, rgba(40, 40, 40, 255))
  s:newCel(base, 1, bi, Point(0, 0))
  app.activeLayer = base
  app.command.NewLayer{ tilemap = true }
  local tm = s.layers[2]
  tm.name = "tiles"
  app.useTool{ tool = 'pencil', color = Color{ r = 255, g = 0, b = 0 }, layer = tm, tilesetMode = TilesetMode.STACK, points = { Point(1, 1), Point(2, 2) } }
  app.useTool{ tool = 'pencil', color = Color{ r = 0, g = 255, b = 0 }, layer = tm, tilesetMode = TilesetMode.STACK, points = { Point(5, 5), Point(6, 5) } }
  save(s, "tilemap")
end

-- Z-index: a cel shown in front of a higher layer in frame 2 only.
do
  local s = Sprite(4, 4, ColorMode.RGB)
  local a = s.layers[1]
  a.name = "back"
  local b = s:newLayer()
  b.name = "front"
  s:newFrame()
  for f = 1, 2 do
    local ia = Image(4, 4, ColorMode.RGB)
    fill(ia, 0, 0, 3, 3, rgba(255, 0, 0, 255))
    local ca = s:newCel(a, f, ia, Point(0, 0))
    local ib = Image(4, 4, ColorMode.RGB)
    fill(ib, 1, 1, 3, 3, rgba(0, 0, 255, 255))
    s:newCel(b, f, ib, Point(0, 0))
    if f == 2 then ca.zIndex = 1 end
  end
  save(s, "z-index")
end

-- Composed groups: group opacity and blend apply when the header says so.
do
  local composeBefore = app.preferences.experimental.compose_groups
  app.preferences.experimental.compose_groups = true
  local s = Sprite(6, 6, ColorMode.RGB)
  local base = s.layers[1]
  base.name = "base"
  local bi = Image(6, 6, ColorMode.RGB)
  fill(bi, 0, 0, 6, 6, rgba(200, 200, 200, 255))
  s:newCel(base, 1, bi, Point(0, 0))
  local g = s:newGroup()
  g.name = "shadow"
  g.opacity = 128
  g.blendMode = BlendMode.MULTIPLY
  local l1 = s:newLayer()
  l1.name = "a"
  l1.parent = g
  local i1 = Image(4, 4, ColorMode.RGB)
  fill(i1, 0, 0, 4, 4, rgba(255, 0, 0, 255))
  s:newCel(l1, 1, i1, Point(0, 0))
  local l2 = s:newLayer()
  l2.name = "b"
  l2.parent = g
  local i2 = Image(4, 4, ColorMode.RGB)
  fill(i2, 0, 0, 4, 4, rgba(0, 0, 255, 255))
  s:newCel(l2, 1, i2, Point(2, 2))
  save(s, "compose-groups")
  app.preferences.experimental.compose_groups = composeBefore
end

-- Many frames (animation) for timing and memory.
do
  local s = Sprite(32, 32, ColorMode.RGB)
  local l = s.layers[1]
  for f = 1, 24 do
    if f > 1 then s:newEmptyFrame() end
    local i = Image(32, 32, ColorMode.RGB)
    fill(i, f, f, 8, 8, rgba(255, f * 10, 0, 255))
    s:newCel(l, f, i, Point(0, 0))
    s.frames[f].duration = (f % 4 + 1) * 0.05
  end
  save(s, "animation-24")
end

-- Background with a cel shown behind it (z-index -1): Aseprite still draws the Background first.
do
  local s = Sprite(4, 4, ColorMode.RGB)
  app.command.BackgroundFromLayer()
  local bg = s.layers[1]
  local bi = Image(4, 4, ColorMode.RGB)
  fill(bi, 0, 0, 4, 4, rgba(0, 0, 255, 255))
  s:newCel(bg, 1, bi, Point(0, 0))
  local fg = s:newLayer()
  fg.name = "fg"
  local fi = Image(2, 2, ColorMode.RGB)
  fill(fi, 0, 0, 2, 2, rgba(255, 0, 0, 255))
  s:newCel(fg, 1, fi, Point(1, 1)).zIndex = -1
  save(s, "background-z")
end

-- Two layers over a Background whose cels move up (z-index +2) in frame 2.
do
  local s = Sprite(4, 4, ColorMode.RGB)
  app.command.BackgroundFromLayer()
  s:newEmptyFrame()
  local bg = s.layers[1]
  for f = 1, 2 do
    local i = Image(4, 4, ColorMode.RGB)
    fill(i, 0, 0, 4, 4, rgba(0, 0, 255, 255))
    s:newCel(bg, f, i, Point(0, 0))
  end
  local function layer(name, color, x, z)
    local l = s:newLayer()
    l.name = name
    for f = 1, 2 do
      local i = Image(2, 2, ColorMode.RGB)
      fill(i, 0, 0, 2, 2, color)
      local c = s:newCel(l, f, i, Point(x, 1))
      if f == 2 then c.zIndex = z end
    end
  end
  layer("A", rgba(255, 0, 0, 255), 0, 2)
  layer("B", rgba(0, 255, 0, 255), 1, 2)
  layer("C", rgba(255, 255, 0, 255), 2, 0)
  save(s, "z-over-background")
end

-- Structure Pixiful must keep: a Background with cels at other z-indexes and a frame without a cel,
-- a layer drawn only at another z-index, and a group holding only an empty group.
do
  local s = Sprite(6, 4, ColorMode.RGB)
  app.command.BackgroundFromLayer()
  s:newEmptyFrame()
  s:newEmptyFrame()
  local bg = s.layers[1]
  for f = 1, 2 do
    local i = Image(6, 4, ColorMode.RGB)
    fill(i, 0, 0, 6, 4, rgba(0, 0, 200 + f * 20, 255))
    s:newCel(bg, f, i, Point(0, 0)).zIndex = f == 1 and 1 or -2
  end
  local moved = s:newLayer()
  moved.name = "moved"
  for f = 1, 2 do
    local i = Image(2, 2, ColorMode.RGB)
    fill(i, 0, 0, 2, 2, rgba(255, 0, 0, 255))
    s:newCel(moved, f, i, Point(f, 1)).zIndex = 1
  end
  local outer = s:newGroup()
  outer.name = "outer"
  local inner = s:newGroup()
  inner.name = "inner"
  inner.parent = outer
  local top = s:newLayer()
  top.name = "top"
  local i = Image(3, 1, ColorMode.RGB)
  fill(i, 0, 0, 3, 1, rgba(0, 255, 0, 255))
  s:newCel(top, 1, i, Point(2, 2))
  s:newCel(top, 3, i, Point(0, 0))
  save(s, "edge-layers")
end
