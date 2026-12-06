#!/usr/bin/env bash
# Before/after load-path campaign (docs/research/stack-refactor/13-load-paths.md).
# Needs the frozen "before" builds in bench/browser/builds/before{,-app}/ and the current
# npm run build. Runs one benchmark process at a time; summaries go to bench/results/load/.
# Usage: bash bench/browser/load-suite.sh [label-prefix]
set -u
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/../.."
OUT=bench/results/load
P=${1:-}
run() { echo "== $*"; node bench/browser/run.mjs --out "$OUT" "$@" | grep -E "^## |^\| load|Machine load|Page errors|^- " ; }

for t in 1 4 6; do
  run --scenario load-app-cold --cpu-throttle $t --label ${P}${t}x
  run --scenario load-mount-cold --cpu-throttle $t --label ${P}${t}x
  run --scenario load-paste --cpu-throttle $t --label ${P}${t}x
done
run --scenario load-open-image --label ${P}1x
run --scenario load-open-image --cpu-throttle 4 --param format=png,jpeg,webp,gif --param res=2160 --label ${P}4x
run --scenario load-open-image --cpu-throttle 4 --param format=png --param res=256,1080 --label ${P}4x-png
run --scenario load-open-image --cpu-throttle 6 --param format=png --param res=256,1080,2160 --label ${P}6x-png
run --scenario load-project --param doc=512x4,1080x4,2160x1 --label ${P}1x
run --scenario load-project --param doc=2160x8 --trials 1 --label ${P}1x-4k8
run --scenario load-project --cpu-throttle 4 --param doc=512x4,1080x4,2160x1 --label ${P}4x
run --scenario load-project --cpu-throttle 4 --param op=load --param doc=2160x8 --trials 1 --label ${P}4x-4k8
run --scenario load-project --cpu-throttle 6 --param doc=1080x4,2160x1 --label ${P}6x
for t in 1 4 6; do run --scenario load-autosave --cpu-throttle $t --label ${P}${t}x; done
for t in 1 4; do run --scenario load-aseprite --cpu-throttle $t --label ${P}${t}x; done
echo "== done"
