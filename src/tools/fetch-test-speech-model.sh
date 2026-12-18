#!/usr/bin/env bash
# Downloads the small speech model that the engine tests transcribe with, and checks it against test-speech-model.sha256.
# Used by CI and by anyone running the engine tests locally.
#
#   tools/fetch-test-speech-model.sh [folder]     # default: $SCRIBEWORKS_MODELS_PATH, else ./models
#
# Needs curl, tar with bzip2 and sha256sum. A file that is already there and matches its checksum is left alone.
#
# Writes into <folder>/test-whisper-tiny/ (sherpa-onnx's Whisper tiny release, MIT):
#   tiny-encoder.int8.onnx, tiny-decoder.int8.onnx, tiny-tokens.txt   the model
#   0.wav                                                            the archive's test_wavs/0.wav
#   0.txt                                                            the text the archive says 0.wav holds (from its trans.txt)
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
folder="${1:-${SCRIBEWORKS_MODELS_PATH:-./models}}"
target="$folder/test-whisper-tiny"
archive_url="https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-tiny.tar.bz2"
archive_sha256="c46116994e539aa165266d96b325252728429c12535eb9d8b6a2b10f129e66b1"
names="tiny-encoder.int8.onnx tiny-decoder.int8.onnx tiny-tokens.txt 0.wav 0.txt"

mkdir -p "$target"

matches() { # file name -> true when the file exists and its checksum is the pinned one
  local want
  want="$(awk -v f="$2" '$2 == f { print $1 }' "$here/test-speech-model.sha256")"
  [ -n "$want" ] && [ -f "$1" ] && [ "$(sha256sum "$1" | cut -d' ' -f1)" = "$want" ]
}

all_match() {
  local name
  for name in $names; do matches "$target/$name" "$name" || return 1; done
}

if ! all_match; then
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT
  curl -fsSL --retry 3 -o "$work/model.tar.bz2" "$archive_url"
  echo "$archive_sha256  $work/model.tar.bz2" | sha256sum -c --quiet -
  tar -xjf "$work/model.tar.bz2" -C "$work"
  src="$work/sherpa-onnx-whisper-tiny"
  # Written to a temp name and renamed, so a half-written file never has the final name.
  for name in tiny-encoder.int8.onnx tiny-decoder.int8.onnx tiny-tokens.txt; do
    cp "$src/$name" "$target/$name.part" && mv "$target/$name.part" "$target/$name"
  done
  cp "$src/test_wavs/0.wav" "$target/0.wav.part" && mv "$target/0.wav.part" "$target/0.wav"
  awk '$1 == "0.wav" { sub(/^0\.wav /, ""); print }' "$src/test_wavs/trans.txt" > "$target/0.txt.part"
  mv "$target/0.txt.part" "$target/0.txt"
fi

for name in $names; do
  matches "$target/$name" "$name" || { echo "Checksum mismatch for $target/$name" >&2; exit 1; }
done
chmod 644 $(for name in $names; do echo "$target/$name"; done)
echo "Test speech model is in $target"
