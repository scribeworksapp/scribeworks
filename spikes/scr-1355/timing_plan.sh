#!/usr/bin/env bash
# SCR-1359: every timing run replay.py needs, one at a time, each in fresh processes. Needs a quiet laptop on mains power.
#
#   ./timing_plan.sh --dry    the list, what is done, and the estimate
#   ./timing_plan.sh          waits for a quiet machine before each run; safe to stop and start again
#
# Ten runs. Each does two jobs, which is why there are so few:
#   - A run alone always finds speakers too, and that doesn't depend on the speech model. So the 5 and 3 minute windows are
#     timed with the fastest model, and the 10 minute windows are timed three times over, which shows the spread.
#   - Most of set60's phrases have no speaker change inside, so a run cut at turns has timed them whole as well. Those are
#     what the runs with both at once are compared with.
# Set DISTANT=1 to add Whisper and Parakeet on a distant-mic meeting, whose phrases run to the cap.
set -uo pipefail
cd "$(dirname "$0")"
RUN=${SCR1355_RUN:-$HOME/_REPOS/scr-1355-run}
PY="nice -n 10 $RUN/.venv/bin/python -B"
MAX_LOAD=2
LOG=$RUN/logs/timing-plan.csv
QUEUES='[r]un\.py (queue|speakers|one|_time|time)'

# meeting | model | extra settings | start of the result's name | mode | minutes, estimated
PLAN=(
  "set60|sensevoice||cap15-p300-turns-w10|alone|8"
  "set60|sensevoice|--order overlap --window 5|cap15-p300-overlap-w5|alone|8"
  "set60|sensevoice|--order overlap --window 3|cap15-p300-overlap-w3|alone|8"
  "set60|parakeet||cap15-p300-turns-w10|alone|10"
  "set60|sensevoice|--order overlap --both|cap15-p300-overlap-w10|both|7"
  "set60|parakeet|--order overlap --both|cap15-p300-overlap-w10|both|8"
  "Hijack_S011_T051|thai||cap15-p300-turns-w10|alone|3"
  "Hijack_S011_T051|thai|--order overlap --both|cap15-p300-overlap-w10|both|2"
  "set60|whisper-small||cap15-p300-turns-w10|alone|34"
  "set60|whisper-small|--order overlap --both|cap15-p300-overlap-w10|both|32"
)
[ "${DISTANT:-}" = 1 ] && PLAN+=(
  "TS3003a|parakeet||cap15-p300-turns-w10|alone|5"
  "TS3003a|whisper-small||cap15-p300-turns-w10|alone|12"
)

say() { echo "$(date +%T) $*"; }

# A result counts only if the machine was quiet before it and during it. replay.py holds that rule.
is_done() {
  $PY - "$RUN/results/timing" "$1" "$1__$2__$3__$4__" <<'PYTHON'
import sys
sys.path.insert(0, ".")
from replay import timing_files
folder, meeting, start = sys.argv[1:]
sys.exit(0 if any(r["file"].startswith(start) for r in timing_files(folder, meeting, False)[0]) else 1)
PYTHON
}

# Windows' own share of the processor doesn't show in Linux's load. Recorded, not waited for.
windows_cpu() {
  local exe=/mnt/c/Windows/System32/typeperf.exe
  [ -x "$exe" ] || { echo unknown; return; }
  timeout 20 "$exe" '\Processor(_Total)\% Processor Time' -sc 1 2>/dev/null | tr -d '\r"' | awk -F, 'NR > 1 && $2 + 0 == $2 { printf "%.0f", $2; f = 1 } END { if (!f) printf "unknown" }'
}

record() { echo "$(date +%FT%T),$1,$2,$(cut -d' ' -f1-3 /proc/loadavg | tr ' ' ','),$(windows_cpu),$(awk '/MemAvailable/ { printf "%d", $2 / 1024 }' /proc/meminfo)" >> "$LOG"; }

# Why not now; empty when it's quiet.
not_quiet() {
  local load f pid
  load=$(cut -d' ' -f1 /proc/loadavg)
  awk -v l="$load" -v m=$MAX_LOAD 'BEGIN { exit !(l >= m) }' && { echo "load $load"; return; }
  ps -eo args | grep -qE "$QUEUES" && { echo "another run.py is working"; return; }
  # A lane script can be asleep, waiting to start its next queue in the middle of a timing.
  for f in "$RUN"/logs/lane-*.pid; do
    [ -f "$f" ] && pid=$(cat "$f") && ps -o args= -p "$pid" 2>/dev/null | grep -q lane- && { echo "$(basename "$f" .pid) hasn't finished"; return; }
  done
  [ "$(awk '/MemAvailable/ { printf "%d", $2 / 1024 }' /proc/meminfo)" -lt 4000 ] && echo "less than 4 GB of memory free"
}

wait_for_quiet() {
  local why last="" n=0
  while why=$(not_quiet); [ -n "$why" ]; do
    [ $((n % 20)) = 0 ] && say "waiting: $why"
    n=$((n + 1))
    sleep 15
  done
}

if [ "${1:-}" = --dry ]; then
  total=0
  for item in "${PLAN[@]}"; do
    IFS='|' read -r meeting model extra tag mode minutes <<< "$item"
    if is_done "$meeting" "$model" "$tag" "$mode"; then state="done"; else state="to do"; total=$((total + minutes)); fi
    printf '%-6s %3s min  run.py time %s %s %s\n' "$state" "$minutes" "$meeting" "$model" "$extra"
  done
  echo "about $total minutes of runs left (an estimate, see the report), plus a minute before each for the load to fall"
  why=$(not_quiet); echo "now: ${why:-quiet}"
  exit
fi

mkdir -p "$RUN/logs" "$RUN/results/timing"
exec 9> "$RUN/logs/timing-plan.lock"
flock -n 9 || { echo "timing_plan.sh is already running"; exit 1; }
[ -f "$LOG" ] || echo "at,run,when,load1,load5,load15,windows_cpu_percent,memory_free_mb" > "$LOG"
# Twice: a run that met a busy machine is done again.
for pass in 1 2; do
  left=0
  for item in "${PLAN[@]}"; do
    IFS='|' read -r meeting model extra tag mode minutes <<< "$item"
    is_done "$meeting" "$model" "$tag" "$mode" && continue
    name="$meeting $model $tag $mode"
    wait_for_quiet
    say "$name, about $minutes min"
    record "$name" before
    # shellcheck disable=SC2086
    $PY run.py time "$meeting" "$model" $extra 9>&- || say "FAILED: $name"
    record "$name" after
    is_done "$meeting" "$model" "$tag" "$mode" || { say "no usable result: $name"; left=$((left + 1)); }
  done
  [ $left = 0 ] && break
done
say "finished, $left without a usable result"
[ $left = 0 ]
