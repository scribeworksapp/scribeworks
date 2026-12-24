#!/usr/bin/env bash
# Draws the phone pictures in CI's Playwright image (the fonts of any other machine differ), as the calling user.
#   draw.sh [-g name]
# The PNGs land in src/pictures-out/phone. The image is already on this machine under this exact name: it is never pulled.
set -euo pipefail

image=mcr.microsoft.com/playwright:v1.62.0-resolute
app="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
workspace="$(cd "$app/.." && pwd)"

# `pnpm run pictures -- -g x` passes the `--` through; Playwright would then read -g as a file filter.
if [[ "${1:-}" == "--" ]]; then
  shift
fi

# The app is one pnpm workspace package, so the container mounts the workspace (src/) and runs from the app folder.
docker run --rm --ipc=host --user "$(id -u):$(id -g)" \
  -e CI=1 -e HOME=/tmp/home -e PARITY_PORT="${PARITY_PORT:-5288}" \
  -v "$workspace":"$workspace" -w "$app" \
  "$image" \
  bash -c 'mkdir -p "$HOME" && exec "$@"' -- \
  node_modules/.bin/playwright test -c design-parity/pictures/playwright.config.ts "$@"
