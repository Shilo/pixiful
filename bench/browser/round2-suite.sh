#!/usr/bin/env bash
# Round-2 before/after campaign (docs/research/stack-refactor/18-before-after.md, "Round 2 campaign").
# Three-way interleaved runs of the frozen builds, one benchmark process at a time, on the real GPU:
#   bench/browser/builds/ca0823c/ and ca0823c-app/   before the refactor
#   bench/browser/builds/final/ and final-app/       round-1 tip
#   bench/browser/builds/r2/ and r2-app/             round-2 tip (dist/ and dist-app/ of npm run build, copied)
# Same CPU pinning and spin loop as before-after-suite.sh (BENCH_SPIN=0 turns them off).
# Usage: bash bench/browser/round2-suite.sh <phase>...   (no phase = all, in this order)
#   aa startup drawing loading ui mobile4 mobile6 memory backends engines aa-end
# Raw runs and per-run summaries go to bench/results/r2/; then
#   node bench/browser/round2-report.mjs bench/results/r2/*.json > bench/results/r2/summary.md
#
# Rounds: round2-report.mjs compares all three pairs of a three-way run, Holm across the file. With 6
# rounds the smallest per-round p allows about 9 comparisons, with 7 rounds 23, so runs with two
# parameter sets (6 pairs) use at least 7 rounds.
set -u
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/../.."
if [ "${BENCH_SPIN:-1}" != 0 ] && [ -r /proc/$$/winpid ]; then
  powershell -NoProfile -Command "(Get-Process -Id $(cat /proc/$$/winpid)).ProcessorAffinity = 0x3FFF" || true
  node -e "const end = Date.now() + 6 * 3600e3; let x = 0; while (Date.now() < end) x++;" &
  SPIN=$!
  powershell -NoProfile -Command "(Get-Process -Id $(cat /proc/$SPIN/winpid)).ProcessorAffinity = 0xC000" || true
  trap 'kill $SPIN 2>/dev/null' EXIT
fi
OUT=${R2_OUT:-bench/results/r2}
PORT=${R2_PORT:-8510}
BL=/bench/browser/builds/ca0823c/index.js
FL=/bench/browser/builds/final/index.js
RL=/bench/browser/builds/r2/index.js
BA=/bench/browser/builds/ca0823c-app/index.html
FA=/bench/browser/builds/final-app/index.html
RA=/bench/browser/builds/r2-app/index.html
GPU="--gpu hardware"
MOBILE="--viewport 390x844 --dpr 3 --touch"

# The PC's shared browser budget (user rules): wait while it is 0. Benchmarks run one browser anyway.
BUDGET=${R2_BUDGET:-C:/Programming_Files/claude/claude-freeze-fix/tools/test-budget.ps1}
budget() {
  [ -f "$BUDGET" ] || return 0
  until [ "$(powershell -NoProfile -File "$BUDGET" | tr -d '\r')" -gt 0 ] 2>/dev/null; do echo "   (browser budget 0, waiting)"; sleep 60; done
}
run() {
  budget
  echo "== $(date +%H:%M:%S) $*"
  node bench/browser/run.mjs --out "$OUT" --port "$PORT" $GPU "$@" | grep -E "^## |^\| [a-z].*\*\*|Renderer used|Machine load|skipping|Page errors|^Wrote"
}
lib() { echo "$1?lib=$BL,$1?lib=$FL,$1?lib=$RL"; }   # before, round 1, round 2
lib2() { echo "$1?lib=$BL,$1?lib=$RL"; }            # before, round 2
app() { echo "$1?app=$BA,$1?app=$FA,$1?app=$RA"; }
app2() { echo "$1?app=$BA,$1?app=$RA"; }

phase_aa() {
  run --scenario ui-tool-switch --variants "ui/tool-switch?lib=$RL,ui/tool-switch?lib=$RL" --rounds 20 --label aa-1x
  run --scenario ui-hd-stroke --variants "ui/hd-stroke?lib=$RL,ui/hd-stroke?lib=$RL" --param res=2160 --param layers=8 --rounds 6 --label aa-1x
  run --scenario load-app-cold --variants "load/app-cold?app=$RA,load/app-cold?app=$RA" --label aa-1x
}

phase_startup() {
  run --scenario load-app-cold --variants "$(app load/app-cold)" --label 1x
  run --scenario load-mount-cold --variants "$(lib load/mount-cold)" --label 1x
  run --scenario ui-first-input --variants "$(lib ui/first-input)" --rounds 8 --label 1x
  run --scenario ui-mount-unmount --variants "$(lib ui/mount-unmount)" --rounds 8 --label 1x
}

phase_drawing() {
  run --scenario ui-pencil-stroke --variants "$(lib ui/pencil-stroke)" --rounds 10 --label 1x
  run --scenario ui-hd-stroke --variants "$(lib ui/hd-stroke)" --param res=1080,2160 --param layers=8 --rounds 7 --label 1x
  run --scenario ui-hd-pan --variants "$(lib ui/hd-pan)" --rounds 7 --label 1x
  run --scenario ui-hd-frame-step --variants "$(lib ui/hd-frame-step)" --param sample=shown --param gap=400 --rounds 7 --label 1x
  run --scenario ui-hd-layer-toggle --variants "$(lib ui/hd-layer-toggle)" --param sample=shown --rounds 7 --label 1x
}

