#!/usr/bin/env bash
# Downloads the two models that find speakers into a folder and checks them against speaker-models.sha256.
# Used by the Dockerfile, by CI and by anyone running the server from source.
#
#   tools/fetch-speaker-models.sh [folder]     # default: $SCRIBEWORKS_MODELS_PATH, else ./models
#
# Needs curl, tar with bzip2 and sha256sum. A file that is already there and matches its checksum is left alone.
#
# segmentation.onnx  pyannote segmentation 3.0 (MIT), converted to ONNX by sherpa-onnx.
# embedding.onnx     3D-Speaker CAM++ speaker embedding, Chinese and English (Apache-2.0), from sherpa-onnx's release.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
folder="${1:-${SCRIBEWORKS_MODELS_PATH:-./models}}"
base="https://github.com/k2-fsa/sherpa-onnx/releases/download"
segmentation_archive_url="$base/speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2"
segmentation_archive_sha256="24615ee884c897d9d2ba09bb4d30da6bb1b15e685065962db5b02e76e4996488"
embedding_url="$base/speaker-recongition-models/3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx"

mkdir -p "$folder"

matches() { # file name -> true when the file exists and its checksum is the pinned one
  local want
  want="$(awk -v f="$2" '$2 == f { print $1 }' "$here/speaker-models.sha256")"
  [ -f "$1" ] && [ "$(sha256sum "$1" | cut -d' ' -f1)" = "$want" ]
}

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

if ! matches "$folder/segmentation.onnx" segmentation.onnx; then
  curl -fsSL --retry 3 -o "$work/segmentation.tar.bz2" "$segmentation_archive_url"
  echo "$segmentation_archive_sha256  $work/segmentation.tar.bz2" | sha256sum -c --quiet -
  tar -xjf "$work/segmentation.tar.bz2" -C "$work"
  mv "$work/sherpa-onnx-pyannote-segmentation-3-0/model.onnx" "$folder/segmentation.onnx"
fi

if ! matches "$folder/embedding.onnx" embedding.onnx; then
  curl -fsSL --retry 3 -o "$folder/embedding.onnx" "$embedding_url"
fi

for name in segmentation.onnx embedding.onnx; do
  matches "$folder/$name" "$name" || { echo "Checksum mismatch for $folder/$name" >&2; exit 1; }
done
chmod 644 "$folder/segmentation.onnx" "$folder/embedding.onnx"
echo "Speaker models are in $folder"
