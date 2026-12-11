#!/usr/bin/env bash
# Checks that the server image's minimal ffmpeg decodes uploads the way Debian's full ffmpeg does.
#
#   tools/compare-ffmpeg-decodes.sh <server-image> <apt-ffmpeg-image>
#
# The API accepts uploads by declared type only (audio/mp4, audio/ogg, audio/mpeg, audio/wav), not by codec, so each codec those
# containers can carry must still decode. Fixtures are made by the apt image from two-voices.mp3, then each is decoded by both
# ffmpegs to what the speaker finder reads (16 kHz mono s16le). A fixture fails when the minimal build's output is empty or its
# length differs from apt's. For decoders that are integer-exact (PCM, ADPCM, FLAC, ALAC; fixtures already 16 kHz mono, so no
# resampler is involved) the checksum must match as well. MP2/MP3/AAC/Opus/Vorbis decode in floating point and the two builds
# are different ffmpeg versions, so for those only the length is asserted.
set -euo pipefail

image="${1:?usage: compare-ffmpeg-decodes.sh <server-image> <apt-ffmpeg-image>}"
apt_image="${2:?usage: compare-ffmpeg-decodes.sh <server-image> <apt-ffmpeg-image>}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
chmod 777 "$work"
cp "$here/../ScribeWorks.WebApi.Tests/Speakers/Engine/Audio/two-voices.mp3" "$work/src.mp3"

# name | exact (1 = checksum must match) | output args after -i (made from the clip, 20 s)
fixtures=(
  "pcm_s16le.wav|1|-ac 1 -ar 16000 -c:a pcm_s16le"
  "pcm_s24le.wav|1|-ac 1 -ar 16000 -c:a pcm_s24le"
  "pcm_f32le.wav|1|-ac 1 -ar 16000 -c:a pcm_f32le"
  "pcm_u8.wav|1|-ac 1 -ar 16000 -c:a pcm_u8"
  "pcm_mulaw.wav|1|-ac 1 -ar 16000 -c:a pcm_mulaw"
  "pcm_alaw.wav|1|-ac 1 -ar 16000 -c:a pcm_alaw"
  "adpcm_ima_wav.wav|1|-ac 1 -ar 16000 -c:a adpcm_ima_wav"
  "adpcm_ms.wav|1|-ac 1 -ar 16000 -c:a adpcm_ms"
  "stereo44k.wav|0|-ac 2 -ar 44100 -c:a pcm_s16le"
  "flac.flac|1|-ac 1 -ar 16000 -c:a flac"
  "alac.m4a|1|-ac 1 -ar 16000 -c:a alac -f mp4"
  "aac.m4a|0|-ac 2 -ar 44100 -c:a aac -f mp4"
  "mp3.mp3|0|-ac 2 -ar 44100 -c:a libmp3lame"
  "mp2.mp2|0|-ac 2 -ar 44100 -c:a mp2 -f mp2"
  "mp2.mp3|0|-ac 2 -ar 44100 -c:a mp2 -f mp2"
  "opus.ogg|0|-ac 1 -ar 48000 -c:a libopus -f ogg"
  "opus.webm|0|-ac 1 -ar 48000 -c:a libopus -f webm"
  "vorbis.ogg|0|-ac 2 -ar 44100 -c:a libvorbis -f ogg"
  "flac.ogg|1|-ac 1 -ar 16000 -c:a flac -f ogg"
)

fail=0
echo "| Fixture | apt bytes | minimal bytes | compared | result |"
echo "|---|---|---|---|---|"
for entry in "${fixtures[@]}"; do
  IFS='|' read -r name exact args <<<"$entry"
  # shellcheck disable=SC2086
  docker run --rm --user root -v "$work:/w" --entrypoint ffmpeg "$apt_image" -v error -y -i /w/src.mp3 -t 20 $args "/w/$name"
  decode() { docker run --rm -v "$work:/w:ro" --entrypoint ffmpeg "$1" -v error -nostdin -i "/w/$name" -vn -ac 1 -ar 16000 -t 61 -f s16le -; }
  decode "$apt_image" >"$work/apt.pcm"
  decode "$image" >"$work/min.pcm" || true
  a="$(stat -c %s "$work/apt.pcm")"
  m="$(stat -c %s "$work/min.pcm")"
  result=ok
  if [ "$m" -eq 0 ] || [ "$a" != "$m" ]; then
    result=FAIL
  elif [ "$exact" = 1 ] && [ "$(sha256sum <"$work/apt.pcm")" != "$(sha256sum <"$work/min.pcm")" ]; then
    result=FAIL
  fi
  [ "$result" = ok ] || fail=1
  echo "| $name | $a | $m | $([ "$exact" = 1 ] && echo 'length + checksum' || echo length) | $result |"
done
exit $fail
