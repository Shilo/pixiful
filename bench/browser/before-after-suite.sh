#!/usr/bin/env bash
# Round-1 before/after campaign (docs/research/stack-refactor/18-before-after.md).
# Compares the frozen pre-refactor build (ca0823c) with the frozen round-1 tip (final), interleaved,
# one benchmark process at a time, on the real GPU. Needs (gitignored, see 06-ui-benchmarks.md
# "How to rerun" for how a frozen build is made):
#   bench/browser/builds/ca0823c/ and ca0823c-app/   before: library and standalone app
#   bench/browser/builds/final/ and final-app/       after: library and standalone app
# Usage: bash bench/browser/before-after-suite.sh <phase>...   (no phase = all, in this order)
#   aa startup drawing loading ui mobile4 mobile6 backends aa-end
# Raw runs and per-run summaries go to bench/results/final/; then
#   node bench/browser/before-after-report.mjs bench/results/final/*.json > bench/results/final/summary.md
#
# Rounds: verdicts are Holm-adjusted across the comparisons of one run. With 5 rounds the smallest
# per-round Mann-Whitney p is about 0.012, so a run with more than 4 comparisons cannot reach 0.05;
# 6 rounds allow 9 comparisons and 7 rounds 23. Runs with many parameter sets use more rounds.
#
# CPU power states: on the idle i7-13700K workstation (Balanced power plan) short UI events ran in
# bursts of 1.5 ms and 5-6 ms, minutes apart, which an A/A run could not tell from a 2x effect.
# Unless BENCH_SPIN=0, the suite therefore pins itself and every child (Node, the browser and its
# GPU process) to logical CPUs 0-13 (P-cores) and runs a one-thread spin loop on CPUs 14-15 for
# the whole campaign, which keeps the cores out of deep idle and frequency drops. Windows (Git
# Bash) only; elsewhere it is skipped.
set -u
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/../.."
if [ "${BENCH_SPIN:-1}" != 0 ] && [ -r /proc/$$/winpid ]; then
  powershell -NoProfile -Command "(Get-Process -Id $(cat /proc/$$/winpid)).ProcessorAffinity = 0x3FFF" || true
  node -e "const end = Date.now() + 12 * 3600e3; let x = 0; while (Date.now() < end) x++;" &
  SPIN=$!
  powershell -NoProfile -Command "(Get-Process -Id $(cat /proc/$SPIN/winpid)).ProcessorAffinity = 0xC000" || true
  trap 'kill $SPIN 2>/dev/null' EXIT
fi
OUT=bench/results/final
BL=/bench/browser/builds/ca0823c/index.js
AL=/bench/browser/builds/final/index.js
BA=/bench/browser/builds/ca0823c-app/index.html
AA=/bench/browser/builds/final-app/index.html
GPU="--gpu hardware"
MOBILE="--viewport 390x844 --dpr 3 --touch"

run() {
  echo "== $(date +%H:%M:%S) $*"
  node bench/browser/run.mjs --out "$OUT" $GPU "$@" | grep -E "^## |^\| [a-z].*\*\*|Renderer used|Machine load|skipping|Page errors|^Wrote"
}
lib() { echo "$1?lib=$BL,$1?lib=$AL"; }               # before, after
lib3() { echo "$1?lib=$BL,$1?lib=$AL,$1?renderer=canvas2d&lib=$AL"; }  # before, after (auto), after forced to Canvas 2D
app() { echo "$1?app=$BA,$1?app=$AA"; }

phase_aa() {
  # A/A checks: the same build twice, to measure the noise floor (MDE) on the day.
  run --scenario ui-tool-switch --variants "ui/tool-switch?lib=$AL,ui/tool-switch?lib=$AL" --rounds 20 --label aa-1x
  run --scenario ui-hd-stroke --variants "ui/hd-stroke?lib=$AL,ui/hd-stroke?lib=$AL" --param res=2160 --param layers=8 --label aa-1x
  run --scenario load-app-cold --variants "load/app-cold?app=$AA,load/app-cold?app=$AA" --label aa-1x
  run --scenario load-project --variants "load/project?lib=$AL,load/project?lib=$AL" --param op=save,load --param doc=2160x1 --label aa-1x
}

phase_startup() {
  run --scenario load-app-cold --variants "$(app load/app-cold)" --label 1x
  run --scenario load-mount-cold --variants "$(lib load/mount-cold)" --label 1x
  run --scenario ui-first-input --variants "$(lib3 ui/first-input)" --rounds 8 --label 1x
  run --scenario ui-mount-unmount --variants "$(lib3 ui/mount-unmount)" --rounds 8 --label 1x
}

phase_drawing() {
  run --scenario ui-hd-stroke --variants "$(lib3 ui/hd-stroke)" --param res=1080,2160 --param layers=1,8 --rounds 6 --label 1x
  run --scenario ui-hd-pan --variants "$(lib3 ui/hd-pan)" --rounds 6 --label 1x
  run --scenario ui-hd-zoom --variants "$(lib ui/hd-zoom)" --label 1x
  run --scenario ui-hd-frame-step --variants "$(lib3 ui/hd-frame-step)" --param sample=shown --param gap=0,400 --rounds 6 --label 1x
  run --scenario ui-hd-layer-toggle --variants "$(lib ui/hd-layer-toggle)" --param sample=shown --label 1x
  run --scenario ui-pencil-stroke --variants "$(lib ui/pencil-stroke)" --label 1x
}

