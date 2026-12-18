#!/usr/bin/env bash
# SCR-1570: reruns the speed (RTF) and memory measurement only, for a quiet window. Meeting A by default (about 17 minutes
# of audio); pass "A B C" for all. Results go to results/bench-quiet, so the first matrix stays as it was. One run at a time.
#   ./rtf_rerun.sh            # or: ./rtf_rerun.sh "A B C"
cd "$(dirname "$0")"
uptime
exec ./run_matrix.sh results/bench-quiet "quiet" "${1:-A}" parakeet cohere-transcribe-v1 whisper-large-v3-turbo whisper-small whisper-large-v3
