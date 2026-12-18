#!/usr/bin/env bash
# SCR-1570: the measurement matrix, one run at a time, each as the brief says:
#   timeout 7200 nice -n 10 taskset -c 0-3 /usr/bin/time -v python bench.py run <model> <meeting>
# usage: run_matrix.sh <out-folder> <pass-names> <meetings> <models...>      e.g. run_matrix.sh results/bench "r1 r2" "A B C" parakeet cohere-transcribe-v1
# Skips a result that exists, so it is safe to stop and start again. Waits while less than 10 GB is available.
set -u
OUT=$1; PASSES=$2; MEETINGS=$3; shift 3
RUN=${SCR1355_RUN:-$HOME/_REPOS/scr-1355-run}
PY=$RUN/.venv/bin/python
HERE=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$RUN/$OUT"
for pass in $PASSES; do
  for model in "$@"; do
    for m in $MEETINGS; do
      f=$RUN/$OUT/$model-$m-$pass
      [ -f "$f.json" ] && continue
      while [ "$(free -g | awk '/Mem:/{print $7}')" -lt 10 ]; do sleep 60; done
      echo "$(date +%T) $model $m $pass: $(uptime)" >> "$RUN/$OUT/matrix.log"
      (cd "$HERE" && timeout 7200 nice -n 10 taskset -c 0-3 /usr/bin/time -v -o "$f.time" "$PY" bench.py run "$model" "$m" --out "$f.json" > "$f.out" 2>&1)
      echo "$(date +%T) $model $m $pass exit $?" >> "$RUN/$OUT/matrix.log"
      sync
    done
  done
done
