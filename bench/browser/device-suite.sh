#!/usr/bin/env bash
# Real-device campaign (docs/research/stack-refactor/18-before-after.md, "Real device: Pixel 8 Pro").
# Three-way interleaved runs of the frozen builds in Chrome on a USB-connected Android phone, driven
# over CDP (run.mjs --cdp). Timing is the phone's; the host only serves files.
#   bench/browser/builds/ca0823c/ and ca0823c-app/      before the refactor
#   bench/browser/builds/r2/ and r2-app/                round-2 tip
#   bench/browser/builds/r3-device/ and r3-device-app/  WebGL 2 promoted after the first frame (ff31163)
#   bench/browser/builds/r3-phone/                      the phone fixes (b8390f1), for phase confirm
# Before running: Chrome in the foreground on the phone with a tab of your own, then
#   adb forward tcp:$CDP_PORT localabstract:chrome_devtools_remote_<chrome pid>   (or chrome_devtools_remote)
#   adb reverse tcp:$PORT tcp:$PORT
# Usage: bash bench/browser/device-suite.sh <phase>...   (no phase = all, in this order)
#   aa startup drawing loading (= open images + saving) backends aa-end
# Then: node bench/browser/round2-report.mjs bench/results/device/*.json > bench/results/device/summary.md
set -u
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/../.."
OUT=${DEV_OUT:-bench/results/device}
PORT=${DEV_PORT:-9101}
CDP=${DEV_CDP:-http://localhost:9124}
BL=/bench/browser/builds/ca0823c/index.js
RL=/bench/browser/builds/r2/index.js
DL=/bench/browser/builds/r3-device/index.js
BA=/bench/browser/builds/ca0823c-app/index.html
RA=/bench/browser/builds/r2-app/index.html
DA=/bench/browser/builds/r3-device-app/index.html
PL=/bench/browser/builds/r3-phone/index.js
TOUCH="--param pointer=touch"

run() {
  echo "== $(date +%H:%M:%S) $*"
  node bench/browser/run.mjs --cdp "$CDP" --out "$OUT" --port "$PORT" "$@" | grep -E "^## |^\| [a-z].*\*\*|Renderer used|Machine load|skipping|Page errors|^- |^Wrote"
}
lib() { echo "$1?lib=$BL,$1?lib=$RL,$1?lib=$DL"; }
app() { echo "$1?app=$BA,$1?app=$RA,$1?app=$DA"; }

phase_aa() {
  run --scenario ui-hd-stroke --variants "ui/hd-stroke?lib=$DL,ui/hd-stroke?lib=$DL" --param res=2160 --param layers=8 $TOUCH --rounds 6 --label aa
  run --scenario load-app-cold --variants "load/app-cold?app=$DA,load/app-cold?app=$DA" $TOUCH --rounds 6 --label aa
}

phase_startup() {
  run --scenario load-app-cold --variants "$(app load/app-cold)" $TOUCH --rounds 7 --label dev
  run --scenario load-mount-cold --variants "$(lib load/mount-cold)" --rounds 7 --label dev
  run --scenario ui-first-input --variants "$(lib ui/first-input)" $TOUCH --rounds 7 --label dev
}

phase_drawing() {
  run --scenario ui-pencil-stroke --variants "$(lib ui/pencil-stroke)" $TOUCH --rounds 7 --label dev
  run --scenario ui-hd-stroke --variants "$(lib ui/hd-stroke)" --param res=1080,2160 --param layers=8 $TOUCH --rounds 7 --label dev
  run --scenario ui-hd-pan --variants "$(lib ui/hd-pan)" $TOUCH --rounds 7 --label dev
  run --scenario ui-hd-frame-step --variants "$(lib ui/hd-frame-step)" --param sample=shown --param gap=400 --rounds 7 --label dev
  run --scenario ui-hd-layer-toggle --variants "$(lib ui/hd-layer-toggle)" --param sample=shown --rounds 7 --label dev
}

phase_loading() {
  run --scenario load-open-image --variants "$(lib load/open-image)" --param format=png,gif --param res=1080,2160 --rounds 7 --label dev
  phase_saving
}

# The 7 December run took 5-8 minutes per HD scenario on the phone, so saving was cut to fit two hours.
phase_saving() {
  run --scenario load-project --variants "$(lib load/project)" --param op=save,load --param doc=2160x1 --rounds 6 --label dev
  run --scenario load-aseprite --variants "$(lib load/aseprite)" --param op=save --param res=2160 --param metric=gap --rounds 6 --label dev
  run --scenario load-autosave --variants "$(app load/autosave)" --param metric=gap --rounds 6 --label dev
}

phase_backends() {
  # r3-device only: its three backends, forced with ?renderer=. WebGPU works in Android Chrome.
  local v="ui/vp-backend?renderer=canvas2d&lib=$DL,ui/vp-backend?renderer=webgl2&lib=$DL,ui/vp-backend?renderer=webgpu&lib=$DL"
  run --scenario ui-vp-backend --variants "$v" --param res=1080,2160 --param op=stroke,pan --rounds 6 --label backends
  run --scenario ui-vp-backend --variants "$v" --param res=1080 --param op=init --rounds 6 --label backends-init
}

phase_aa-end() {
  run --scenario ui-hd-pan --variants "ui/hd-pan?lib=$DL,ui/hd-pan?lib=$DL" $TOUCH --param res=1080 --rounds 6 --label aa-end
}

# Short confirmation of r3-phone against ca0823c and r3-device, with r3-phone twice as an A/A check
# (WebGL 2 twice in the backends run). Not in the default phases.
phase_confirm() {
  run --scenario load-mount-cold --variants "load/mount-cold?lib=$BL,load/mount-cold?lib=$DL,load/mount-cold?lib=$PL,load/mount-cold?lib=$PL" --rounds 5 --label confirm
  run --scenario ui-first-input --variants "ui/first-input?lib=$BL,ui/first-input?lib=$DL,ui/first-input?lib=$PL,ui/first-input?lib=$PL" $TOUCH --rounds 5 --label confirm
  run --scenario ui-hd-stroke --variants "ui/hd-stroke?lib=$BL,ui/hd-stroke?lib=$DL,ui/hd-stroke?lib=$PL,ui/hd-stroke?lib=$PL" --param res=2160 --param layers=8 $TOUCH --rounds 5 --label confirm
  run --scenario load-open-image --variants "load/open-image?lib=$BL,load/open-image?lib=$DL,load/open-image?lib=$PL,load/open-image?lib=$PL" --param format=gif --param res=1080,2160 --rounds 7 --label confirm
  local v="ui/vp-backend?renderer=canvas2d&lib=$PL,ui/vp-backend?renderer=webgl2&lib=$PL,ui/vp-backend?renderer=webgpu&lib=$PL,ui/vp-backend?renderer=webgl2&lib=$PL"
  run --scenario ui-vp-backend --variants "$v" --param res=1080,2160 --param op=pan --param clock=1 --rounds 5 --label confirm-backends
  run --scenario ui-vp-backend --variants "ui/vp-backend?renderer=canvas2d&lib=$PL" --param res=1080 --param op=init --rounds 4 --label confirm-init
}

phases=("$@")
[ ${#phases[@]} -eq 0 ] && phases=(aa startup drawing loading backends aa-end)
for p in "${phases[@]}"; do
  echo "### phase $p $(date +%H:%M:%S) host cpu $(powershell -NoProfile -Command '$s = (Get-Counter "\Processor(_Total)\% Processor Time" -SampleInterval 1 -MaxSamples 3).CounterSamples.CookedValue; [math]::Round(($s | Measure-Object -Average).Average)')%"
  "phase_$p"
done
echo "### done $(date +%H:%M:%S)"
