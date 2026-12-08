#!/usr/bin/env bash
# Measures the memory the speaker finder needs inside the server image. For each length it starts a fresh container (so the
# cgroup's peak is that run's own), uploads a recording of that length and waits for the speakers run to finish, then prints
# the container's peak memory and how long the run took.
#
#   tools/measure-speakers-memory.sh <image> [minutes...]     # default lengths: 10 30 60
#
# Needs docker, jq and the two clips in ScribeWorks.WebApi.Tests/Speakers/Engine/Audio. The long recordings are the two-voices
# clip looped (as WAV), so they have real speech but repeat the same two voices. Used by the image job in CI; run it by hand on any
# machine with docker and a cgroup v2 kernel.
set -euo pipefail

image="${1:?usage: measure-speakers-memory.sh <image> [minutes...]}"
shift || true
lengths=("$@")
[ ${#lengths[@]} -gt 0 ] || lengths=(10 30 60)

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
clip="$here/../ScribeWorks.WebApi.Tests/Speakers/Engine/Audio/two-voices.mp3"
work="$(mktemp -d)"
trap 'docker rm -f speakers-mem >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
chmod 777 "$work"

mib() { echo $(( $1 / 1048576 )); }
exec_curl() { docker exec speakers-mem curl -sS -H 'X-Proxy-Email: ci@example.com' "$@"; }

echo "| Recording | Peak memory | Run time |"
echo "|---|---|---|"
for minutes in "${lengths[@]}"; do
  cp "$clip" "$work/clip.mp3"
  # 16 kHz mono 16-bit WAV: the image's ffmpeg has no MP3 encoder, and the server decodes any upload to this format anyway.
  docker run --rm --user root -v "$work:/w" --entrypoint ffmpeg "$image" -v error -y \
    -stream_loop -1 -i /w/clip.mp3 -t $((minutes * 60)) -ac 1 -ar 16000 -c:a pcm_s16le -f wav "/w/long-$minutes.wav"

  docker rm -f speakers-mem >/dev/null 2>&1 || true
  # Header sign-in, reachable from inside the container only (the header is trusted from loopback).
  docker run -d --name speakers-mem -e SCRIBEWORKS_AUTH_PROXY_EMAIL_HEADER=X-Proxy-Email "$image" >/dev/null
  for _ in $(seq 1 60); do docker exec speakers-mem curl -sf -m 2 http://127.0.0.1:8080/health >/dev/null && break; sleep 1; done
  docker cp "$work/long-$minutes.wav" speakers-mem:/tmp/audio.wav

  body="{\"sourceKind\":\"file\",\"sourceName\":\"ci\",\"externalId\":\"mem-$minutes\",\"title\":\"$minutes minutes\",\"recordedAt\":\"2026-12-07T00:00:00Z\",\"durationMs\":$((minutes * 60000)),\"segments\":[]}"
  id="$(exec_curl -X POST -H 'Content-Type: application/json' -d "$body" http://127.0.0.1:8080/api/recordings | jq -er .id)"
  started=$SECONDS
  exec_curl -f -X PUT -H 'Content-Type: audio/wav' -T /tmp/audio.wav "http://127.0.0.1:8080/api/recordings/$id/audio" >/dev/null

  state=""
  for _ in $(seq 1 1800); do
    state="$(exec_curl "http://127.0.0.1:8080/api/recordings/$id" | jq -r .speakers.state)"
    [ "$state" = done ] || [ "$state" = failed ] && break
    sleep 2
  done
  took=$((SECONDS - started))
  [ "$state" = done ] || { echo "Speakers run ended as '$state' for $minutes minutes" >&2; docker logs speakers-mem | tail -20 >&2; exit 1; }

  peak="$(docker exec speakers-mem cat /sys/fs/cgroup/memory.peak)"
  echo "| $minutes minutes | $(mib "$peak") MiB | ${took} s |"
done
