#!/usr/bin/env bash
# Runs the design-parity spec in CI's Playwright image (the fonts of any other machine differ), as the calling user.
#   update-baselines.sh [--check] [playwright args]
# Without --check it retakes the baselines it runs (--update-snapshots=all); with --check it only compares them.
# The image is already on this machine under this exact name: it is never pulled.
set -euo pipefail

image=mcr.microsoft.com/playwright:v1.62.0-resolute
app="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
workspace="$(cd "$app/.." && pwd)"

# `pnpm run design-parity:update -- -g x` passes the `--` through; Playwright would then read -g as a file filter.
if [[ "${1:-}" == "--" ]]; then
  shift
fi

update=(--update-snapshots=all)
if [[ "${1:-}" == "--check" ]]; then
  update=()
  shift
  if [[ "${1:-}" == "--" ]]; then
    shift
  fi
fi

# The app is one pnpm workspace package, so the container mounts the workspace (src/) and runs from the app folder.
# The image has no pnpm, so the playwright and vite bins run straight from node_modules (CI=1: the spec starts its own
# server). HOME is a throwaway folder.
docker run --rm --ipc=host --user "$(id -u):$(id -g)" \
  -e CI=1 -e HOME=/tmp/home -e PARITY_PORT="${PARITY_PORT:-5188}" \
  -v "$workspace":"$workspace" -w "$app" \
  "$image" \
  bash -c 'mkdir -p "$HOME" && exec "$@"' -- \
  node_modules/.bin/playwright test -c design-parity/playwright.config.ts "${update[@]}" "$@"
