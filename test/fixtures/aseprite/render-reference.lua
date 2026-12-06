-- Renders every frame of one .aseprite file the way Aseprite shows it, as raw
-- RGBA bytes (one file per frame), plus a JSON summary of the structure.
--   Aseprite.exe -b --script-param in=<file> --script-param out=<prefix> [--script-param compose=1] --script render-reference.lua
-- Tests compare Pixiful's rendering of the same file against these bytes.

local input = app.params["in"]
local prefix = app.params["out"]
-- Aseprite saves its preferences on exit: the setting is put back when the script ends.
local composeBefore = app.preferences.experimental.compose_groups
app.preferences.experimental.compose_groups = app.params["compose"] == "1"
local spr = app.open(input)
-- Drawn in the sprite's own color mode: converting it to RGB first would make an indexed
-- Background's translucent palette colors opaque, which Aseprite does not draw.

local function esc(s) return (s:gsub('\\', '\\\\'):gsub('"', '\\"')) end
local parts = {}
local function layers(list, depth, outList)
  for _, l in ipairs(list) do
    local kind = l.isGroup and "group" or (l.isTilemap and "tilemap" or "image")
    table.insert(outList, string.format('{"name":"%s","kind":"%s","depth":%d,"visible":%s,"opacity":%d,"blend":%d}',
      esc(l.name), kind, depth, tostring(l.isVisible), l.opacity or 255, l.blendMode or 0))
    if l.isGroup then layers(l.layers, depth + 1, outList) end
  end
end
local ls = {}
layers(spr.layers, 0, ls)
local durations = {}
for i, f in ipairs(spr.frames) do
  durations[i] = string.format("%d", math.floor(f.duration * 1000 + 0.5))
  local img = Image(spr.width, spr.height, ColorMode.RGB)
  img:drawSprite(spr, i, Point(0, 0))
  local file = io.open(string.format("%s.f%d.rgba", prefix, i - 1), "wb")
  file:write(img.bytes)
  file:close()
end
local tags = {}
for _, t in ipairs(spr.tags) do
  table.insert(tags, string.format('{"name":"%s","from":%d,"to":%d}', esc(t.name), t.fromFrame.frameNumber - 1, t.toFrame.frameNumber - 1))
end
local slices = {}
for _, s in ipairs(spr.slices) do table.insert(slices, string.format('"%s"', esc(s.name))) end
local file = io.open(prefix .. ".json", "w")
file:write(string.format('{"width":%d,"height":%d,"frames":%d,"durations":[%s],"layers":[%s],"tags":[%s],"slices":[%s]}\n',
  spr.width, spr.height, #spr.frames, table.concat(durations, ","), table.concat(ls, ","), table.concat(tags, ","), table.concat(slices, ",")))
file:close()
app.preferences.experimental.compose_groups = composeBefore
