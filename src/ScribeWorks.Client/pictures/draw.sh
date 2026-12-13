#!/usr/bin/env bash
# Draws the web pictures in CI's Playwright image (the fonts of any other machine differ), as the calling user.
#   draw.sh [-g name]      draws every scene, or the scenes whose name matches
# PNGs land in src/pictures-out/web (git ignored). The image is already on this machine: it is never pulled.
set -euo pipefail

image=mcr.microsoft.com/playwright:v1.62.0-resolute
client="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
workspace="$(cd "$client/.." && pwd)"

# `pnpm run pictures -- -g x` passes the `--` through; Playwright would then read -g as a file filter.
if [[ "${1:-}" == "--" ]]; then
  shift
fi

# The client is one pnpm workspace package, so the container mounts the workspace (src/) and runs from the client folder.
# The image has no pnpm, so the playwright bin runs straight from node_modules. HOME is a throwaway folder.
docker run --rm --ipc=host --user "$(id -u):$(id -g)" \
  -e CI=1 -e HOME=/tmp/home \
  -v "$workspace":"$workspace" -w "$client" \
  "$image" \
  bash -c 'mkdir -p "$HOME" && exec "$@"' -- \
  node_modules/.bin/playwright test -c pictures/playwright.config.ts "$@"