phase_loading() {
  run --scenario load-open-image --variants "$(lib load/open-image)" --param format=png,gif --param res=1080,2160 --rounds 7 --label 1x
  run --scenario load-project --variants "$(lib load/project)" --param op=save,load --param doc=1080x4,2160x1 --rounds 7 --label 1x
  run --scenario load-project --variants "$(lib load/project)" --param op=save,load --param doc=2160x8 --trials 1 --rounds 6 --label 1x-4k8
  run --scenario load-aseprite --variants "$(lib load/aseprite)" --param op=save --param res=2160 --param metric=time,gap --rounds 7 --label 1x
  run --scenario load-autosave --variants "$(app load/autosave)" --rounds 7 --label 1x
}

phase_ui() {
  run --scenario ui-tool-switch --variants "$(lib ui/tool-switch)" --rounds 20 --label 1x
  run --scenario ui-layer-visibility --variants "$(lib ui/layer-visibility)" --rounds 20 --label 1x
  echo "== $(date +%H:%M:%S) ui-dispatch-control"
  node bench/browser/ui-dispatch-control.mjs --rounds 12 ca0823c final r2 | tee "$OUT/ui-dispatch-control-1x.md"
}

mobile() {
  local t=$1
  run --scenario load-app-cold --variants "$(app load/app-cold)" $MOBILE --cpu-throttle $t --param pointer=touch --rounds 8 --label mobile-${t}x
  run --scenario ui-hd-stroke --variants "$(lib ui/hd-stroke)" $MOBILE --cpu-throttle $t --param pointer=touch --param res=1080,2160 --param layers=8 --rounds 7 --label mobile-${t}x
  run --scenario ui-hd-pan --variants "$(lib ui/hd-pan)" $MOBILE --cpu-throttle $t --param pointer=touch --rounds 8 --label mobile-${t}x
  run --scenario load-autosave --variants "$(app load/autosave)" $MOBILE --cpu-throttle $t --param metric=gap --rounds 6 --label mobile-${t}x
}
phase_mobile4() { mobile 4; }
phase_mobile6() { mobile 6; }

phase_memory() {
  local docs=1080x8x2,2160x8x1,2160x8x2
  for b in ca0823c final r2; do
    for r in webgl2 canvas2d; do
      [ $b = ca0823c ] && [ $r = webgl2 ] && continue
      echo "== $(date +%H:%M:%S) memory $b $r"
      node bench/browser/ui-hd-memory.mjs --lib /bench/browser/builds/$b/index.js --renderer $r --gpu hardware --docs $docs --end-idle-ms 6000 --out "$OUT" --label $b-$r | tail -n 14
    done
  done
}

phase_backends() {
  # Round-2 build only: its three backends. WebGPU needs branded Edge on Windows (see 18, "Backends").
  local v="ui/vp-backend?renderer=canvas2d&lib=$RL,ui/vp-backend?renderer=webgl2&lib=$RL,ui/vp-backend?renderer=webgpu&lib=$RL"
  for t in 1 4; do
    run --scenario ui-vp-backend --channel msedge --variants "$v" --param res=1080,2160 --param op=stroke,pan --rounds 8 --cpu-throttle $t --label backends-${t}x
  done
}

phase_engines() {
  # Firefox and WebKit through Playwright: no CDP, so no CPU throttling, no network emulation (cold
  # loads run over loopback) and no GPU flags. ca0823c against r2.
  for b in firefox webkit; do
    run --browser $b --scenario load-mount-cold --variants "$(lib2 load/mount-cold)" --rounds 8 --label $b-1x
    run --browser $b --scenario ui-first-input --variants "$(lib2 ui/first-input)" --rounds 8 --label $b-1x
    run --browser $b --scenario ui-pencil-stroke --variants "$(lib2 ui/pencil-stroke)" --rounds 8 --label $b-1x
    run --browser $b --scenario ui-hd-stroke --variants "$(lib2 ui/hd-stroke)" --param res=2160 --param layers=8 --rounds 6 --label $b-1x
    run --browser $b --scenario ui-hd-pan --variants "$(lib2 ui/hd-pan)" --param res=2160 --rounds 6 --label $b-1x
  done
}

phase_aa-end() {
  run --scenario ui-tool-switch --variants "ui/tool-switch?lib=$RL,ui/tool-switch?lib=$RL" --rounds 20 --label aa-end-1x
  run --scenario ui-hd-pan --variants "ui/hd-pan?lib=$RL,ui/hd-pan?lib=$RL" $MOBILE --cpu-throttle 4 --param pointer=touch --param res=1080 --rounds 6 --label aa-end-mobile-4x
}

phases=("$@")
[ ${#phases[@]} -eq 0 ] && phases=(aa startup drawing loading ui mobile4 mobile6 memory backends engines aa-end)
for p in "${phases[@]}"; do
  echo "### phase $p $(date +%H:%M:%S) host cpu $(powershell -NoProfile -Command '$s = (Get-Counter "\Processor(_Total)\% Processor Time" -SampleInterval 1 -MaxSamples 3).CounterSamples.CookedValue; [math]::Round(($s | Measure-Object -Average).Average)')%"
  "phase_$p"
done
echo "### done $(date +%H:%M:%S)"