phase_loading() {
  run --scenario load-open-image --variants "$(lib load/open-image)" --rounds 7 --label 1x
  run --scenario load-paste --variants "$(lib load/paste)" --label 1x
  run --scenario load-aseprite --variants "$(lib load/aseprite)" --param op=open,save --param res=1080,2160 --rounds 6 --label 1x
  run --scenario load-aseprite --variants "$(lib load/aseprite)" --param op=save --param res=1080,2160 --param metric=gap --label 1x-gap
  run --scenario load-project --variants "$(lib load/project)" --param op=save,load --param doc=512x4,1080x4,2160x1 --rounds 6 --label 1x
  run --scenario load-project --variants "$(lib load/project)" --param op=save,load --param doc=2160x8 --trials 1 --label 1x-4k8
  run --scenario load-autosave --variants "$(app load/autosave)" --label 1x
}

# UI_EVENTS limits the UI phase to some of its runs (e.g. to resume an interrupted campaign).
# ui-zen-tool-switch is not run: ca0823c has no zen mode.
phase_ui() {
  for s in ${UI_EVENTS:-tool-switch color-change layer-select layer-visibility frame-step host-status picker-drag same-color leaks}; do
    case $s in
      same-color) run --scenario ui-same-color --variants "$(lib ui/color-change)" --rounds 20 --label 1x ;;
      leaks)
        # Leak loop (not interleaved): CDP counts after 50 mount/unmount cycles, per build.
        for b in ca0823c final; do
          node bench/browser/ui-leaks.mjs --lib /bench/browser/builds/$b/index.js --cycles 50 --repeats 3 --out "$OUT" --label $b | tail -n 12
        done ;;
      *) run --scenario ui-$s --variants "$(lib ui/$s)" --rounds 20 --label 1x ;;
    esac
  done
}

mobile() {
  local t=$1
  run --scenario load-app-cold --variants "$(app load/app-cold)" $MOBILE --cpu-throttle $t --param pointer=touch --rounds 8 --label mobile-${t}x
  run --scenario load-mount-cold --variants "$(lib load/mount-cold)" $MOBILE --cpu-throttle $t --param pointer=touch --rounds 8 --label mobile-${t}x
  run --scenario ui-first-input --variants "$(lib ui/first-input)" $MOBILE --cpu-throttle $t --param pointer=touch --rounds 6 --label mobile-${t}x
  run --scenario ui-hd-stroke --variants "$(lib ui/hd-stroke)" $MOBILE --cpu-throttle $t --param pointer=touch --param res=1080,2160 --param layers=8 --label mobile-${t}x
  run --scenario ui-hd-pan --variants "$(lib ui/hd-pan)" $MOBILE --cpu-throttle $t --param pointer=touch --label mobile-${t}x
  run --scenario ui-hd-frame-step --variants "$(lib ui/hd-frame-step)" $MOBILE --cpu-throttle $t --param sample=shown --param gap=0,400 --iterations 4 --label mobile-${t}x
  run --scenario load-open-image --variants "$(lib load/open-image)" $MOBILE --cpu-throttle $t --param format=png --param res=2160 --label mobile-${t}x
  run --scenario load-project --variants "$(lib load/project)" $MOBILE --cpu-throttle $t --param op=load --param doc=1080x4,2160x1 --label mobile-${t}x
  run --scenario load-autosave --variants "$(app load/autosave)" $MOBILE --cpu-throttle $t --label mobile-${t}x
  run --scenario ui-tool-switch --variants "$(lib ui/tool-switch)" $MOBILE --cpu-throttle $t --rounds 6 --label mobile-${t}x
}
phase_mobile4() { mobile 4; }
phase_mobile6() { mobile 6; }

phase_backends() {
  # After build only: the three backends of the same editor. WebGPU needs branded Edge on Windows.
  local v="ui/vp-backend?renderer=canvas2d&lib=$AL,ui/vp-backend?renderer=webgl2&lib=$AL,ui/vp-backend?renderer=webgpu&lib=$AL"
  for t in 1 4; do
    run --scenario ui-vp-backend --channel msedge --variants "$v" --param res=1080,2160 --param op=stroke,overlay,pan,zoom --rounds 7 --cpu-throttle $t --label backends-${t}x
  done
}

phase_aa-end() {
  run --scenario ui-tool-switch --variants "ui/tool-switch?lib=$AL,ui/tool-switch?lib=$AL" --rounds 20 --label aa-end-1x
  run --scenario ui-hd-stroke --variants "ui/hd-stroke?lib=$BL,ui/hd-stroke?lib=$BL" --param res=2160 --param layers=8 $MOBILE --cpu-throttle 4 --param pointer=touch --label aa-end-mobile-4x
}

phases=("$@")
[ ${#phases[@]} -eq 0 ] && phases=(aa startup drawing loading ui mobile4 mobile6 backends aa-end)
for p in "${phases[@]}"; do
  echo "### phase $p $(date +%H:%M:%S)"
  "phase_$p"
done
echo "### done $(date +%H:%M:%S)"
