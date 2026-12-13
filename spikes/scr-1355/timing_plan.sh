#!/usr/bin/env bash
# SCR-1359: every timing run replay.py needs, one at a time, each in fresh processes. Needs a quiet laptop on mains power.
# The runs are in timing_runs.json, most useful first. The list is read again before each run, so it can be changed meanwhile.
#
#   ./timing_plan.sh --dry    the list, what is done, and the estimate
#   ./timing_plan.sh          waits for a quiet machine before each run; safe to stop and start again
set -uo pipefail
cd "$(dirname "$0")"
RUN=${SCR1355_RUN:-$HOME/_REPOS/scr-1355-run}
PY="nice -n 10 $RUN/.venv/bin/python -B"
MAX_LOAD=2
LOG=$RUN/logs/timing-plan.csv
QUEUES='[r]un\.py (queue|speakers|one|_time|time)|[t]iming\.py (run|_part)'

say() { echo "$(date +%T) $*"; }

# number|done or todo|minutes|name. A result counts only if the machine was quiet before it and during it: timing.py marks that.
runs() { $PY timing.py list; }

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
  runs | awk -F'|' '{ printf "%-5s %3s min  %s\n", $2, $3, $4; if ($2 == "todo") t += $3 } END { print "about " t " minutes of runs left (a guess), plus a minute or more before each for the load to fall" }'
  why=$(not_quiet); echo "now: ${why:-quiet}"
  exit
fi

mkdir -p "$RUN/logs" "$RUN/results/timing"
exec 9> "$RUN/logs/timing-plan.lock"
flock -n 9 || { echo "timing_plan.sh is already running"; exit 1; }
[ -f "$LOG" ] || echo "at,run,when,load1,load5,load15,windows_cpu_percent,memory_free_mb" > "$LOG"
# Twice: a run that failed or met a busy machine is done again, after all the others.
for pass in 1 2; do
  tried="|"
  while :; do
    list=$(runs) || { say "FAILED: can't read the list"; exit 1; }
    next=$(awk -F'|' -v tried="$tried" '$2 == "todo" && !index(tried, "|" $4 "|") { print; exit }' <<< "$list")
    [ -n "$next" ] || break
    why=$(not_quiet)
    if [ -n "$why" ]; then
      wait_for_quiet
      continue  # the list may have changed meanwhile
    fi
    IFS='|' read -r n _ minutes name <<< "$next"
    tried="$tried$name|"
    say "pass $pass: $name, about $minutes min"
    record "$name" before
    $PY timing.py run "$n" 9>&- || say "FAILED: $name"
    record "$name" after
  done
done
left=$(runs | grep -c '|todo|')
say "finished, $left without a usable result"
[ "$left" = 0 ]
