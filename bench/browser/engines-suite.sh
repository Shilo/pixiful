#!/usr/bin/env bash
# Round-3 Firefox and WebKit campaign (docs/research/stack-refactor/18-before-after.md, "Firefox and
# WebKit performance suite"). Covers the scenarios the round-2 engines phase did not run there:
# loading and saving (PNG, GIF, project, Aseprite), the HD layer toggle, the frame step after idle,
# the 4K autosave freeze and the tool switch. Two-way interleaved runs of frozen builds:
#   bench/browser/builds/ca0823c/ and ca0823c-app/   before the refactor
#   bench/browser/builds/r3-perf/ and r3-perf-app/   round-3 tip (dist/ and dist-app/ of npm run build, copied)
# Same CPU pinning and spin loop as round2-suite.sh (BENCH_SPIN=0 turns them off).
# Usage: bash bench/browser/engines-suite.sh <phase>...   (no phase = all, in this order)
#   firefox webkit webkit-ui firefox-headed
# Raw runs and per-run summaries go to bench/results/r3-engines/; then
#   node bench/browser/round2-report.mjs bench/results/r3-engines/*.json > bench/results/r3-engines/summary.md
#
# Through Playwright, Firefox and WebKit have no CDP: no CPU throttling, no network emulation and
# no GPU flags. Playwright's WebKit on Windows paces animation frames at 30 ms or more, and a
# MessageChannel task or a worker reply waits about as long, so a sample that waits for a frame or a
# task measures that interval: in WebKit the frame step and layer toggle use the script sample
# instead of sample=shown. firefox-headed shows the window, which gives Firefox its real GPU and
# compositor.
#
# On a shared machine keep one benchmark lock hold under about 25 minutes: run the phases one at a
# time. WebKit's 4K Aseprite save and HD layer toggle took about 20 minutes each.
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
OUT=${R3_OUT:-bench/results/r3-engines}
PORT=${R3_PORT:-9410}
BL=/bench/browser/builds/ca0823c/index.js
RL=/bench/browser/builds/r3-perf/index.js
BA=/bench/browser/builds/ca0823c-app/index.html
RA=/bench/browser/builds/r3-perf-app/index.html

BUDGET=${R3_BUDGET:-C:/Programming_Files/claude/claude-freeze-fix/tools/test-budget.ps1}
budget() {
  [ -f "$BUDGET" ] || return 0
  until [ "$(powershell -NoProfile -File "$BUDGET" | tr -d '\r')" -gt 0 ] 2>/dev/null; do echo "   (browser budget 0, waiting)"; sleep 60; done
}
run() {
  budget
  echo "== $(date +%H:%M:%S) $*"
  node bench/browser/run.mjs --out "$OUT" --port "$PORT" "$@" | grep -E "^## |^\| [a-z].*\*\*|Renderer used|Machine load|skipping|Page errors|^Wrote"
}
lib2() { echo "$1?lib=$BL,$1?lib=$RL"; }
app2() { echo "$1?app=$BA,$1?app=$RA"; }

files() {
  local b=$1 label=$2
  run --browser $b --scenario load-open-image --variants "$(lib2 load/open-image)" --param format=png,gif --param res=1080,2160 --rounds 6 --label $label
  run --browser $b --scenario load-project --variants "$(lib2 load/project)" --param op=save,load --param doc=1080x4,2160x1 --rounds 6 --label $label
  run --browser $b --scenario load-aseprite --variants "$(lib2 load/aseprite)" --param op=save --param res=2160 --param metric=time,gap --rounds 6 --label $label
}

phase_firefox() {
  files firefox firefox-1x
  run --browser firefox --scenario load-autosave --variants "$(app2 load/autosave)" --rounds 6 --label firefox-1x
  run --browser firefox --scenario ui-hd-layer-toggle --variants "$(lib2 ui/hd-layer-toggle)" --param sample=shown --rounds 6 --label firefox-1x
  run --browser firefox --scenario ui-hd-frame-step --variants "$(lib2 ui/hd-frame-step)" --param sample=shown --param gap=400 --rounds 6 --label firefox-1x
  run --browser firefox --scenario ui-tool-switch --variants "$(lib2 ui/tool-switch)" --rounds 10 --label firefox-1x
}
phase_webkit() { files webkit webkit-1x; }
# Script samples. No autosave: its gap metric is an animation-frame interval, which WebKit paces here.
phase_webkit-ui() {
  run --browser webkit --scenario ui-hd-layer-toggle --variants "$(lib2 ui/hd-layer-toggle)" --rounds 6 --label webkit-1x
  run --browser webkit --scenario ui-hd-frame-step --variants "$(lib2 ui/hd-frame-step)" --param res=2160 --param gap=400 --rounds 6 --label webkit-1x
  run --browser webkit --scenario ui-tool-switch --variants "$(lib2 ui/tool-switch)" --rounds 6 --label webkit-1x
}
# Headed Firefox: the freezes and frame work that depend on the GPU and compositor.
phase_firefox-headed() {
  run --browser firefox --headed --scenario load-autosave --variants "$(app2 load/autosave)" --param metric=gap --rounds 6 --label firefox-headed-1x
  run --browser firefox --headed --scenario ui-hd-frame-step --variants "$(lib2 ui/hd-frame-step)" --param res=2160 --param sample=shown --param gap=400 --rounds 6 --label firefox-headed-1x
  run --browser firefox --headed --scenario ui-hd-stroke --variants "$(lib2 ui/hd-stroke)" --param res=2160 --param layers=8 --rounds 6 --label firefox-headed-1x
  run --browser firefox --headed --scenario ui-tool-switch --variants "$(lib2 ui/tool-switch)" --rounds 6 --label firefox-headed-1x
}

phases=("$@")
[ ${#phases[@]} -eq 0 ] && phases=(firefox webkit webkit-ui firefox-headed)
for p in "${phases[@]}"; do
  echo "### phase $p $(date +%H:%M:%S) host cpu $(powershell -NoProfile -Command '$s = (Get-Counter "\Processor(_Total)\% Processor Time" -SampleInterval 1 -MaxSamples 3).CounterSamples.CookedValue; [math]::Round(($s | Measure-Object -Average).Average)')%"
  "phase_$p"
done
echo "### done $(date +%H:%M:%S)"
